export const AGENT_WORKFLOWS = Object.freeze(["creative", "novel", "comic", "commerce"])
export const isUnifiedAgentRequest = ctx => ctx?.preferences?.agentRequest?.version === 1

export const isCanvasAgentProject = ctx => ["canvas", "commerce"].includes(ctx.session?.canvasDocument?.projectType) &&
  !["novel", "comic"].includes(ctx.session?.projectIntent ?? ctx.projectIntent) &&
  !["novel", "comic"].includes(ctx.operation?.owner) && !ctx.preferences?.novelRunGoal && !ctx.preferences?.comicRunGoal

// A workflow can be selected only before this server-owned automatic session
// has acquired a real project. A user's existing document is never retyped.
export const isPendingAutomaticSession = session => Boolean(session?.preferences?.agentEntryMode === "auto" &&
  !session.canvasDocumentId && !session.projectIntent && !session.preferences.agentWorkflow)

export const isCanvasExperienceRequest = ({ session, projectIntent, operation, preferences = {}, referenceAssetIds, skillId, sourceTaskId, artifactReferences }) => {
  const request = preferences.agentRequest
  if (session?.projectIntent || projectIntent || session?.preferences?.skillTrial || preferences.skillTrial ||
    operation?.owner && operation.owner !== "creative" || preferences.novelRunGoal || preferences.comicRunGoal ||
    preferences.agentOperationBounds || preferences.comicClarification || request?.bounds) return false
  if (isPendingAutomaticSession(session)) {
    // Admission verifies the selected asset is an image before enabling this
    // entry. A creative request can still select any real project workflow.
    return request?.entryMode === "auto" && request.source === "message" && !request.replyTo &&
      referenceAssetIds?.length === 1 && !skillId && !sourceTaskId && !artifactReferences?.length
  }
  return Boolean(session?.canvasDocumentId) && session.canvasDocument?.projectType === "canvas" &&
    (!session.preferences?.agentWorkflow || session.preferences.agentWorkflow === "creative") &&
    (request?.entryMode !== "auto" || session.preferences?.agentWorkflow === "creative")
}

// The server freezes the protocol on each new execution. Replays of already
// admitted work keep their original version, including an absent version.
export const isCanvasExperience = ctx => ctx.preferences?.canvasExperienceVersion === 1 && isCanvasExperienceRequest(ctx)
