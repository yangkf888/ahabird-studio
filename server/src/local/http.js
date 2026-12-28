// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { createAgentBridge } from "./agent-bridge.js"
import { createInspirationCatalog } from "./official-inspiration.js"
import { createPosters } from "./posters.js"
import { extendStudio } from "./studio.js"
import { backupWorkspace } from "./backup.js"
import { createServer } from "node:http"
import { readFile, stat } from "node:fs/promises"
import { join, extname, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { randomUUID } from "node:crypto"
import { openStudioProjects } from "./projects.js"
import { uploadLimit } from "./library.js"
import { streamFile, transformVideo } from "./media.js"
import { problem, validate, pageNumber } from "./errors.js"
import { studioSkills } from "../modules/agents/studio-skills.js"

const webRoot = fileURLToPath(new URL("../../../web/dist", import.meta.url))
const localRoot = fileURLToPath(new URL("../../../.local", import.meta.url))
const rigPath = join(localRoot, "director/models/ue-mannequin-retopology.glb")
const types = {
  ".sha256": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".zip": "application/zip",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".glb": "model/gltf-binary",
}
const errorCopy = {
  CANVAS_DOCUMENT_NOT_FOUND: [404, "此项目不存在或已被删除。"],
  CANVAS_DOCUMENT_CONFLICT: [409, "项目有更新，请重新打开后再保存。"],
  CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE: [409, "引用的素材或文稿不可用。"],
  CANVAS_DOCUMENT_COVER_UNAVAILABLE: [409, "请选择有效的图片作为封面。"],
  CANVAS_DOCUMENT_VALIDATION_ERROR: [400, "画布内容无法保存，请检查节点和项目名称。"],
}
const json = (res, data, status = 200) => {
  const raw = JSON.stringify(data)
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
  res.end(raw)
}
async function readBody(req, max) {
  if (Number(req.headers["content-length"]) > max) problem("上传内容过大。", 413)
  const chunks = []
  let size = 0
  for await (const data of req) {
    if ((size += data.length) > max) problem("上传内容过大。", 413)
    chunks.push(data)
  }
  return Buffer.concat(chunks)
}

async function serveApp(req, res, path) {
  let file = resolve(webRoot, "." + path)
  if (!file.startsWith(webRoot + sep) && file !== webRoot) problem("路径不可用。", 404)
  if (path.endsWith("/")) file = join(file, "index.html")
  if (!extname(file)) file = join(webRoot, "index.html")
  if (path === "/director-desk/models/ue-mannequin-retopology.glb") file = rigPath
  if (/^\/audio\/(voices|dialects)\/speech-31-v1\/[a-zA-Z0-9_.-]+\.mp3$/.test(path)) file = join(localRoot, path)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) problem("没有找到页面资源，请检查前端构建。", 404)
  return streamFile(req, res, {
    path: file,
    size: info.size,
    mimeType: types[extname(file)] || "application/octet-stream",
  })
}

