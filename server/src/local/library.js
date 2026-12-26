import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { mkdirSync, lstatSync, unlinkSync, writeFileSync, readFileSync } from "node:fs"
import { zipSync } from "fflate"
import { iso, problem, validate, pageNumber, transaction, text } from "./errors.js"

const formats = new Map(
  Object.entries({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "video/x-matroska": "mkv",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/aac": "aac",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/webm": "webm",
    "audio/flac": "flac",
  }),
)
export const uploadLimit = 512 * 1024 * 1024
export function detectFormat(data, requested = "") {
  const chunk = data.subarray(0, 32).toString("latin1")
  const audio = requested.startsWith("audio/")
  const is = (offset, s) => chunk.startsWith(s, offset)
  if (is(0, "\x89PNG\r\n\x1a\n")) return "image/png"
  if (is(0, "\xff\xd8\xff")) return "image/jpeg"
  if (is(0, "GIF87a") || is(0, "GIF89a")) return "image/gif"
  if (is(0, "RIFF") && is(8, "WEBP")) return "image/webp"
  if (is(0, "RIFF") && is(8, "WAVE")) return "audio/wav"
  if (is(0, "OggS")) return "audio/ogg"
  if (is(0, "fLaC")) return "audio/flac"
  if (is(0, "ID3") || (data[0] === 255 && (data[1] & 224) === 224))
    return requested === "audio/aac" ? "audio/aac" : "audio/mpeg"
  if (is(0, "\x1a\x45\xdf\xa3"))
    return audio ? "audio/webm" : requested === "video/x-matroska" ? requested : "video/webm"
  if (is(4, "ftyp")) {
    if (is(8, "avif") || is(8, "avis")) return "image/avif"
    if (is(8, "qt  ")) return "video/quicktime"
    return audio || is(8, "M4A ") ? "audio/mp4" : "video/mp4"
  }
  problem("无法识别素材格式，请选择有效的图片、音频或视频。", 415)
}
const cleaned = (name) =>
  String(name || "素材")
    .normalize("NFC")
    .replace(/[\x00-\x1f\x7f/\\:*?"<>|]/gu, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 170) || "素材"
function mediaName(name, ext) {
  const base = cleaned(name).replace(/\.[a-zA-Z0-9]{1,8}$/, "")
  return base + "." + ext
}

export function createLibrary(db, directory) {
  const folder = join(directory, "media")
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  if (!lstatSync(folder).isDirectory()) throw new Error("素材目录不可用。")
  db.exec(`
    CREATE TABLE IF NOT EXISTS assets(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
      source TEXT NOT NULL, favorite INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL,
      used TEXT NOT NULL, deleted TEXT, task_id TEXT, document_id TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS library_items ON assets(deleted,created DESC);
    CREATE TABLE IF NOT EXISTS subjects(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, asset_id TEXT NOT NULL REFERENCES assets(id),
      favorite INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL,
      creation_key TEXT UNIQUE, description TEXT NOT NULL DEFAULT '', prompt TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]'
    ) STRICT;
    CREATE TABLE IF NOT EXISTS project_assets (
      project_id TEXT NOT NULL, asset_id TEXT NOT NULL REFERENCES assets(id),
      PRIMARY KEY(project_id,asset_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS project_asset_refs ON project_assets(asset_id);
  `)
  const url = (id) => "/api/media/" + id
  const item = (row) => ({
    id: row.id,
    originalName: row.name,
    type: row.mime.split("/")[0],
    mimeType: row.mime,
    size: row.size,
    createdAt: row.created,
    lastUsedAt: row.used,
    publicUrl: url(row.id),
    source: row.source,
    sourceCategory: row.source,
    storagePinned: !!row.favorite,
    taskId: row.task_id,
    mediaId: row.task_id ? row.id : null,
  })
  function file(id, includeHidden = false) {
    validate(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id), "素材编号无效。")
    const row = db.prepare("SELECT * FROM assets WHERE id = ?").get(id)
    if (!row || (!includeHidden && row.deleted)) problem("找不到这份素材。", 404, "ASSET_NOT_FOUND")
    const path = join(folder, id + "." + formats.get(row.mime))
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat?.isFile() || stat.size !== row.size) problem("找不到原文件或文件已变更。", 404, "ASSET_FILE_MISSING")
    return { ...item(row), path }
  }
  function add(bytes, name, mime, { taskId = null, documentId = null, source = "uploaded" } = {}) {
    if (!bytes?.length || bytes.length > uploadLimit) problem("文件为空或超过 512 MiB。", 413)
    const type = detectFormat(bytes, mime)
    if (mime && /^(image|audio|video)\//.test(mime))
      validate(mime.split("/")[0] === type.split("/")[0], "媒体内容和声明的格式不匹配。")
    const id = randomUUID(),
      ext = formats.get(type),
      created = iso()
    const path = join(folder, id + "." + ext)
    writeFileSync(path, bytes, { flag: "wx", mode: 0o600 })
    try {
      const row = db
        .prepare(
          "INSERT INTO assets(id,name,mime,size,source,created,used,task_id,document_id) VALUES(?,?,?,?,?,?,?,?,?) RETURNING *",
        )
        .get(id, mediaName(name, ext), type, bytes.length, source, created, created, taskId, documentId)
      return item(row)
    } catch (error) {
      unlinkSync(path)
      throw error
    }
  }
  function list(query = {}) {
    const page = pageNumber(query.page, 1, 10000000),
      limit = pageNumber(query.limit, 40)
    const conditions = ["deleted IS NULL"],
      values = []
    if (["image", "audio", "video"].includes(query.type)) {
      conditions.push("mime LIKE ?")
      values.push(query.type + "/%")
    }
    if (["uploaded", "generated"].includes(query.source)) {
      conditions.push("source=?")
      values.push(query.source)
    }
    if (query.favorite === "favorited") conditions.push("favorite=1")
    if (query.search?.trim()) {
      conditions.push("instr(lower(name),lower(?))>0")
      values.push(query.search.trim())
    }
    const where = conditions.join(" AND ")
    const total = db.prepare("SELECT count(*) AS n FROM assets WHERE " + where).get(...values).n
    const items = db
      .prepare("SELECT * FROM assets WHERE " + where + " ORDER BY created DESC,rowid DESC LIMIT ? OFFSET ?")
      .all(...values, limit, (page - 1) * limit)
      .map(item)
    const usage = db.prepare("SELECT coalesce(sum(size),0) AS usedBytes FROM assets WHERE deleted IS NULL").get()
    return { items, page, limit, total, totalPages: Math.ceil(total / limit), hasMore: page * limit < total, usage }
  }
  function edit(id, changes) {
    file(id)
    if (changes.favorite != null) validate(typeof changes.favorite === "boolean")
    const row = db
      .prepare("UPDATE assets SET favorite=coalesce(?,favorite), used=coalesce(?,used) WHERE id=? RETURNING *")
      .get(changes.favorite == null ? null : Number(changes.favorite), changes.used ? iso() : null, id)
    return { asset: item(row), success: true }
  }
  function usage(ids) {
    validate(Array.isArray(ids) && ids.length && ids.length <= 500)
    return {
      items: [...new Set(ids)].map((assetId) => {
        file(assetId)
        const subjects = db
          .prepare(
            "SELECT id,name,category AS type,'asset' AS source,'primary' AS relation FROM subjects WHERE asset_id=?",
          )
          .all(assetId)
        const projects = db
          .prepare(
            "SELECT title FROM projects JOIN project_assets ON projects.id=project_id WHERE asset_id=? AND deleted_at IS NULL",
          )
          .all(assetId)
          .map((r) => r.title)
        if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='studio_inputs'").get()) {
          const used = db
            .prepare(
              "SELECT title FROM projects JOIN studio_inputs ON projects.id=studio_inputs.document_id WHERE asset_id=? AND deleted_at IS NULL",
            )
            .all(assetId)
          projects.push(...used.map((r) => r.title))
        }
        if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='ideas'").get()) {
          projects.push(
            ...db
              .prepare(
                "SELECT title FROM ideas WHERE asset_id=? OR EXISTS(SELECT 1 FROM json_each(inputs,'$.assets') WHERE json_extract(value,'$.id')=?)",
              )
              .all(assetId, assetId)
              .map((r) => "灵感 · " + r.title),
          )
        }
        return { assetId, subjects, subjectCount: subjects.length, projects }
      }),
    }
  }
  function remove(ids) {
    return transaction(db, () => {
      const { items } = usage(ids)
      for (const entry of items) {
        if (entry.subjectCount || entry.projects.length)
          problem(
            "素材仍用于" +
              (entry.projects.length
                ? "项目「" + entry.projects[0] + "」"
                : "主体「" + entry.subjects[0].name + "」") +
              "，请先解除引用。",
            409,
            "ASSET_IN_USE",
          )
      }
      for (const id of ids) db.prepare("UPDATE assets SET deleted=? WHERE id=?").run(iso(), id)
      return { deletedCount: items.length }
    })
  }
  function archive(ids) {
    validate(Array.isArray(ids) && ids.length && ids.length <= 500, "请选择要下载的素材。")
    const files = ids.map((id) => file(id))
    if (files.reduce((sum, f) => sum + f.size, 0) > 512 * 1024 * 1024)
      problem("压缩包超过 512 MiB，请分批下载。", 413)
    return zipSync(
      Object.fromEntries(
        files.map((f, i) => [String(i + 1).padStart(3, "0") + "-" + cleaned(f.originalName), readFileSync(f.path)]),
      ),
      { level: 0 },
    )
  }
  const subjectItem = (row) => ({
    id: row.id,
    assetId: row.asset_id,
    name: row.name,
    category: row.category,
    type: row.category,
    mediaKind: row.mime.split("/")[0],
    mediaType: row.mime.split("/")[0],
    source: "asset",
    stateVersion: row.version,
    isFavorite: !!row.favorite,
    description: row.description,
    tags: JSON.parse(row.tags),
    prompt: row.prompt,
    previewUrl: url(row.asset_id),
    isMine: true,
  })
  const joinSubjects = "SELECT s.*,a.mime FROM subjects s JOIN assets a ON a.id=s.asset_id WHERE a.deleted IS NULL"
  function subject(id) {
    const row = db.prepare(joinSubjects + " AND s.id=?").get(id)
    if (!row) problem("主体不存在。", 404)
    return subjectItem(row)
  }
  function subjects(query = {}) {
    const limit = pageNumber(query.limit, 48),
      offset = Number(query.cursor ?? 0)
    validate(Number.isSafeInteger(offset) && offset >= 0)
    const values = [],
      clauses = []
    if (query.category && query.category !== "all") {
      clauses.push("s.category=?")
      values.push(query.category)
    }
    if (query.search) {
      clauses.push("instr(lower(s.name),lower(?))>0")
      values.push(query.search)
    }
    if (query.favoriteOnly) clauses.push("s.favorite=1")
    const rows = db
      .prepare(
        joinSubjects +
          clauses.map((s) => " AND " + s).join("") +
          " ORDER BY s.created DESC,s.rowid DESC LIMIT ? OFFSET ?",
      )
      .all(...values, limit + 1, offset)
    return {
      items: rows.slice(0, limit).map(subjectItem),
      nextCursor: rows.length > limit ? String(offset + limit) : null,
    }
  }
  function addSubject(input) {
    const asset = file(input.assetId),
      id = randomUUID()
    const allowed = { image: ["character", "scene", "prop", "other"], audio: ["voice", "other"], video: ["other"] }
    validate(allowed[asset.type].includes(input.category), "素材与主体类型不匹配。")
    const previous = db.prepare("SELECT * FROM subjects WHERE creation_key=?").get(text(input.key))
    if (previous) {
      validate(
        previous.asset_id === input.assetId &&
          previous.name === input.name.trim() &&
          previous.category === input.category,
      )
      return subject(previous.id)
    }
    db.prepare("INSERT INTO subjects(id,asset_id,name,category,created,creation_key) VALUES(?,?,?,?,?,?)").run(
      id,
      input.assetId,
      text(input.name),
      input.category,
      iso(),
      input.key,
    )
    return subject(id)
  }
  function editSubject(id, input, remove = false) {
    const item = subject(id)
    if (item.stateVersion !== input.stateVersion) problem("主体已被修改，请刷新后重试。", 409, "SUBJECT_CONFLICT")
    if (remove) {
      db.prepare("DELETE FROM subjects WHERE id=?").run(id)
      return { id }
    }
    db.prepare("UPDATE subjects SET favorite=?,name=?,version=version+1 WHERE id=?").run(
      Number(input.isFavorite ?? item.isFavorite),
      text(input.name ?? item.name),
      id,
    )
    return subject(id)
  }
  return { add, list, file, edit, usage, remove, archive, subject, subjects, addSubject, editSubject }
}
