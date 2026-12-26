import { randomUUID } from "node:crypto"
import { iso, validate, text, problem } from "./errors.js"
import { studioSkills } from "../modules/agents/studio-skills.js"

const starters = [
  "ads_ugc",
  "ecommerce_detail_images",
  "drama_novel_to_short_script",
  "short_drama_full_pipeline",
  "alien_duo_director",
  "script_to_film_pipeline",
  "image_style",
  "commerce_demo",
  "image_multi_view",
  "video_transition",
  "story_development",
  "creative_strategy",
]
const byId = new Map(studioSkills.map((skill) => [skill.id, skill]))
const examples = starters
  .map((id) => byId.get(id))
  .filter((item) => item?.examples.length && !item.requiresImages)
  .map((item) => ({
    id: "example-" + item.id,
    skillId: item.id,
    title: item.title,
    body: item.examples[0].message,
    mode: "agent",
    category: item.categoryId,
    example: true,
  }))

export function createIdeas(db, library, jobs) {
  db.exec(`CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, prompt TEXT NOT NULL, mode TEXT NOT NULL,
    skill_id TEXT, asset_id TEXT, liked INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL
  ) STRICT`)
  if (
    !db
      .prepare("PRAGMA table_info(ideas)")
      .all()
      .some((column) => column.name === "inputs")
  ) {
    db.exec("ALTER TABLE ideas ADD COLUMN inputs TEXT NOT NULL DEFAULT '{}'")
  }
  function inputs(data) {
    if (!data.jobId) return {}
    const job = jobs.get(data.jobId)
    const p = job.plan
    validate(
      p.prompt === data.body && p.kind === data.mode && !["stage", "sequence"].includes(p.kind),
      "任务和原稿不匹配。",
    )
    const output = {
      ratio: p.ratio,
      resolution: p.resolution,
      duration: p.duration,
      imageCount: p.outputSettings?.imageCount,
      rate: p.rate,
      voice: p.voice,
      instruction: p.instruction,
      instrumental: p.instrumental,
    }
    const assets = p.assetIds.map((id) => {
      const { type, originalName, publicUrl } = library.file(id)
      return { id, type, originalName, publicUrl }
    })
    return { output, assets }
  }
  const view = (row) => ({
    ...JSON.parse(row.inputs),
    id: row.id,
    title: row.title,
    body: row.prompt,
    mode: row.mode,
    skillId: row.skill_id || undefined,
    liked: !!row.liked,
    created: row.created,
    assetId: row.asset_id,
    media: row.mime?.split("/")[0],
  })
  return ({ id, body, method, read }) => {
    if (read) {
      const mine = db
        .prepare("SELECT i.*,a.mime FROM ideas i LEFT JOIN assets a ON a.id=i.asset_id ORDER BY i.rowid DESC")
        .all()
        .map(view)
      return [...mine, ...examples]
    }
    if (method === "POST" && !id) {
      const { mode = "agent", skillId, assetId } = body
      validate(["agent", "text", "image", "video", "audio", "music"].includes(mode))
      if (skillId) validate(byId.has(skillId))
      if (assetId) library.file(assetId)
      const entry = { id: randomUUID(), title: text(body.title), prompt: text(body.body, 100000) }
      db.prepare(
        "INSERT INTO ideas(id,title,prompt,mode,skill_id,asset_id,liked,created,inputs) VALUES(?,?,?,?,?,?,1,?,?)",
      ).run(
        entry.id,
        entry.title,
        entry.prompt,
        mode,
        skillId || null,
        assetId || null,
        iso(),
        JSON.stringify(inputs(body)),
      )
      return { id: entry.id }
    }
    if (id && !db.prepare("SELECT id FROM ideas WHERE id=?").get(id)) problem("没有找到对应灵感。", 404)
    if (method === "PATCH") {
      validate(typeof body.liked === "boolean")
      db.prepare("UPDATE ideas SET liked=? WHERE id=?").run(Number(body.liked), id)
      return { id }
    }
    if (method === "DELETE") {
      db.prepare("DELETE FROM ideas WHERE id=?").run(id)
      return { id }
    }
  }
}
