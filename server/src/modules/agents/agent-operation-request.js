import { creativeAgentError, creativeAgentId } from "./creative-agent-contract.js"
import { readComicRunGoal, resolveComicRunGoal } from "../narrative/comic-run-goal.js"
import { readNovelRunGoal, resolveNovelRunGoal } from "../narrative/novel-run-goal.js"
export { isUnifiedAgentRequest } from "../../shared/agent-entry-context.js"
export { assertAgentReplySource } from "../../shared/agent-reply-context.js"

const plain = value => value && Object.getPrototypeOf(value) === Object.prototype
export const readAgentReply = value => {
  if (!plain(value) || !Object.hasOwn(value, "executionId") || Object.keys(value).some(key => !["executionId", "stepId"].includes(key))) throw creativeAgentError()
  return { executionId: creativeAgentId(value.executionId), ...(value.stepId === undefined ? {} : { stepId: creativeAgentId(value.stepId) }) }
}
export const readAgentOperationBounds = value => {
  if (!plain(value) || !Object.hasOwn(value, "comicGoal") || value.owner !== "comic" ||
    Object.keys(value).some(key => !["owner", "comicGoal", "stageExplicit"].includes(key)) ||
    value.stageExplicit !== undefined && typeof value.stageExplicit !== "boolean") throw creativeAgentError()
  return { owner: "comic", comicGoal: readComicRunGoal(value.comicGoal), ...(value.stageExplicit === undefined ? {} : { stageExplicit: value.stageExplicit }) }
}

export const readAgentExplicitCommand = value => {
  if (!plain(value) || !["novel", "comic", "creative", "commerce"].includes(value.owner) ||
    !["create", "continue", "modify", "review"].includes(value.action) ||
    Object.keys(value).some(key => !["owner", "action", "novelGoal", "comicGoal", "deliverable", "videoInputMode"].includes(key)) ||
    value.deliverable !== undefined && !["text", "image", "video"].includes(value.deliverable) ||
    value.videoInputMode !== undefined && !["none", "multimodal", "video_reference", "first_frame", "first_last_frame", "frames"].includes(value.videoInputMode)) throw creativeAgentError()
  if (value.owner === "novel" ? !value.novelGoal || value.comicGoal : value.owner === "comic" ? !value.comicGoal || value.novelGoal : value.novelGoal || value.comicGoal) throw creativeAgentError()
  return { owner: value.owner, action: value.action, ...(value.novelGoal ? { novelGoal: readNovelRunGoal(value.novelGoal) } : {}),
    ...(value.comicGoal ? { comicGoal: readComicRunGoal(value.comicGoal) } : {}),
    ...(value.deliverable === undefined ? {} : { deliverable: value.deliverable }), ...(value.videoInputMode === undefined ? {} : { videoInputMode: value.videoInputMode }) }
}

export const readAgentRequest = value => {
  if (!plain(value) || value.version !== 1 || !["message", "reply", "ui_action"].includes(value.source) || !["fixed", "auto"].includes(value.entryMode) ||
    Object.keys(value).some(key => !["version", "source", "entryMode", "replyTo", "explicitCommand", "bounds"].includes(key))) throw creativeAgentError()
  if (value.explicitCommand !== undefined && value.source !== "ui_action") throw creativeAgentError()
  return { version: 1, source: value.source, entryMode: value.entryMode,
    ...(value.replyTo === undefined ? {} : { replyTo: readAgentReply(value.replyTo) }),
    ...(value.explicitCommand === undefined ? {} : { explicitCommand: readAgentExplicitCommand(value.explicitCommand) }),
    ...(value.bounds === undefined ? {} : { bounds: readAgentOperationBounds(value.bounds) }) }
}

// A mid-run click on a legacy task selects its already saved goal. The new
// runtime can compile the same explicit command as a current project button.
export const legacyAutoCompleteCommand = ctx => {
  const prefs = ctx.preferences ?? {}
  if (prefs.agentRequest || prefs.agentReply || prefs.comicClarification ||
    Boolean(prefs.novelRunGoal) === Boolean(prefs.comicRunGoal)) return null
  try {
    if (prefs.comicRunGoal) {
      const comicGoal = resolveComicRunGoal({ message: ctx.message, explicitGoal: prefs.comicRunGoal })
      return { owner: "comic", action: comicGoal.scope.kind === "new_episode" ? "create" : "continue", comicGoal, deliverable: "text" }
    }
    const novelGoal = resolveNovelRunGoal({ message: ctx.message, explicitGoal: prefs.novelRunGoal })
    const action = novelGoal.operation === "replan" ? "modify" : novelGoal.operation.startsWith("review") ? "review" : "continue"
    return { owner: "novel", action, novelGoal, deliverable: "text" }
  } catch (error) {
    if (error.code === "VALIDATION_ERROR") return null
    throw error
  }
}

// Called only at runtime load/reload. Stored input/hash and GET projections stay unchanged.
export const withUnifiedAgentRequest = ctx => {
  if (ctx.preferences?.agentRequest) {
    const agentRequest = readAgentRequest(ctx.preferences.agentRequest)
    return { ...ctx, preferences: { ...ctx.preferences, agentRequest,
      ...(agentRequest.replyTo ? { agentReply: agentRequest.replyTo } : {}), ...(agentRequest.bounds ? { agentOperationBounds: agentRequest.bounds } : {}) } }
  }
  const preferences = ctx.preferences ?? {}, comicGoal = preferences.comicRunGoal
  const explicitCommand = ctx.autoCompleteEnabledAt && !ctx.steps?.some(step => step.name === "prepare_agent_operation" && step.status === "completed")
    ? legacyAutoCompleteCommand(ctx) : null
  const source = explicitCommand ? "ui_action" : preferences.agentReply || preferences.comicClarification ? "reply" : "message"
  const agentRequest = readAgentRequest({ version: 1, source, entryMode: "fixed", ...(explicitCommand ? { explicitCommand } : {}),
    ...(preferences.agentReply ? { replyTo: preferences.agentReply } : {}),
    ...(preferences.agentOperationBounds || comicGoal ? { bounds: preferences.agentOperationBounds ?? { owner: "comic", comicGoal, stageExplicit: true } } : {}) })
  return { ...ctx, unifiedLegacyRequest: true, preferences: { ...preferences, agentRequest } }
}
