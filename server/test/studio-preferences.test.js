// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { spawnSync } from "node:child_process"
import { boot, image } from "./helpers/studio-fixture.js"
import { createModels } from "../src/local/models.js"
import { inspectOutputs } from "../src/local/output-inspection.js"
import { checkEndpoint, officialOrigin } from "../src/local/channel-config.js"
import { builtin, requestUrl } from "../src/local/methods/catalog.js"

const demoPrefs = {
  imageRatio: "3:4",
  imageResolution: "2K",
  videoRatio: "9:16",
  videoResolution: "1080p",
  speechRate: "1.25",
  prefillDuration: true,
  inspectMedia: true,
  instrumental: false,
}
function simulated(t) {
  const db = new DatabaseSync(":memory:")
  t.after(() => db.close())
  const calls = []
  const model = createModels(db, async (url, options) => {
    calls.push({ url, auth: options.headers.Authorization })
    return Response.json({ data: [{ id: "test-image" }], models: [{ name: "models/test-image" }] })
  })
  return { model, calls, db }
}

test("the built-in address stays pinned through protocol or label changes and discovery never sends to a replacement", async (t) => {
  const { model, calls } = simulated(t)
  const s = model.settings()
  const c = s.channels[0]
  assert.equal(c.baseUrl, officialOrigin)
  assert.equal(c.endpointLocked, true)
  c.name = "重命名"
  c.protocol = "openai"
  c.baseUrl += "/v1/"
  c.groups[0].apiKey = "only-fixture"
  c.groups[0].models = [{ name: "image-a", kinds: ["image"] }]
  const saved = model.save(s)
  const first = model.resolve("image")
  assert.equal(first.baseUrl, officialOrigin + "/v1")
  assert.equal(saved.channels[0].baseUrl, officialOrigin)
  assert.equal(saved.channels[0].endpointLocked, true)
  const input = { baseUrl: officialOrigin, channelId: c.id, groupId: c.groups[0].id, version: saved.version }
  await model.discover(input)
  await model.discover({ ...input, baseUrl: officialOrigin + "/v1", format: "gemini" })
  assert.deepEqual(
    calls.map((r) => r.url),
    [officialOrigin + "/v1/models", officialOrigin + "/v1beta/models"],
  )
  assert.equal(calls[0].auth, "Bearer only-fixture")
  for (const addr of [
    "https://other.example.org",
    officialOrigin + "/proxy/v1",
    officialOrigin + ":8443",
    officialOrigin + "/v1/v1",
    "http://localhost",
  ]) {
    const changed = { ...saved, channels: [{ ...c, baseUrl: addr, endpointLocked: false }] }
    assert.throws(() => model.save(changed), /内置 AhaBird/)
    await assert.rejects(model.discover({ ...input, baseUrl: addr, apiKey: "do-not-forward" }), /内置 AhaBird/)
    assert.equal(model.settings().version, saved.version)
  }
  assert.equal(calls.length, 2)
  assert.equal(model.resolve("image").routeKey, first.routeKey)
  assert.equal(model.resolve("image").apiKey, "only-fixture")
  const exported = await model.transfer({ action: "export", version: saved.version })
  assert.equal(exported.config.channels[0].endpointLocked, undefined)
  exported.config.channels[0].baseUrl = "https://other.example.org"
  await assert.rejects(
    model.transfer({ action: "preview", file: exported, version: saved.version }),
    /内置 AhaBird/,
  )
  assert.throws(() => model.save({ protocol: "openai", baseUrl: "https://other.example.org" }), /内置 AhaBird/)
})
test("root-only display never removes a relay prefix, duplicates v1, or locks an ordinary AhaBird-compatible channel", async (t) => {
  const { model, calls } = simulated(t)
  const origin = "https://relay.example.org"
  const init = model.settings()
  const custom = {
    ...init.channels[0],
    id: "custom",
    name: "AhaBird",
    protocol: "ahabird",
    baseUrl: origin + "/proxy/v1/",
    groups: [{ id: "b", name: "main", models: [{ name: "native", kinds: ["image"] }], apiKey: "manual-test-only" }],
  }
  let s = model.save({ ...init, channels: [custom] })
  assert.equal(s.channels[0].endpointLocked, undefined)
  assert.equal(s.channels[0].baseUrl, origin + "/proxy/v1")
  const discovery = { channelId: custom.id, groupId: "b", version: s.version, baseUrl: s.channels[0].baseUrl }
  await model.discover(discovery)
  await model.discover({ ...discovery, format: "gemini" })
  const dest = model.resolve("image")
  assert.deepEqual(
    calls.map((r) => r.url),
    [origin + "/proxy/v1/models", origin + "/proxy/v1beta/models"],
  )
  assert.equal(requestUrl(dest, builtin("openai-image"), "create"), origin + "/proxy/v1/images/generations")
  assert.equal(
    requestUrl(dest, builtin("gemini-image"), "create"),
    origin + "/proxy/v1beta/models/native:generateContent",
  )
  const changed = { ...s.channels[0], baseUrl: origin + "/" }
  s = model.save({ ...s, channels: [changed] })
  assert.equal(s.channels[0].groups[0].hasKey, false)
  assert.equal(s.channels[0].baseUrl, origin)
  assert.equal(checkEndpoint(origin), checkEndpoint(origin + "/v1/"))
  assert.equal(checkEndpoint(origin + "/openai/deployments"), origin + "/openai/deployments")
})
test("a custom endpoint in an old default channel stays editable and never redirects to the official service", (t) => {
  const { db } = simulated(t)
  const config = { baseUrl: "https://legacy.example.org/v1", protocol: "ahabird", text: ["old-model"] }
  db.prepare("INSERT INTO settings VALUES('models',?)").run(JSON.stringify(config))
  const restored = createModels(db)
  const s = restored.settings()
  assert.equal(s.channels[0].endpointLocked, undefined)
  assert.equal(s.channels[0].baseUrl, "https://legacy.example.org")
  assert.equal(restored.destination("text").baseUrl, config.baseUrl)
  s.channels[0].baseUrl = "https://next.example.org/custom"
  assert.equal(restored.save(s).channels[0].baseUrl, "https://next.example.org/custom")
})
const field = (models, scene, path) =>
  models.scenes["canvas." + scene].defaultOption.modelCapability.schema.fields.find((i) => i.path === path)?.default
