import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { iso, validate, problem, text } from "./errors.js"
import { headers } from "./models.js"

// Optional adapter for a user-configured /audio/voices extension.
// Do not send a sample during preview, or silently forward it to another origin.
export function createVoices(db, library, models, request = fetch) {
  db.exec(`CREATE TABLE IF NOT EXISTS custom_voices (
    id TEXT PRIMARY KEY, creation_key TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    model TEXT NOT NULL, base_url TEXT NOT NULL, source_id TEXT NOT NULL, external_id TEXT,
    status TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT`)
  if (
    !db
      .prepare("PRAGMA table_info(custom_voices)")
      .all()
      .some((row) => row.name === "model_binding")
  )
    db.exec("ALTER TABLE custom_voices ADD COLUMN model_binding TEXT")
  const matches = (row, connection) =>
    row.model_binding
      ? row.model_binding === connection.binding
      : ["key-default", "key-override-audio"].includes(connection.groupId)
  db.prepare("UPDATE custom_voices SET status='uncertain' WHERE status='creating'").run()
  const item = (row) => ({
    id: row.id,
    name: row.name,
    voiceRef: "cloned:" + row.id,
    targetModel: "speech-31-v1",
    createdAt: row.created,
    status: row.status,
    errorCode: ["ready", "creating"].includes(row.status) ? null : "VOICE_CLONE_UNAVAILABLE",
  })
  const read = (id) => db.prepare("SELECT * FROM custom_voices WHERE id=?").get(id)
  function resolve(reference, connection) {
    const row = read(reference.slice("cloned:".length))
    if (
      !row ||
      row.status !== "ready" ||
      row.base_url !== connection.baseUrl ||
      row.model !== connection.model ||
      !matches(row, connection)
    )
      problem("请重新选择当前服务可用的音色。", 409)
    return row.external_id
  }
  async function handle({ method, read: reading, req, body }) {
    const settings = models.settings()
    if (!settings.cloneVoice || !settings.audio.length) problem("请先在模型设置中启用支持音色创建的接口。", 409)
    const connection = reading ? models.destination("audio") : models.resolve("audio")
    if (reading)
      return {
        items: db
          .prepare("SELECT * FROM custom_voices WHERE base_url=? AND model=? ORDER BY rowid DESC")
          .all(connection.baseUrl, connection.model)
          .filter((row) => matches(row, connection))
          .map(item),
      }
    validate(
      method === "POST" && body.consent === true && body.version === settings.version,
      "请先核对音色服务地址和样本授权。",
    )
    const key = text(req.headers["idempotency-key"]),
      name = text(body.name, 80)
    const file = library.file(body.assetId)
    validate(file.type === "audio" && file.size <= 10 * 1024 * 1024, "音色样本须为不超过 10 MiB 的音频。")
    const { baseUrl, apiKey, model } = connection
    const prior = db.prepare("SELECT * FROM custom_voices WHERE creation_key=?").get(key)
    if (prior) {
      validate(
        matches(prior, connection) &&
          prior.base_url === baseUrl &&
          prior.model === model &&
          prior.name === name &&
          prior.source_id === file.id,
      )
      return { item: item(prior) }
    }
    const id = randomUUID()
    const sample = readFileSync(file.path)
    db.prepare(
      "INSERT INTO custom_voices(id,creation_key,name,model,base_url,source_id,external_id,status,created,model_binding) VALUES(?,?,?,?,?,?,NULL,'creating',?,?)",
    ).run(id, key, name, model, baseUrl, file.id, iso(), connection.binding)
    let external = null,
      status = "uncertain"
    try {
      const data = new FormData()
      data.set("model", model)
      data.set("name", name)
      data.set("audio", new Blob([sample], { type: file.mimeType }), file.originalName)
      const response = await request(baseUrl + "/audio/voices", {
        method: "POST",
        headers: headers(apiKey),
        body: data,
        redirect: "error",
        signal: AbortSignal.timeout(90000),
      })
      if (response.ok) {
        const value = await response.json()
        const key = value.voice_id ?? value.id
        if (typeof key === "string" && /^[a-zA-Z0-9._-]{1,255}$/.test(key)) {
          external = key
          status = "ready"
        }
      } else if (response.status < 500) status = "failed"
    } catch {
      /* Delivery could have succeeded. Never resubmit an uncertain sample automatically. */
    }
    db.prepare("UPDATE custom_voices SET external_id=?,status=? WHERE id=?").run(external, status, id)
    return { item: item(read(id)) }
  }
  return { handle, resolve }
}
