import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { boot } from "./helpers/studio-fixture.js"
import { mockService } from "./helpers/studio-provider.js"
import { createModels } from "../src/local/models.js"
import { DatabaseSync } from "node:sqlite"

async function channelTest(t) {
  const f = await boot(t)
  const second = await mockService()
  t.after(() => second.service.close())
  const records = []
  for (const server of [f.mock, second])
    server.service.on("request", (req) => records.push([server.origin, req.url, req.headers.authorization]))
  const initial = await f.api("/settings")
  const group = (id, key) => ({
    id,
    name: id,
    apiKey: key,
    models: [{ name: "shared-model", kinds: ["text", "image", "video", "audio"] }],
  })
  const config = {
    version: initial.version,
    channels: [
      {
        id: "alpha",
        name: "主站",
        baseUrl: f.mock.origin,
        protocol: "ahabird",
        groups: [group("g1", "only-one-key"), group("g2", "only-two-key")],
      },
      {
        id: "beta",
        name: "备用",
        baseUrl: second.origin,
        protocol: "openai",
        groups: [group("g3", "only-three-key")],
      },
    ],
    defaults: { text: { groupId: "g2", model: "shared-model" }, image: { groupId: "g3", model: "shared-model" } },
  }
  const save = (c = config) => f.api("/settings", c, "PUT")
  const saved = await save()
  return { ...f, config, saved, second, records, save }
}

test("identical models are pinned to the chosen channel and key group for discovery and actual requests", async (t) => {
  const { api, saved, mock, second, records, create, generate, save, directory } = await channelTest(t)
  const p = await create()
  for (const [i, c] of saved.channels.entries())
    for (const group of c.groups) {
      const models = await api("/settings/discover", {
        version: saved.version,
        channelId: c.id,
        groupId: group.id,
        baseUrl: c.baseUrl,
      })
      assert.equal(models.length, 4)
      assert.ok(group.hasKey)
      assert.equal(records.at(-1)[0], i === 0 ? mock.origin : second.origin)
      assert.equal(
        records.at(-1)[2],
        { g1: "Bearer only-one-key", g2: "Bearer only-two-key", g3: "Bearer only-three-key" }[group.id],
      )
    }
  const scenes = (await api("/models")).scenes
  const options = scenes["canvas.image"].options
  assert.equal(new Set(options.map((x) => x.routeKey)).size, 3)
  assert.match(options[0].label, /备用 \/ g3$/)
  assert.ok(options.every((o) => !o.providerId && !o.providerLabel && !o.credentialLabel))
  assert.match(scenes["agent.vision"].defaultOption.label, /主站 \/ g2$/)
  const input = { documentId: p.id, kind: "image", prompt: "风景" }
  const plan = await api("/jobs/prepare", input)
  assert.equal(plan.groupName, "g3")
  assert.equal(plan.channelName, "备用")
  await generate(input)
  assert.deepEqual(records.at(-1), [second.origin, "/v1/images/generations", "Bearer only-three-key"])
  await generate({ ...input, routeKey: options.find((o) => o.label.endsWith(" / g1")).routeKey })
  assert.equal(records.at(-1)[2], "Bearer only-one-key")
  await generate({ ...input, kind: "text" })
  assert.equal(records.at(-1)[2], "Bearer only-two-key")
  await save({ ...saved, channels: [...saved.channels].reverse() })
  assert.equal((await api("/models")).scenes["canvas.image"].defaultRouteKey, options[0].routeKey)
  const backup = await api("/backup", {})
  for (const group of ["one", "two", "three"]) {
    const secret = "only-" + group + "-key"
    for (const folder of [directory, backup.folder])
      assert.equal(readFileSync(join(folder, "studio.sqlite")).includes(secret), false)
    assert.ok(!JSON.stringify({ scenes, saved, plan }).includes(secret))
  }
})