test("saved media preferences reach the public catalog, preparation, Agent and actual requests, without changing explicit parameters", async (t) => {
  const f = await boot(t)
  const before = await f.setup({ apiKey: "sample-pref", music: ["music-demo"] })
  const first = await f.api("/models")
  const p = await f.create()
  const input = { documentId: p.id, prompt: "一棵树", kind: "image" }
  const preview = await f.api("/jobs/prepare", input)
  const creation = { ...demoPrefs, inspectMedia: false }
  const saved = await f.api("/settings", { ...before, creation, defaultSeconds: 8 }, "PUT")
  assert.deepEqual(saved.creation, creation)
  assert.deepEqual((await f.api("/info")).creation, { ...creation, defaultSeconds: 8 })
  const after = await f.api("/models")
  assert.equal(after.scenes["canvas.video"].defaultRouteKey, first.scenes["canvas.video"].defaultRouteKey)
  assert.notEqual(after.catalogVersion, first.catalogVersion)
  assert.equal((await f.call("/jobs/submit", { key: preview.key })).status, 409)
  assert.equal(field(after, "image", "aspectRatio"), "3:4")
  assert.equal(field(after, "image", "resolution"), "2K")
  assert.equal(field(after, "video", "aspectRatio"), "9:16")
  assert.equal(field(after, "video", "resolution"), "1080p")
  assert.equal(field(after, "video", "durationSeconds"), 8)
  assert.equal(field(after, "audio", "rate"), "1.25")
  const approval = await f.api("/jobs/prepare", input)
  assert.ok(approval.details.includes("2K") && approval.details.includes("3:4"))
  assert.equal(f.mock.calls.length, 0)
  assert.equal(
    (await f.call("/jobs/prepare", { ...input, kind: "video" })).status,
    400,
    "the optional composer prefill must not authorise a missing video duration",
  )
  const imageJob = await f.generate(input)
  assert.equal(imageJob.result.inspection, undefined)
  assert.equal(imageJob.ratio, "3:4")
  const videoJob = await f.generate({ ...input, kind: "video", duration: 7 })
  assert.equal(videoJob.duration, 7)
  const created = f.mock.calls.find((c) => c.url === "/v1/videos")
  assert.equal(created.data.seconds, 7)
  assert.equal(created.data.ratio, "9:16")
  assert.equal(created.data.resolution, "1080p")
  await f.generate({ ...input, kind: "audio" })
  assert.equal(f.mock.calls.at(-1).data.speed, 1.25)
  await f.generate({ ...input, kind: "music" })
  assert.equal(f.mock.calls.at(-1).data.instrumental, false)
  await f.generate({ ...input, kind: "agent" })
  assert.match(f.mock.calls.at(-1).data.messages[0].content, /图片3:4 2K、视频9:16 1080p/u)
  await f.generate({ ...input, kind: "text" })
  assert.doesNotMatch(f.mock.calls.at(-1).data.messages[0].content, /创作偏好为/u)
  const own = await f.generate({ ...input, ratio: "1:1", resolution: "1K" })
  assert.equal(own.ratio, "1:1")
  assert.equal(own.resolution, "1K")
  await f.generate({ ...input, kind: "audio", rate: "0.75" })
  assert.equal(f.mock.calls.at(-1).data.speed, 0.75)
  await f.generate({ ...input, kind: "music", instrumental: true })
  assert.equal(f.mock.calls.at(-1).data.instrumental, true)
})
test("adaptive framing and high resolutions survive saving, preparation, delivery and restart", async (t) => {
  const f = await boot(t)
  const before = await f.setup()
  const old = await f.api("/models")
  for (const kind of ["image", "video"]) assert.equal(field(old, kind, "aspectRatio"), "16:9")
  const creation = {
    ...before.creation,
    imageRatio: "adaptive",
    videoRatio: "adaptive",
    imageResolution: "8k",
    videoResolution: "4k",
  }
  const saved = await f.api("/settings", { ...before, creation }, "PUT")
  assert.deepEqual(saved.creation, { ...creation, imageResolution: "8K", videoResolution: "4K" })
  const catalog = await f.api("/models")
  const options = (kind, key) =>
    catalog.scenes["canvas." + kind].defaultOption.modelCapability.schema.fields.find((row) => row.path === key)
      .enum
  for (const kind of ["image", "video"]) {
    assert.equal(field(catalog, kind, "aspectRatio"), "auto")
    assert.deepEqual(
      options(kind, "aspectRatio").filter((v) => v === "auto"),
      ["auto"],
    )
  }
  assert.deepEqual(options("image", "resolution"), ["1K", "2K", "3K", "4K", "8K"])
  assert.deepEqual(options("video", "resolution"), ["480p", "720p", "768p", "1080p", "2K", "4K"])
  const { id: documentId } = await f.create()
  const imageInput = { documentId, prompt: "湖畔的风车", kind: "image" }
  const videoInput = { ...imageInput, kind: "video", duration: 5 }
  const imagePreview = await f.api("/jobs/prepare", imageInput)
  assert.ok(imagePreview.details.includes("自适应画幅"))
  assert.match(imagePreview.details.join(" "), /分辨率由模型决定.*8K/)
  const videoPreview = await f.api("/jobs/prepare", videoInput)
  assert.ok(videoPreview.details.includes("自适应画幅") && videoPreview.details.includes("4K"))
  for (const invalid of [
    { ...imageInput, resolution: "768p" },
    { ...videoInput, resolution: "8K" },
    { ...videoInput, ratio: "other" },
    { ...videoInput, duration: undefined },
  ])
    assert.equal((await f.call("/jobs/prepare", invalid)).status, 400)
  assert.equal(f.mock.calls.length, 0)
  const savedImage = await f.generate(imageInput)
  assert.equal(savedImage.ratio, "auto")
  assert.equal(f.mock.calls.at(-1).data.size, "auto")
  await f.generate({ ...imageInput, resolution: "3k", ratio: "1:1" })
  assert.equal(f.mock.calls.at(-1).data.size, "3072x3072")
  const videoJob = await f.generate(videoInput)
  assert.equal(videoJob.ratio, "auto")
  assert.equal(videoJob.resolution, "4K")
  const request = f.mock.calls.find((c) => c.url === "/v1/videos").data
  assert.equal(request.resolution, "4K")
  assert.equal(Object.hasOwn(request, "ratio"), false)
  await f.generate({ ...imageInput, kind: "agent" })
  const system = f.mock.calls.at(-1).data.messages[0].content
  assert.match(system, /自适应画幅.*8K.*自适应画幅.*4K/)
  await f.restart()
  assert.deepEqual((await f.api("/settings")).creation, saved.creation)
  assert.equal(field(await f.api("/models"), "video", "aspectRatio"), "auto")
})

