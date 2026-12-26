import { createLibrary } from "./library.js"
import { transaction } from "./errors.js"
import { randomUUID, createHash } from "node:crypto"
import { lstatSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import {
  applyCanvasDocumentOperations,
  createCanvasDocuments,
  readCanvasDocumentSnapshot,
} from "../modules/canvas/canvas-document.js"
import { stringifyStableJson } from "../shared/stable-json-stringify.js"

const fail = (code) => {
  throw Object.assign(new Error(code), { code })
}
const conflict = () => fail("CANVAS_DOCUMENT_CONFLICT")
const invalid = () => fail("CANVAS_DOCUMENT_VALIDATION_ERROR")
const empty = () => ({ version: 1, nodes: [], edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 } })

function initialise(db) {
  db.exec("PRAGMA busy_timeout = 4000")
  return transaction(db, () => {
    const version = db.prepare("PRAGMA user_version").get().user_version
    if (version === 0 && !db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()) {
      db.exec(`
        CREATE TABLE studio_workspace (id TEXT PRIMARY KEY) STRICT;
        CREATE TABLE projects (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, project_type TEXT NOT NULL,
          state_version INTEGER NOT NULL, snapshot TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL, sequence INTEGER NOT NULL UNIQUE,
          deleted_at TEXT
        ) STRICT;
        CREATE TABLE project_commands (
          sequence INTEGER PRIMARY KEY, request_id TEXT NOT NULL UNIQUE,
          fingerprint TEXT NOT NULL, document_id TEXT NOT NULL
        ) STRICT;
        PRAGMA user_version = 1;
      `)
      db.prepare("INSERT INTO studio_workspace VALUES (?)").run(randomUUID())
    } else if (version !== 1) {
      throw new Error("无法识别项目库版本，请使用匹配的 Studio 版本。")
    }
    const rows = db.prepare("SELECT id FROM studio_workspace").all()
    if (rows.length !== 1) throw new Error("本地工作空间信息不完整。")
    return rows[0].id
  })
}

const columns =
  "id, title, cover_id AS coverAssetId, project_type AS projectType, state_version AS stateVersion, created_at AS createdAt, updated_at AS updatedAt"
