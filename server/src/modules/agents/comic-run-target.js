const COMIC_SCRIPT_SELECTION_REQUIRED = "AGENT_COMIC_SCRIPT_SELECTION_REQUIRED"
import { COMIC_SOURCE_KIND_SELECTION_REQUIRED } from "./comic-source-intake.js"
import { readComicRunGoal } from "../narrative/comic-run-goal.js"
import { creativeAgentError } from "./creative-agent-contract.js"
const creationNames = new Set(["create_adaptation_episode", "create_script_episode", "create_narrative_novel_episode"])
const preOwnerErrorCodes = new Set([
  COMIC_SCRIPT_SELECTION_REQUIRED,
  COMIC_SOURCE_KIND_SELECTION_REQUIRED,
  "AGENT_OPERATION_REQUIRED",
  "VALIDATION_ERROR",
  "AGENT_SKILL_NOT_FOUND",
  "AGENT_CAPABILITY_UNAVAILABLE"
])
const rejectedBeforeOwner = (ctx, step, index) => {
  if (step.status !== "failed" || step.taskId) return false
  if (preOwnerErrorCodes.has(step.result?.errorCode)) return true
  // Early protocol rows did not persist the preflight error code. Their frozen
  // request and the prefix at this exact attempt prove that the central guard
  // rejected the write before its business owner could run. A later correction
  // cannot retroactively turn that rejected attempt into an uncertain command.
  const request = ctx.preferences?.agentRequest
  return request?.version === 1 && !ctx.unifiedLegacyRequest && !request.explicitCommand &&
    !ctx.steps.slice(0, index).some(previous => previous.kind === "tool" &&
      previous.name === "prepare_agent_operation" && previous.status === "completed")
}
// A durable owner create receipt, never a title or directory entry, binds a new-episode goal.
export const resolveComicRunTarget = ctx => {
  const goal = ctx.preferences?.comicRunGoal === undefined ? null : readComicRunGoal(ctx.preferences.comicRunGoal)
  if (!goal) return null
  if (goal.scope.kind === "episode") return { state: "existing", episodeId: goal.scope.episodeId,
    episodeRevisionId: goal.scope.expectedEpisodeRevisionId, creationStepId: null }
  const attempts = (ctx.steps ?? []).filter((step, index) => creationNames.has(step.name) && !rejectedBeforeOwner(ctx, step, index)),
    completed = attempts.filter(step => step.status === "completed")
  if (completed.length > 1) throw creativeAgentError("VALIDATION_ERROR", "本轮存在多个创建回执，请先核对原步骤，不能猜测目标剧集。")
  if (completed.length) {
    const step = completed[0], episodes = step.name === "create_adaptation_episode" ? step.result?.adaptationEpisodes?.episodes : [step.result?.adaptationEpisode]
    if (episodes?.length !== 1 || !episodes[0]?.id || !episodes[0]?.currentRevision?.id) throw creativeAgentError("VALIDATION_ERROR", "创建回执不完整，请恢复原步骤后再继续。")
    const episode = episodes[0]
    readComicRunGoal({ version: 1, scope: { kind: "episode", episodeId: episode.id, expectedEpisodeRevisionId: episode.currentRevision.id }, stopAfter: goal.stopAfter })
    return { state: "bound", episodeId: episode.id, episodeRevisionId: episode.currentRevision.id, creationStepId: step.id }
  }
  return { state: attempts.length ? "creation_pending" : "unbound", episodeId: null, episodeRevisionId: null, creationStepId: attempts[0]?.id ?? null }
}
