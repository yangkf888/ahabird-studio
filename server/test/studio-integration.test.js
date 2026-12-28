import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { unzipSync } from "fflate"
import { boot, image } from "./helpers/studio-fixture.js"
import { currentAgentSkillSpecs, currentBuiltinAgentSkillIds } from "../src/modules/agents/agent-skill-spec.js"
import { methodFor } from "../src/local/plans.js"

test("all public Skill instructions and resources can be compiled for local use", () => {
  assert.equal(currentBuiltinAgentSkillIds.size, 491)
  for (const spec of currentAgentSkillSpecs) {
    const method = methodFor(spec)
    assert.ok(method.startsWith(spec.instruction) && method.trim(), spec.id)
    for (const f of spec.skillPackage.files)
      if (f.path !== "SKILL.md" && f.encoding === "utf8") assert.ok(method.includes(f.content), f.path)
  }
})

test("loopback host checks origin and explicit client header, settings never persist the key", async (t) => {
  const f = await boot(t)
  const local = await f.call("/info")
  assert.equal(local.status, 200)
  assert.match(local.headers.get("x-robots-tag") || "", /noindex/u)
  assert.equal(local.headers.get("cache-control"), "no-store")
  assert.equal((await fetch(f.origin + "/api/info")).status, 403)
  assert.equal((await f.call("/projects", {}, "POST", { origin: "https://untrusted.invalid" })).status, 403)
  assert.equal(
    (await f.call("/settings", { ...f.mock.settings, baseUrl: "http://untrusted.invalid" }, "PUT")).status,
    400,
  )
  assert.equal(
    (await f.call("/settings", { ...f.mock.settings, baseUrl: f.mock.origin + "/v1?key=x" }, "PUT")).status,
    400,
  )
  const marker = "test-" + randomUUID()
  const settings = await f.setup({ apiKey: marker })
  assert.equal(settings.hasKey, true)
  assert.ok(!JSON.stringify(settings).includes(marker))
  assert.equal((await f.api("/settings/discover", { baseUrl: f.mock.settings.baseUrl })).length, 4)
  assert.equal(f.mock.calls[0].auth, true)
  assert.equal((await f.setup({ baseUrl: f.mock.origin + "/other" })).hasKey, false)
  await f.setup({ apiKey: marker })
  await f.restart()
  assert.equal((await f.api("/settings")).hasKey, false)
  assert.ok(!readFileSync(join(f.directory, "studio.sqlite")).includes(marker))
})

test("uploads support local ranges and zip, active project references block removal even after restart", async (t) => {
  const f = await boot(t)
  assert.equal(
    (await f.call("/assets", Buffer.from("not media"), "POST", { "Content-Type": "image/png" })).status,
    415,
  )
  const asset = await f.upload()
  const partial = await f.call("/media/" + asset.id, undefined, "GET", { Range: "bytes=1-8" })
  assert.equal(partial.status, 206)
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), image.subarray(1, 9))
  assert.equal((await f.call("/media/" + asset.id, undefined, "GET", { Range: "bytes=3000000-" })).status, 416)
  const p = await f.create("canvas")
  const node = {
    id: "reference",
    type: "image",
    position: { x: 0, y: 0 },
    data: { kind: "image", assetId: asset.id, mediaType: "image", title: "参考图" },
  }
  await f.api(
    "/projects/" + p.id,
    {
      idempotencyKey: "update",
      operations: { version: 1, commands: [{ type: "createNode", node }] },
      expectedStateVersion: 0,
    },
    "PATCH",
  )
  const link = await f.api("/projects/" + p.id + "/bundle", { nodeIds: [node.id], expectedStateVersion: 1 })
  assert.deepEqual(
    Object.values(unzipSync(new Uint8Array(await (await fetch(f.origin + link.url)).arrayBuffer())))[0],
    new Uint8Array(image),
  )
  await f.restart()
  assert.equal((await f.call("/assets/" + asset.id, {}, "DELETE")).status, 409)
  assert.equal((await f.api("/projects/" + p.id)).item.snapshot.nodes[0].data.assetId, asset.id)
  await f.api("/projects/" + p.id, { idempotencyKey: "remove", expectedStateVersion: 1 }, "DELETE")
  const subject = await f.api("/subjects", { assetId: asset.id, key: "test", category: "character", name: "纸鸟" })
  assert.equal((await f.call("/assets/remove", { assetIds: [asset.id] })).status, 409)
  assert.equal((await f.api("/subjects/search", { category: "character" })).items.length, 1)
  await f.api("/subjects/" + subject.id, { stateVersion: 0 }, "DELETE")
  await f.api("/assets/" + asset.id, {}, "DELETE")
  assert.equal((await f.call("/media/" + asset.id)).status, 404)
})

