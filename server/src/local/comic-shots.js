import { randomUUID } from "node:crypto"
import { comicSourceDigest } from "../modules/narrative/comic-serial-state.js"
import { parseNarrativeScriptScenes } from "../modules/narrative/narrative-script-markdown.js"
import { parseSubjectDocument } from "../modules/narrative/narrative-artifact-document.js"
import { createNarrativeShotPlanningContext } from "../modules/narrative/narrative-shot-planning-context.js"
import {
  compileNarrativeShotSequenceInstruction,
  materializeNarrativeShotSequence,
} from "../modules/narrative/narrative-shot-sequence.js"
import { readNarrativeShotPlan } from "../shared/narrative-shot-sequence.js"
import { assertComicEpisodeShotPlan } from "../shared/comic-episode-production-plan.js"
import { problem, validate } from "./errors.js"
import { writingContent } from "./writing-content.js"

const clip = (s, n = 1000) => Array.from(s).slice(0, n).join("").trim()
function scriptPlan(work, next) {
  const { documentId, chapter, comic } = next
  const rows = work.list(documentId)
  const script = rows.find((r) => r.id === comic.scriptId && r.chapter === chapter && r.adopted)
  const subjects = rows.find((r) => r.chapter === chapter && r.stage === "subjects" && r.adopted)
  if (!subjects || !script) problem("请先核对本集正式剧本和主体版本。", 409)
  const parsed = parseSubjectDocument(work.revision(documentId, subjects.id).body)
  const canon = parsed.blocks
    .map((b) => ({ name: b.name_zh || b.title.split("｜").at(-1) }))
    .filter((s) => s.name)
  const scenes = parseNarrativeScriptScenes(work.revision(documentId, script.id).body)
  const productionPlan = comic.settings.plan,
    shotDurationSeconds = productionPlan.shotDurationSeconds
  const sceneOutline = scenes.map((s) => ({ sceneTitle: s.title }))
  const scriptVersion = rows.length - rows.indexOf(script)
  const ctx = createNarrativeShotPlanningContext({
    documentId,
    episode: {
      id: comic.episode.id,
      chapterId: comic.episode.revisionId,
      currentRevision: { id: comic.episode.revisionId, productionPlan },
    },
    script: { id: script.id, stateVersion: scriptVersion },
    scriptDocument: { sceneOutline, shotDurationSeconds },
    subjectPlan: {
      id: subjects.id,
      stateVersion: rows.length - rows.indexOf(subjects),
      sourceScriptDocumentStateVersion: scriptVersion,
      confirmedAt: subjects.created,
    },
  })
  if (ctx.status === "blocked") problem(ctx.instruction, 409, "COMIC_SHOT_PLAN_CHANGED")
  try {
    const plan = readNarrativeShotPlan(
      scenes.map(({ title, body }, i) => ({
        title,
        sceneTitle: title,
        visualTask: clip(body, 1800) || title,
        durationSeconds: shotDurationSeconds,
        entryState: i
          ? "承接前镜实际出口，并按正式剧本进入" + clip(title, 200)
          : "按正式剧本开场进入" + clip(title, 200),
        exitState: scenes[i + 1]
          ? "按正式剧本收束，衔接" + clip(scenes[i + 1].title, 200)
          : "按本集结尾收束，不提前写下一集",
      })),
    )
    assertComicEpisodeShotPlan({
      productionPlan,
      shotDurationSeconds,
      targetShotCount: plan.length,
      sceneOutline,
      sequencePlan: plan,
    })
    return { plan, canon }
  } catch (e) {
    problem(e.code === "VALIDATION_ERROR" ? e.message : "请先核对正式剧本的场次标题与本集镜头数量。", 409)
  }
}

export function initShotStore(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS studio_shot_checkpoints (job_id TEXT PRIMARY KEY REFERENCES studio_jobs(id) ON DELETE CASCADE, fingerprint TEXT NOT NULL, count INTEGER NOT NULL, previous_id TEXT NOT NULL, markdown TEXT NOT NULL) STRICT",
  )
}
const fingerprint = (next) =>
  comicSourceDigest({
    document: next.documentId,
    chapter: next.chapter,
    model: next.model,
    route: next.routeKey,
    sources: next.sourceIds,
    assets: next.assetIds,
    prompt: next.prompt,
    method: next.system,
  })
export function shotResume(db, previousJobId, next) {
  if (!previousJobId) return null
  const row = db
    .prepare(
      "SELECT c.* FROM studio_shot_checkpoints c JOIN studio_jobs j ON c.job_id=j.id WHERE j.id=? AND j.document_id=? AND j.status IN ('failed','cancelled','interrupted')",
    )
    .get(previousJobId, next.documentId)
  if (!row || row.fingerprint !== fingerprint(next))
    problem("上次分镜的来源、模型或参数已变化，无法沿用旧进度。", 409, "STUDIO_REVISION_CONFLICT")
  return row
}
export async function generateShots({
  work,
  db,
  next,
  provider,
  connection,
  files,
  signal,
  jobId,
  resumeId,
  onProgress,
  check,
}) {
  const { plan, canon } = scriptPlan(work, next)
  const prefix = shotResume(db, resumeId, next)
  let previousMarkdown = prefix?.markdown ?? null,
    previousTaskId = prefix?.previous_id ?? null
  const key = fingerprint(next)
  const checkpoint = db.prepare("INSERT OR REPLACE INTO studio_shot_checkpoints VALUES (?,?,?,?,?)")
  if (prefix) checkpoint.run(jobId, key, prefix.count, previousTaskId, previousMarkdown)
  for (let i = (prefix?.count ?? 0) + 1; i <= plan.length; i++) {
    check()
    onProgress({ completed: i - 1, count: plan.length })
    const sequence = { version: 1, plan, index: i, previousMarkdown, previousTaskId }
    const input = {
      kind: "storyboard_shot_extraction",
      schemaVersion: 2,
      sequence,
      targetShotCount: plan.length,
      shotDurationSeconds: plan[i - 1].durationSeconds,
      source: { subjects: canon },
    }
    const instruction = compileNarrativeShotSequenceInstruction(input)
    const response = await provider.execute(
      { ...next, system: next.system + "\n\n" + instruction },
      connection,
      files,
      { signal },
    )
    check()
    try {
      const { body, document } = writingContent(response.text.trim())
      const value = document ?? { shotMarkdown: body }
      previousMarkdown = materializeNarrativeShotSequence({
        task: { type: "storyboard-shot-extraction-plan", input },
        result: value,
      }).shotMarkdown
      validate(Array.from(previousMarkdown).length <= 500000)
    } catch {
      problem(
        "第 " + i + " 镜的内容不符合单镜格式，已保存前 " + (i - 1) + " 镜。请核对后继续。",
        422,
        "NARRATIVE_SHOT_SEQUENCE_INVALID_OUTPUT",
      )
    }
    previousTaskId = randomUUID()
    checkpoint.run(jobId, key, i, previousTaskId, previousMarkdown)
    onProgress({ completed: i, count: plan.length })
  }
  return { text: previousMarkdown }
}
