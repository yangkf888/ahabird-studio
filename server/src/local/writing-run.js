import {
  checkEpisodeScript,
  comicEpisode,
  comicNext,
  comicGoal,
  comicResult,
  projectComic,
} from "./comic-progress.js"
import { iso, problem, text, transaction, validate } from "./errors.js"
import { readNovelRunGoal, resolveNovelRunGoal } from "../modules/narrative/novel-run-goal.js"
import { novelTarget } from "./novel-input.js"
import { nextNovelStep, projectNovel, stageNames, writingVersion } from "./novel-progress.js"
import { novelResult } from "./novel-result.js"
import { episodeCanvas } from "./to-canvas.js"

import { generateShots, shotResume } from "./comic-shots.js"
const stageEnd = {
  bible: "bible",
  macro: "outline",
  outline: "chapter_plan",
  plan: "production",
  draft: "prose",
  memory: "memory",
  review: "review",
  revision: "revision",
  verification: "verification",
}
const conflicts = () =>
  problem(
    "创作进度或模型配置已变化，已停止后续步骤。已保存的版本可在原项目核对。",
    409,
    "STUDIO_REVISION_CONFLICT",
  )
const stepKey = (step) => step.stage + ":" + step.chapter

// Requests issued by an older editor can still complete their stated scope.
// They never grant permission for checks or revisions when asking for memory.
function legacyGoal(input) {
  validate(Object.hasOwn(stageEnd, input.to) && Object.hasOwn(stageNames, input.from), "请选择本轮写作目标。")
  const stopAfter = stageEnd[input.to]
  return {
    version: 1,
    operation: "write",
    chapterRange: ["bible", "outline"].includes(stopAfter)
      ? null
      : { startChapter: input.chapter, endChapter: input.chapter },
    reviewPolicy:
      stopAfter === "review"
        ? "report_only"
        : ["revision", "verification"].includes(stopAfter)
          ? "revise_once"
          : "none",
    stopAfter,
  }
}
function readGoal(input, instructions) {
  try {
    const goal = resolveNovelRunGoal({
      message: instructions,
      explicitGoal: input.novelGoal ?? legacyGoal(input),
    })
    validate(goal, "请先确认创作目标。")
    return goal
  } catch (error) {
    if (error.code === "VALIDATION_ERROR") problem(error.message)
    throw error
  }
}

function readStep(context) {
  if (context.project.projectType === "comic") return comicNext(context)
  const progress = projectNovel(context)
  if (progress.status === "blocked") problem(progress.blockers[0].message, 409, "NOVEL_PROGRESS_BLOCKED")
  return nextNovelStep(progress, context.rows)
}

// Dry-run the same domain projection over prospective confirmations. No
// generation or write is performed. The resulting list is an upper bound,
// never an instruction to skip the projection after a real result arrives.
function preview(context) {
  let rows = context.rows.slice()
  const steps = [],
    seen = new Set()
  while (true) {
    const next = readStep({ ...context, rows, completed: steps })
    if (!next) break
    if (next.id)
      problem("当前来源已有待采用候选，请先核对该版本，避免重复生成。", 409, "NOVEL_CANDIDATE_READY")
    validate(!seen.has(stepKey(next)), "当前目标需要先核对已有版本。")
    seen.add(stepKey(next))
    const row = {
      ...next,
      id: "preview-" + steps.length,
      created: "preview",
      adopted: true,
      sources: [],
      // For the maximum call count, include a possible revision and verification.
      ...(next.stage === "review" ? { assessment: { warning: 1, critical: 0, suggestion: 0 } } : {}),
    }
    steps.push(row)
    rows = [row, ...rows.filter((r) => stepKey(r) !== stepKey(row))]
  }
  if (!steps.length) problem("本轮目标已有对应成果，请直接查看或明确要求修改。", 409, "NOVEL_GOAL_COMPLETE")
  return steps.map(({ stage, title, chapter }) => ({ stage, title, chapter }))
}
function compileStep(compile, plan, step, target) {
  return compile(
    {
      ...plan.options,
      stage: step.stage,
      chapter: step.chapter,
      instructions: plan.instructions,
    },
    target,
  )
}

