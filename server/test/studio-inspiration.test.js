import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, writeFileSync, symlinkSync, mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { once } from "node:events"
import { createInspirationCatalog } from "../src/local/official-inspiration.js"
import { parseInspirationManifest, hashBytes } from "../src/local/inspiration-manifest.js"
import { createStudioServer } from "../src/local/http.js"

const png = readFileSync(new URL("../../web/public/brand/lingguang-bird-icon.png", import.meta.url))
const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
const baseUrl = "https://sample.invalid/open/"
const sample = {
  id: "test-example",
  title: "清晨",
  prompt: "清晨的云海",
  mediaType: "video",
  domainCategory: "ai_comic",
  authorDisplayName: "创作者",
  sourceTitle: "镜头参考",
  sourceUrl: "https://sample.invalid/source",
  width: 720,
  height: 405,
  poster: "posters/view.png",
  preview: "videos/sunrise.mp4",
  posterSha256: hashBytes(png),
  previewSha256: hashBytes(clip),
}
const manifest = (e = sample) => ({ schemaVersion: 2, entries: [e] })
function temp(t) {
  const directory = mkdtempSync(join(tmpdir(), "inspiration-test-"))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}
function fixture(t) {
  const directory = temp(t)
  const calls = []
  const f = { directory, calls, data: manifest(), time: Date.now(), bytes: clip, offline: false, etag: '"v1"' }
  f.options = {
    baseUrl,
    now: () => f.time,
    fetcher: async (url, options) => {
      calls.push({ url, options })
      assert.ok(url.startsWith(baseUrl))
      assert.equal(options.method, "GET")
      assert.equal(options.redirect, "error")
      assert.equal(options.credentials, "omit")
      if (f.offline) throw new Error("unavailable")
      if (url === baseUrl + "manifest.json") {
        if (options.headers["If-None-Match"] === f.etag && f.etag) return new Response(null, { status: 304 })
        return Response.json(f.data, { headers: { etag: f.etag } })
      }
      if (url === baseUrl + sample.poster) return new Response(png)
      if (url === baseUrl + sample.preview) return new Response(f.bytes)
      throw new Error("not expected")
    },
  }
  f.open = () => {
    const c = createInspirationCatalog(directory, f.options)
    t.after(() => c.close())
    return c
  }
  return f
}
const key = (s) => s.split("/").at(-1)

test("a catalog refresh is read-only and deduplicated, lazy, cached and conditional", async (t) => {
  const f = fixture(t),
    c = f.open()
  assert.equal(f.calls.length, 0)
  const [a, b] = await Promise.all([c.list(), c.list()])
  assert.deepEqual(a, b)
  assert.equal(f.calls.length, 1)
  assert.equal(a.state, "ready")
  const item = a.items[0]
  assert.deepEqual(
    [item.category, item.body, item.author, item.mode, item.sourceUrl],
    ["漫剧", sample.prompt, sample.authorDisplayName, "video", sample.sourceUrl],
  )
  assert.deepEqual(item.output, { ratio: "16:9" })
  assert.match(item.poster, /^\/api\/inspiration-media\/[0-9a-f]{64}$/)
  await c.list()
  assert.equal(f.calls.length, 1)
  const [p, q] = await Promise.all([c.media(key(item.poster)), c.media(key(item.poster))])
  assert.deepEqual(p, q)
  assert.ok(png.equals(readFileSync(p.path)))
  assert.equal(f.calls.length, 2)
  assert.equal((await c.list(true)).state, "ready")
  assert.equal(f.calls.at(-1).options.headers["If-None-Match"], f.etag)
  await c.media(key(item.poster))
  assert.equal(f.calls.length, 3)
  f.time += 3600001
  await c.list()
  assert.equal(f.calls.length, 4)
})

test("restart and offline refresh keep usable media and valid metadata without leaking project data", async (t) => {
  const f = fixture(t),
    c = f.open()
  const item = (await c.list()).items[0]
  const p = await c.media(key(item.preview))
  assert.ok(readFileSync(p.path).equals(clip))
  c.close()
  f.offline = true
  f.time += 3601000
  const next = f.open()
  const data = await next.list()
  assert.equal(data.state, "cached")
  assert.deepEqual(data.items, [item])
  assert.equal((await next.media(key(item.preview))).path, p.path)
  await next.list()
  assert.equal(f.calls.length, 3)
  await assert.rejects(() => next.media(key(item.poster)), { status: 502 })
  assert.ok(
    f.calls.every((c) => Object.keys(c.options.headers).every((s) => ["Accept", "If-None-Match"].includes(s))),
  )
  assert.deepEqual(readdirSync(f.directory), ["inspiration-cache"])
})

