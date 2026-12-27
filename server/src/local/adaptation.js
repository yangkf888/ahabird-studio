import { transaction, validate, problem, iso, text } from "./errors.js"
import { createHash } from "node:crypto"
import { readableArticle } from "./novel-result.js"

export function createAdaptations(db, work) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS adaptations (
      source_id TEXT NOT NULL REFERENCES projects(id), target_id TEXT NOT NULL REFERENCES projects(id),
      episode INTEGER NOT NULL, revision_id TEXT NOT NULL REFERENCES studio_revisions(id),
      source_versions TEXT NOT NULL, created TEXT NOT NULL, idempotency_key TEXT UNIQUE NOT NULL,
      intent TEXT NOT NULL, PRIMARY KEY(target_id,episode)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS adaptation_source ON adaptations(source_id);
  `)
  function targets(sourceId) {
    return db
      .prepare(
        `SELECT p.id,p.title,p.state_version AS stateVersion,coalesce(max(r.chapter),0) AS chapters
        FROM projects p LEFT JOIN studio_revisions r ON r.document_id=p.id
        WHERE p.project_type='comic' AND p.deleted_at IS NULL AND p.id IN
          (SELECT target_id FROM adaptations WHERE source_id=?)
        GROUP BY p.id ORDER BY p.sequence DESC`,
      )
      .all(sourceId)
      .map((target) => ({
        ...target,
        imported: db
          .prepare(
            "SELECT source_versions FROM adaptations WHERE source_id=? AND target_id=? ORDER BY episode",
          )
          .all(sourceId, target.id)
          .flatMap((row) =>
            JSON.parse(row.source_versions).map((v) => ({
              chapterIndex: v.chapter,
              proseConfirmationId: v.id,
            })),
          ),
      }))
  }
  function sources(targetId) {
    return db
      .prepare(
        `SELECT a.source_id AS id,p.title,a.episode,a.source_versions AS versions,
      p.deleted_at AS removed FROM adaptations a JOIN projects p ON p.id=a.source_id WHERE a.target_id=? ORDER BY a.episode`,
      )
      .all(targetId)
      .map((row) => {
        const versions = JSON.parse(row.versions)
        const approved = work.list(row.id).filter((r) => r.adopted)
        const revised = new Set(approved.filter((r) => r.stage === "revision").map((r) => r.chapter))
        const available = new Set(
          approved.filter((r) => !(r.stage === "draft" && revised.has(r.chapter))).map((r) => r.id),
        )
        const changed = versions.some((v) => !available.has(v.id))
        return {
          id: row.id,
          title: row.title,
          episode: row.episode,
          versions,
          updated: changed,
          removed: !!row.removed,
        }
      })
  }
  function chapters(id, ids, checkCurrent = false) {
    validate(work.project(id).projectType === "novel", "请选择小说项目。")
    validate(Array.isArray(ids) && ids.length && ids.length <= 200, "每次选 1 至 200 章正文。")
    const rows = ids.map((ref) => work.revision(id, ref))
    const approved = work.list(id)
    for (const [i, r] of rows.entries()) {
      if (checkCurrent && work.latest(id, r.stage, r.chapter) !== r.id)
        problem("本章有待核对编辑，请先确认当前正文。", 409)
      if (
        !r.adopted ||
        !["draft", "revision"].includes(r.stage) ||
        (r.stage === "draft" &&
          approved.some((x) => x.adopted && x.chapter === r.chapter && x.stage === "revision"))
      )
        problem("原文版本已更新，请重新选择已采用的正文。", 409)
      if (i && rows[i - 1].chapter >= r.chapter) problem("请按章节顺序选择正文，每章只选一个版本。")
    }
    const body = rows.map((r) => "## " + r.title + "\n\n" + readableArticle(work, id, r).body).join("\n\n")
    validate(Array.from(body).length <= 500000, "原文超过 50 万字，请减少选定章节。")
    return { body, versions: rows.map((r) => ({ chapter: r.chapter, id: r.id })) }
  }
  async function adapt({ id, body, studio }) {
    const key = text(body.key)
    const intent = createHash("sha256")
      .update(JSON.stringify([id, body.revisions, body.targetId ?? null]))
      .digest("hex")
    const prior = db.prepare("SELECT * FROM adaptations WHERE idempotency_key=?").get(key)
    if (prior) {
      if (prior.intent !== intent) problem("改编任务已变更。", 409)
      return { item: work.project(prior.target_id), episode: prior.episode }
    }
    const novel = work.project(id)
    if (body.expectedSourceVersion !== undefined && novel.stateVersion !== body.expectedSourceVersion)
      problem("小说版本已变化，请重新核对改编范围。", 409)
    const prepared = chapters(id, body.revisions, body.expectedSourceVersion !== undefined)
    let targetId = body.targetId
    if (!targetId) {
      const { item } = await studio.create({
        projectType: "comic",
        title: novel.title.slice(0, 178) + " · 漫剧",
        idempotencyKey: "adapt-" + key,
      })
      targetId = item.id
    } else {
      const current = targets(id).find((p) => p.id === targetId)
      if (!current || current.chapters !== body.expectedEpisodes)
        problem("目标漫剧进度已变化，请重新选择。", 409)
      if (
        (body.expectedTargetVersion !== undefined && body.expectedTargetVersion !== current.stateVersion) ||
        current.imported.some((c) => prepared.versions.some((v) => v.chapter === c.chapterIndex))
      )
        problem("目标漫剧已变化或已包含所选章节，请重新核对。", 409)
    }
    return transaction(db, () => {
      const item = work.project(targetId)
      validate(item.projectType === "comic")
      const episode = db
        .prepare("SELECT coalesce(max(chapter),0)+1 AS next FROM studio_revisions WHERE document_id=?")
        .get(targetId).next
      const ref = work.save(
        targetId,
        { title: "第 " + episode + " 集 · 改编原文", stage: "source", chapter: episode, body: prepared.body },
        "adaptation",
      )
      db.prepare("INSERT INTO adaptations VALUES(?,?,?,?,?,?,?,?)").run(
        id,
        targetId,
        episode,
        ref.id,
        JSON.stringify(prepared.versions),
        iso(),
        key,
        intent,
      )
      return { item, episode }
    })
  }
  return { adapt, targets, sources }
}