export function planNovel(work, input, compile, preparedOperation) {
  const id = input.documentId,
    project = work.project(id),
    rows = work.list(id)
  const target = work.novelInput(id, rows)
  const legacy = input.novelGoal === undefined
  if (!legacy) {
    if (!target.inputRevisionId || input.inputRevisionId !== target.inputRevisionId) conflicts()
    novelTarget(target)
    validate(input.autoComplete === undefined || typeof input.autoComplete === "boolean")
  }
  const instructions = input.instructions?.trim() ? text(input.instructions, 16000) : ""
  const goal = preparedOperation
    ? readNovelRunGoal(preparedOperation.novelGoal)
    : readGoal(input, instructions)
  let extension
  if (preparedOperation && goal.chapterRange?.endChapter > target.targetChapters) {
    const range = goal.chapterRange
    if (goal.operation !== "write" || !["create", "continue"].includes(preparedOperation.action))
      problem("请先确认要续写的章节，不能对不存在的章节改稿或审稿。", 409)
    if (range.startChapter > target.targetChapters + 1)
      problem("当前全书计划 " + target.targetChapters + " 章，请先补齐中间章节，不能跳章续写。", 409)
    extension = {
      inputRevisionId: target.inputRevisionId,
      previous: target.targetChapters,
      targetChapters: range.endChapter,
      targetWordsPerChapter: target.targetWordsPerChapter,
    }
    target.targetChapters = range.endChapter
    target.extensionId = preparedOperation.sourceExecutionId
  }
  const steps = preview({ project, rows, input: target, goal, instructions })
  if (legacy && steps[0].stage !== input.from) problem("创作进度已变化，请重新核对本轮起点。", 409)
  const options = { kind: "stage", documentId: id, assetIds: input.assetIds, routeKey: input.routeKey }
  const first = compileStep(compile, { options, instructions }, steps[0], target)
  const autoComplete = legacy || input.autoComplete === true
  const conversationId = work.conversationId(input.conversationId)
  const plan = {
    ...first.plan,
    kind: "sequence",
    steps,
    options,
    guided: !legacy,
    conversationId,
    instructions,
    novelGoal: goal,
    ...(extension ? { extension } : {}),
    autoComplete,
    baseline: writingVersion(rows),
  }
  const confirmation = {
    ...first.confirmation,
    label: extension ? "扩至 " + extension.targetChapters + " 章并续写" : "小说创作",
    details: [
      "最多 " + steps.length + " 次文本生成",
      ...(extension
        ? [
            "全书目标从 " +
              extension.previous +
              " 章扩至 " +
              extension.targetChapters +
              " 章，保留前文和承接记忆",
          ]
        : []),
      autoComplete ? "自动采用本轮目标内的候选" : "逐步核对候选，采用后再继续",
      goal.reviewPolicy === "none"
        ? "不自动审稿"
        : goal.reviewPolicy === "report_only"
          ? "只出审稿报告"
          : "最多修订一次",
      "不生成图片或视频",
    ],
    prompt:
      steps.map((step, i) => i + 1 + ". " + step.title).join("\n") +
      "\n\n各步仅使用本轮核对的模型和相关文稿。首步输入如下。\n" +
      plan.prompt,
  }
  return { plans: [plan], confirmation }
}