test("invalid, missing and redirecting catalogs never replace a working list or create arbitrary URLs", async (t) => {
  const f = fixture(t),
    c = f.open()
  const first = await c.list()
  f.etag = '"v2"'
  f.data = manifest({ ...sample, preview: "https://other.invalid/file.mp4" })
  assert.equal((await c.list(true)).state, "cached")
  assert.deepEqual((await c.list()).items, first.items)
  await assert.rejects(() => c.media("a".repeat(64)), { status: 404 })
  assert.equal(f.calls.length, 2)
  const off = f.open()
  assert.deepEqual((await off.list()).items, first.items)
  const dir = temp(t)
  for (const status of [302, 404, 429, 503]) {
    const empty = createInspirationCatalog(dir, { baseUrl, fetcher: async () => new Response(null, { status }) })
    assert.deepEqual((await empty.list()).items, [])
    empty.close()
  }
})

test("manifest parsing strips generation controls and rejects unsafe paths, bad schemas and duplicate IDs", () => {
  for (const preview of [
    "../videos/test.mp4",
    "videos/../test.mp4",
    "videos/%2e%2e/a.mp4",
    "/media/me",
    "//host/a.mp4",
    "videos/name.mp4?sig=1",
    "videos/t.mp4#id",
    "videos/t.png",
    "images/t.png",
    "videos/a b.mp4",
    "videos/a\\b.mp4",
    "https://example.org/sample.mp4",
    "videos/../a.png",
    "videos/null.html",
  ]) {
    assert.throws(() => parseInspirationManifest(manifest({ ...sample, preview })))
  }
  for (const change of [
    { sourceUrl: "javascript:alert(1)" },
    { sourceUrl: "https://demo:demo@sample.invalid/" },
    { poster: "posters/secret.svg" },
    { id: "../bad" },
    { mediaType: "text" },
    { previewSha256: "bad" },
    { prompt: "" },
    { domainCategory: "__proto__" },
  ]) {
    assert.throws(() => parseInspirationManifest(manifest({ ...sample, ...change })))
  }
  assert.throws(() => parseInspirationManifest({ schemaVersion: 2, entries: [sample, sample] }))
  assert.throws(() => parseInspirationManifest({ schemaVersion: 1, entries: [sample] }))
  const r = parseInspirationManifest(
    manifest({
      ...sample,
      mode: "agent",
      assets: [{ id: "private" }],
      skillId: "tool",
      routeKey: "local",
      apiKey: "hidden",
    }),
  )
  assert.doesNotMatch(JSON.stringify(r), /hidden|private|local|tool|agent/)
})

test("a manual publication replaces the feed, invalidates changed media and supports withdrawal", async (t) => {
  const f = fixture(t),
    c = f.open()
  const prev = (await c.list()).items[0]
  f.data = manifest({ ...sample, previewSha256: "b".repeat(64), title: "日出", featured: false })
  f.etag = '"v2"'
  const cur = (await c.list(true)).items[0]
  assert.equal(cur.featured, false)
  assert.notEqual(prev.preview, cur.preview)
  assert.equal(cur.poster, prev.poster)
  await assert.rejects(() => c.media(key(prev.preview)), { status: 404 })
  await assert.rejects(() => c.media(key(cur.preview)), { status: 502 })
  f.data = { schemaVersion: 2, entries: [] }
  f.etag = '"v3"'
  const empty = await c.list(true)
  assert.equal(empty.state, "ready")
  assert.deepEqual(empty.items, [])
  await assert.rejects(() => c.media(key(prev.poster)), { status: 404 })
})

test("a bad preview is never cached and a retry accepts the correct file", async (t) => {
  const f = fixture(t),
    c = f.open()
  const asset = key((await c.list()).items[0].preview)
  for (const bytes of [png, Buffer.from("<html>error</html>"), clip.subarray(0, 64)]) {
    f.bytes = bytes
    await assert.rejects(() => c.media(asset), { status: 502 })
  }
  f.bytes = clip
  const r = await c.media(asset)
  assert.equal(r.size, clip.length)
  const folder = join(f.directory, "inspiration-cache", hashBytes(baseUrl))
  assert.deepEqual(readdirSync(folder).sort(), [asset, "catalog.json"].sort())
})

