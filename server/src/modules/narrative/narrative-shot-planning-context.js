import { MAX_COMIC_SHOT_SECONDS } from "../../shared/comic-shot-duration.js"
import { assertComicEpisodeShotPlan } from "../../shared/comic-episode-production-plan.js"

const maximumScaffoldCharacters = 1400
const maximumCorrectionCharacters = 700
const creativeFields = ["title", "visualTask", "entryState", "exitState"]
const sourceKeys = ["documentId", "episodeId", "episodeRevisionId", "chapterId", "scriptDocumentId",
  "scriptDocumentStateVersion", "subjectPlanId", "subjectPlanStateVersion", "subjectPlanSourceScriptDocumentStateVersion"]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const plain = value => value && Object.getPrototypeOf(value) === Object.prototype
const only = (value, keys) => plain(value) && Object.keys(value).every(key => keys.includes(key))
const integer = value => Number.isSafeInteger(value) && value >= 0
const version = value => value === null || value === undefined ? null : Number(value)

// This is a bounded source directory, not a generated candidate or a substitute
// for the formal screenplay. Admission still revalidates every current source.
export const createNarrativeShotPlanningContext = ({ documentId, episode, script, scriptDocument, subjectPlan, preferences }) => {
  const source = { documentId, episodeId: episode.id, episodeRevisionId: episode.currentRevision.id,
    chapterId: episode.chapterId, scriptDocumentId: script?.id ?? null,
    scriptDocumentStateVersion: version(script?.stateVersion), subjectPlanId: subjectPlan?.id ?? null,
    subjectPlanStateVersion: version(subjectPlan?.stateVersion),
    subjectPlanSourceScriptDocumentStateVersion: version(subjectPlan?.sourceScriptDocumentStateVersion) }
  const base = { version: 1, source, complete: false }
  if (!script || !scriptDocument) return { ...base, status: "blocked", instruction: "请先采用本集正式剧本，再进行三提规划。" }
  if (!subjectPlan?.confirmedAt || source.subjectPlanSourceScriptDocumentStateVersion !== source.scriptDocumentStateVersion) {
    return { ...base, status: "blocked", instruction: "当前二提主体正典尚未确认或来源剧本版本已变化；请先按原采用流程核对，不能用旧主体规划新的三提。" }
  }
  const sceneOutline = scriptDocument.sceneOutline ?? []
  const shotDurationSeconds = episode.currentRevision.productionPlan?.shotDurationSeconds ??
    preferences?.comicShotDurationSeconds ?? scriptDocument.shotDurationSeconds
  try {
    assertComicEpisodeShotPlan({ productionPlan: episode.currentRevision.productionPlan ?? null, shotDurationSeconds,
      scriptDurationSeconds: scriptDocument.shotDurationSeconds, targetShotCount: sceneOutline.length, sceneOutline })
  } catch (error) {
    if (error.code !== "VALIDATION_ERROR") throw error
    return { ...base, status: "blocked", instruction: error.message }
  }
  const planScaffold = []
  for (const scene of sceneOutline) {
    const entry = { sceneTitle: scene.sceneTitle, durationSeconds: shotDurationSeconds }
    if (JSON.stringify([...planScaffold, entry]).length > maximumScaffoldCharacters) break
    planScaffold.push(entry)
  }
  const complete = sceneOutline.length === 0 || planScaffold.length === sceneOutline.length
  const stylePresetId = preferences?.comicStylePresetId && preferences.comicStylePresetId !== "custom"
    ? preferences.comicStylePresetId : null
  const styleNote = stylePresetId ? `，stylePresetId=${stylePresetId}` : ""
  return { ...base, status: complete ? "planning_required" : "source_required", complete,
    targetShotCount: sceneOutline.length, shotDurationSeconds, planScaffold,
    requiredCreativeFields: [...creativeFields],
    ...(complete ? { generationInput: { episodeId: episode.id, expectedEpisodeRevisionId: episode.currentRevision.id,
      targetShotCount: sceneOutline.length, shotDurationSeconds } } : {}),
    instruction: sceneOutline.length === 0
      ? `当前正式剧本为现成剧本且无预拆场次纲要（sceneOutline为空）。请依据已读取的正式剧本正文与已确认主体（若本轮尚未读取可先 read_artifact / read_narrative_subjects），按剧情场景自主规划 shotPlan（每条含 sceneTitle、title、visualTask、entryState、exitState，durationSeconds=${shotDurationSeconds}，targetShotCount 填 0 或实际条数${styleNote}）后直接调用 generate_narrative_shots；不要重复 read_narrative_context 或 read_narrative_shots。`
      : complete
        ? `当前没有三提任务。依据已读取的正式剧本补齐每项 requiredCreativeFields 后调用 generate_narrative_shots${styleNote ? `（${styleNote.slice(1)}）` : ""}；这是规划骨架，不是可采用候选。sceneTitle 必须原顺序逐字保留编号和分隔符，不能用 locationHint 或地点名改写。不要重复读取不存在的候选；报价时仍会重新核对来源。`
        : "此轻量回执未包含完整场次规划。请依据本轮已读取的正式剧本原文核对完整场次后按原顺序规划；不得把局部 planScaffold 当作整集计划，不要重复 read_narrative_context 或 read_narrative_shots。" }
}

