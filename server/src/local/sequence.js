// A single user approval is bound to an explicit list of writing stages.
// Each candidate is version-checked again before adoption. Media tools are never in this list.
import { createHash } from "node:crypto"
import { validate, problem } from "./errors.js"
import { comicStages, novelStages, chapters } from "./work.js"
import {
  directorRevisions,
  loadNarrativeRuntimeSkillPackages,
} from "../modules/structured-generation/narrative-runtime-methods.js"

export function writingOptions() {
  const methods = loadNarrativeRuntimeSkillPackages()
  const variants = (stage) =>
    methods.find((m) => m.stage === stage && m.revision === directorRevisions[stage]).variants
  const script = variants("script"),
    subjects = variants("subject"),
    shots = variants("shot")
  const options = (source) =>
    Object.entries(source).map(([value, item]) => ({
      value,
      label:
        item.label ||
        String(item)
          .split(/[。\n]/u)[0]
          .replace(/^(题材模板|提炼方式)：/u, ""),
    }))
  return {
    genre: options(script.genres),
    extractionMode: options(script.modes),
    subjectTemplate: options(subjects.templates),
    preset: options(subjects.styles),
    density: options(subjects.densities),
    rerun: options(subjects.rerunModes),
    shotTemplate: options(shots.templates),
    pacing: options(shots.pacingLabels),
    ratios: shots.ratios,
  }
}
function professionalRows(work, id) {
  return work.list(id).filter((row) => !row.stage.includes("-"))
}
function version(work, id) {
  return createHash("sha256")
    .update(JSON.stringify(professionalRows(work, id).map((r) => [r.id, r.adopted])))
    .digest("hex")
}
function changed() {
  problem("创作进度或模型配置已变化，已停止后续步骤。请核对已保存的版本。", 409, "STUDIO_REVISION_CONFLICT")
}
export function planSequence(work, input, compile) {
  const id = input.documentId
  const p = work.project(id)
  const novel = p.projectType === "novel"
  validate(novel || p.projectType === "comic")
  const stages = novel ? novelStages : comicStages
  const from = stages.findIndex(([key]) => key === input.from)
  const to = stages.findIndex(([key]) => key === input.to)
  validate(
    from > 0 && to >= from && Number.isInteger(input.chapter) && input.chapter > 0 && input.chapter <= 10000,
    "请选择本轮需要生成的阶段。",
  )
  const steps = stages
    .slice(from, to + 1)
    .map(([stage, title]) => ({ stage, title, chapter: chapters.has(stage) ? input.chapter : 0 }))
  const rows = professionalRows(work, id)
  for (const step of steps) {
    if (rows.some((r) => r.stage === step.stage && r.chapter === step.chapter && r.adopted))
      problem("「" + step.title + "」已有采用版本。请选择尚未完成的阶段。", 409)
  }
  if (steps.some((s) => s.stage === "shots"))
    validate(Number.isInteger(input.duration) && input.duration > 0 && input.duration <= 60, "请先确认分镜时长。")
  const options = {
    kind: "stage",
    documentId: id,
    assetIds: input.assetIds,
    ratio: input.ratio,
    duration: input.duration,
    style: input.style,
    genre: input.genre,
    extractionMode: input.extractionMode,
    subjectTemplate: input.subjectTemplate,
    preset: input.preset,
    density: input.density,
    rerun: input.rerun,
    shotTemplate: input.shotTemplate,
    shotCount: input.shotCount,
    pacing: input.pacing,
  }
  const first = compile({ ...options, ...steps[0], instructions: input.instructions })
  const existing = rows.filter((r) => !r.chapter || r.chapter === input.chapter || r.chapter === input.chapter - 1)
  const plan = {
    ...first.plan,
    kind: "sequence",
    steps,
    options,
    instructions: input.instructions,
    baseline: version(work, id),
  }
  const confirmation = {
    ...first.confirmation,
    label: "本轮自动完成",
    context: [...new Set(existing.map((r) => r.title))],
    details: ["最多 " + steps.length + " 次文本生成", "自动采用本轮新稿", "不生成图片或视频"],
    prompt:
      steps.map((step, i) => i + 1 + ". " + step.title).join("\n") +
      "\n\n会向同一模型逐步提供相关版本和前序结果。首步输入如下。\n" +
      plan.prompt,
  }
  return { plans: [plan], confirmation }
}
export async function executeSequence({
  plan,
  work,
  provider,
  compile,
  connection,
  files,
  db,
  jobId,
  signal,
  models,
}) {
  const id = plan.documentId
  let baseline = plan.baseline
  const completed = []
  const check = () => {
    signal.throwIfAborted()
    if (!models.isCurrent(plan.settingsVersion) || version(work, id) !== baseline) changed()
  }
  const update = (current) => {
    db.prepare("UPDATE studio_jobs SET result=?,updated=? WHERE id=?").run(
      JSON.stringify({ completed, current, total: plan.steps.length }),
      new Date().toISOString(),
      jobId,
    )
  }
  for (const step of plan.steps) {
    check()
    const next = compile({ ...plan.options, ...step, instructions: plan.instructions }).plan
    if (
      next.settingsVersion !== plan.settingsVersion ||
      next.model !== plan.model ||
      next.referenceUpload?.version !== plan.referenceUpload?.version
    )
      changed()
    update(step.title)
    const response = await provider.execute(next, connection, files, { signal })
    check()
    db.exec("BEGIN IMMEDIATE")
    try {
      check()
      const revision = work.save(
        id,
        {
          stage: next.stage,
          chapter: next.chapter,
          title: next.title,
          body: response.text,
          parentId: next.parentId,
          sources: next.sourceIds,
        },
        "agent",
      )
      work.adopt(id, revision.id, null)
      completed.push({ id: revision.id, title: step.title, chapter: step.chapter, stage: step.stage })
      update(null)
      baseline = version(work, id)
      db.exec("COMMIT")
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }
  return { completed, total: plan.steps.length, revisionId: completed.at(-1).id }
}
