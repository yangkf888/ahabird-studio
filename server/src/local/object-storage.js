import { AwsClient } from "aws4fetch"
import { randomUUID } from "node:crypto"
import { openAsBlob, statSync } from "node:fs"
import { isIP } from "node:net"
import { extname } from "node:path"
import { problem, text, validate } from "./errors.js"

const defaults = {
  endpoint: "",
  region: "auto",
  bucket: "",
  prefix: "ahabird/references",
  forcePathStyle: true,
  linkType: "signed",
  expiresIn: 3600,
  publicBaseUrl: "",
  strategy: "auto",
}
const configKey = "reference-object-storage"
const missing = () => problem("请在对象存储中填写本次运行的存储密钥。", 409, "STORAGE_UNCONFIGURED")
const stale = () => problem("对象存储配置已改变，请重新核对后再提交。", 409, "STORAGE_CHANGED")

function checkedUrl(value, name, external) {
  const input = text(value, 1024)
  validate(/^https?:\/\/[^/]/i.test(input), name + " 格式有误，请填写完整地址。")
  let url
  try {
    url = new URL(input)
  } catch {
    problem(name + " 格式有误，请填写完整地址。")
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  validate(
    !url.username &&
      !url.password &&
      !/[?#\\\s]/u.test(input) &&
      (url.protocol === "https:" || (!external && local && url.protocol === "http:")),
    name + " 需要 HTTPS 地址，不能包含密钥、查询参数或片段。",
  )
  if (external)
    validate(
      !isIP(url.hostname.replace(/^\[|\]$/g, "")) &&
        url.hostname.includes(".") &&
        !/(?:^|\.)(?:localhost|local|lan|internal|test|invalid|home)\.?$/i.test(url.hostname),
      name + " 需要模型可访问的公网域名。",
    )
  return url
}
function parseConfig(data) {
  const { strategy, linkType, expiresIn, forcePathStyle } = data
  validate(
    ["manual", "auto", "json"].includes(strategy) &&
      ["signed", "public"].includes(linkType) &&
      typeof forcePathStyle === "boolean",
    "请选择链接方式和适用范围。",
  )
  validate(
    Number.isSafeInteger(expiresIn) && expiresIn >= 60 && expiresIn <= 604800,
    "签名链接有效期应在 1 分钟至 7 天之间。",
  )
  const endpoint = checkedUrl(data.endpoint, "上传服务地址", linkType === "signed")
  validate(endpoint.pathname === "/", "上传地址仅填服务根地址，请将桶名和文件目录分开填写。")
  const bucket = text(data.bucket, 63),
    region = text(data.region, 64)
  validate(
    /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) && !bucket.includes("..") && !isIP(bucket),
    "存储桶名称格式不正确。",
  )
  validate(
    forcePathStyle || (!bucket.includes(".") && !isIP(endpoint.hostname)),
    "桶名含点或使用 IP 地址时请选择路径式寻址。",
  )
  validate(/^[a-z0-9][a-z0-9-]*$/.test(region), "请核对存储区域。")
  const prefix = typeof data.prefix === "string" ? data.prefix.trim().replace(/^\/+|\/+$/g, "") : ""
  validate(
    prefix.length <= 180 &&
      (!prefix || prefix.split("/").every((s) => /^[\p{L}\p{N}._-]+$/u.test(s) && s !== "." && s !== "..")),
    "目录前缀支持文字、数字、点、横线、下划线及斜杠。",
  )
  const publicBaseUrl =
    linkType === "public" ? checkedUrl(data.publicBaseUrl, "公开访问地址", true).href.replace(/\/+$/, "") : ""
  return {
    endpoint: endpoint.origin,
    region,
    bucket,
    prefix,
    forcePathStyle,
    linkType,
    expiresIn,
    publicBaseUrl,
    strategy,
  }
}

// A new destination must never receive requests signed with the previous target's keys.
const sameTarget = (prev, next) =>
  prev && ["endpoint", "region", "bucket", "forcePathStyle"].every((k) => prev[k] === next[k])
function bucketUrl(config) {
  const url = new URL(config.endpoint)
  if (config.forcePathStyle) url.pathname = "/" + config.bucket
  else url.hostname = config.bucket + "." + url.hostname
  return url.href.replace(/\/$/, "")
}
function client(config, credentials) {
  return new AwsClient({ ...credentials, service: "s3", region: config.region, retries: 0 })
}
function storageError(message, status) {
  const hint =
    status === 403
      ? "请检查存储区域、密钥与桶权限。"
      : status === 404
        ? "请检查桶名和访问路径。"
        : status >= 300 && status < 400
          ? "不跟随重定向，请使用正确区域的直连地址。"
          : "请核对服务地址和网络。"
  problem(message + (status ? "（HTTP " + status + "）" : "") + "。" + hint, 422, "STORAGE_REQUEST_FAILED")
}
async function send(request, url, init, action) {
  try {
    init.signal?.throwIfAborted()
    return await request(url, { ...init, redirect: "error" })
  } catch {
    storageError(action)
  }
}
export async function checkedRead(request, url, signal, source) {
  const response = await send(
    request,
    url,
    { method: "GET", headers: { Range: "bytes=0-31" }, signal },
    "外链读取失败",
  )
  const invalid = () =>
    problem("外链没有返回原文件，请检查公开地址、读取权限或 CDN 设置。", 422, "STORAGE_LINK_INVALID")
  try {
    if (![200, 206].includes(response.status)) storageError("文件已上传，外链读取失败", response.status)
    const expected = Buffer.from(await source.slice(0, 32).arrayBuffer())
    const reader = response.body?.getReader()
    if (!reader) invalid()
    try {
      let read = 0
      while (read < expected.length) {
        const part = await reader.read()
        if (part.done) invalid()
        const size = Math.min(expected.length - read, part.value.length)
        if (!expected.subarray(read, read + size).equals(part.value.subarray(0, size))) invalid()
        read += size
      }
    } finally {
      reader.releaseLock()
    }
  } catch (error) {
    if (error.name === "StudioError") throw error
    invalid()
  } finally {
    await response.body?.cancel().catch(() => {})
  }
}

export function createObjectStorage(db, library, request = fetch) {
  db.exec("CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT")
  const stored = db.prepare("SELECT value FROM settings WHERE id=?").get(configKey)
  let config = stored ? parseConfig(JSON.parse(stored.value)) : null
  let credentials = null,
    version = randomUUID()
  const objects = new Map(),
    pending = new Map()
  const view = () => ({ ...(config ?? defaults), version, configured: !!config, hasCredentials: !!credentials })
  function checkVersion(expected) {
    if (expected !== version) stale()
  }
  function readInput(body, save = false) {
    checkVersion(body.version)
    const next = parseConfig(body)
    let keys = sameTarget(config, next) ? credentials : null
    if (body.accessKeyId || body.secretAccessKey) {
      const accessKeyId = text(body.accessKeyId, 256)
      const secretAccessKey = text(body.secretAccessKey, 512)
      validate(
        /^[A-Za-z0-9._-]+$/.test(accessKeyId) && !/[\s\x00-\x1f\x7f]/.test(secretAccessKey),
        "请检查存储密钥格式。",
      )
      keys = { accessKeyId, secretAccessKey }
    }
    if (!keys && !(save && config && next.strategy === "manual" && sameTarget(config, next))) missing()
    return { next, keys }
  }
  function update(next, keys) {
    if (next)
      db.prepare("INSERT INTO settings VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").run(
        configKey,
        JSON.stringify(next),
      )
    else db.prepare("DELETE FROM settings WHERE id=?").run(configKey)
    credentials = keys
    config = next
    invalidate()
    return view()
  }
  function invalidate() {
    version = randomUUID()
    objects.clear()
    for (const entry of pending.values()) entry.controller.abort()
    pending.clear()
  }
  async function check(body) {
    const { next, keys } = readInput(body)
    const signed = await client(next, keys).sign(bucketUrl(next), { method: "HEAD" })
    checkVersion(body.version)
    const reply = await send(
      request,
      signed.url,
      { method: "HEAD", headers: signed.headers, signal: AbortSignal.timeout(15000) },
      "连接失败",
    )
    await reply.body?.cancel().catch(() => {})
    if (reply.status === 403)
      problem("存储服务拒绝检查桶。请核对密钥和区域。仅有对象读写权限时，也可保存后用一份素材验证外链。", 422)
    if (!reply.ok) storageError("存储桶检查失败", reply.status)
    checkVersion(body.version)
    return { ok: true }
  }
  function describe(kind, protocol, files) {
    if (!config || config.strategy === "manual" || !files.length || ["music", "audio"].includes(kind)) return null
    const generator = kind === "image" || kind === "video"
    if (generator && protocol === "openai" && config.strategy !== "json") return null
    const selected = files.filter((f) => generator || f.type !== "audio")
    if (!selected.length) return null
    if (!credentials) missing()
    return {
      version,
      assetIds: selected.map((f) => f.id),
      bucket: config.bucket,
      endpoint: config.endpoint,
      hostname: new URL(config.publicBaseUrl || bucketUrl(config)).host,
      expiresIn: config.linkType === "public" ? null : config.expiresIn,
      files: selected.map((f) => f.originalName),
    }
  }
  async function generate(file, expected, signal) {
    checkVersion(expected)
    const options = config
    if (!options || !credentials) missing()
    const stat = statSync(file.path)
    const cacheId = [version, file.id, stat.mtimeMs, file.size].join(":")
    const signer = client(options, credentials)
    const source = await openAsBlob(file.path, { type: file.mimeType })
    const path =
      objects.get(cacheId) ??
      [options.prefix, randomUUID() + extname(file.path)]
        .filter(Boolean)
        .join("/")
        .split("/")
        .map(encodeURIComponent)
        .join("/")
    const target = bucketUrl(options) + "/" + path
    if (!objects.has(cacheId)) {
      const signed = await signer.sign(target, { method: "PUT", headers: { "Content-Type": file.mimeType } })
      checkVersion(expected)
      const result = await send(
        request,
        signed.url,
        { method: "PUT", body: source, headers: signed.headers, signal },
        "参考素材上传失败",
      )
      await result.body?.cancel().catch(() => {})
      if (!result.ok) storageError("参考素材上传失败", result.status)
      checkVersion(expected)
      if (objects.size >= 1000) objects.delete(objects.keys().next().value)
      objects.set(cacheId, path)
    }
    const signed = options.linkType === "signed"
    const url = signed
      ? (
          await signer.sign(target + "?X-Amz-Expires=" + options.expiresIn, {
            method: "GET",
            aws: { signQuery: true },
          })
        ).url
      : options.publicBaseUrl + "/" + path
    const expiresAt = signed
      ? new Date(Math.floor(Date.now() / 1000) * 1000 + options.expiresIn * 1000).toISOString()
      : null
    checkVersion(expected)
    try {
      await checkedRead(request, url, AbortSignal.any([signal, AbortSignal.timeout(30000)]), source)
    } catch (error) {
      objects.delete(cacheId)
      throw error
    }
    checkVersion(expected)
    return { url, expiresAt }
  }
  // Concurrent jobs may share an upload. Stop the transfer only when its last
  // consumer cancels, or the user replaces the destination.
  async function link(file, expected, signal) {
    checkVersion(expected)
    signal?.throwIfAborted()
    const key = expected + ":" + file.id
    let flight = pending.get(key)
    if (!flight) {
      const controller = new AbortController()
      const timeout = AbortSignal.timeout(300000)
      const promise = generate(file, expected, AbortSignal.any([controller.signal, timeout]))
      flight = { controller, promise, users: 0 }
      pending.set(key, flight)
    }
    flight.users++
    let cancel
    try {
      const result = await new Promise((resolve, reject) => {
        cancel = () => reject(signal.reason)
        signal?.addEventListener("abort", cancel, { once: true })
        flight.promise.then(resolve, reject)
      })
      checkVersion(expected)
      signal?.throwIfAborted()
      return result
    } catch (error) {
      checkVersion(expected)
      if (error.name === "StudioError") throw error
      storageError("生成外链失败")
    } finally {
      signal?.removeEventListener("abort", cancel)
      if (!--flight.users && pending.get(key) === flight) {
        pending.delete(key)
        flight.controller.abort()
      }
    }
  }
  async function manualLink(body, res) {
    checkVersion(body.version)
    const controller = new AbortController()
    const cancel = () => controller.abort()
    res.once("close", cancel)
    try {
      return await link(library.file(body.assetId), body.version, controller.signal)
    } finally {
      res.off("close", cancel)
    }
  }
  function handle({ method, path, body, res }) {
    if (path === "/api/object-storage") {
      if (method === "GET") return view()
      if (method === "DELETE") {
        checkVersion(body.version)
        return update(null, null)
      }
      if (method === "PUT") {
        const { next, keys } = readInput(body, true)
        return update(next, keys)
      }
    }
    if (method === "POST" && path === "/api/object-storage/test") return check(body)
    if (method === "POST" && path === "/api/object-storage/link") return manualLink(body, res)
  }
  return { handle, describe, link, checkVersion, view, invalidate }
}
