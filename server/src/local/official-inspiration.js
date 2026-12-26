import { createHash, randomUUID } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pipeline } from "node:stream/promises"
import {
  catalogLimit,
  fileDescriptor,
  hashBytes,
  parseInspirationManifest,
  publicIdea,
} from "./inspiration-manifest.js"
import { detectFormat } from "./library.js"
import { problem, validate } from "./errors.js"

// Public distribution only. Never use an instance's object-store credentials,
// model connections, project IDs, cookies or user-provided URLs here.
const officialOrigin = "https://pub-d51d4721c56a46078c9702d32f0cc2da.r2.dev/"
const freshFor = 60 * 60 * 1000
const retryAfter = 3 * 60 * 1000
const fileKey = /^[0-9a-f]{64}$/
function source(value) {
  if (value === "off") return null
  const url = new URL(value)
  validate(
    url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash,
    "灵感目录地址必须是公开 HTTPS 目录。",
  )
  if (!url.pathname.endsWith("/")) url.pathname += "/"
  return url.href
}
async function validateSize(response, max) {
  const size = Number(response.headers.get("content-length") || 0)
  if (response.status !== 200 || !response.body || !Number.isSafeInteger(size) || size < 0 || size > max) {
    await response.body?.cancel()
    problem("灵感素材响应无效。")
  }
}
async function matchesFile(path, asset, cached) {
  const stat = await lstat(path).catch(() => null)
  if (!stat?.isFile() || stat.size !== cached.size || !stat.size || stat.size > asset.limit) return false
  if (asset.sha256 && cached.verified !== stat.mtimeMs) {
    const hash = createHash("sha256")
    for await (const bytes of createReadStream(path)) hash.update(bytes)
    if (hash.digest("hex") !== asset.sha256) return false
    cached.verified = stat.mtimeMs
  }
  return true
}
async function readCatalog(response) {
  await validateSize(response, catalogLimit)
  const parts = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    validate(size <= catalogLimit)
    parts.push(chunk)
  }
  return parseInspirationManifest(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts))),
  )
}
async function makeDirectory(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  validate((await lstat(dir)).isDirectory())
}
async function storeCatalog(file, state) {
  const tmp = file + "." + randomUUID() + ".tmp"
  try {
    await writeFile(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" })
    await rename(tmp, file)
  } finally {
    await rm(tmp, { force: true })
  }
}
async function storeMedia(response, file, asset) {
  await validateSize(response, asset.limit)
  const tmp = file + "." + randomUUID() + ".tmp"
  let size = 0,
    header = Buffer.alloc(0)
  const hash = createHash("sha256")
  try {
    await pipeline(
      response.body,
      async function* (chunks) {
        for await (const chunk of chunks) {
          size += chunk.length
          validate(size <= asset.limit)
          if (header.length < 32) header = Buffer.concat([header, chunk.subarray(0, 32 - header.length)])
          hash.update(chunk)
          yield chunk
        }
      },
      createWriteStream(tmp, { flags: "wx", mode: 0o600 }),
    )
    validate(size > 0 && detectFormat(header, asset.mimeType) === asset.mimeType)
    if (asset.sha256) validate(hash.digest("hex") === asset.sha256)
    await rename(tmp, file)
    return size
  } finally {
    await rm(tmp, { force: true })
  }
}

// Only fetched on a local UI request, never on install, boot, or a model job.
export function createInspirationCatalog(
  directory,
  {
    baseUrl = process.env.AHABIRD_STUDIO_INSPIRATION_URL || officialOrigin,
    fetcher = fetch,
    now = Date.now,
    maxBytes = 384 * 1024 * 1024,
  } = {},
) {
  let base
  try {
    base = source(baseUrl)
  } catch {
    return {
      list: async () => ({ state: "unavailable", items: [] }),
      media: async () => problem("灵感地址无效。", 404),
      close() {},
    }
  }
  const parent = join(directory, "inspiration-cache")
  const folder = join(parent, hashBytes(base || "off"))
  const file = join(folder, "catalog.json")
  let state = null,
    view = [],
    files = new Map(),
    stale = false,
    loaded,
    checking,
    retryAt = 0
  const lifetime = new AbortController()
  const inFlight = new Map()
  const waiting = []
  let downloads = 0
  const cachedFiles = new Map()
  let total = 0
  async function trim() {
    if (total <= maxBytes && cachedFiles.size <= 1800) return
    for (const [key, item] of Array.from(cachedFiles).sort((a, b) => a[1].used - b[1].used)) {
      if (total <= maxBytes && cachedFiles.size <= 1800) break
      if (inFlight.has(key) || cachedFiles.get(key) !== item) continue
      cachedFiles.delete(key)
      total -= item.size
      await rm(join(folder, key), { force: true }).catch(() => {})
    }
  }
  function install(next) {
    const catalogKey = hashBytes(JSON.stringify(next.manifest))
    const links = new Map()
    const items = next.manifest.entries.map((e) => {
      const url = (field) => {
        const asset = fileDescriptor(e, field)
        const key = hashBytes(asset.name + ":" + (asset.sha256 || catalogKey))
        links.set(key, asset)
        return "/api/inspiration-media/" + key
      }
      return publicIdea(e, url("poster"), url("preview"))
    })
    state = next
    files = links
    view = items
  }
  async function restore() {
    await makeDirectory(parent)
    await makeDirectory(folder)
    const meta = await lstat(file).catch(() => null)
    if (meta?.isFile() && meta.size <= catalogLimit * 2) {
      try {
        const saved = JSON.parse(await readFile(file, "utf8"))
        if (Number.isSafeInteger(saved.checkedAt) && saved.checkedAt <= now() && saved.checkedAt > 0)
          install({
            checkedAt: saved.checkedAt,
            etag: saved.etag,
            manifest: parseInspirationManifest(saved.manifest),
          })
      } catch {
        /* Keep the bundled examples while retrying a bad or incomplete cache. */
      }
    }
    for (const key of await readdir(folder)) {
      if (!fileKey.test(key)) continue
      const stat = await lstat(join(folder, key)).catch(() => null)
      if (stat?.isFile()) {
        cachedFiles.set(key, { size: stat.size, used: stat.mtimeMs })
        total += stat.size
      }
    }
    await trim()
    return true
  }
  const load = () => (loaded ??= restore().catch(() => false))
  async function get(name, headers, timeout) {
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(timeout)])
    return fetcher(base + name, { method: "GET", headers, redirect: "error", credentials: "omit", signal })
  }
  async function refresh() {
    try {
      const headers = { Accept: "application/json" }
      if (state?.etag) headers["If-None-Match"] = state.etag
      const response = await get("manifest.json", headers, 8000)
      let next
      if (response.status === 304 && state) next = { ...state, checkedAt: now() }
      else {
        const manifest = await readCatalog(response)
        next = { manifest, etag: response.headers.get("etag"), checkedAt: now() }
      }
      install(next)
      stale = false
      retryAt = 0
      await storeCatalog(file, next).catch(() => {})
    } catch {
      stale = true
      retryAt = now() + retryAfter
    }
  }
  async function list(force = false) {
    if (!base) return { state: "disabled", items: [] }
    if (!(await load())) return { state: "unavailable", items: [] }
    if (force || (now() >= retryAt && (!state || now() - state.checkedAt >= freshFor || stale))) {
      checking ??= refresh().finally(() => {
        checking = null
      })
    }
    if (checking) await checking
    return { state: !state ? "unavailable" : stale ? "cached" : "ready", checkedAt: state?.checkedAt, items: view }
  }
  async function fetchFile(key, asset) {
    const path = join(folder, key)
    const cached = cachedFiles.get(key)
    if (cached) {
      if (await matchesFile(path, asset, cached)) {
        cached.used = now()
        return { path, size: cached.size, mimeType: asset.mimeType }
      }
      total -= cached.size
      cachedFiles.delete(key)
    }
    // Bound concurrency even when an entire gallery is visible at once.
    if (downloads >= 4) await new Promise((resolve) => waiting.push(resolve))
    else downloads++
    try {
      validate(files.has(key) && !lifetime.signal.aborted)
      const response = await get(
        asset.name,
        { Accept: asset.mimeType },
        asset.mimeType.startsWith("video/") ? 90000 : 20000,
      )
      const size = await storeMedia(response, path, asset)
      cachedFiles.set(key, { used: now(), size, verified: (await lstat(path)).mtimeMs })
      total += size
      await trim()
      return { path, size, mimeType: asset.mimeType }
    } finally {
      if (waiting.length) waiting.shift()()
      else downloads--
    }
  }
  async function media(key) {
    if (!base || !fileKey.test(key)) problem("找不到这份灵感素材。", 404)
    if (!(await load())) problem("本机缓存不可用。", 503)
    const asset = files.get(key)
    if (!asset) problem("素材不在当前灵感目录内。", 404)
    if (!inFlight.has(key)) {
      if (waiting.length >= 96) problem("请稍后再预览。", 429)
      const reading = fetchFile(key, asset)
        .catch(() => problem("暂时无法读取灵感素材，请稍后重试。", 502))
        .finally(() => inFlight.delete(key))
      inFlight.set(key, reading)
    }
    return inFlight.get(key)
  }
  return { list, media, close: () => lifetime.abort() }
}
