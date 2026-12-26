import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { boot, image } from "./helpers/studio-fixture.js"
import { relaySite } from "./helpers/relay-site.js"
import { fakeStore } from "./helpers/object-store.js"
import { silentAudio } from "./helpers/studio-provider.js"
import { checkRelayFile, uploadRelay } from "../src/local/relay-upload.js"

const storage = "/object-storage"
const models = "/settings"
const mediaKey = "demo-media-only"
const otherKey = "demo-generate-only"
const form = {
  format: "multipart",
  auth: "bearer",
  path: "/forms/send",
  field: "picture",
  urlPath: "data.0.link",
}
async function fixture(t, options = {}) {
  const f = await boot(t, options)
  const relay = await relaySite()
  t.after(relay.close)
  const settings = await f.api(models)
  const channels = [
    {
      id: "model",
      name: "创作渠道",
      baseUrl: f.mock.origin,
      protocol: "ahabird",
      groups: [
        {
          id: "work",
          name: "生成",
          apiKey: otherKey,
          models: [{ name: "demo", kinds: ["text", "image", "video"] }],
        },
      ],
    },
    {
      id: "media",
      name: "素材中转",
      baseUrl: relay.origin,
      protocol: "ahabird",
      groups: [
        { id: "first", name: "备用", apiKey: "unused-demo", models: [] },
        {
          id: "second",
          name: "专用",
          apiKey: mediaKey,
          models: [{ name: "demo", kinds: ["image", "text"] }],
        },
      ],
    },
  ]
  const saved = await f.api(models, { version: settings.version, channels }, "PUT")
  const current = () => f.api(storage)
  const choose = async (patch = {}) => {
    const { version, modelsVersion } = await current()
    return f.api(
      storage + "/channel",
      {
        version,
        modelsVersion,
        source: "relay",
        groupId: "second",
        strategy: "auto",
        format: "ahabird",
        ...patch,
      },
      "PUT",
    )
  }
  const link = (assetId, c, groupId = "second") =>
    f.api(storage + "/link", { assetId, version: c.version, modelsVersion: c.modelsVersion, groupId })
  const asset = await f.upload()
  const project = await f.create()
  const input = { documentId: project.id, kind: "image", prompt: "专用通道测试", assetIds: [asset.id] }
  return { ...f, current, choose, link, channels, saved, asset, input, relay }
}
test("the selected AhaBird route uses its own group for tickets and sends the documented image_url payload", async (t) => {
  const f = await fixture(t)
  const cfg = await f.current()
  assert.equal(cfg.source, "follow")
  assert.equal(cfg.uploadGroups.length, 3)
  assert.ok(!JSON.stringify(cfg).includes(mediaKey))
  const routeKey = (await f.api("/models")).scenes["canvas.image"].options[1].routeKey
  const plan = await f.api("/jobs/prepare", { ...f.input, routeKey })
  assert.equal(plan.referenceUpload.groupName, "专用")
  assert.equal(plan.referenceUpload.source, "follow")
  assert.equal(f.relay.calls.length, 0)
  const task = await f.api("/jobs/submit", { key: plan.key })
  assert.equal((await f.done(task.id)).status, "success")
  assert.equal(f.mock.calls.length, 0)
  const [ticket, put, ack, edit, read] = f.relay.calls
  assert.deepEqual(JSON.parse(ticket.bytes), { size: image.length, content_type: "image/png" })
  for (const call of [ticket, ack, edit]) assert.equal(call.headers.authorization, "Bearer " + mediaKey)
  assert.equal(put.headers.authorization, undefined)
  assert.equal(put.headers.cookie, undefined)
  assert.equal(put.headers["x-api-key"], undefined)
  assert.equal(put.headers["if-none-match"], "*")
  assert.equal(put.headers["content-length"], String(image.length))
  assert.deepEqual(put.bytes, image)
  assert.equal(read.headers.authorization, undefined)
  assert.equal(JSON.parse(edit.bytes).images[0].image_url, f.relay.origin + "/external/med_1?ticket=download-only")
})
test("manual, test and fixed generation use one chosen upload group independently of the generation key", async (t) => {
  const f = await fixture(t)
  const config = await f.current()
  const sample = await f.api(storage + "/channel-test", {
    source: "follow",
    version: config.version,
    modelsVersion: config.modelsVersion,
    groupId: "second",
  })
  assert.equal(sample.hostname, new URL(f.relay.origin).host)
  assert.equal(sample.url, undefined)
  assert.notDeepEqual(f.relay.objects.get("med_1").bytes, image)
  assert.equal((await f.current()).version, config.version)
  const link = await f.link(f.asset.id, config)
  assert.ok(Date.parse(link.expiresAt) > Date.now())
  assert.ok(Date.parse(link.assetExpiresAt) > Date.parse(link.expiresAt))
  assert.equal(f.relay.calls.at(-1).headers.range, "bytes=0-31")
  assert.ok(!f.relay.calls.at(-1).headers.authorization)
  const stale = await f.api("/jobs/prepare", f.input)
  const selected = await f.choose()
  assert.equal((await f.call("/jobs/submit", { key: stale.key })).status, 409)
  assert.equal(f.mock.calls.length, 0)
  assert.equal(f.relay.objects.size, 2)
  assert.ok(!JSON.stringify(selected).includes(mediaKey))
  const auth = []
  f.mock.service.on("request", (req) => auth.push(req.headers.authorization))
  const plan = await f.api("/jobs/prepare", f.input)
  assert.equal(plan.channelName, "创作渠道")
  assert.equal(plan.referenceUpload.channelName, "素材中转")
  assert.equal(plan.referenceUpload.groupName, "专用")
  assert.equal(plan.referenceUpload.source, "relay")
  assert.equal(f.relay.objects.size, 2)
  const job = await f.api("/jobs/submit", { key: plan.key })
  assert.equal((await f.done(job.id)).status, "success")
  assert.equal((await f.api("/jobs/submit", { key: plan.key })).id, job.id)
  assert.equal(f.mock.calls[0].data.images[0].image_url, f.relay.origin + "/external/med_3?ticket=download-only")
  assert.deepEqual(auth, ["Bearer " + otherKey])
  assert.equal(f.relay.objects.size, 3)
  for (const request of f.relay.calls.filter((c) => c.path.startsWith("/v1/")))
    assert.equal(request.headers.authorization, "Bearer " + mediaKey)
  for (const key of [mediaKey, otherKey, "download-only", "upload-only"])
    assert.ok(!readFileSync(join(f.directory, "studio.sqlite")).includes(key))
})
test("a custom form sends only the original file, supports alternate or no authentication, and checks the JSON path", async (t) => {
  const f = await fixture(t)
  for (const auth of ["x-api-key", "none", "bearer"]) {
    const cfg = await f.choose({ ...form, auth, strategy: "manual" })
    const link = await f.link(f.asset.id, cfg)
    assert.equal(link.expiresAt, null)
    const request = f.relay.calls.at(-2)
    assert.equal(request.path, "/forms/send")
    assert.equal(request.headers["x-api-key"], auth === "x-api-key" ? mediaKey : undefined)
    assert.equal(request.headers.authorization, auth === "bearer" ? "Bearer " + mediaKey : undefined)
    assert.equal(f.relay.calls.at(-1).headers.authorization, undefined)
    assert.deepEqual([...f.relay.objects.values()].at(-1), {
      bytes: image,
      type: "image/png",
      name: "reference.png",
    })
  }
  await f.generate(f.input)
  assert.equal(f.relay.objects.size, 3)
  assert.ok(f.mock.calls.some((c) => c.url === "/v1/media/uploads"))
  await f.choose({ ...form, urlPath: "data.url" })
  const preview = await f.api("/jobs/prepare", f.input)
  const task = await f.api("/jobs/submit", { key: preview.key })
  assert.match((await f.done(task.id)).error, /外链字段/)
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/images/edits").length, 1)
})
test("compatible model forms remain intact unless JSON URL arrays are explicitly enabled", async (t) => {
  const f = await fixture(t)
  f.channels[0].protocol = "openai"
  await f.api(models, { version: f.saved.version, channels: f.channels }, "PUT")
  await f.choose(form)
  await f.generate(f.input)
  assert.equal(f.mock.calls[0].data, null)
  assert.equal(f.relay.calls.length, 0)
  await f.choose({ ...form, strategy: "json" })
  await f.generate(f.input)
  assert.deepEqual(f.mock.calls[1].data.images, [f.relay.origin + "/external/form_1?ticket=download-only"])
})
test("switching between saved S3 and relay settings retains the inactive S3 credentials and pins the approval", async (t) => {
  const store = fakeStore()
  const f = await fixture(t, { extend: store.extend })
  const s3 = await f.api(storage, { version: (await f.current()).version, ...store.settings }, "PUT")
  assert.equal(s3.source, "s3")
  const first = await f.api("/jobs/prepare", f.input)
  const relay = await f.choose()
  assert.equal(relay.configured, true)
  assert.equal(relay.hasCredentials, true)
  assert.equal((await f.call("/jobs/submit", { key: first.key })).status, 409)
  await f.generate(f.input)
  assert.equal(store.requests.length, 0)
  const restored = await f.api(storage, { ...s3, version: relay.version }, "PUT")
  assert.equal(restored.source, "s3")
  assert.equal(restored.relay.groupId, "second")
  await f.generate(f.input)
  assert.equal(store.objects.size, 1)
  assert.equal(f.relay.objects.size, 1)
})
test("changing channel, disabling the key group or changing a setting never silently reroutes an approved file", async (t) => {
  const f = await fixture(t)
  const choice = await f.choose()
  const plan = await f.api("/jobs/prepare", f.input)
  const settings = await f.api(models, { ...f.saved, channels: f.channels }, "PUT")
  assert.equal((await f.call("/jobs/submit", { key: plan.key })).status, 409)
  assert.equal((await f.call(storage + "/link", { ...choice, assetId: f.asset.id })).status, 409)
  f.channels[1].groups[1].enabled = false
  const disabled = await f.api(models, { version: settings.version, channels: f.channels }, "PUT")
  assert.equal((await f.call("/jobs/prepare", f.input)).status, 409)
  f.channels[1].groups[1].enabled = true
  f.channels[1].baseUrl = f.mock.origin
  await f.api(models, { version: disabled.version, channels: f.channels }, "PUT")
  assert.equal((await f.call("/jobs/prepare", f.input)).status, 409)
  assert.equal(f.relay.calls.length + f.mock.calls.length, 0)
})
test("pending completion and rate limiting retry the control step only", async (t) => {
  const f = await fixture(t)
  f.relay.pending = 1
  f.relay.limited = 1
  await f.choose()
  await f.generate(f.input)
  assert.deepEqual(
    f.relay.calls.map((c) => c.method),
    ["POST", "POST", "PUT", "POST", "POST", "GET"],
  )
  assert.equal(f.mock.calls.length, 1)
})
test("failed uploads, unreadable URLs, expired tickets and redirected writes never reach the model", async (t) => {
  const f = await fixture(t)
  await f.choose()
  for (const [key, value] of [
    ["fail", true],
    ["corrupt", true],
    ["expired", true],
    ["redirect", true],
    ["readURL", "http://localhost:9999/internal"],
    ["readURL", "https://example.com/url?key=" + mediaKey],
    ["writeURL", "https://user:pass@example.com/a"],
  ]) {
    f.relay[key] = value
    const job = await f.api("/jobs/submit", { key: (await f.api("/jobs/prepare", f.input)).key })
    const result = await f.done(job.id)
    assert.equal(result.status, "failed")
    assert.doesNotMatch(
      result.error,
      /example\.com|download-only|upload-only|demo-media-only|upstream-private-text/i,
    )
    delete f.relay[key]
  }
  assert.ok(!f.relay.calls.some((c) => c.path === "/redirected"))
  assert.equal(f.mock.calls.length, 0)
})
test("only a validated form path on the selected origin can receive the key", async (t) => {
  const f = await fixture(t)
  const cfg = await f.current()
  for (const patch of [
    { path: "//other.example/" },
    { path: "https://other.example/" },
    { path: "/media/../test" },
    { path: "/form?key=123" },
    { path: "/test\\file" },
    { path: "/v1/" + mediaKey },
    { path: "/v1/" + otherKey, auth: "none" },
    { field: "" },
    { urlPath: "data[0]" },
    { auth: "raw" },
    { format: "unknown" },
    { strategy: "other" },
  ]) {
    const body = {
      ...form,
      version: cfg.version,
      modelsVersion: cfg.modelsVersion,
      groupId: "second",
      source: "relay",
      strategy: "auto",
      ...patch,
    }
    assert.equal((await f.call(storage + "/channel", body, "PUT")).status, 400)
    assert.equal((await f.call(storage + "/channel-test", body)).status, 400)
  }
  assert.equal(f.relay.calls.length, 0)
})