// Only this small, source-pinned directory may survive as a pinned observation.
// Do not retain arbitrary tool fields or source/manuscript bodies through it.
export const isNarrativeShotPlanningContext = value => {
  if (!only(value, ["version", "status", "source", "complete", "targetShotCount", "shotDurationSeconds", "planScaffold",
    "requiredCreativeFields", "generationInput", "instruction"]) || value.version !== 1 ||
    !["planning_required", "source_required", "blocked"].includes(value.status) || typeof value.complete !== "boolean" ||
    typeof value.instruction !== "string" || value.instruction.length > 500 || JSON.stringify(value).length > 2500 ||
    !only(value.source, sourceKeys) || Object.keys(value.source).length !== sourceKeys.length ||
    !["documentId", "episodeId", "episodeRevisionId", "chapterId"].every(key => typeof value.source[key] === "string" && UUID.test(value.source[key])) ||
    !sourceKeys.every(key => key.endsWith("Version") ? value.source[key] === null || integer(value.source[key])
      : value.source[key] === null || typeof value.source[key] === "string" && UUID.test(value.source[key]))) return false
  if (value.status === "blocked") return !value.complete && value.planScaffold === undefined && value.generationInput === undefined
  if (!integer(value.targetShotCount) || value.targetShotCount > 200 || !integer(value.shotDurationSeconds) ||
    value.shotDurationSeconds < 1 || value.shotDurationSeconds > MAX_COMIC_SHOT_SECONDS || !Array.isArray(value.planScaffold) ||
    value.planScaffold.length > value.targetShotCount || JSON.stringify(value.planScaffold).length > maximumScaffoldCharacters ||
    !value.planScaffold.every(entry => only(entry, ["sceneTitle", "durationSeconds"]) && Object.keys(entry).length === 2 &&
      typeof entry.sceneTitle === "string" && entry.sceneTitle.length > 0 && Array.from(entry.sceneTitle).length <= 200 &&
      entry.durationSeconds === value.shotDurationSeconds) ||
    JSON.stringify(value.requiredCreativeFields) !== JSON.stringify(creativeFields)) return false
  if (!value.complete) return value.status === "source_required" && value.generationInput === undefined
  return value.status === "planning_required" &&
    (value.targetShotCount > 0 ? value.planScaffold.length === value.targetShotCount : value.planScaffold.length === 0) &&
    value.source.scriptDocumentId !== null && value.source.subjectPlanId !== null && value.source.scriptDocumentStateVersion !== null &&
    value.source.subjectPlanStateVersion !== null && value.source.subjectPlanSourceScriptDocumentStateVersion === value.source.scriptDocumentStateVersion &&
    only(value.generationInput, ["episodeId", "expectedEpisodeRevisionId", "targetShotCount", "shotDurationSeconds"]) &&
    Object.keys(value.generationInput).length === 4 && value.generationInput.episodeId === value.source.episodeId &&
    value.generationInput.expectedEpisodeRevisionId === value.source.episodeRevisionId &&
    value.generationInput.targetShotCount === value.targetShotCount && value.generationInput.shotDurationSeconds === value.shotDurationSeconds
}

export const narrativeShotPlanCorrection = ({ sceneOutline, requestedPlan }) => {
  const correction = { rule: "exactOrderedSceneTitles", field: "shotPlan[].sceneTitle", readTool: "read_narrative_shots",
    expectedSceneCount: sceneOutline.length, suppliedSceneCount: requestedPlan.length, expectedSceneTitles: [], complete: false }
  for (const scene of sceneOutline) {
    const titles = [...correction.expectedSceneTitles, scene.sceneTitle]
    if (JSON.stringify({ ...correction, expectedSceneTitles: titles }).length > maximumCorrectionCharacters) break
    correction.expectedSceneTitles = titles
  }
  correction.complete = correction.expectedSceneTitles.length === sceneOutline.length
  return correction
}