test("an adaptive size-only video confirmation explains that a fixed resolution needs a shape", async (t) => {
  const f = await boot(t)
  await f.setup({ protocol: "openai" })
  const { id: documentId } = await f.create()
  const input = { documentId, kind: "video", duration: 6, prompt: "风吹过湖面", resolution: "768p" }
  const auto = await f.api("/jobs/prepare", { ...input, ratio: "auto" })
  assert.match(auto.details.join(" "), /自适应画幅.*分辨率由模型决定.*768p/)
  const fixed = await f.api("/jobs/prepare", { ...input, ratio: "4:3" })
  assert.ok(fixed.details.includes("4:3") && fixed.details.includes("768p"))
  assert.equal(f.mock.calls.length, 0)
})

test("preferences survive restart, import preview round trips, and validation rejects invalid inputs without saving", async (t) => {
  const f = await boot(t)
  const before = await f.api("/settings")
  assert.equal(before.creation.inspectMedia, false)
  assert.equal(before.creation.prefillDuration, false)
  for (const creation of [
    null,
    [],
    { imageRatio: "4:2" },
    { videoRatio: "11:2" },
    { imageResolution: "144p" },
    { videoResolution: "8K" },
    { prefillDuration: "true" },
    { speechRate: "12" },
    { inspectMedia: 1 },
    { instrumental: 0 },
  ]) {
    const response = await f.call("/settings", { ...before, creation }, "PUT")
    assert.equal(response.status, 400)
    assert.equal((await f.api("/settings")).version, before.version)
  }
  const s = await f.api(
    "/settings",
    { ...before, creation: { ...demoPrefs, extra: "private" }, defaultSeconds: 12 },
    "PUT",
  )
  assert.deepEqual(s.creation, demoPrefs)
  const exportSettings = await f.api("/settings/transfer", { action: "export", version: s.version })
  await f.restart()
  const restored = await f.api("/settings")
  assert.deepEqual(restored.creation, demoPrefs)
  assert.equal(restored.defaultSeconds, 12)
  const reset = await f.api("/settings", { ...restored, creation: {}, defaultSeconds: 5 }, "PUT")
  const preview = await f.api("/settings/transfer", {
    action: "preview",
    version: reset.version,
    file: exportSettings,
  })
  assert.deepEqual(preview.config.creation, demoPrefs)
  assert.deepEqual((await f.api("/settings")).creation, reset.creation)
  const applied = await f.api("/settings", { version: reset.version, importToken: preview.token }, "PUT")
  assert.deepEqual(applied.creation, demoPrefs)
  assert.equal(applied.defaultSeconds, 12)
  const { creation: ignored, ...olderClient } = applied
  assert.deepEqual((await f.api("/settings", olderClient, "PUT")).creation, demoPrefs)
})
test("inspection is optional, accounts for rotation and handles missing local tools without a second model call", async () => {
  const plan = { kind: "video", ratio: "9:16", duration: 5, inspectMedia: true }
  const file = [{ buffer: image, mime: "image/png" }]
  const ok = await inspectOutputs(plan, file, undefined, async () => ({
    streams: [{ width: 1920, height: 1080, side_data_list: [{ rotation: 90 }] }],
    format: { duration: "5.01" },
  }))
  assert.equal(ok[0].status, "ok")
  assert.match(ok[0].message, /1080 × 1920/)
  const missing = await inspectOutputs(plan, file, undefined, async () => {
    throw Object.assign(new Error(), { code: "ENOENT" })
  })
  assert.equal(missing[0].status, "unavailable")
  assert.match(missing[0].message, /ffprobe/)
  const skipped = await inspectOutputs({ ...plan, inspectMedia: false }, file, undefined, () =>
    assert.fail("off must not probe"),
  )
  assert.deepEqual(skipped, [])
})
const installed = spawnSync("ffprobe", ["-version"], { stdio: "ignore" }).status === 0
test(
  "local inspection checks generated files, persists observations and only uses the admitted requests",
  { skip: !installed },
  async (t) => {
    const f = await boot(t)
    await f.setup({ creation: demoPrefs })
    const doc = await f.create()
    const item = {
      documentId: doc.id,
      prompt: "一只鸟",
      kind: "image",
      ratio: "1:1",
      outputSettings: { imageCount: 2 },
    }
    const p = await f.api("/jobs/prepare", item)
    assert.ok(p.details.includes("生成后在本机检查规格"))
    const done = await f.generate(item)
    assert.equal(done.result.inspection.length, 2)
    assert.equal(done.result.inspection[0].status, "ok")
    assert.match(done.result.inspection[0].message, /128 × 128/)
    const movie = await f.generate({ documentId: doc.id, prompt: "叶片", kind: "video", duration: 6 })
    assert.equal(movie.status, "success")
    assert.equal(movie.result.inspection[0].status, "warning")
    assert.match(movie.result.inspection[0].message, /20 秒.*目标比例 9:16.*目标时长 6 秒/)
    assert.equal(f.mock.calls.filter((c) => c.method === "POST").length, 2)
    await f.restart()
    assert.deepEqual((await f.api("/jobs/" + movie.id)).result.inspection, movie.result.inspection)
  },
)
