import { createHash } from "node:crypto"
import { validate, text } from "./errors.js"

export const catalogLimit = 6 * 1024 * 1024
export const hashBytes = (data) => createHash("sha256").update(data).digest("hex")
const categories = { ecommerce: "电商", ai_comic: "漫剧", general: "通用" }
const fileTypes = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  mp4: "video/mp4",
  webm: "video/webm",
}

export function fileDescriptor(entry, field) {
  const name = entry[field]
  const video = field === "preview" && entry.mediaType === "video"
  const directory = field === "poster" ? "posters" : video ? "videos" : "images"
  // Only literal, catalogued object keys in the three distribution directories.
  // No URLs, escapes, arbitrary prefixes, query strings or credentials.
  const match = typeof name === "string" && /^([a-z]+)\/[A-Za-z0-9_-]{1,128}\.([a-z0-9]{3,4})$/.exec(name)
  const mimeType = match && fileTypes[match[2]]
  validate(
    match && match[1] === directory && mimeType?.startsWith(video ? "video/" : "image/"),
    "灵感素材路径不符合目录规范。",
  )
  const sha256 = entry[field + "Sha256"]
  validate(
    sha256 === undefined || (typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256)),
    "文件校验值无效。",
  )
  return { name, mimeType, sha256, limit: (field === "poster" ? 2 : video ? 96 : 16) * 1024 * 1024 }
}

function sourceLink(value) {
  if (!value) return undefined
  const url = new URL(text(value, 2048))
  validate(url.protocol === "https:" && !url.username && !url.password, "作品来源链接无效。")
  return url.href
}

// Accept the existing v2 static pack, but keep unrecognised metadata and all
// generation controls (endpoints, tools, keys, file paths) out of the UI.
export function parseInspirationManifest(raw) {
  validate(
    raw && raw.schemaVersion === 2 && Array.isArray(raw.entries) && raw.entries.length <= 2500,
    "灵感目录版本或数量不受支持。",
  )
  const ids = new Set()
  const entries = raw.entries.map((e) => {
    validate(
      e && typeof e.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(e.id) && !ids.has(e.id),
      "灵感编号缺失或重复。",
    )
    ids.add(e.id)
    validate(
      ["image", "video"].includes(e.mediaType) && Object.hasOwn(categories, e.domainCategory),
      "灵感分类不受支持。",
    )
    const poster = fileDescriptor(e, "poster"),
      preview = fileDescriptor(e, "preview")
    const dimensions = [e.width, e.height]
    const hasSize =
      dimensions.every((n) => Number.isInteger(n) && n > 0 && n <= 32768) &&
      e.width / e.height >= 0.15 &&
      e.width / e.height <= 7
    return {
      id: e.id,
      title: text(e.title, 200),
      prompt: text(e.prompt, 100000),
      mediaType: e.mediaType,
      domainCategory: e.domainCategory,
      featured: e.featured !== false,
      poster: poster.name,
      preview: preview.name,
      posterSha256: poster.sha256,
      previewSha256: preview.sha256,
      ...(hasSize ? { width: e.width, height: e.height } : {}),
      authorDisplayName: e.authorDisplayName ? text(e.authorDisplayName, 150) : undefined,
      sourceTitle: e.sourceTitle ? text(e.sourceTitle, 250) : undefined,
      sourceUrl: sourceLink(e.sourceUrl),
      publishedAt:
        typeof e.publishedAt === "string" && Number.isFinite(Date.parse(e.publishedAt))
          ? new Date(e.publishedAt).toISOString()
          : undefined,
    }
  })
  return { schemaVersion: 2, entries }
}

// The poster describes a shape, not a duration or a model setting.
// Pick only a supported frame and disclose any adjustment in the preview.
function frame(width, height) {
  if (!width || !height) return {}
  const ratios = ["16:9", "9:16", "1:1", "4:3", "3:4", "2:3", "3:2", "21:9"]
  const distance = (value) => {
    const [w, h] = value.split(":").map(Number)
    return Math.abs(Math.log((width * h) / (height * w)))
  }
  const ratio = ratios.reduce((best, r) => (distance(r) < distance(best) ? r : best))
  const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y))
  const divisor = gcd(width, height)
  return { output: { ratio }, posterRatio: width / divisor + ":" + height / divisor }
}

export function publicIdea(e, poster, preview) {
  return {
    id: "official-" + e.id,
    title: e.title,
    body: e.prompt,
    category: categories[e.domainCategory],
    media: e.mediaType,
    mode: e.mediaType,
    featured: e.featured,
    example: true,
    ...frame(e.width, e.height),
    poster,
    preview,
    width: e.width,
    height: e.height,
    author: e.authorDisplayName,
    sourceTitle: e.sourceTitle,
    sourceUrl: e.sourceUrl,
  }
}