export function createStudioServer({ directory, extend = extendStudio, instance, inspiration, container }) {
  const studio = openStudioProjects(directory, { extend })
  const bridge = createAgentBridge(studio, directory, container)
  const lib = studio.library
  const posters = createPosters()
  const catalog = createInspirationCatalog(directory, inspiration)
  const localMedia = Promise.all([
    stat(rigPath)
      .then((s) => s.isFile())
      .catch(() => false),
    stat(join(localRoot, "audio/voices/speech-31-v1"))
      .then((s) => s.isDirectory())
      .catch(() => false),
  ]).then(([localRig, voicePreviews]) => ({ localRig, voicePreviews }))
  const archives = new Map()
  let backingUp = null
  function bundle(ids) {
    const unique = [...new Set(ids)]
    validate(unique.length && unique.length <= 500, "没有可打包的本地素材。")
    const total = unique.reduce((n, id) => n + lib.file(id).size, 0)
    validate(total <= 512 * 1024 * 1024, "素材超过 512 MiB，请分批下载。")
    const expires = Date.now() + 10 * 60 * 1000,
      key = randomUUID()
    for (const [id, row] of archives) if (row.expires < Date.now()) archives.delete(id)
    if (archives.size >= 128) archives.delete(archives.keys().next().value)
    archives.set(key, { ids: unique, expires })
    return { url: "/api/archive/" + key, fileName: "AhaBird.zip", includedCount: unique.length }
  }
  async function handle(req, res) {
    const loopback = "127.0.0.1:" + req.socket.localPort
    const host = container && req.headers.host === "localhost:" + req.socket.localPort ? req.headers.host : loopback
    const origin = "http://" + host
    res.setHeader("Cache-Control", "no-store")
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive")
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Referrer-Policy", "no-referrer")
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin")
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; media-src 'self' blob: data:; base-uri 'none'",
    )
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (["cross-site", "same-site"].includes(req.headers["sec-fetch-site"]) &&
        req.headers["sec-fetch-mode"] !== "navigate")
    )
      problem("请从本机打开 Studio。", 403)
    const method = req.method,
      read = method === "GET" || method === "HEAD"
    const url = new URL(req.url, origin)
    if (url.origin !== origin) problem("请求来源不匹配。", 403)
    const path = url.pathname
    if (path === "/mcp" || path === "/api/agent/invoke") return bridge.external(req, res, path, readBody, json)
    if (!path.startsWith("/api/")) {
      if (!read) problem("无效的操作。", 405)
      return serveApp(req, res, path)
    }
    const parts = path.slice(5).split("/")
    validate(parts.length <= 4 && parts.every((s) => /^[a-zA-Z0-9_.-]{1,160}$/.test(s)))
    const [area, id, action] = parts
    const query = Object.fromEntries(url.searchParams)
    if (area === "inspiration-media") {
      if (!read || parts.length !== 2) problem("灵感素材仅支持读取。", 405)
      const media = await catalog.media(id)
      res.setHeader("Cache-Control", "private, max-age=3600")
      return streamFile(req, res, media)
    }
    if (read && area === "posters" && id) return posters(lib.file(id), res, method === "HEAD")
    if (read && area === "media" && id) return streamFile(req, res, lib.file(id), query.download === "1")
    if (read && area === "archive" && id) {
      const row = archives.get(id)
      if (!row || row.expires < Date.now()) problem("下载已过期，请重新生成。", 410)
      const bytes = lib.archive(row.ids)
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="AhaBird.zip"',
      })
      res.end(bytes)
      return
    }
    if (
      req.headers["x-studio-client"] !== "local" ||
      (!read && req.headers.origin && req.headers.origin !== origin)
    )
      problem("请通过 Studio 操作。", 403)
    if (path === "/api/inspiration-catalog") {
      if (method !== "GET") problem("灵感目录仅支持读取。", 405)
      return json(res, await catalog.list(query.refresh === "1"))
    }
    if (path === "/api/assets" && method === "POST") {
      const name = decodeURIComponent(req.headers["x-filename"] || "素材")
      const asset = lib.add(await readBody(req, uploadLimit), name, req.headers["content-type"] || "")
      return json(res, {
        asset,
        assetId: asset.id,
        url: asset.publicUrl,
        fileUrl: asset.publicUrl,
        type: asset.type,
        success: true,
      })
    }
    let body = {}
    if (!read) {
      const raw = await readBody(req, 32 * 1024 * 1024)
      try {
        if (raw.length) body = JSON.parse(raw.toString("utf8"))
      } catch {
        problem("提交的内容不完整。")
      }
      validate(body && typeof body === "object" && !Array.isArray(body))
    }
    let result
    if (area === "agent") result = bridge.local({ path, method, origin: "http://" + loopback, body })
    else if (path === "/api/info" && read)
      result = {
        workspaceId: studio.workspaceId,
        skills: studioSkills.length,
        instance,
        creation: studio.models?.preferences?.(),
        ...(await localMedia),
      }
    else if (path === "/api/backup" && method === "POST") {
      if (!backingUp)
        backingUp = backupWorkspace(directory).finally(() => {
          backingUp = null
        })
      result = await backingUp
      if (container) result = { ...result, container }
    } else if (path === "/api/skills" && read && !studio.route) result = studioSkills
    else if (area === "projects" && !action) {
      if (!id && read) result = await studio.list({ limit: pageNumber(query.limit, 80, 100), cursor: query.cursor })
      if (!id && method === "POST") result = await studio.create(body)
      if (id && read) result = await studio.get({ documentId: id })
      if (id && method === "PATCH") result = await studio.update({ ...body, documentId: id })
      if (id && method === "DELETE") result = await studio.delete({ ...body, documentId: id })
    } else if (area === "projects" && action === "transform" && method === "POST") {
      result = await transformVideo(studio, id, body)
    } else if (area === "projects" && action === "bundle" && method === "POST") {
      const project = (await studio.get({ documentId: id })).item
      if (project.stateVersion !== body.expectedStateVersion) problem("画布内容已变更，请重试。", 409)
      validate(Array.isArray(body.nodeIds))
      result = bundle(
        project.snapshot.nodes
          .filter((n) => body.nodeIds.includes(n.id) && n.data.assetId)
          .map((n) => n.data.assetId),
      )
    } else if (path === "/api/bundles" && method === "POST") {
      validate(Array.isArray(body.assetIds))
      result = bundle(body.assetIds)
    } else if (area === "assets") {
      if (!id && read) result = lib.list(query)
      if (id && method === "PATCH") result = lib.edit(id, body)
      if (id && method === "DELETE") result = lib.remove([id])
      if (id === "remove" && method === "POST") result = lib.remove(body.assetIds)
      if (id === "usage" && method === "POST") result = lib.usage(body.assetIds)
    } else if (area === "subjects") {
      if (id === "search" && method === "POST") result = lib.subjects(body)
      if (!id && method === "POST") result = lib.addSubject(body)
      if (id && read) result = lib.subject(id)
      if (id && ["DELETE", "PATCH"].includes(method)) result = lib.editSubject(id, body, method === "DELETE")
    }
    if (result === undefined)
      result = await studio.route?.({ path, area, id, action, parts, method, read, body, query, studio, req, res })
    if (res.headersSent) return
    if (result === undefined) problem("接口不存在。", 404)
    json(res, result)
  }
  const server = createServer((req, res) =>
    handle(req, res).catch((error) => {
      if (res.headersSent || res.destroyed) {
        res.destroy()
        return
      }
      const known = errorCopy[error.code]
      const explicit = error.name === "StudioError"
      const [status, message] =
        known ?? (explicit ? [error.status, error.message] : [500, "本地操作失败，请检查磁盘和项目目录。"])
      if (status === 500)
        console.error(
          "Studio request error",
          error.name,
          error.code ?? "",
          error.stack?.split("\n").find((l) => l.trim().startsWith("at ")),
        )
      json(res, { message, code: known || explicit ? error.code : "STUDIO_ERROR" }, status)
    }),
  )
  server.on("close", () => {
    catalog.close()
    bridge.close()
    studio.dispose?.()
    studio.close()
  })
  return server
}
