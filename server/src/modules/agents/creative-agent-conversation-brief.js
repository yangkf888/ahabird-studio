import { CREATIVE_BRIEF_RESET_PATTERN } from "../../shared/creative-agent-conversation-scope.js"
import { isUnifiedAgentRequest } from "../../shared/agent-entry-context.js"

// Immutable user messages remain the source of truth. Do not invent a summary
// that turns inferred model copy into confirmed product facts.
const resetPattern = new RegExp(CREATIVE_BRIEF_RESET_PATTERN, "u")
export const creativeBriefWindow = (history, ctx) => {
  const turns = [...history.filter(turn => turn.id !== ctx.id), ctx]
  // The Agent receives immutable turns and decides which facts are relevant.
  // A phrase inside a new request must not silently erase conversation state.
  if (isUnifiedAgentRequest(ctx)) return turns
  const reset = turns.findLastIndex(turn => resetPattern.test(turn.message ?? ""))
  return turns.slice(Math.max(0, reset))
}
export const buildCreativeAgentBrief = (history, ctx) => {
  const turns = creativeBriefWindow(history, ctx)
  const messages = turns.map(turn => typeof turn.message === "string" ? turn.message : "").filter(Boolean)
  if (messages.reduce((sum, message) => sum + Array.from(message).length, 0) > 60000) {
    throw Object.assign(new Error("本次创作累积要求已超过会话简报容量，请新建对话继续；已有要求、版本和成果已保存，本步没有提交模型任务。"), { code: "AGENT_CONTEXT_LIMIT" })
  }
  return { version: 1, rootRequest: messages[0] ?? "", updates: messages.slice(1),
    referenceAssetIds: [...(turns.filter(turn => turn.referenceAssetIds?.length).at(-1)?.referenceAssetIds ?? [])],
    sourceTaskIds: [...new Set(turns.map(turn => turn.sourceTaskId).filter(Boolean))] }
}
