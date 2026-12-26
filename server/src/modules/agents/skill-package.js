import { createHash } from "node:crypto"
import { dump, JSON_SCHEMA, load } from "js-yaml"
import { validateSkillPackagePath } from "./skill-package-path.js"

const MAX_FILES = 50
const MAX_BYTES = 1024 * 1024
const MAX_FRONTMATTER_BYTES = 16 * 1024
const MAX_YAML_DEPTH = 20
const MAX_YAML_NODES = 2000
const textTypes = new Set(["application/json", "application/xml", "application/yaml", "application/x-yaml",
  "application/javascript", "application/ecmascript", "application/x-javascript", "application/x-sh",
  "application/toml", "application/sql", "application/graphql"])
const resources = new WeakMap()
const invalid = message => Object.assign(new Error(message ?? "Skill 包不符合标准包契约。"), {
  code: "VALIDATION_ERROR", reason: "INVALID_SKILL_PACKAGE"
})
const plain = value => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
const exact = (value, fields) => plain(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const freeze = (value, seen = new WeakSet()) => {
  if (value && typeof value === "object" && !seen.has(value)) {
    seen.add(value)
    Object.values(value).forEach(item => freeze(item, seen))
    Object.freeze(value)
  }
  return value
}
const mimeType = contentType => {
  if (typeof contentType !== "string" || contentType.length > 255 ||
    !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:[ \t]*;[\x20-\x7e]+)?$/iu.test(contentType)) throw invalid("Skill 包文件 contentType 无效。")
  return contentType.split(";", 1)[0].toLowerCase()
}
const decodeText = (bytes, type) => {
  if (!(type.startsWith("text/") || textTypes.has(type) || /\+(?:json|xml|yaml)$/u.test(type))) return null
  try {
    // Preserve a UTF-8 BOM in the resource view as well as the stored source bytes.
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
    return text.includes("\0") ? null : text
  } catch {
    return null
  }
}
const decodeFile = (file, remaining) => {
  if (typeof file.content !== "string") throw invalid("Skill 包文件内容必须是字符串。")
  let bytes
  if (file.encoding === "utf8") {
    if (file.content.length > remaining || !file.content.isWellFormed()) throw invalid("Skill 包 UTF-8 内容无效或超出大小预算。")
    if (file.content.includes("\0")) throw invalid("Skill 包 UTF-8 内容不能包含 NUL 字符；请使用 base64 保留原始字节。")
    bytes = Buffer.from(file.content, "utf8")
  } else if (file.encoding === "base64") {
    if (file.content.length > Math.ceil(remaining / 3) * 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(file.content)) throw invalid("Skill 包 base64 内容无效。")
    bytes = Buffer.from(file.content, "base64")
    if (bytes.toString("base64") !== file.content) throw invalid("Skill 包 base64 编码必须规范。")
  } else throw invalid("Skill 包文件 encoding 无效。")
  if (bytes.length > remaining) throw invalid("Skill 包解码后的文件总量不能超过 1 MiB。")
  return bytes
}

const validateMetadataGraph = metadata => {
  let nodes = 0
  const ancestors = new Set()
  const visit = (value, depth) => {
    if (++nodes > MAX_YAML_NODES) throw invalid("Skill 包 YAML 数据超出结构预算。")
    if (typeof value === "string" && !value.isWellFormed()) throw invalid("Skill 包 YAML 字符串必须是有效 Unicode。")
    if (typeof value === "string" && value.includes("\0")) throw invalid("Skill 包 YAML 字符串不能包含 NUL 字符。")
    if (typeof value === "number" && !Number.isFinite(value)) throw invalid("Skill 包 YAML 数值必须有限。")
    if (!value || typeof value !== "object") return
    if (depth >= MAX_YAML_DEPTH) throw invalid("Skill 包 YAML 数据超出结构预算。")
    if ((!plain(value) && !Array.isArray(value)) || ancestors.has(value)) throw invalid("Skill 包 YAML 不能含循环或自定义对象。")
    ancestors.add(value)
    for (const [key, child] of Object.entries(value)) {
      visit(key, depth + 1)
      visit(child, depth + 1)
    }
    ancestors.delete(value)
  }
  visit(metadata, 0)
}