test("video references use three temporary links and resume without uploading or resubmitting", async (t) => {
  const f = await fixture(t)
  await f.choose()
  const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
  const media = async (data, type) => (await f.api("/assets", data, "POST", { "Content-Type": type })).asset
  const audio = await media(silentAudio(), "audio/wav")
  const video = await media(clip, "video/mp4")
  const plan = await f.api("/jobs/prepare", {
    ...f.input,
    kind: "video",
    duration: 5,
    prompt: "模拟状态读取中断",
    assetIds: [f.asset.id, video.id, audio.id],
  })
  assert.equal(plan.referenceUpload.assetIds.length, 3)
  const job = await f.api("/jobs/submit", { key: plan.key })
  const interrupted = await f.done(job.id)
  assert.equal(interrupted.resumable, true)
  const payload = f.mock.calls.find((c) => c.url === "/v1/videos").data
  for (const [i, name] of ["images", "videos", "audios"].entries())
    assert.equal(payload[name][0], f.relay.origin + "/external/med_" + (i + 1) + "?ticket=download-only")
  assert.deepEqual(
    [...f.relay.objects.values()].map((x) => x.input.content_type),
    ["image/png", "video/mp4", "audio/wav"],
  )
  const count = f.relay.calls.length
  await f.restart()
  const config = await f.current()
  assert.equal(config.source, "relay")
  assert.ok(config.uploadGroups.every((g) => !g.hasKey))
  await f.api("/jobs/" + job.id + "/resume", {})
  assert.equal((await f.done(job.id)).status, "success")
  assert.equal(f.relay.calls.length, count)
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos").length, 1)
})

