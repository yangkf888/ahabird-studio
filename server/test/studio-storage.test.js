import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { once } from "node:events"
import { extendStudio } from "../src/local/studio.js"
import { silentAudio } from "./helpers/studio-provider.js"
import { join } from "node:path"
import { boot, image } from "./helpers/studio-fixture.js"
import { fakeStore } from "./helpers/object-store.js"
const path = "/object-storage"
async function fixture(t) {
  const store = fakeStore()
  const f = await boot(t, { extend: store.extend })
  const initial = await f.api(path)
  const config = { ...store.settings, version: initial.version }
  const save = async (data = {}) => f.api(path, { ...config, ...data }, "PUT")
  const link = async (assetId, version) => f.api(path + "/link", { assetId, version })
  return { ...f, store, config, initial, save, link }
}

test("private reference links are signed after explicit upload; no credential or temporary URL survives restart", async (t) => {
  const { api, call, store, config, initial, save, link, upload, directory, restart } = await fixture(t)
  assert.equal(initial.configured, false)
  const asset = await upload()
  assert.equal(store.requests.length, 0)
  const saved = await save()
  assert.equal(store.requests.length, 0)
  for (const data of [saved, await api(path)]) {
    assert.equal(data.hasCredentials, true)
    assert.equal(data.configured, true)
    assert.ok(!JSON.stringify(data).includes(config.accessKeyId))
    assert.ok(!JSON.stringify(data).includes(config.secretAccessKey))
  }
  const [a, b] = await Promise.all([link(asset.id, saved.version), link(asset.id, saved.version)])
  assert.equal(store.objects.size, 1)
  assert.deepEqual(a, b)
  const url = new URL(a.url)
  assert.equal(url.origin, config.endpoint)
  assert.equal(url.searchParams.get("X-Amz-Expires"), "3600")
  assert.match(url.searchParams.get("X-Amz-Credential"), /^studio-example-id\/[0-9]{8}\/auto\/s3\/aws4_request$/)
  assert.equal(url.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256")
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host")
  assert.match(url.searchParams.get("X-Amz-Signature"), /^[a-f0-9]{64}$/)
  assert.match(decodeURIComponent(url.pathname), /^\/media-test\/Studio\/参考\/[0-9a-f-]+\.png$/)
  assert.ok(!a.url.includes(config.secretAccessKey))
  assert.ok(Date.parse(a.expiresAt) > Date.now() + 3500000)
  const [put, get] = store.requests
  assert.match(put.headers.get("authorization"), /^AWS4-HMAC-SHA256 Credential=studio-example-id\//)
  assert.equal(put.headers.get("content-type"), "image/png")
  assert.equal(put.redirect, "error")
  assert.equal(get.headers.has("authorization"), false)
  assert.equal(get.url.href, a.url)
  assert.equal(get.headers.get("range"), "bytes=0-31")
  assert.deepEqual([...store.objects.values()][0], image)
  await link(asset.id, saved.version)
  assert.equal(store.requests.filter((r) => r.method === "PUT").length, 1)
  await restart()
  const next = await api(path)
  assert.ok(next.configured && !next.hasCredentials)
  assert.equal(next.bucket, config.bucket)
  const missing = await call(path + "/link", { assetId: asset.id, version: next.version })
  assert.equal(missing.status, 409)
  const backup = await api("/backup", {})
  for (const folder of [directory, backup.folder]) {
    const bytes = readFileSync(join(folder, "studio.sqlite"))
    for (const token of [config.accessKeyId, config.secretAccessKey, "X-Amz-Signature", a.url])
      assert.equal(bytes.includes(token), false)
  }
  assert.deepEqual(Buffer.from(await (await call("/media/" + asset.id)).arrayBuffer()), image)
})

test("custom public domains use the configured root, virtual host addressing and no bucket ACL changes", async (t) => {
  const { api, call, store, config, save, upload, link } = await fixture(t)
  const settings = {
    ...config,
    forcePathStyle: false,
    region: "us-east-1",
    linkType: "public",
    publicBaseUrl: "https://cdn.example.com/storage/",
  }
  assert.deepEqual(await api(path + "/test", settings), { ok: true })
  assert.equal(store.requests[0].url.host, "media-test.store.example.com")
  assert.equal(store.requests[0].method, "HEAD")
  assert.equal((await api(path)).configured, false)
  const saved = await save(settings)
  const asset = await upload()
  const result = await link(asset.id, saved.version)
  assert.equal(result.expiresAt, null)
  const url = new URL(result.url)
  assert.equal(url.search, "")
  assert.equal(url.origin, "https://cdn.example.com")
  assert.equal(url.pathname, "/storage" + store.requests[1].url.pathname)
  assert.equal(store.requests[1].headers.has("x-amz-acl"), false)
  assert.equal(store.requests[2].headers.has("authorization"), false)
  assert.equal((await call(path, { ...saved, endpoint: "https://other.example.com" }, "PUT")).status, 409)
  assert.equal((await call(path + "/test", { ...saved, bucket: "new-bucket" })).status, 409)
  assert.equal((await call(path + "/link", { version: saved.version, assetId: "../../key" })).status, 400)
  assert.equal(store.requests.length, 3)
  assert.equal((await api(path, { version: saved.version }, "DELETE")).configured, false)
  assert.equal(store.objects.size, 1)
  assert.equal((await call(path + "/link", { assetId: asset.id, version: saved.version })).status, 409)
})

test("invalid destinations, directory traversal and stale saves fail before making requests", async (t) => {
  const { store, config, call, save } = await fixture(t)
  for (const patch of [
    { endpoint: "http://storage.example.com" },
    { endpoint: "https://name:token@example.com" },
    { endpoint: "https://s3.example.com/bucket" },
    { endpoint: "https://s3.example.com/?test" },
    { bucket: "invalid bucket" },
    { prefix: "a/../target" },
    { region: "a/abc" },
    { expiresIn: 0 },
    { expiresIn: 604801 },
    { linkType: "public", publicBaseUrl: "http://127.0.0.1:17826" },
    { linkType: "public", publicBaseUrl: "https://[::1]" },
    { endpoint: "https://localhost:8080" },
    { linkType: "public", publicBaseUrl: "https://cdn.example.com/?key=foo" },
    { secretAccessKey: "" },
  ])
    assert.equal((await call(path, { ...config, ...patch }, "PUT")).status, 400)
  await save()
  assert.equal((await call(path, config, "PUT")).status, 409)
  assert.equal(store.requests.length, 0)
})

test("generation stays local until confirmed, then sends only approved links with separate credentials", async (t) => {
  const { store, api, call, save, setup, upload, create, mock, done, generate, directory } = await fixture(t)
  await setup({ apiKey: "model-only-value" })
  const { id } = await create()
  const ref = await upload()
  const input = { documentId: id, kind: "image", prompt: "参考图片", assetIds: [ref.id] }
  const before = await api("/jobs/prepare", input)
  // The original AhaBird route now discloses its own temporary upload too.
  assert.equal(before.referenceUpload.source, "follow")
  assert.equal(before.referenceUpload.endpoint, mock.origin + "/v1/media/uploads")
  assert.equal(before.referenceUpload.bucket, undefined)
  assert.equal(mock.calls.length, 0)
  const saved = await save()
  assert.equal((await call("/jobs/submit", { key: before.key })).status, 409)
  const preview = await api("/jobs/prepare", input)
  assert.deepEqual(preview.referenceUpload.files, [ref.originalName])
  assert.equal(preview.referenceUpload.bucket, saved.bucket)
  assert.equal(mock.calls.length, 0)
  assert.equal(store.requests.length, 0)
  const job = await api("/jobs/submit", { key: preview.key })
  assert.equal((await done(job.id)).status, "success")
  assert.deepEqual(
    mock.calls.map((c) => c.url),
    ["/v1/images/edits"],
  )
  assert.equal(mock.calls[0].auth, true)
  const url = new URL(mock.calls[0].data.images[0].image_url)
  assert.ok(url.searchParams.has("X-Amz-Signature"))
  for (const r of store.requests) assert.ok(!JSON.stringify([...r.headers]).includes("model-only-value"))
  const clip = await generate({ ...input, kind: "video", duration: 6, referenceMode: "first_frame" })
  const video = mock.calls.find((c) => c.url === "/v1/videos").data
  assert.equal(new URL(video.first_frame).pathname, url.pathname)
  assert.equal(clip.status, "success")
  await generate({ ...input, kind: "agent" })
  const reference = mock.calls.at(-1).data.messages.at(-1).content[1]
  assert.equal(new URL(reference.image_url.url).pathname, url.pathname)
  assert.equal(store.requests.filter((r) => r.method === "PUT").length, 1)
  assert.equal(readFileSync(join(directory, "studio.sqlite")).includes("X-Amz-Signature"), false)
})

test("connection failures stop before provider calls without falling back or leaking signed URLs", async (t) => {
  const { store, save, create, upload, api, done, mock, setup } = await fixture(t)
  await setup()
  const { id } = await create()
  const asset = await upload()
  await save()
  for (const [put, read, invalid] of [
    [403, 206, false],
    [200, 403, false],
    [200, 206, true],
  ]) {
    Object.assign(store, { putStatus: put, readStatus: read, badRead: invalid })
    const plan = await api("/jobs/prepare", { kind: "image", prompt: "详情", documentId: id, assetIds: [asset.id] })
    const task = await api("/jobs/submit", { key: plan.key })
    const final = await done(task.id)
    assert.equal(final.status, "failed")
    assert.doesNotMatch(final.error, /secret|Credential|Signature|Bearer|studio-example/i)
  }
  assert.equal(mock.calls.length, 0)
})

test("manual mode and standard compatible form uploads remain intact; JSON external URLs are explicit", async (t) => {
  const { store, save, create, upload, mock, setup, generate, api } = await fixture(t)
  await setup()
  const p = await create()
  const ref = await upload()
  const input = { kind: "image", prompt: "编辑参考图", documentId: p.id, assetIds: [ref.id] }
  let config = await save({ strategy: "manual" })
  await generate(input)
  assert.ok(mock.calls.some((c) => c.url === "/v1/media/uploads"))
  await setup({ protocol: "openai" })
  config = await api(path, { ...config, strategy: "auto" }, "PUT")
  await generate(input)
  assert.equal(mock.calls.at(-1).data, null)
  assert.equal(store.requests.length, 0)
  await api(path, { ...config, strategy: "json" }, "PUT")
  await generate(input)
  assert.match(mock.calls.at(-1).data.images[0], /^https:\/\/store.example.com\//)
  assert.equal(store.requests.filter((c) => c.method === "PUT").length, 1)
})

test("uploads stream intact over HTTP and readback can return partial or complete bodies", async (t) => {
  const log = []
  let stored
  const target = createServer(async (req, res) => {
    const parts = []
    for await (const chunk of req) parts.push(chunk)
    log.push({ url: req.url, method: req.method, headers: req.headers })
    if (req.method === "PUT") stored = Buffer.concat(parts)
    if (req.method === "GET") {
      if (log.length === 3) {
        res.writeHead(206, { "Content-Range": "bytes 0-31/" + stored.length })
        res.write(stored.subarray(0, 8))
        res.end(stored.subarray(8, 32))
      } else res.end(stored)
    } else res.end()
  })
  target.listen(0, "127.0.0.1")
  await once(target, "listening")
  t.after(() => {
    target.close()
    target.closeAllConnections()
  })
  const local = "http://127.0.0.1:" + target.address().port
  const storageRequest = (raw, init) => {
    const url = new URL(raw)
    assert.equal(url.hostname, "store.example.com")
    return fetch(local + url.pathname + url.search, init)
  }
  const { api, upload } = await boot(t, { extend: (db, lib) => extendStudio(db, lib, { storageRequest }) })
  const config = { ...fakeStore().settings, version: (await api(path)).version }
  await api(path + "/test", config)
  const saved = await api(path, config, "PUT")
  const asset = await upload()
  const input = { version: saved.version, assetId: asset.id }
  await api(path + "/link", input)
  await api(path + "/link", input)
  assert.deepEqual(
    log.map((x) => x.method),
    ["HEAD", "PUT", "GET", "GET"],
  )
  assert.deepEqual(stored, image)
  assert.equal(log[1].headers["content-length"], String(image.length))
  assert.equal(log[1].headers["content-type"], "image/png")
  assert.equal(log[2].headers.range, "bytes=0-31")
  assert.equal(log[2].headers.authorization, undefined)
  assert.equal(log[2].url.split("?")[0], log[1].url)
})

test("video inputs use separate image, video and audio links, and an interrupted task resumes without reupload", async (t) => {
  const { store, setup, create, save, upload, api, done, mock, restart } = await fixture(t)
  await setup()
  await save()
  const { id } = await create()
  const picture = await upload()
  const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
  const media = async (body, type) => (await api("/assets", body, "POST", { "Content-Type": type })).asset
  const video = await media(clip, "video/mp4")
  const sound = await media(silentAudio(), "audio/wav")
  const assetIds = [picture.id, video.id, sound.id]
  const plan = await api("/jobs/prepare", {
    kind: "video",
    documentId: id,
    prompt: "模拟状态读取中断",
    duration: 5,
    assetIds,
  })
  assert.deepEqual(plan.referenceUpload.assetIds, assetIds)
  const task = await api("/jobs/submit", { key: plan.key })
  const interrupted = await done(task.id)
  assert.equal(interrupted.status, "failed")
  assert.equal(interrupted.resumable, true)
  const { images, videos, audios } = mock.calls.find((c) => c.url === "/v1/videos").data
  for (const [urls, extension] of [
    [images, ".png"],
    [videos, ".mp4"],
    [audios, ".wav"],
  ]) {
    assert.equal(urls.length, 1)
    const url = new URL(urls[0])
    assert.ok(url.pathname.endsWith(extension) && url.searchParams.has("X-Amz-Signature"))
  }
  assert.equal(store.objects.size, 3)
  const requests = store.requests.length
  await restart()
  assert.equal((await api(path)).hasCredentials, false)
  await api("/jobs/" + task.id + "/resume", {})
  assert.equal((await done(task.id)).status, "success")
  assert.equal(mock.calls.filter((c) => c.url === "/v1/videos").length, 1)
  assert.equal(store.requests.length, requests)
})

test("audio understanding keeps input_audio while video understanding uses an approved link", async (t) => {
  const { store, setup, create, save, api, done, mock } = await fixture(t)
  await setup({ understanding: ["demo-video-understanding"] })
  await save()
  const { id } = await create()
  const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
  const video = (await api("/assets", clip, "POST", { "Content-Type": "video/mp4" })).asset
  const sound = (await api("/assets", silentAudio(), "POST", { "Content-Type": "audio/wav" })).asset
  const plan = await api("/jobs/prepare", {
    kind: "text",
    documentId: id,
    prompt: "描述视频和音频",
    assetIds: [video.id, sound.id],
  })
  assert.deepEqual(plan.referenceUpload.assetIds, [video.id])
  const task = await api("/jobs/submit", { key: plan.key })
  assert.equal((await done(task.id)).status, "success")
  const parts = mock.calls.at(-1).data.messages.at(-1).content
  assert.ok(new URL(parts[1].video_url.url).searchParams.has("X-Amz-Signature"))
  assert.equal(parts[2].input_audio.data, silentAudio().toString("base64"))
  assert.equal(store.objects.size, 1)
})

test(
  "cancel or change the destination while uploading and no model sees the old link",
  { timeout: 7000 },
  async (t) => {
    const { setup, create, save, upload, store, api, done, mock } = await fixture(t)
    await setup()
    const original = await save()
    const { id } = await create()
    const ref = await upload()
    const input = { kind: "image", documentId: id, prompt: "创作", assetIds: [ref.id] }
    for (const action of ["stop", "change"]) {
      const started = Promise.withResolvers()
      store.onWrite = async (signal) => {
        started.resolve(signal)
        if (!signal.aborted) await once(signal, "abort")
      }
      const plan = await api("/jobs/prepare", input)
      const task = await api("/jobs/submit", { key: plan.key })
      const signal = await started.promise
      if (action === "stop") await api("/jobs/" + task.id + "/stop", {})
      else await api(path, { ...original, strategy: "manual" }, "PUT")
      const result = await done(task.id)
      assert.equal(result.status, action === "stop" ? "cancelled" : "failed")
      if (action === "change") assert.match(result.error, /对象存储配置已改变/)
      assert.equal(signal.aborted, true)
      assert.equal(mock.calls.length, 0)
    }
  },
)
