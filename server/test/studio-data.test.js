import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { readFileSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { restoreWorkspace } from "../src/local/backup.js"
import { boot } from "./helpers/studio-fixture.js"
import { openStudioProjects } from "../src/local/projects.js"
import { extendStudio } from "../src/local/studio.js"

test("adaptation links frozen prose, appends another episode and never rewrites a previous episode", async (t) => {
  const f = await boot(t)
  const novel = await f.create("novel")
  const base = "/work/" + novel.id
  async function write(chapter, body, parentId) {
    const r = await f.api(base + "/save", { stage: "draft", chapter, body, parentId })
    await f.api(base + "/adopt", { id: r.id, expected: parentId })
    return r.id
  }
  const first = await write(1, "纸鸟")
  const second = await write(2, "云朵")
  const original = { key: randomUUID(), revisions: [first] }
  const { item, episode } = await f.api(base + "/adapt", original)
  assert.equal(episode, 1)
  assert.equal((await f.api(base + "/adapt", original)).item.id, item.id)
  assert.equal((await f.api(base)).adaptations.length, 1)
  assert.equal((await f.call(base + "/adapt", { key: randomUUID(), revisions: [second, first] })).status, 400)
  const next = { key: randomUUID(), revisions: [second], targetId: item.id, expectedEpisodes: 1 }
  const two = await f.api(base + "/adapt", next)
  assert.equal(two.episode, 2)
  assert.equal(two.item.id, item.id)
  assert.equal((await f.call(base + "/adapt", { ...next, key: randomUUID() })).status, 409)
  const comic = "/work/" + item.id
  assert.ok((await f.api(comic)).sources.every((s) => !s.updated && !s.removed))
  await write(1, "雨水", first)
  assert.equal((await f.call(base + "/adapt", { ...original, key: randomUUID() })).status, 409)
  const current = await f.api(comic)
  assert.deepEqual(
    current.sources.map((s) => s.updated),
    [true, false],
  )
  assert.equal(current.revisions.length, 2)
  const frozen = await f.api(comic + "/" + current.revisions.find((r) => r.chapter === 1).id)
  assert.match(frozen.body, /纸鸟/)
  assert.doesNotMatch(frozen.body, /雨水/)
  await f.api("/projects/" + novel.id, { expectedStateVersion: 0, idempotencyKey: "remove" }, "DELETE")
  assert.ok((await f.api(comic)).sources.every((r) => r.removed))
  assert.equal(f.mock.calls.length, 0)
})

test("only director nodes accept a saved scene, with version checks and recoverable backups", async (t) => {
  const f = await boot(t)
  const { id } = await f.create()
  const asset = await f.upload()
  const node = {
    id: "director-1",
    type: "director",
    position: { x: 10, y: 10 },
    data: { kind: "director", title: "导演台" },
  }
  const body = {
    nodeId: node.id,
    version: 0,
    project: {
      version: 1,
      scene: { backgroundColor: "#000000" },
      assets: [],
      objects: [{ id: 1 }],
      cameras: [{ id: 2 }],
    },
  }
  assert.equal((await f.call("/director/" + id, body, "PUT")).status, 400)
  await f.api(
    "/projects/" + id,
    {
      idempotencyKey: "setup",
      expectedStateVersion: 0,
      operations: { version: 1, commands: [{ type: "createNode", node }] },
    },
    "PATCH",
  )
  assert.equal((await f.api("/director/" + id, body, "PUT")).version, 1)
  assert.equal((await f.api("/director/" + id, body, "PUT")).version, 1)
  const altered = { ...body, project: { ...body.project, cameras: [{ id: 3 }] } }
  assert.equal((await f.call("/director/" + id, altered, "PUT")).status, 409)
  assert.deepEqual((await f.api("/director/" + id + "?node=director-1")).project, body.project)
  await f.setup({ apiKey: "memory-only-secret" })
  const backup = await f.api("/backup", {})
  assert.equal(backup.projects, 1)
  assert.equal(backup.assets, 1)
  const copy = join(f.directory, "restored space")
  await restoreWorkspace(backup.folder, copy)
  const restored = openStudioProjects(copy, { extend: extendStudio })
  const original = await f.api("/projects/" + id)
  try {
    assert.deepEqual(original.item, (await restored.get({ documentId: id })).item)
    assert.equal(restored.library.file(asset.id).size, asset.size)
    const state = await restored.route({ id, area: "director", read: true, query: { node: "director-1" } })
    assert.deepEqual(state.project, body.project)
  } finally {
    restored.dispose()
    restored.close()
  }
  assert.ok(!readFileSync(join(copy, "studio.sqlite")).includes("memory-only-secret"))
  await assert.rejects(restoreWorkspace(backup.folder, copy), /已存在/)
  const rows = new DatabaseSync(join(copy, "studio.sqlite"), { readOnly: true })
  assert.equal(rows.prepare("PRAGMA quick_check").get().quick_check, "ok")
  rows.close()
  const manifest = JSON.parse(readFileSync(join(backup.folder, "manifest.json"), "utf8"))
  writeFileSync(join(backup.folder, "media", manifest.media[0].name), "changed")
  await assert.rejects(restoreWorkspace(backup.folder, join(f.directory, "second")), /素材校验失败/)
})

test("pending image slots receive results, but changed prompts and old takes remain intact", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create("commerce")
  const agent = await f.generate({ kind: "agent", documentId: p.id, prompt: "测试套图：一张主图一张详情图" })
  await f.api("/work/" + p.id + "/proposals", { jobId: agent.id, idempotencyKey: randomUUID() })
  const original = (await f.api("/projects/" + p.id)).item
  const changed = original.snapshot.nodes[0]
  changed.data.prompt = "我的第二稿"
  const plan = await f.api("/jobs/prepare", { kind: "proposal", documentId: p.id, jobId: agent.id, index: 0 })
  await f.api(
    "/projects/" + p.id,
    { idempotencyKey: randomUUID(), expectedStateVersion: original.stateVersion, snapshot: original.snapshot },
    "PATCH",
  )
  const first = await f.api("/jobs/submit", { key: plan.key })
  await f.done(first.id)
  const result = (await f.api("/projects/" + p.id)).item
  assert.equal(result.snapshot.nodes.length, 3)
  assert.equal(result.snapshot.nodes[0].data.prompt, "我的第二稿")
  assert.ok(!result.snapshot.nodes[0].data.assetId)
  assert.ok(result.snapshot.nodes[2].data.assetId)
  await f.generate({ kind: "proposal", documentId: p.id, jobId: agent.id, index: 0 })
  const final = (await f.api("/projects/" + p.id)).item
  assert.equal(final.snapshot.nodes.length, 4)
  assert.equal(final.snapshot.nodes[2].data.assetId, result.snapshot.nodes[2].data.assetId)
})

