import { createComicProjectProgress } from "../modules/narrative/comic-project-progress.js"
import { resolveComicRunGoal } from "../modules/narrative/comic-run-goal.js"
import { createComicEpisodeProductionPlan } from "../shared/comic-episode-production-plan.js"
import { mergeComicMemory, renderComicMemory } from "../modules/narrative/comic-serial-state.js"
import { validate, problem, text } from "./errors.js"
import { parseNarrativeScriptScenes } from "../modules/narrative/narrative-script-markdown.js"
import { writingContent } from "./writing-content.js"

export const episodeStages = {
  script: "正式剧本",
  subjects: "主体与场景",
  shots: "分镜提示词",
  memory: "承接记忆",
}
const steps = ["script", "subjects", "shots", "memory"]
export function episodeSettings(input) {
  validate(["novel", "script"].includes(input.sourceMode), "请选择小说原文或已有剧本。")
  validate(["1:1", "9:16", "16:9", "3:4", "4:3"].includes(input.ratio), "请确认画面比例。")
  try {
    const plan = createComicEpisodeProductionPlan({
      episodeCount: input.episodeCount,
      episodeDurationMinutes: input.episodeDurationMinutes,
      shotDurationSeconds: input.duration,
    })
    validate(
      Number.isInteger(input.chapter) && input.chapter >= 1 && input.chapter <= plan.episodeCount,
      "本集超出计划集数。",
    )
    return {
      plan,
      ratio: input.ratio,
      sourceMode: input.sourceMode,
      style: input.style ? text(input.style, 800) : "",
    }
  } catch (e) {
    if (e.code === "VALIDATION_ERROR") problem(e.message)
    throw e
  }
}
function episodeOf(rows, n) {
  const sources = rows.filter((r) => r.chapter === n && r.stage === "source")
  const revision = sources.find((r) => r.adopted)
  if (!revision) return null
  return {
    id: sources.at(-1).id,
    revisionId: revision.id,
    episodeIndex: n,
    chapterId: revision.id,
    scriptRevisionId: rows.find((r) => r.stage === "script" && r.chapter === n && r.adopted)?.id,
  }
}
const receipt = (r) =>
  r && { candidateId: r.id, taskId: r.id, isCurrent: true, adoptedAt: r.adopted ? r.created : null }
function readFacts({ rows, chapter, settings, conflict, canvas }) {
  const current = rows.filter((r) => r.chapter === chapter)
  const episode = episodeOf(rows, chapter)
  const chosen = (stage) => current.find((r) => r.adopted && r.stage === stage)
  const script = chosen("script"),
    subjects = chosen("subjects"),
    shots = chosen("shots")
  const active = new Set(rows.filter((r) => r.adopted).map((r) => r.id))
  const previous = rows.find((r) => r.stage === "memory" && r.chapter === chapter - 1 && r.adopted)
  const candidate = (stage) => {
    const r = current.find((r) => r.stage === stage)
    if (!r || r.adopted) return null
    // A different confirmed episode source has its own set of candidates.
    // Older versions are still available in history, never as a new offer.
    if (episode && current.indexOf(r) > current.findIndex((item) => item.id === episode.revisionId))
      return null
    return {
      id: r.id,
      taskId: r.id,
      status: "success",
      disposition:
        r.origin !== "agent-previous-source" && r.sources.every((s) => active.has(s)) ? "current" : "stale",
    }
  }
  const memoryCandidate = candidate("memory")
  const candidates = {
    script: candidate("script"),
    subjects: candidate("subjects"),
    shots: candidate("shots"),
  }
  const state = (r) => (r ? rows.length - rows.indexOf(r) : null)
  const refers = (r, src) => src && (!r.sources.length || r.sources.includes(src.id))
  return {
    episode,
    sourceMode: settings?.sourceMode ?? "novel",
    sourceConflict: conflict,
    source: { scriptArtifactId: script?.id, scriptRevisionId: script?.id },
    script: script && { stateVersion: state(script) },
    subjects: subjects && {
      stateVersion: state(subjects),
      subjects: [subjects.id],
      confirmed: true,
      sourceScriptDocumentStateVersion: refers(subjects, script) ? state(script) : null,
    },
    shots: shots && {
      stateVersion: state(shots),
      shots: [shots.id],
      sourceScriptDocumentStateVersion: refers(shots, script) ? state(script) : null,
      sourceSubjectPlanStateVersion: refers(shots, subjects) ? state(subjects) : null,
    },
    shotsAdopted: !!shots,
    candidates,
    recoveryCanon: { ready: true },
    canvas,
    memory: {
      needsPrevious: chapter > 1 && !previous,
      previous: receipt(previous),
      previousEpisode: episodeOf(rows, chapter - 1),
      current: receipt(chosen("memory")),
      candidate:
        memoryCandidate?.disposition === "current"
          ? { stage: "memory", candidateId: memoryCandidate.id }
          : null,
      stale: memoryCandidate?.disposition === "stale",
    },
  }
}
export function projectComic(context) {
  const { project, goal, chapter } = context
  validate(
    project.projectType === "comic" && Number.isSafeInteger(chapter) && chapter >= 1 && chapter <= 10000,
  )
  const facts = readFacts(context)
  const store = { readComicProjectProgressFacts: () => facts }
  const engine = createComicProjectProgress({ store })
  try {
    return engine.read({ documentId: project.id, episodeId: facts.episode?.id ?? null, goal: goal ?? null })
      .item
  } catch (e) {
    if (e.code) problem("剧集范围或版本发生变化，请重新核对本集。", 409)
    throw e
  }
}
export function comicScope(rows, chapter) {
  const episode = episodeOf(rows, chapter)
  if (!episode) problem("请先确认本集原文或剧本。", 409)
  return { kind: "episode", episodeId: episode.id, expectedEpisodeRevisionId: episode.revisionId }
}
export function comicGoal(input, rows) {
  const explicitGoal = input.comicGoal ?? {
    version: 1,
    scope: comicScope(rows, input.chapter),
    stopAfter: input.to,
  }
  validate(explicitGoal.scope?.kind === "episode", "请先确定本集改编来源。")
  try {
    return resolveComicRunGoal({ message: input.instructions ?? "", explicitGoal })
  } catch (e) {
    problem(e.message)
  }
}
export function comicNext(context) {
  const p = projectComic(context)
  const recovery = p.nextAction?.kind === "regenerate_stage" && p.nextAction.stage === context.goal?.stopAfter
  if (p.status === "blocked" && !recovery) problem(p.blockers[0].message, 409, "COMIC_PROGRESS_BLOCKED")
  if (p.goalReached) return null
  if (p.status === "awaiting_adoption")
    problem("本集已有候选，请先核对后采用。", 409, "COMIC_CANDIDATE_READY")
  validate(
    (recovery || p.nextAction?.kind === "generate") && steps.includes(p.stage),
    "请先核对本集当前版本。",
  )
  return {
    chapter: context.chapter,
    stage: p.stage,
    title: "第 " + context.chapter + " 集 · " + episodeStages[p.stage],
  }
}