function latest(db, id) {
  const row = db
    .prepare(
      "SELECT id,status,updated,created,error,result,json_extract(plan,'$.kind') AS kind,coalesce(json_extract(plan,'$.novelGoal'),json_extract(plan,'$.comicGoal')) AS goal,json_extract(plan,'$.chapter') AS chapter," +
        "json_extract(plan,'$.title') AS title,json_extract(plan,'$.stage') AS stage,coalesce(json_extract(plan,'$.conversationId'),'main') AS conversationId," +
        "json_extract(plan,'$.autoComplete') AS autoComplete,json_extract(plan,'$.steps') AS steps " +
        "FROM studio_jobs WHERE document_id=? AND json_extract(plan,'$.kind') IN ('stage','sequence') ORDER BY rowid DESC LIMIT 1",
    )
    .get(id)
  if (!row) return null
  const res = JSON.parse(row.result ?? "null") ?? {}
  return {
    id: row.id,
    kind: row.kind,
    chapter: row.chapter,
    conversationId: row.conversationId,
    status: row.status,
    created: row.created,
    updated: row.updated,
    error: row.error,
    goal: row.goal ? JSON.parse(row.goal) : null,
    autoComplete: res.autoComplete ?? !!row.autoComplete,
    steps: row.steps
      ? JSON.parse(row.steps)
      : row.kind === "stage"
        ? [{ stage: row.stage, title: row.title, chapter: row.chapter }]
        : [],
    completed: res.completed ?? [],
    current: res.current ?? (row.kind === "stage" ? row.title : null),
    currentStep: res.currentStep,
    startedAt: res.startedAt,
    total: res.total,
    waiting: res.waiting,
    shots: res.shots,
    revisionId: res.revisionId,
    baseline: res.baseline,
  }
}
export function readNovelDesk(db, work, project, rows) {
  const input = work.novelInput(project.id, rows)
  const run = latest(db, project.id)
  const progress = projectNovel({ project, input, rows })
  if (run?.waiting && run.baseline !== writingVersion(rows)) run.stale = true
  if (run) delete run.baseline
  return { input, progress, run }
}
function storeState(db, id, status, result) {
  db.prepare("UPDATE studio_jobs SET status=?,result=?,updated=?,error=NULL WHERE id=?").run(
    status,
    JSON.stringify(result),
    iso(),
    id,
  )
}
function checkPlan(work, models, plan, baseline) {
  const rows = work.list(plan.documentId)
  if (!models.isCurrent(plan.settingsVersion) || writingVersion(rows) !== baseline) conflicts()
  return rows
}
function projection(work, plan, state, rows, sources) {
  const id = plan.documentId
  const step = readStep(
    plan.comicGoal
      ? { ...comicEpisode(work, work.project(id), rows, plan.chapter, sources?.(id)), goal: plan.comicGoal }
      : {
          project: work.project(id),
          rows,
          input: work.novelInput(id, rows),
          goal: plan.novelGoal,
          instructions: plan.instructions,
          completed: state.completed,
        },
  )
  if (!step) return null
  if (
    step.id ||
    !plan.steps.some((s) => stepKey(s) === stepKey(step)) ||
    state.completed.some((s) => stepKey(s) === stepKey(step))
  )
    conflicts()
  return step
}
function finishStep(work, plan, state, saved, automatic = false) {
  work.adopt(plan.documentId, saved.id, saved.previousId)
  state.completed.push({ ...saved, automatic })
  state.revisionId = saved.id
  state.waiting = null
  state.current = null
  state.currentStep = null
  state.baseline = writingVersion(work.list(plan.documentId))
}
function completeWriting(db, work, job, state, stopped = false) {
  const last = state.completed.at(-1)
  state.total = state.completed.length
  state.stoppedEarly = stopped
  storeState(db, job.id, "success", state)
  work.addMessage(job.document_id, {
    role: "assistant",
    jobId: job.id,
    assetIds: [],
    body:
      (stopped ? "已按要求停在" : "本轮已完成到") +
      "「" +
      last.title +
      "」。已保存 " +
      state.completed.length +
      " 份文稿。",
  })
}