const readMain = content => {
  const document = content.startsWith("\ufeff") ? content.slice(1) : content
  const opening = /^---[ \t]*\r?\n/u.exec(document)
  if (!opening) throw invalid("SKILL.md 必须以 YAML frontmatter 开始。")
  const rest = document.slice(opening[0].length)
  const closing = /^---[ \t]*(?:\r?\n|$)/mu.exec(rest)
  if (!closing) throw invalid("SKILL.md 缺少 frontmatter 结束标记。")
  const yaml = rest.slice(0, closing.index)
  if (Buffer.byteLength(yaml, "utf8") > MAX_FRONTMATTER_BYTES || /^\.\.\.(?:[ \t]*(?:#.*)?)?\r?$/mu.test(yaml)) {
    throw invalid("Skill 包 YAML frontmatter 过大或包含多个文档。")
  }
  let depth = 0
  let nodes = 0
  let metadata
  try {
    metadata = load(yaml, {
      schema: JSON_SCHEMA,
      listener: event => {
        if (event === "open") {
          // A scalar/key inside the deepest collection adds one parser frame.
          if (++depth > MAX_YAML_DEPTH + 1 || ++nodes > MAX_YAML_NODES) throw invalid("Skill 包 YAML 数据超出结构预算。")
        } else if (event === "close") depth--
      }
    })
  } catch {
    throw invalid("Skill 包 YAML frontmatter 无效或超出结构预算。")
  }
  validateMetadataGraph(metadata)
  if (!plain(metadata) || typeof metadata.name !== "string" || metadata.name.length > 64 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(metadata.name) || typeof metadata.description !== "string" ||
    !metadata.description.trim() || Array.from(metadata.description).length > 1024) throw invalid("Skill 包必须含有效的 name 和 description。")
  const body = rest.slice(closing.index + closing[0].length)
  if (Array.from(body).some(character => {
    const point = character.codePointAt(0)
    return (point < 32 && ![9, 10, 13].includes(point)) || point === 127
  })) throw invalid("Skill 包主正文不能包含控制字符。")
  const instruction = body.trim()
  if (!instruction || Array.from(instruction).length > 32000) throw invalid("Skill 包主正文必须为 1 至 32000 个 Unicode 码点。")
  return { metadata, instruction }
}

const validateFilePaths = files => {
  const paths = new Map()
  const nodes = new Map()
  for (const file of files) {
    const path = validateSkillPackagePath(file.path)
    const folded = path.toLowerCase()
    if (paths.has(folded)) throw invalid("Skill 包不能包含重复或大小写冲突路径。")
    paths.set(folded, path)
    const segments = path.split("/")
    for (let index = 1; index <= segments.length; index++) {
      const prefix = segments.slice(0, index).join("/")
      const key = prefix.toLowerCase()
      const kind = index === segments.length ? "file" : "directory"
      const existing = nodes.get(key)
      if (existing && (existing.path !== prefix || existing.kind !== kind)) throw invalid("Skill 包不能包含文件目录或大小写冲突。")
      nodes.set(key, { path: prefix, kind })
    }
  }
}

export const readSkillPackage = source => {
  if (!exact(source, ["schemaVersion", "entrypoint", "files"]) || source.schemaVersion !== 1 || source.entrypoint !== "SKILL.md" ||
    !Array.isArray(source.files) || source.files.length < 1 || source.files.length > MAX_FILES ||
    !source.files.every(file => exact(file, ["path", "encoding", "content", "contentType"]))) throw invalid()
  validateFilePaths(source.files)
  const main = source.files.find(file => file.path === "SKILL.md")
  if (!main || main.encoding !== "utf8" || mimeType(main.contentType) !== "text/markdown") throw invalid("包根目录必须包含 UTF-8 Markdown 文件 SKILL.md。")
  let totalBytes = 0
  const fileResources = new Map()
  const manifest = source.files.map(file => {
    const type = mimeType(file.contentType)
    const bytes = decodeFile(file, MAX_BYTES - totalBytes)
    totalBytes += bytes.length
    const text = decodeText(bytes, type)
    const entry = { path: file.path, encoding: file.encoding, contentType: file.contentType, bytes: bytes.length,
      sha256: hash(bytes), textReadable: text !== null }
    fileResources.set(file.path, { entry, text })
    return entry
  }).sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0)
  const { metadata, instruction } = readMain(main.content)
  // Hash the versioned byte identity, not JSON/source order or the transport encoding.
  const digest = hash(JSON.stringify({ schemaVersion: 1, entrypoint: "SKILL.md", files: manifest.map(file => ({
    path: file.path, contentType: file.contentType, bytes: file.bytes, sha256: file.sha256
  })) }))
  const compiled = freeze({ source: { schemaVersion: 1, entrypoint: "SKILL.md", files: source.files.map(file => ({ ...file })) },
    metadata, instruction, manifest, digest })
  resources.set(compiled, fileResources)
  return compiled
}

export const readSkillPackageResource = (compiled, { path, offset = 0, limit = 12000 } = {}) => {
  validateSkillPackagePath(path)
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 20000) throw invalid("Skill 包资源读取范围无效。")
  const resource = resources.get(compiled)?.get(path)
  if (!resource) throw invalid("Skill 包资源不存在或包尚未编译。")
  const { entry, text } = resource
  if (text === null) return { path, fileHash: entry.sha256, contentType: entry.contentType, bytes: entry.bytes, textReadable: false }
  const characters = Array.from(text)
  if (offset > characters.length) throw invalid("Skill 包资源 offset 超出正文范围。")
  const end = Math.min(offset + limit, characters.length)
  return { path, fileHash: entry.sha256, content: { text: characters.slice(offset, end).join(""), start: offset, end,
    totalCharacters: characters.length, complete: offset === 0 && end === characters.length, hasMore: end < characters.length } }
}

export const createLegacySkillPackage = ({ id, description, instruction } = {}) => {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_]{0,63}$/u.test(id) || typeof instruction !== "string") throw invalid()
  const name = id.replace(/_+/gu, "-").replace(/-+$/u, "")
  const yaml = dump({ name, description }, { schema: JSON_SCHEMA, noRefs: true, lineWidth: -1, forceQuotes: true })
  const compiled = readSkillPackage({ schemaVersion: 1, entrypoint: "SKILL.md", files: [{ path: "SKILL.md", encoding: "utf8",
    contentType: "text/markdown", content: `---\n${yaml}---\n${instruction}` }] })
  if (compiled.instruction !== instruction) throw invalid("旧 Skill 正文必须保留原有规范化内容。")
  return compiled
}
