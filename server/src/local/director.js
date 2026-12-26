import { problem, validate, iso, text } from "./errors.js"

export function createDirectorScenes(db, work) {
  db.exec(`CREATE TABLE IF NOT EXISTS director_scenes (
    document_id TEXT NOT NULL REFERENCES projects(id), node_id TEXT NOT NULL, version INTEGER NOT NULL,
    scene TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY(document_id,node_id)
  ) STRICT`)
  function lookup(id, nodeId) {
    return db.prepare("SELECT scene,version FROM director_scenes WHERE document_id=? AND node_id=?").get(id, nodeId)
  }
  return function handle({ id, read, method, query, body }) {
    work.project(id)
    const nodeId = text(read ? query.node : body.nodeId, 128)
    const snapshot = JSON.parse(db.prepare("SELECT snapshot FROM projects WHERE id=?").get(id).snapshot)
    validate(
      snapshot.nodes.some((node) => node.type === "director" && node.id === nodeId),
      "请先保存导演台节点。",
    )
    const stored = lookup(id, nodeId)
    if (read) return { version: stored?.version ?? 0, project: stored ? JSON.parse(stored.scene) : null }
    validate(method === "PUT")
    const scene = body.project
    validate(
      scene?.version === 1 &&
        Array.isArray(scene.assets) &&
        Array.isArray(scene.objects) &&
        Array.isArray(scene.cameras) &&
        typeof scene.scene?.backgroundColor === "string",
      "场景内容无效。",
    )
    const raw = JSON.stringify(scene)
    if (stored?.scene === raw) return { version: stored.version }
    if (body.version !== (stored?.version ?? 0))
      problem("其他窗口已修改导演台。请先导出当前场景，再重新打开。", 409, "STUDIO_SCENE_CONFLICT")
    db.prepare(
      `INSERT INTO director_scenes VALUES(?,?,?,?,?) ON CONFLICT(document_id,node_id)
        DO UPDATE SET version=excluded.version,scene=excluded.scene,updated=excluded.updated`,
    ).run(id, nodeId, body.version + 1, raw, iso())
    return { version: body.version + 1 }
  }
}