test("credentials never follow URL edits, new or moved groups, deleted groups, or stale clients", async (t) => {
  const { api, call, mock, second, records, save, saved, create } = await channelTest(t)
  const input = { documentId: (await create()).id, kind: "image", prompt: "原方案" }
  const review = await api("/jobs/prepare", input)
  const initial = (await api("/models")).scenes["canvas.image"].defaultRouteKey
  const [a, b] = saved.channels
  const updated = await save({
    ...saved,
    defaults: {},
    channels: [
      { ...a, groups: [{ ...a.groups[0], clearKey: true }, ...b.groups] },
      { ...b, baseUrl: mock.origin, groups: [a.groups[1]] },
    ],
  })
  assert.equal(
    updated.channels.flatMap((c) => c.groups).some((g) => g.hasKey),
    false,
  )
  assert.equal((await call("/settings", saved, "PUT")).status, 409)
  assert.equal((await call("/jobs/submit", { key: review.key })).status, 409)
  assert.equal((await call("/jobs/prepare", { ...input, routeKey: initial })).status, 409)
  assert.equal(
    (
      await call("/settings/discover", {
        baseUrl: second.origin,
        groupId: "g3",
        channelId: "beta",
        version: saved.version,
      })
    ).status,
    409,
  )
  assert.equal(records.length, 0)
  assert.equal((await call("/settings", { ...updated, channels: [a, a] }, "PUT")).status, 400)
  assert.equal(
    (await call("/settings", { ...updated, channels: [{ ...a, baseUrl: "http://not-local.example/v1" }] }, "PUT"))
      .status,
    400,
  )
  assert.equal(
    (
      await call(
        "/settings",
        { ...updated, defaults: { video: { groupId: "missing", model: "shared-model" } } },
        "PUT",
      )
    ).status,
    400,
  )
})

test("Agent preferences reach the selected model and do not alter direct text requests", async (t) => {
  const { saved, save, generate, mock, create } = await channelTest(t)
  const p = await create()
  await save({
    ...saved,
    agent: { history: 0, maxCalls: 1, reasoningEffort: "low", instructions: "请用短句，先回答结论。" },
  })
  await generate({ kind: "text", documentId: p.id, prompt: "上一轮" })
  assert.equal(mock.calls[0].data.reasoning_effort, undefined)
  await generate({ kind: "agent", documentId: p.id, prompt: "明天的故事" })
  const payload = mock.calls.at(-1).data
  assert.equal(payload.reasoning_effort, "low")
  assert.equal(payload.tools, undefined)
  assert.equal(payload.messages.length, 2)
  assert.match(payload.messages[0].content, /先回答结论/)
})

test("import preview is encrypted or key-free, applies only with confirmation, and never persists keys", async (t) => {
  const { api, saved, call, restart, directory } = await channelTest(t)
  const exchange = "/settings/transfer",
    passphrase = "test-export-password-only"
  const exportFields = { action: "export", version: saved.version }
  const plain = await api(exchange, exportFields)
  assert.equal(plain.encrypted, false)
  assert.ok(!JSON.stringify(plain).includes("only-one-key"))
  const file = await api(exchange, { ...exportFields, includeKeys: true, passphrase })
  assert.ok(file.encrypted)
  assert.ok(!JSON.stringify(file).includes("only-two-key"))
  await restart()
  const fresh = await api("/settings")
  const preview = { action: "preview", version: fresh.version, file, passphrase }
  assert.equal((await call(exchange, { ...preview, passphrase: "not-right-password" })).status, 400)
  const view = await api(exchange, preview)
  assert.equal(view.keyCount, 3)
  assert.ok(!JSON.stringify(view).includes("only-one-key"))
  assert.equal((await api("/settings")).hasKey, false)
  const restored = await api("/settings", { importToken: view.token, version: fresh.version }, "PUT")
  assert.equal(restored.hasKey, true)
  assert.ok(restored.channels.every((c) => c.groups.every((g) => g.hasKey)))
  assert.equal((await call("/settings", { importToken: view.token, version: restored.version }, "PUT")).status, 409)
  const safe = await api(exchange, { action: "preview", version: restored.version, file: plain })
  const cleared = await api("/settings", { importToken: safe.token, version: restored.version }, "PUT")
  assert.equal(cleared.hasKey, false)
  const db = readFileSync(join(directory, "studio.sqlite"))
  assert.ok(!db.includes("only-three-key") && !db.includes(passphrase))
})