export async function executeWriting({
  job,
  work,
  provider,
  compile,
  connection,
  files,
  db,
  signal,
  models,
  sources,
}) {
  const { id, plan } = job
  const state = job.result ?? {
    completed: [],
    autoComplete: plan.autoComplete,
    total: plan.steps.length,
    baseline: plan.baseline,
  }
  for (;;) {
    signal.throwIfAborted()
    const rows = checkPlan(work, models, plan, state.baseline)
    const step = projection(work, plan, state, rows, sources)
    if (!step) {
      transaction(db, () => completeWriting(db, work, job, state))
      return
    }
    const { plan: next } = compileStep(compile, plan, step)
    if (
      next.settingsVersion !== plan.settingsVersion ||
      next.modelBinding !== plan.modelBinding ||
      next.model !== plan.model ||
      next.referenceUpload?.version !== plan.referenceUpload?.version
    )
      conflicts()
    Object.assign(state, { current: step.title, currentStep: step, startedAt: iso() })
    storeState(db, id, "running", state)
    const check = () => {
      signal.throwIfAborted()
      checkPlan(work, models, plan, state.baseline)
      if (plan.comicGoal && sources) {
        const ctx = comicEpisode(
          work,
          work.project(plan.documentId),
          work.list(plan.documentId),
          plan.chapter,
          sources(plan.documentId),
        )
        if (ctx.conflict) conflicts()
      }
    }
    const response =
      plan.comicGoal && step.stage === "shots" && next.comic?.settings?.plan
        ? await generateShots({
            work,
            db,
            next,
            provider,
            connection,
            files,
            signal,
            jobId: id,
            resumeId: plan.resumeId,
            check,
            onProgress: (shots) => {
              const current = db.prepare("SELECT result FROM studio_jobs WHERE id=?").get(id)
              state.autoComplete = JSON.parse(current.result).autoComplete
              state.shots = shots
              storeState(db, id, "running", state)
            },
          })
        : await provider.execute(next, connection, files, { signal })
    signal.throwIfAborted()
    transaction(db, () => {
      const live = db.prepare("SELECT status,result FROM studio_jobs WHERE id=?").get(id)
      if (live.status !== "running") conflicts()
      state.autoComplete = JSON.parse(live.result).autoComplete
      check()
      const resultPlan = { ...next, guided: plan.guided }
      const output = plan.comicGoal
        ? comicResult(work, resultPlan, response)
        : novelResult(work, resultPlan, response)
      const revision = work.save(
        plan.documentId,
        { ...step, ...output, sources: next.sourceIds, parentId: next.parentId },
        "agent",
      )
      if (step.stage === "shots") db.prepare("DELETE FROM studio_shot_checkpoints WHERE job_id=?").run(id)
      const previousId = rows.find((r) => r.adopted && stepKey(r) === stepKey(step))?.id ?? null
      const saved = { ...step, id: revision.id, previousId }
      if (!state.autoComplete && !["review", "verification"].includes(step.stage)) {
        state.waiting = saved
        state.current = null
        state.currentStep = null
        state.revisionId = saved.id
        state.baseline = writingVersion(work.list(plan.documentId))
        storeState(db, id, "awaiting_adoption", state)
      } else {
        finishStep(work, plan, state, saved, state.autoComplete)
        storeState(db, id, "running", state)
      }
    })
    if (state.waiting) return
  }
}

// A mid-run opt-in can only change the adoption mode. The model, goal,
// source revisions and maximum calls were fixed in the original preview.
export function continueWriting({ db, work, models, job, body, enqueue, sources }) {
  const { plan, id } = job
  validate(
    (plan.novelGoal || plan.comicGoal) &&
      plan.documentId === body.documentId &&
      typeof body.autoComplete === "boolean",
  )
  const state = job.result
  let resume
  transaction(db, () => {
    if (latest(db, plan.documentId)?.id !== id || !state) conflicts()
    if (writingVersion(work.list(plan.documentId)) !== state.baseline) conflicts()
    if (job.status === "running" && !state.waiting && !body.revisionId && body.autoComplete && !body.stop) {
      if (!models.isCurrent(plan.settingsVersion)) conflicts()
      state.autoComplete = true
      storeState(db, id, "running", state)
      return
    }
    if (job.status !== "awaiting_adoption" || !state.waiting || state.waiting.id !== body.revisionId)
      conflicts()
    state.autoComplete = body.autoComplete
    finishStep(work, plan, state, state.waiting)
    const next = body.stop !== true && projection(work, plan, state, work.list(plan.documentId), sources)
    if (!next) {
      completeWriting(db, work, job, state, body.stop === true)
      return
    }
    if (!models.isCurrent(plan.settingsVersion)) conflicts()
    resume = models.resolve(plan.lane, plan.routeKey)
    if (
      resume.version !== plan.settingsVersion ||
      resume.model !== plan.model ||
      resume.binding !== plan.modelBinding
    )
      conflicts()
    storeState(db, id, "queued", state)
  })
  if (resume) enqueue(id, resume)
}