const summary = (row) => ({
  id: row.id,
  title: row.title,
  projectType: row.projectType,
  coverAssetId: row.coverAssetId ?? null,
  stateVersion: row.stateVersion,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

function replaceReferences(db, id, { snapshot, relations }, library, coverId) {
  const ids = new Set(relations.assets.map((entry) => entry.assetId))
  if (coverId) ids.add(coverId)
  for (const assetId of ids) {
    try {
      library.file(assetId)
    } catch {
      fail("CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE")
    }
  }
  for (const entry of relations.tasks) {
    const job =
      db.prepare("SELECT name FROM sqlite_schema WHERE name='studio_jobs'").get() &&
      db.prepare("SELECT id FROM studio_jobs WHERE id=? AND document_id=?").get(entry.taskId, id)
    if (!job) fail("CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE")
  }
  for (const node of snapshot.nodes) {
    const { mediaId, taskId } = node.data
    if (
      mediaId &&
      !db.prepare("SELECT id FROM assets WHERE id=? AND task_id=? AND deleted IS NULL").get(mediaId, taskId)
    )
      fail("CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE")
  }
  if (snapshot.nodes.some((n) => n.data.artifactReference)) {
    fail("CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE")
  }
  db.prepare("DELETE FROM project_assets WHERE project_id = ?").run(id)
  const add = db.prepare("INSERT INTO project_assets VALUES (?, ?)")
  for (const assetId of ids) add.run(id, assetId)
}

function projectStore(db, library, services) {
  function read(id, metadataOnly = false) {
    const row = db
      .prepare(
        `SELECT ${columns}${metadataOnly ? "" : ", snapshot"} FROM projects WHERE id = ? AND deleted_at IS NULL`,
      )
      .get(id)
    if (!row) fail("CANVAS_DOCUMENT_NOT_FOUND")
    if (metadataOnly) return summary(row)
    return { ...summary(row), snapshot: readCanvasDocumentSnapshot(JSON.parse(row.snapshot)).snapshot }
  }

  // Keep one receipt per edit, without duplicating manuscript text in the log.
  // Retries after another edit return the latest committed project, never a stale snapshot.
  function write(operation, input, execute) {
    const fingerprint = createHash("sha256")
      .update(stringifyStableJson([operation, input]))
      .digest("hex")
    return transaction(db, () => {
      const receipt = db
        .prepare("SELECT document_id, fingerprint FROM project_commands WHERE request_id = ?")
        .get(input.idempotencyKey)
      const id = receipt?.document_id ?? input.documentId ?? randomUUID()
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) conflict()
      } else {
        const { lastInsertRowid } = db
          .prepare("INSERT INTO project_commands (request_id, fingerprint, document_id) VALUES (?, ?, ?)")
          .run(input.idempotencyKey, fingerprint, id)
        execute(id, lastInsertRowid, new Date().toISOString())
      }
      return operation === "delete"
        ? { replayed: Boolean(receipt), id }
        : { replayed: Boolean(receipt), item: read(id) }
    })
  }

  return {
    list({ limit, cursor }) {
      if (cursor != null && (!/^[1-9]\d*$/.test(cursor) || !Number.isSafeInteger(Number(cursor)))) invalid()
      const rows = db
        .prepare(
          `SELECT ${columns}, sequence FROM projects WHERE deleted_at IS NULL
        AND sequence < ? ORDER BY sequence DESC LIMIT ?`,
        )
        .all(cursor == null ? Number.MAX_SAFE_INTEGER : Number(cursor), limit + 1)
      const hasMore = rows.length > limit
      return {
        items: rows.slice(0, limit).map(summary),
        hasMore,
        nextCursor: hasMore ? String(rows[limit - 1].sequence) : null,
      }
    },
    get({ documentId, metadataOnly }) {
      return { item: read(documentId, metadataOnly) }
    },
    create(input) {
      return write("create", input, (id, sequence, now) => {
        replaceReferences(db, id, input, library)
        db.prepare(
          `INSERT INTO projects (id, title, project_type, state_version, snapshot, created_at, updated_at, sequence)
          VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
        ).run(id, input.title, input.projectType, JSON.stringify(input.snapshot), now, now, sequence)
        if (input.draft) services.work.saveBrief(id, input.draft)
      })
    },
    update(input) {
      return write("update", input, (id, sequence, now) => {
        const project = read(id)
        if (project.stateVersion !== input.expectedStateVersion) conflict()
        const cover = input.coverAssetProvided ? input.coverAssetId : project.coverAssetId
        if (cover) {
          try {
            if (library.file(cover).type !== "image") fail("CANVAS_DOCUMENT_COVER_UNAVAILABLE")
          } catch {
            fail("CANVAS_DOCUMENT_COVER_UNAVAILABLE")
          }
        }
        const next = input.operations ? applyCanvasDocumentOperations(project.snapshot, input.operations) : input
        if (next.snapshot || input.coverAssetProvided)
          replaceReferences(
            db,
            id,
            next.snapshot ? next : readCanvasDocumentSnapshot(project.snapshot),
            library,
            cover,
          )
        db.prepare(
          `UPDATE projects SET title = ?, cover_id = ?, snapshot = ?, state_version = state_version + 1, updated_at = ?, sequence = ?
          WHERE id = ?`,
        ).run(
          input.title ?? project.title,
          cover,
          JSON.stringify(next.snapshot ?? project.snapshot),
          now,
          sequence,
          id,
        )
      })
    },
    delete(input) {
      return write("delete", input, (id, sequence, now) => {
        if (services.jobs?.active(id).length) conflict()
        if (read(id, true).stateVersion !== input.expectedStateVersion) conflict()
        db.prepare(
          "UPDATE projects SET deleted_at = ?, updated_at = ?, state_version = state_version + 1, sequence = ? WHERE id = ?",
        ).run(now, now, sequence, id)
      })
    },
  }
}

// The desktop host chooses a private directory. Callers supply project data only.
export function openStudioProjects(directory, { extend } = {}) {
  if (typeof directory !== "string" || !directory.trim()) throw new TypeError("请指定个人项目目录。")
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  if (!lstatSync(directory).isDirectory()) throw new Error("个人项目目录不可用。")
  const file = join(directory, "studio.sqlite")
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat && !stat.isFile()) throw new Error("本地项目库必须是普通文件。")
  const db = new DatabaseSync(file)
  try {
    const id = initialise(db)
    if (
      !db
        .prepare("PRAGMA table_info(projects)")
        .all()
        .some((column) => column.name === "cover_id")
    ) {
      db.exec("ALTER TABLE projects ADD COLUMN cover_id TEXT")
    }
    const library = createLibrary(db, directory)
    const services = extend?.(db, library) ?? {}
    const documents = createCanvasDocuments({ store: projectStore(db, library, services) })
    const context = { user: { id }, workspace: { id, type: "personal" } }
    const bind = (input) => {
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        ["actor", "user", "workspace", "workspaceId", "userId", "teamId"].some((key) => Object.hasOwn(input, key))
      )
        invalid()
      return { ...input, ...context }
    }
    return Object.freeze({
      library,
      workspaceId: id,
      ...services,
      list: async (input = {}) => documents.list(bind(input)),
      get: async (input, options) => documents.get(bind(input), options),
      create: async (input) =>
        documents.create({
          snapshot: empty(),
          ...bind(input),
          ...(input?.draft ? { draft: services.work.validateDraft(input.draft) } : {}),
        }),
      update: async (input) => documents.update(bind(input)),
      delete: async (input) => documents.delete(bind(input)),
      close: () => db.close(),
    })
  } catch (error) {
    db.close()
    throw error
  }
}