test("model discovery has two list formats and never forwards secrets to an edited address", async (t) => {
  const db = new DatabaseSync(":memory:")
  t.after(() => db.close())
  const calls = []
  const model = createModels(db, async (url, init) => {
    calls.push({ url, ...init })
    return Response.json({
      models: [{ name: "models/vision-test" }],
      data: [
        { id: "test-model", supported_endpoint_types: ["openai-video"] },
        { id: "secret-value" },
        { id: "test-model" },
      ],
    })
  })
  const s = model.save({
    baseUrl: "https://model.example.com",
    protocol: "openai",
    apiKey: "secret-value",
    image: ["test-model"],
  })
  const input = {
    baseUrl: s.baseUrl,
    version: s.version,
    groupId: s.channels[0].groups[0].id,
    channelId: s.channels[0].id,
  }
  assert.deepEqual(await model.discover(input), [{ name: "test-model", types: ["openai-video"] }])
  assert.equal(calls[0].redirect, "error")
  assert.equal(calls[0].headers.Authorization, "Bearer secret-value")
  assert.deepEqual(await model.discover({ ...input, format: "gemini" }), [{ name: "vision-test", types: [] }])
  assert.equal(calls[1].url, "https://model.example.com/v1beta/models")
  assert.equal(calls[1].headers["x-goog-api-key"], "secret-value")
  assert.equal(calls[1].headers.Authorization, undefined)
  await assert.rejects(model.discover({ ...input, baseUrl: "https://other.example.com" }), /Key/)
  assert.equal(calls.length, 2)
})

test("pre-existing flat settings preserve default ordering, separate endpoint identities and older route keys", async (t) => {
  const { createHash } = await import("node:crypto")
  const db = new DatabaseSync(":memory:")
  t.after(() => db.close())
  db.exec("CREATE TABLE settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT")
  const legacy = {
    baseUrl: "http://127.0.0.1:16001/v1",
    protocol: "ahabird",
    text: ["shared", "writer"],
    image: ["first", "shared"],
    video: ["movie"],
    overrides: { video: { baseUrl: "http://127.0.0.1:16002/v1", protocol: "openai" } },
  }
  db.prepare("INSERT INTO settings VALUES('models',?)").run(JSON.stringify(legacy))
  const models = createModels(db)
  const initial = models.settings()
  const oldKey =
    "msr_" +
    createHash("sha256")
      .update(JSON.stringify(["video", "movie", legacy.overrides.video.baseUrl]))
      .digest("base64url")
      .slice(0, 24)
  assert.equal(initial.channels.length, 2)
  assert.equal(models.resolve("video", oldKey).baseUrl, legacy.overrides.video.baseUrl)
  assert.equal(models.resolve("image").model, "first")
  assert.throws(() => models.resolve("understanding"), { code: "VIDEO_MODEL_REQUIRED" })
  assert.equal(models.resolve("audioUnderstanding").model, "shared")
  assert.equal(models.resolve("vision").model, "shared")
  assert.equal(db.prepare("SELECT value FROM settings WHERE id='models'").get().value, JSON.stringify(legacy))
  models.save(initial)
  const reloaded = createModels(db)
  assert.equal(reloaded.resolve("video", oldKey).model, "movie")
  assert.equal(reloaded.resolve("image").model, "first")
})

test("resuming a paid video keeps its exact group when the workspace default changes and never resubmits", async (t) => {
  const f = await channelTest(t)
  const p = await f.create()
  const refs = (await f.api("/models")).scenes["canvas.video"].options
  const routeKey = refs.find((m) => m.label.endsWith("/ g2")).routeKey
  const plan = await f.api("/jobs/prepare", {
    kind: "video",
    prompt: "模拟状态读取中断",
    documentId: p.id,
    routeKey,
    duration: 5,
  })
  const job = await f.api("/jobs/submit", { key: plan.key })
  assert.equal((await f.done(job.id)).resumable, true)
  await f.save({ ...f.saved, defaults: { video: { groupId: "g3", model: "shared-model" } } })
  await f.api("/jobs/" + job.id + "/resume", {})
  assert.equal((await f.done(job.id)).status, "success")
  assert.equal(f.records.filter(([, path]) => path === "/v1/videos").length, 1)
  assert.equal(f.second.calls.length, 0)
  assert.ok(f.records.every(([, path, auth]) => !path.startsWith("/v1/videos") || auth === "Bearer only-two-key"))
})