test("a model echo of a relay URL is redacted before the result or a backup is written", async (t) => {
  const f = await fixture(t)
  await f.choose()
  const routeKey = (await f.api("/models")).scenes["agent.vision"].options[1].routeKey
  const result = await f.generate({ ...f.input, kind: "agent", routeKey })
  assert.match(result.result.text, /\[临时参考素材\]/)
  const backup = await f.api("/backup", {})
  for (const directory of [f.directory, backup.folder]) {
    const bytes = readFileSync(join(directory, "studio.sqlite"))
    assert.ok(!bytes.includes("download-only") && !bytes.includes(mediaKey) && !bytes.includes(otherKey))
  }
})
test("in-flight model and relay changes stop an old transfer before confirmation and generation", async (t) => {
  const f = await fixture(t)
  for (const update of ["models", "relay", "cancel"]) {
    await f.choose()
    const transfer = Promise.withResolvers()
    const release = Promise.withResolvers()
    f.relay.pause = async () => {
      transfer.resolve()
      await release.promise
    }
    const plan = await f.api("/jobs/prepare", f.input)
    const job = await f.api("/jobs/submit", { key: plan.key })
    await transfer.promise
    try {
      if (update === "models")
        await f.api(models, { version: (await f.api(models)).version, channels: f.channels }, "PUT")
      if (update === "relay") await f.choose({ source: "follow" })
      if (update === "cancel") await f.api("/jobs/" + job.id + "/stop", {})
    } finally {
      release.resolve()
    }
    const final = await f.done(job.id)
    assert.notEqual(final.status, "success")
    assert.equal(f.mock.calls.length, 0)
    assert.ok(!f.relay.calls.some((c) => c.path.endsWith("/complete")))
  }
})
test("an upload-only channel cannot keep using a former host or its key after server restart", async (t) => {
  const f = await fixture(t)
  f.channels[1].baseUrl = "https://relay.example.com"
  f.channels[1].groups[1].models = []
  await f.api(models, { version: f.saved.version, channels: f.channels }, "PUT")
  const before = await f.choose()
  assert.equal(before.relay.baseUrl, "https://relay.example.com/v1")
  await f.restart()
  const after = await f.current()
  assert.equal(after.source, "relay")
  assert.equal(after.relay.groupId, "second")
  assert.ok(!after.uploadGroups.find((g) => g.groupId === "second").hasKey)
  assert.equal(
    (
      await f.call(storage + "/link", {
        version: after.version,
        modelsVersion: after.modelsVersion,
        assetId: f.asset.id,
      })
    ).status,
    409,
  )
  assert.equal((await f.call("/jobs/prepare", f.input)).status, 409)
  assert.equal(f.mock.calls.length + f.relay.calls.length, 0)
})
test("gateway limits and alternate completion status are handled without a second file transfer", async () => {
  const target = { baseUrl: "https://gateway.example.com/v1", apiKey: mediaKey, format: "ahabird" }
  for (const [mimeType, size] of [
    ["image/png", 20],
    ["audio/mpeg", 64],
    ["video/mp4", 256],
  ]) {
    checkRelayFile(target, { mimeType, size: size * 1024 * 1024 })
    assert.throws(() => checkRelayFile(target, { mimeType, size: size * 1024 * 1024 + 1 }), /MiB/)
  }
  assert.throws(() => checkRelayFile(target, { mimeType: "video/webm", size: 1024 }), /MP4/)
  const calls = []
  const url = "https://objects.example.com/photo.png?v=1&sig=preserved%2Bsignature"
  let pending = true
  const result = await uploadRelay(
    async (raw, init) => {
      calls.push(raw)
      if (raw.endsWith("/media/uploads"))
        return Response.json({
          media_id: "abc",
          upload: { url: "https://objects.example.com/ticket", method: "PUT" },
        })
      if (raw.endsWith("/ticket")) {
        assert.equal(init.headers.has("authorization"), false)
        assert.equal(init.redirect, "manual")
        return new Response(null, { status: 204 })
      }
      if (pending) {
        pending = false
        return new Response(null, { status: 425, headers: { "Retry-After": "0.001" } })
      }
      return Response.json({ url })
    },
    target,
    new Blob([image], { type: "image/png" }),
    AbortSignal.timeout(3000),
  )
  assert.equal(result.url, url)
  assert.equal(calls.filter((u) => u.endsWith("/ticket")).length, 1)
  assert.equal(calls.filter((u) => u.endsWith("/complete")).length, 2)
})