test("video recovery queries the original provider task after restart, even after double-clicking resume", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create()
  const { key } = await f.api("/jobs/prepare", {
    documentId: id,
    kind: "video",
    duration: 5,
    prompt: "模拟状态读取中断",
  })
  const job = await f.api("/jobs/submit", { key })
  const blocked = await f.done(job.id)
  assert.equal(blocked.status, "failed")
  assert.ok(blocked.resumable)
  await f.restart()
  const before = await f.api("/jobs/" + job.id)
  assert.equal(before.status, "failed")
  assert.equal(before.resumable, true)
  await f.api("/jobs/" + job.id + "/resume", {})
  assert.equal((await f.call("/jobs/" + job.id + "/resume", {})).status, 409)
  assert.equal((await f.done(job.id)).status, "success")
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos").length, 1)
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos/clip-1").length, 2)
})

test("private ideas and task search survive restarts without sending any more requests", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create()
  const item = await f.generate({ documentId: id, kind: "image", prompt: "雨夜车站" })
  const another = await f.generate({ documentId: id, kind: "image", prompt: "海上日落" })
  const first = await f.api("/jobs/history?page=1&limit=1")
  const second = await f.api("/jobs/history?page=2&limit=1")
  assert.equal(first.items[0].id, another.id)
  assert.equal(first.hasMore, true)
  assert.equal(second.items[0].id, item.id)
  assert.equal(second.hasMore, false)
  const find = await f.api("/jobs/history?kind=image&status=success&q=" + encodeURIComponent("雨夜"))
  assert.equal(find.items.length, 1)
  const notes = await f.api("/inspiration", {
    title: "夜景",
    body: item.prompt,
    mode: "image",
    assetId: item.result.assetId,
  })
  await f.restart()
  assert.equal((await f.api("/inspiration")).find((r) => r.id === notes.id).body, "雨夜车站")
  assert.equal((await f.call("/assets/" + item.result.assetId, {}, "DELETE")).status, 409)
  await f.api("/inspiration/" + notes.id, {}, "DELETE")
  assert.equal((await f.api("/inspiration")).filter((r) => r.id === notes.id).length, 0)
  assert.equal(f.mock.calls.length, 2)
})