test("confirm exact parameters once, duplicate requests share the task after restart and do not charge twice", async (t) => {
  const f = await boot(t)
  const p = await f.create("commerce")
  const input = { kind: "agent", documentId: p.id, prompt: "保温杯开箱文案", skillId: "ads_unboxing" }
  assert.equal((await f.call("/jobs/prepare", input)).status, 409)
  await f.setup()
  assert.equal((await f.call("/jobs/prepare", { ...input, kind: "video" })).status, 400)
  const stale = await f.api("/jobs/prepare", input)
  await f.setup({ text: ["different"] })
  assert.equal((await f.call("/jobs/submit", { key: stale.key })).status, 409)
  const { key } = await f.api("/jobs/prepare", input)
  assert.equal(f.mock.calls.length, 0)
  const [first, second] = await Promise.all([f.api("/jobs/submit", { key }), f.api("/jobs/submit", { key })])
  assert.equal(first.id, second.id)
  const done = await f.done(first.id)
  assert.ok(done.result.revisionId)
  assert.equal(f.mock.calls.length, 1)
  const work = await f.api("/work/" + p.id)
  assert.equal(work.messages.length, 2)
  assert.equal(work.messages[0].skillId, input.skillId)
  assert.match(work.messages[1].body, /本地模拟回复/)
  await f.api("/work/" + p.id + "/canvas", {
    revisionId: done.result.revisionId,
    kind: "text",
    idempotencyKey: randomUUID(),
  })
  await f.restart()
  assert.equal((await f.api("/jobs/submit", { key })).id, first.id)
  assert.equal(f.mock.calls.length, 1)
  assert.equal((await f.api("/projects/" + p.id)).item.snapshot.nodes[0].data.outputText, work.messages[1].body)
})

test("image editing, speech, video polling, authenticated media tickets and unauthenticated transfer", async (t) => {
  const f = await boot(t)
  await f.setup({ apiKey: randomUUID() })
  const p = await f.create()
  const ref = await f.upload()
  const shared = { documentId: p.id, prompt: "测试任务" }
  const first = await f.generate({ ...shared, kind: "image", assetIds: [ref.id] })
  assert.equal((await f.call("/media/" + first.result.assetId)).headers.get("content-type"), "image/png")
  assert.equal(f.mock.calls.find((c) => c.url === "/signed").auth, false)
  assert.equal(f.mock.calls.find((c) => c.url === "/v1/images/edits").auth, true)
  const video = await f.generate({ ...shared, kind: "video", duration: 6, ratio: "9:16", assetIds: [ref.id] })
  const payload = f.mock.calls.find((c) => c.url === "/v1/videos").data
  assert.deepEqual(
    { seconds: payload.seconds, ratio: payload.ratio, images: payload.images },
    { seconds: 6, ratio: "9:16", images: [f.mock.origin + "/file.png"] },
  )
  assert.equal((await f.call("/media/" + video.result.assetId)).headers.get("content-type"), "video/mp4")
  const audio = await f.generate({ ...shared, kind: "audio" })
  assert.equal((await f.call("/media/" + audio.result.assetId)).headers.get("content-type"), "audio/wav")
  assert.equal((await f.api("/tasks/read", { ids: [audio.id, first.id, video.id] })).tasks.length, 3)
  assert.equal((await f.api("/assets?source=generated")).items.length, 3)
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos").length, 1)
})