test("a confirmed channel handoff merges models and keys without replacing groups, model purposes, or the saved upload destination", async (t) => {
  const f = await fixture(t)
  const channel = await f.choose()
  const start = {
    baseUrl: f.relay.origin + "/",
    apiKey: mediaKey,
    channelName: "其他站点名称",
    groupName: "新名称",
    models: [
      { name: "demo", kinds: ["audio"] },
      { name: "new-image", kinds: ["image"] },
    ],
  }
  const connect = async (patch) =>
    f.api("/settings/connect", { ...start, version: (await f.api(models)).version, ...patch })
  const initial = await connect()
  assert.equal(initial.added, 1)
  const repeated = await connect()
  assert.equal(repeated.added, 0)
  assert.equal(repeated.version, initial.version)
  const saved = await f.api(models)
  assert.equal(saved.channels.length, 2)
  assert.equal(saved.channels[1].name, "素材中转")
  assert.equal(saved.channels[1].groups.length, 2)
  assert.deepEqual(saved.channels[1].groups[1].models[0].kinds, ["image", "text"])
  const received = await connect({ apiKey: "incoming-second-key", groupName: "专用", models: [] })
  assert.equal(received.groupName, "专用 2")
  const next = await f.api(models)
  assert.equal(next.channels[1].groups.length, 3)
  assert.ok(next.channels.flatMap((c) => c.groups).every((g) => g.hasKey))
  assert.equal((await f.current()).relay.groupId, channel.relay.groupId)
  const stale = await f.call("/settings/connect", { ...start, version: saved.version })
  assert.equal(stale.status, 409)
  assert.equal(f.relay.calls.length, 0)
  const db = readFileSync(join(f.directory, "studio.sqlite"))
  for (const key of ["incoming-second-key", mediaKey])
    assert.ok(!JSON.stringify(next).includes(key) && !db.includes(key))
  await f.generate(f.input)
  assert.equal(f.relay.calls[0].headers.authorization, "Bearer " + mediaKey)
})

test("a first-time launch reuses the default channel, and reconnecting after restart does not duplicate the group", async (t) => {
  const f = await boot(t)
  const bind = async () =>
    f.api("/settings/connect", {
      version: (await f.api(models)).version,
      baseUrl: "https://api.ahabird.com",
      apiKey: mediaKey,
      channelName: "AhaBird",
      groupName: "默认视频",
      models: [],
    })
  await bind()
  await f.restart()
  await bind()
  const settings = await f.api(models)
  assert.equal(settings.channels.length, 1)
  assert.equal(settings.channels[0].groups.length, 1)
  assert.equal(settings.channels[0].groups[0].name, "默认视频")
  assert.ok(settings.channels[0].groups[0].hasKey)
  const upload = await f.api(storage)
  assert.equal(upload.source, "follow")
  assert.equal(upload.uploadGroups[0].baseUrl, "https://api.ahabird.com/v1")
})