export function comicEpisode(work, project, rows, chapter, sources = []) {
  const episode = episodeOf(rows, chapter)
  const origin = sources.find((item) => item.episode === chapter)
  const settings = episode && work.writingData(project.id, episode.revisionId)?.episode
  const source = rows.find((r) => r.id === episode?.revisionId)
  const changed = source?.origin === "adaptation" && (origin?.updated || origin?.removed)
  const conflict = changed ? "小说来源已更新或移除。核对已保存的原文后，重新确认本集取材。" : null
  return { project, rows, chapter, settings, conflict }
}
export function comicMemoryInstruction() {
  return [
    "根据本集已采用的正式剧本与前集确认记忆，整理本集新增的承接事实。不能替换正式剧本，推测与建议必须单列。",
    "只返回一个 JSON 对象。version 固定为 2，brief 为本集摘要，characters、relationships、scenes、props、openedThreads、resolvedThreads 均为数组。",
    '每项为 {"key":"名称","value":"状态","evidence":[{"quote":"本集正式剧本中唯一、连续的原句"}]}。handoff 为带 value、evidence 的数组，suggestions 是建议字符串数组。无变化时用空数组，不能省略字段。',
  ].join("\n")
}
export function checkEpisodeScript(body, productionPlan) {
  if (!productionPlan) return
  const scenes = parseNarrativeScriptScenes(body)
  if (scenes.length !== productionPlan.targetShotCount || scenes.some((scene) => !scene.body.trim()))
    problem(
      "本集需要 " +
        productionPlan.targetShotCount +
        " 场，当前识别到 " +
        scenes.length +
        " 场。请按「### 场次 01｜场名」逐场填写剧本正文，或调整分集计划。",
      409,
      "COMIC_SCRIPT_SCENE_COUNT",
    )
}
export function comicResult(work, plan, response) {
  const raw = response.text?.trim()
  if (!raw) problem("模型未返回本集文稿，已保留现有版本。", 502)
  try {
    const { body: plain, document: value } = writingContent(raw)
    if (plain && !plan.guided) return { body: plain }
    if (plan.stage === "memory") {
      const { episode, scriptId, memoryId } = plan.comic
      const previous = memoryId ? work.writingData(plan.documentId, memoryId)?.snapshot : null
      const snapshot = mergeComicMemory({
        episodeIndex: plan.chapter,
        previous: previous ?? null,
        delta: value.delta ?? value,
        source: {
          documentId: plan.documentId,
          episodeIndex: plan.chapter,
          episodeId: episode.id,
          episodeRevisionId: episode.revisionId,
          scriptArtifactId: scriptId,
          scriptRevisionId: scriptId,
          text: work.revision(plan.documentId, scriptId).body,
        },
      })
      return { body: renderComicMemory(snapshot), writingData: { snapshot } }
    }
    const field = { script: "scriptMarkdown", subjects: "subjectMarkdown", shots: "shotMarkdown" }[plan.stage]
    const body =
      plain ?? value[field] ?? (!plan.guided && (value.subjectsMarkdown ?? value.markdown ?? value.text))
    if (typeof body === "string" && body.trim()) {
      if (plan.stage === "script") checkEpisodeScript(body, plan.comic.settings?.plan)
      return { body }
    }
  } catch (e) {
    if (e.code === "COMIC_SCRIPT_SCENE_COUNT") throw e
    if (e.code === "STORYBOARD_CONFLICT") problem(e.message, 409)
  }
  problem("本集返回的文稿结构不完整，请核对后重新生成。", 502)
}