test("canvas admission rechecks frozen saved text; cancelling stops local work", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create()
  const node = {
    id: "txt",
    type: "text",
    position: { x: 0, y: 0 },
    data: { kind: "text", title: "第一稿", prompt: "等待停止" },
  }
  const input = { documentId: p.id, kind: "text", nodeId: "txt" }
  await f.api(
    "/projects/" + p.id,
    {
      idempotencyKey: "edit-0",
      operations: { version: 1, commands: [{ type: "createNode", node }] },
      expectedStateVersion: 0,
    },
    "PATCH",
  )
  const before = await f.api("/jobs/prepare", input)
  node.data.prompt = "等待停止（第二稿）"
  await f.api(
    "/projects/" + p.id,
    {
      idempotencyKey: "edit-1",
      operations: { version: 1, commands: [{ type: "updateNode", node }] },
      expectedStateVersion: 1,
    },
    "PATCH",
  )
  assert.equal((await f.call("/jobs/submit", { key: before.key })).status, 409)
  const { key } = await f.api("/jobs/prepare", input)
  const job = await f.api("/jobs/submit", { key })
  const stopped = await f.api("/jobs/" + job.id + "/stop", {})
  assert.equal(stopped.status, "cancelled")
  assert.equal((await f.api("/generations?documentId=" + p.id))[0].status, "failed")
})