export function planComic(work, input, compile, sources, db) {
  const id = input.documentId,
    project = work.project(id),
    rows = work.list(id),
    chapter = input.chapter
  const context = comicEpisode(work, project, rows, chapter, sources)
  const goal = comicGoal(input, rows)
  const instructions = input.instructions?.trim() ? text(input.instructions, 16000) : ""
  const steps = preview({ ...context, goal, instructions })
  const legacy = input.comicGoal === undefined
  validate(input.autoComplete === undefined || typeof input.autoComplete === "boolean")
  if (legacy && steps[0].stage !== input.from) problem("本集进度已变化，请重新检查。", 409)
  const settings = context.settings
  if (settings?.plan && !steps.some((s) => s.stage === "script") && steps.some((s) => s.stage === "shots")) {
    const script = rows.find((r) => r.chapter === chapter && r.adopted && r.stage === "script")
    if (script) checkEpisodeScript(work.revision(id, script.id).body, settings.plan)
  }
  const options = {
    kind: "stage",
    documentId: id,
    assetIds: input.assetIds,
    routeKey: input.routeKey,
    duration: settings?.plan.shotDurationSeconds ?? input.duration,
    ratio: settings?.ratio ?? input.ratio ?? "9:16",
    style: input.style ?? settings?.style,
    genre: input.genre,
    extractionMode: input.extractionMode,
    subjectTemplate: input.subjectTemplate,
    preset: input.preset,
    density: input.density,
    rerun: input.rerun,
    shotTemplate: input.shotTemplate,
    shotCount: settings?.plan.targetShotCount ?? input.shotCount,
    pacing: input.pacing,
  }
  if (steps.some((s) => s.stage === "shots"))
    validate(
      Number.isInteger(options.duration) && options.duration >= 1 && options.duration <= 60,
      "请先确认每镜时长。",
    )
  const first = compileStep(compile, { options, instructions }, steps[0])
  const autoComplete = legacy || input.autoComplete === true
  const count = steps.some((s) => s.stage === "shots") ? settings?.plan.targetShotCount : 0
  if (input.resumeId)
    validate(
      typeof input.resumeId === "string" && steps[0].stage === "shots" && count,
      "不能从这个任务继续分镜。",
    )
  const saved = shotResume(db, input.resumeId, first.plan)?.count ?? 0
  const calls = steps.length + (count ? count - 1 - saved : 0)
  const plan = {
    ...first.plan,
    kind: "sequence",
    steps,
    options,
    guided: !legacy,
    conversationId: work.conversationId(input.conversationId),
    instructions,
    comicGoal: goal,
    autoComplete,
    baseline: writingVersion(rows),
    resumeId: input.resumeId,
  }
  const confirmation = {
    ...first.confirmation,
    label: "漫剧创作",
    details: [
      "最多 " + calls + " 次文本生成",
      ...(count ? ["分镜逐镜生成 " + (count - saved) + " 镜，已保存 " + saved + " 镜"] : []),
      autoComplete ? "自动采用本轮目标内的候选" : "逐步确认采用",
      "不生成图片或视频",
    ],
    prompt:
      steps.map((step, i) => i + 1 + ". " + step.title).join("\n") +
      "\n\n每一步都要核对本集来源和已采用版本。首步输入如下。\n" +
      plan.prompt,
  }
  return { plans: [plan], confirmation }
}

export function readComicDesk(db, work, project, rows, sources) {
  const run = latest(db, project.id)
  if (run?.waiting && run.baseline !== writingVersion(rows)) run.stale = true
  if (run) delete run.baseline
  const episodes = {}
  const snapshot = db
    .prepare("SELECT json_extract(snapshot,'$.groups') AS groups FROM projects WHERE id=?")
    .get(project.id)
  const groups = JSON.parse(snapshot?.groups ?? "[]")
  for (const chapter of new Set([1, ...rows.filter((r) => r.chapter > 0).map((r) => r.chapter)])) {
    const ctx = comicEpisode(work, project, rows, chapter, sources)
    const { status } = episodeCanvas(groups, chapter, rows, ctx.settings)
    ctx.canvas = { status, canvasDocumentId: status === "not_started" ? null : project.id }
    const progress = projectComic(ctx)
    const memory = progress.episode
      ? projectComic({
          ...ctx,
          goal: {
            version: 1,
            scope: {
              kind: "episode",
              episodeId: progress.episode.id,
              expectedEpisodeRevisionId: progress.episode.revisionId,
            },
            stopAfter: "memory",
          },
        })
      : null
    episodes[chapter] = { progress, memory, settings: ctx.settings }
  }
  return { run, episodes }
}