test("cloned voices cannot cross key groups on the same model and host", async (t) => {
  const f = await channelTest(t)
  const { silentAudio } = await import("./helpers/studio-provider.js")
  const sample = await f.api("/assets", silentAudio(), "POST", { "Content-Type": "audio/wav" })
  const current = await f.save({ ...f.saved, cloneVoice: true })
  const body = { assetId: sample.asset.id, name: "测试音色", consent: true, version: current.version }
  const voice = await f.api("/voice-clones", body, "POST", { "Idempotency-Key": "only-audio-1" })
  assert.equal((await f.api("/voice-clones")).items.length, 1)
  await f.save({ ...current, defaults: { audio: { groupId: "g2", model: "shared-model" } } })
  assert.equal((await f.api("/voice-clones")).items.length, 0)
  const p = await f.create()
  const task = await f.api("/jobs/prepare", {
    documentId: p.id,
    kind: "audio",
    prompt: "仅供测试",
    voice: voice.item.voiceRef,
  })
  const job = await f.api("/jobs/submit", { key: task.key })
  assert.equal((await f.done(job.id)).status, "failed")
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/audio/speech").length, 0)
})

test("local voice metadata remains readable after restarting without the API key", async (t) => {
  const { createVoices } = await import("../src/local/voices.js")
  const db = new DatabaseSync(":memory:")
  t.after(() => db.close())
  const original = createModels(db)
  original.save({
    audio: ["voice-test"],
    baseUrl: "https://model.example.com",
    protocol: "openai",
    cloneVoice: true,
    apiKey: "voice-credential",
  })
  const target = original.settings().audioTarget
  assert.equal(target.groupName, "默认分组")
  assert.equal(target.apiKey, undefined)
  const restarted = createModels(db)
  const voices = createVoices(db, {}, restarted)
  const list = await voices.handle({ read: true })
  assert.deepEqual(list.items, [])
  assert.throws(() => restarted.resolve("audio"), /API Key/)
})

test("a key-only encrypted import into a migrated workspace preserves stored configuration and independent inputs", async (t) => {
  const db = new DatabaseSync(":memory:")
  t.after(() => db.close())
  db.exec("CREATE TABLE settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT")
  const file = {
    schemaVersion: 2,
    channels: [
      {
        id: "a",
        name: "Alpha",
        baseUrl: "https://models.example.com/v1",
        protocol: "ahabird",
        groups: [
          { id: "primary", name: "默认分组", models: [{ name: "reader", kinds: ["text", "understanding"] }] },
        ],
      },
    ],
    defaults: { understanding: { model: "reader", groupId: "primary" } },
  }
  const original = JSON.stringify(file)
  db.prepare("INSERT INTO settings VALUES('models',?)").run(original)
  const srcDb = new DatabaseSync(":memory:")
  t.after(() => srcDb.close())
  const from = createModels(srcDb)
  const src = structuredClone(file)
  src.channels[0].groups[0].apiKey = "demo-memory-key"
  const saved = from.save({ ...src, version: from.settings().version })
  const passphrase = "sample-password-" + saved.version
  const encrypted = await from.transfer({ version: saved.version, action: "export", includeKeys: true, passphrase })
  const current = createModels(db)
  const version = current.settings().version
  const preview = await current.transfer({ version, action: "preview", file: encrypted, passphrase })
  assert.equal(preview.keyCount, 1)
  const hydrated = current.save({ version, importToken: preview.token })
  assert.ok(hydrated.channels[0].groups[0].hasKey)
  assert.equal(current.resolve("understanding").apiKey, "demo-memory-key")
  assert.equal(current.resolve("audioUnderstanding").apiKey, "demo-memory-key")
  assert.equal(db.prepare("SELECT value FROM settings WHERE id='models'").get().value, original)
})