test("the README sample adapts a chapter into three connected shots without a model or upload", async (t) => {
  const f = await boot(t)
  const sample = (file) =>
    readFileSync(new URL("../../docs/examples/tingchao/" + file, import.meta.url), "utf8")
  const save = async (base, stage, file) => {
    const { id } = await f.api(base + "/save", { stage, chapter: 1, body: sample(file) })
    await f.api(base + "/adopt", { id })
    return id
  }

  const novel = await f.create("novel")
  const book = "/work/" + novel.id
  const chapter = await save(book, "draft", "01-chapter.md")
  const { item } = await f.api(book + "/adapt", { key: randomUUID(), revisions: [chapter] })
  const episode = "/work/" + item.id
  const original = (await f.api(episode)).revisions.find((r) => r.stage === "source")
  await f.api(episode + "/adopt", { id: original.id })
  await save(episode, "script", "02-script.md")
  await save(episode, "subjects", "03-subjects.md")
  const shots = await save(episode, "shots", "04-shots.md")
  await f.api(episode + "/deploy", { id: shots, duration: 5, ratio: "9:16", idempotencyKey: randomUUID() })

  const { nodes, edges, groups } = (await f.api("/projects/" + item.id)).item.snapshot
  assert.equal(groups.length, 1)
  assert.equal(nodes.length, 10)
  assert.equal(nodes.filter((n) => n.type === "image").length, 4)
  assert.equal(edges.length, 3)
  const videos = nodes.filter((n) => n.type === "video")
  assert.equal(videos.length, 3)
  const sections = sample("04-shots.md").trim().split(/\n(?=## 镜头 )/u).map((part) => part.trim())
  assert.equal(sections.length, videos.length)
  for (const [index, video] of videos.entries()) {
    assert.equal(video.data.duration, "5")
    assert.equal(video.data.aspectRatio, "9:16")
    const edge = edges.find((e) => e.target === video.id)
    const script = nodes.find((n) => n.id === edge?.source)
    assert.equal(script?.type, "text")
    assert.equal(script.data.outputText, sections[index])
    assert.equal(video.data.prompt, sections[index])
  }
  assert.equal((await f.api("/jobs/history")).items.length, 0)
  assert.equal(f.mock.calls.length, 0)
})

test("novel stages and comic adaptation retain versions, block stale adoption and deliver canvas nodes", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create("novel", { draft: { message: "雨天，女孩遇见了一只纸鸟。", assetIds: [] } })
  const base = "/work/" + p.id
  const initial = await f.api(base)
  assert.equal(initial.draft.message, "雨天，女孩遇见了一只纸鸟。")
  const brief = await f.api(base + "/save", { stage: "brief", body: initial.draft.message })
  await f.api(base + "/adopt", { id: brief.id })
  const projectIds = []
  for (const stage of ["bible", "macro", "outline", "plan", "draft", "review", "revision", "memory"]) {
    const result = await f.generate({
      documentId: p.id,
      kind: "stage",
      stage,
      chapter: ["bible", "macro"].includes(stage) ? 0 : 1,
    })
    await f.api(base + "/adopt", { id: result.result.revisionId })
    projectIds.push(result.result.revisionId)
  }
  const article = await f.api(base + "/" + projectIds[6])
  const other = await f.api(base + "/save", { stage: "brief", body: "另一条故事线", parentId: brief.id })
  assert.equal((await f.call(base + "/adopt", { id: other.id })).status, 409)
  await f.api(base + "/adopt", { id: other.id, expected: brief.id })
  assert.equal((await f.api(base)).revisions.filter((r) => r.adopted).length, 1)
  assert.equal((await f.call(base + "/adopt", { id: article.id })).status, 409)
  const c = await f.create("comic")
  const dest = "/work/" + c.id
  const source = await f.api(dest + "/save", { stage: "source", chapter: 1, body: article.body })
  await f.api(dest + "/adopt", { id: source.id })
  let shots
  for (const stage of ["script", "subjects", "shots"]) {
    const job = await f.generate({ documentId: c.id, kind: "stage", stage, chapter: 1, duration: 7, ratio: "9:16" })
    shots = job.result.revisionId
    await f.api(dest + "/adopt", { id: shots })
  }
  const result = await f.api(dest + "/deploy", {
    id: shots,
    duration: 7,
    ratio: "9:16",
    idempotencyKey: randomUUID(),
  })
  assert.equal(result.nodeCount, 6)
  const { item } = await f.api("/projects/" + c.id)
  assert.equal(item.snapshot.groups.length, 1)
  assert.deepEqual(
    item.snapshot.nodes.filter((n) => n.type === "video").map((n) => n.data.duration),
    ["7", "7"],
  )
})

test("local media transformation decodes actual audio and video without contacting providers", async (t) => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" })
  } catch {
    t.skip("ffmpeg not installed")
    return
  }
  const f = await boot(t)
  const path = join(f.directory, "short.mp4")
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:s=160x90:r=12",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=cl=mono:r=44100",
    "-t",
    "1",
    "-c:v",
    "mpeg4",
    "-c:a",
    "aac",
    path,
  ])
  const { asset } = await f.api("/assets", readFileSync(path), "POST", { "content-type": "video/mp4" })
  const p = await f.create()
  const node = {
    id: "video",
    type: "video",
    position: { x: 0, y: 0 },
    data: { kind: "video", assetId: asset.id, title: "片段", mediaType: "video" },
  }
  await f.api(
    "/projects/" + p.id,
    {
      idempotencyKey: "video",
      operations: { version: 1, commands: [{ type: "createNode", node }] },
      expectedStateVersion: 0,
    },
    "PATCH",
  )
  const posters = await Promise.all([f.call("/posters/" + asset.id), f.call("/posters/" + asset.id)])
  assert.equal(posters[0].headers.get("content-type"), "image/jpeg")
  const poster = Buffer.from(await posters[0].arrayBuffer())
  assert.equal(poster[0], 255)
  assert.equal(poster[1], 216)
  assert.deepEqual(poster, Buffer.from(await posters[1].arrayBuffer()))
  const pathTransform = "/projects/" + p.id + "/transform"
  const frames = await f.api(pathTransform, { sourceNodeId: "video", operation: "extract_frames" })
  assert.equal(frames.frames.length, 2)
  const { audio } = await f.api(pathTransform, { sourceNodeId: "video", operation: "separate_audio" })
  assert.equal((await f.call("/media/" + audio.assetId)).headers.get("content-type"), "audio/mp4")
  assert.equal(f.mock.calls.length, 0)
})
