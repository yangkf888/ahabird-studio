import { creativeAgentProjectTitle } from "../../shared/creative-agent-title.js"
import { getCanvasMediaLayoutSize } from "../canvas/canvas-node-layout.js"

// A generation keeps one Canvas node identity throughout its Task lifecycle.
export const creativeAgentGenerationNodeId = (stepId, index) => `agent-generation:${stepId}${index ? `:${index}` : ""}`
export const creativeAgentGenerationNodes = ({ snapshot, step, taskId, kind, outputs = [], position, title, references }) =>
  (outputs.length ? outputs : [{ taskId, mediaType: kind }]).map((a, index) => {
    const parameters = step.quote?.parameters ?? {}, routeKey = step.quote?.intent?.routeKey
    const referenceSlot = type => type === "image" && ["first_frame", "first_last_frame", "frames"].includes(parameters.referenceMode)
      ? "configured-frames" : `configured-${type}`
    const payload = Object.fromEntries(["aspectRatio", "resolution"].filter(key => typeof parameters[key] === "string").map(key => [key, parameters[key]]))
    if (!payload.aspectRatio && Number.isFinite(parameters.width) && parameters.width > 0 &&
      Number.isFinite(parameters.height) && parameters.height > 0) payload.aspectRatio = `${parameters.width}:${parameters.height}`
    for (const [field, key] of [["imageWidth", "width"], ["imageHeight", "height"], ["imageQuality", "quality"], ["imageOutputFormat", "outputFormat"], ["imageGoogleSearch", "googleSearch"]]) {
      if (parameters[key] !== undefined) payload[field] = parameters[key]
    }
    if (typeof routeKey === "string" && /^msr_[A-Za-z0-9_-]{24}$/u.test(routeKey)) payload.routeKey = routeKey
    if (Number.isFinite(parameters.durationSeconds)) { payload.durationSeconds = parameters.durationSeconds; payload.duration = String(parameters.durationSeconds) }
    if (typeof parameters.referenceMode === "string") payload.generationMode = parameters.referenceMode
    const frame = getCanvasMediaLayoutSize(payload)
    const generationId = creativeAgentGenerationNodeId(step.id, index)
    const outputTaskId = a.taskId ?? taskId
    const sameTask = n => outputTaskId && n.data.taskId === outputTaskId && n.type === a.mediaType &&
      n.data.canvasRole !== "reference" && (!a.id || !n.data.assetId || n.data.assetId === a.id)
    const canonical = snapshot.nodes.find(n => n.id === generationId && n.type === a.mediaType &&
      (sameTask(n) || n.data.canvasRole === "task" && !n.data.taskId && !n.data.assetId))
    const existing = canonical ?? snapshot.nodes.find(sameTask)
    const nodeTitle = [existing?.data.title, step.quote?.sourceArtifact?.title].find(value => typeof value === "string" && value.trim()) ?? title
    return { id: existing?.id ?? generationId, type: a.mediaType,
      position: existing?.position ?? { x: position.x, y: position.y + index * (frame.height + 80) },
      width: existing?.width ?? frame.width, height: existing?.height ?? frame.height,
      data: { kind: a.mediaType, title: creativeAgentProjectTitle(nodeTitle, 60), canvasRole: a.id ? "output" : "task",
        ...(outputTaskId ? { taskId: outputTaskId } : {}),
        ...(a.id ? { assetId: a.id, mediaId: a.mediaId } : {}), mediaType: a.mediaType, prompt: parameters.prompt ?? step.input.prompt, ...payload,
        referenceNodeIds: references.map(n => n.id),
        referenceAssetIds: references.filter(n => n.type === "image").map(n => n.data.assetId),
        ...(a.mediaType === "video" && references.length ? {
          referenceMediaNodeIdsBySlot: Object.fromEntries(["image", "video", "audio"].flatMap(type => {
            const nodes = references.filter(n => n.type === type)
            return nodes.length ? [[referenceSlot(type), nodes.map(n => n.id)]] : []
          })),
          referenceMediaAssetIdsBySlot: Object.fromEntries(["image", "video", "audio"].flatMap(type => {
            const nodes = references.filter(n => n.type === type)
            return nodes.length ? [[referenceSlot(type), nodes.map(n => n.data.assetId)]] : []
          }))
        } : {}) }
    }
  })