test("a batch with a referenced file does not silently remove the other inputs", async (t) => {
  const f = await boot(t)
  const loose = await f.upload(),
    pinned = await f.upload()
  await f.api("/subjects", { assetId: pinned.id, name: "轻舟", category: "prop", key: "pinned" })
  const result = await f.call("/assets/remove", { assetIds: [loose.id, pinned.id] })
  assert.equal(result.status, 409)
  assert.equal((await f.api("/assets")).items.length, 2)
})

test("user-configured compatible mode submits multipart images and frames and does not assume gateway hosting", async (t) => {
  const f = await boot(t)
  await f.setup({ protocol: "openai" })
  const { id } = await f.create()
  const ref = await f.upload()
  const source = { documentId: id, prompt: "航拍", assetIds: [ref.id] }
  await f.generate({ ...source, kind: "image" })
  await f.generate({ ...source, kind: "video", duration: 4, ratio: "16:9" })
  assert.ok(!f.mock.calls.some((c) => c.url.includes("/media/uploads")))
  assert.ok(f.mock.calls.some((c) => c.url === "/v1/images/edits" && !c.data))
  assert.ok(f.mock.calls.some((c) => c.url === "/v1/videos" && !c.data))
})

test("inspiration saves the actual input files and settings separately from the result cover", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create("commerce")
  const asset = await f.upload()
  const video = await f.generate({
    kind: "video",
    documentId: p.id,
    prompt: "街景",
    ratio: "1:1",
    resolution: "1080p",
    duration: 7,
    assetIds: [asset.id],
  })
  const created = await f.api("/inspiration", {
    jobId: video.id,
    title: "第一稿",
    body: video.prompt,
    mode: "video",
    assetId: video.result.assetId,
  })
  const idea = (await f.api("/inspiration")).find((row) => row.id === created.id)
  assert.equal(idea.assetId, video.result.assetId)
  assert.equal(idea.assets[0].id, asset.id)
  assert.deepEqual(idea.output, { ratio: "1:1", resolution: "1080p", duration: 7 })
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos").length, 1)
})

test("a separate image connection never receives the general service key or leaks its own key to settings", async (t) => {
  const f = await boot(t)
  const { mockService } = await import("./helpers/studio-provider.js")
  const other = await mockService()
  t.after(() => other.service.close())
  const { id } = await f.create()
  const config = {
    apiKey: "only-general",
    overrides: { image: { baseUrl: other.origin + "/v1", protocol: "openai" } },
  }
  await f.setup(config)
  const imagePlan = await f.api("/jobs/prepare", { documentId: id, kind: "image", prompt: "调色板" })
  assert.equal(imagePlan.address, other.origin + "/v1")
  const item = await f.api("/jobs/submit", { key: imagePlan.key })
  await f.done(item.id)
  assert.equal(other.calls.at(-1).auth, false)
  await f.generate({ documentId: id, kind: "agent", prompt: "写一句话" })
  assert.equal(f.mock.calls.at(-1).auth, true)
  config.overrides.image.apiKey = "only-image"
  const saved = await f.setup(config)
  assert.equal(saved.overrides.image.hasKey, true)
  assert.equal(JSON.stringify(saved).includes("only-image"), false)
  await f.api("/settings/discover", { lane: "image", baseUrl: other.origin + "/v1" })
  assert.equal(other.calls.at(-1).auth, true)
  await f.api("/settings/discover", { lane: "text", baseUrl: other.origin + "/v1" })
  assert.equal(other.calls.at(-1).auth, false)
  const restored = await f.api("/settings", saved, "PUT")
  assert.ok(restored.overrides.image.hasKey && restored.hasKey)
  await f.restart()
  const clear = await f.api("/settings")
  assert.ok(!clear.hasKey && !clear.overrides.image.hasKey)
  assert.equal(readFileSync(join(f.directory, "studio.sqlite")).includes("only-image"), false)
})

test("project reload includes the complete result strip, without returning hidden instructions or keys", async (t) => {
  const f = await boot(t)
  await f.setup({ apiKey: "in-process-only" })
  const p = await f.create("commerce")
  const job = await f.generate({
    documentId: p.id,
    kind: "image",
    prompt: "展台",
    outputSettings: { imageCount: 3 },
  })
  const work = await f.api("/work/" + p.id)
  const assistant = work.messages.at(-1)
  assert.equal(assistant.output.kind, "image")
  assert.equal(assistant.output.result.assetId, job.result.assetId)
  assert.equal(assistant.output.result.additionalImages.length, 2)
  assert.equal(work.messages[0].output, undefined)
  assert.equal(JSON.stringify(work).includes("in-process-only"), false)
  assert.equal((await f.api("/projects/" + p.id)).item.snapshot.nodes.length, 3)
})