test("disabled mode, invalid public URLs and an oversized response make no media requests", async (t) => {
  let calls = 0
  const options = {
    fetcher: async () => {
      calls++
      return new Response("{}", { headers: { "Content-Length": String(12 * 1024 * 1024) } })
    },
  }
  const dir = temp(t)
  for (const address of [
    "off",
    "file:///private",
    "http://remote.invalid/",
    "https://demo:demo@sample.invalid",
    "https://foo.invalid/?key=data",
  ]) {
    const c = createInspirationCatalog(dir, { ...options, baseUrl: address })
    assert.deepEqual((await c.list()).items, [])
    await assert.rejects(() => c.media("e".repeat(64)))
    c.close()
  }
  assert.equal(calls, 0)
  const c = createInspirationCatalog(dir, { ...options, baseUrl })
  assert.equal((await c.list()).state, "unavailable")
  assert.equal(calls, 1)
  c.close()
})

test("the local HTTP host serves only listed media, supports video range reads and refuses uploads", async (t) => {
  const f = fixture(t)
  const app = createStudioServer({ directory: f.directory, inspiration: f.options })
  app.listen(0, "127.0.0.1")
  await once(app, "listening")
  t.after(async () => {
    const end = once(app, "close")
    app.close()
    app.closeAllConnections()
    await end
  })
  const url = "http://127.0.0.1:" + app.address().port
  const opts = { headers: { "X-Studio-Client": "local" } }
  const path = "/api/inspiration-catalog"
  assert.equal((await fetch(url + path)).status, 403)
  assert.equal((await fetch(url + path, { ...opts, method: "POST" })).status, 405)
  assert.equal(f.calls.length, 0)
  const data = await (await fetch(url + path, opts)).json()
  const video = url + data.items[0].preview
  const denied = await fetch(video, { method: "POST" })
  assert.equal(denied.status, 405)
  assert.equal((await fetch(video, { headers: { Origin: "https://foreign.invalid" } })).status, 403)
  assert.equal((await fetch(url + "/api/inspiration-media/" + "0".repeat(64))).status, 404)
  assert.equal(f.calls.length, 1)
  const r = await fetch(video, { headers: { Range: "bytes=10-19" } })
  assert.equal(r.status, 206)
  assert.equal(r.headers.get("content-type"), "video/mp4")
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), clip.subarray(10, 20))
  assert.equal((await fetch(video, { method: "HEAD" })).status, 200)
  assert.equal(f.calls.length, 2)
  const entry = data.items[0]
  const created = await (
    await fetch(url + "/api/inspiration", {
      ...opts,
      method: "POST",
      body: JSON.stringify({ title: entry.title, body: entry.body, mode: entry.mode }),
    })
  ).json()
  assert.ok(created.id)
  assert.equal(f.calls.length, 2)
  assert.equal(
    (await (await fetch(url + "/api/inspiration", opts)).json()).find((i) => i.id === created.id).body,
    sample.prompt,
  )
})

test("cache is bounded, and altered bytes are verified before reuse after restart", async (t) => {
  const f = fixture(t)
  f.options.maxBytes = clip.length
  const c = f.open(),
    row = (await c.list()).items[0]
  const still = await c.media(key(row.poster))
  await c.media(key(row.preview))
  assert.equal(existsSync(still.path), false)
  const restored = await c.media(key(row.poster))
  assert.equal(f.calls.length, 4)
  c.close()
  const changed = Buffer.from(png)
  changed[40] ^= 1
  writeFileSync(restored.path, changed)
  const next = f.open()
  const entry = (await next.list()).items[0]
  const repaired = await next.media(key(entry.poster))
  assert.ok(readFileSync(repaired.path).equals(png))
  assert.equal(f.calls.length, 5)
})

test(
  "a symlink in place of the cache cannot redirect file writes",
  { skip: process.platform === "win32" },
  async (t) => {
    const f = fixture(t)
    const outside = temp(t)
    symlinkSync(outside, join(f.directory, "inspiration-cache"))
    const c = f.open()
    assert.equal((await c.list(true)).state, "unavailable")
    assert.equal(f.calls.length, 0)
    assert.deepEqual(readdirSync(outside), [])
  },
)

test("unsupported 4:5 uses a portrait frame without fabricating video seconds", async (t) => {
  const f = fixture(t)
  f.data = manifest({ ...sample, width: 576, height: 720 })
  const row = (await f.open().list()).items[0]
  assert.equal(row.posterRatio, "4:5")
  assert.deepEqual(row.output, { ratio: "3:4" })
})

test("unversioned source media changes invalidate old cache keys without accepting arbitrary URLs", async (t) => {
  const f = fixture(t),
    c = f.open()
  const source = { ...sample, posterSha256: undefined, previewSha256: undefined }
  f.data = manifest(source)
  const first = (await c.list()).items[0].poster
  f.etag = '"next"'
  f.data = manifest({ ...source, title: "下一个版本" })
  assert.notEqual((await c.list(true)).items[0].poster, first)
})
