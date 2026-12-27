import { isDeepStrictEqual } from "node:util"
import { creativeAgentGenerationNodes } from "./creative-agent-generation-nodes.js"
import { creativeAgentError } from "./creative-agent-contract.js"
import { CANVAS_GRAPH_LIMITS } from "../canvas/canvas-document.js"
import { getCanvasNodeLayoutSize, placeCanvasNodeAdditions } from "../canvas/canvas-node-layout.js"

const edge = (source, target) => ({
  id: `agent-edge:${source.id}:${target.id}`, source: source.id, target: target.id,
  sourceHandle: "source", targetHandle: "target", type: "canvasBezier",
  className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
  data: { canvasConnection: true, sourceKind: source.type, targetKind: target.type,
    ...(source.type !== "text" ? { sourceMediaType: source.type } : {}) }
})

const nextPromptPosition = (snapshot, refs) => {
  const x = Math.max(0, ...refs.map(n => n.position.x + getCanvasNodeLayoutSize(n).width)) + 140
  let y = refs.length ? refs.reduce((sum, n) => sum + n.position.y, 0) / refs.length : 0
  const occupied = snapshot.nodes.filter(n => n.position.x < x + 400 + 60 && n.position.x + getCanvasNodeLayoutSize(n).width + 60 > x)
    .sort((a, b) => a.position.y - b.position.y)
  for (const node of occupied) {
    const bottom = node.position.y + getCanvasNodeLayoutSize(node).height + 60
    if (node.position.y < y + 320 + 60 && bottom > y) y = bottom
  }
  return { x, y }
}

// Source nodes are supplied only after the caller verifies their exact body and
// revision. Automatic matching must never treat an artifact preview as a prompt.
export const createCreativeAgentSkillGraph = ({ snapshot, step, analysisAssets = [], generationAssets = [], outputs = [], taskId, title, sourcePromptNode,
  includeDraftGeneration = false, newPromptNode, resultTitle = "完整提示词" }) => {
  const assets = [...new Map([...analysisAssets, ...generationAssets].map(a => [a.id, a])).values()]
  const occupiedIds = new Set(snapshot.nodes.map(node => node.id))
  const referenceId = assetId => {
    const base = `agent-ref:${assetId}`
    let id = base, suffix = 1
    while (occupiedIds.has(id)) id = `${base}:${suffix++}`
    occupiedIds.add(id)
    return id
  }
  const referenceCandidates = assets.map((a, i) => snapshot.nodes.find(n => n.data.assetId === a.id && n.type === a.mediaType) ?? ({
    id: referenceId(a.id), type: a.mediaType, position: { x: 0, y: i * 380 },
    data: { kind: a.mediaType, title: a.originalName.slice(0, 200), canvasRole: "reference", source: "asset", assetId: a.id, mediaType: a.mediaType }
  }))
  const existingIds = new Set(snapshot.nodes.map(node => node.id))
  const additions = new Map(placeCanvasNodeAdditions(snapshot.nodes, referenceCandidates.filter(node => !existingIds.has(node.id)))
    .map(node => [node.id, node]))
  const refs = referenceCandidates.map(node => additions.get(node.id) ?? node)
  // Analysis order describes observation, while generation order is the
  // admitted @图片N/@视频N input contract. Never derive it by filtering refs.
  const refByAsset = new Map(refs.map(node => [node.data.assetId, node]))
  const generationRefs = [...new Set(generationAssets.map(asset => asset.id))].map(id => refByAsset.get(id))
  const savedPrompt = sourcePromptNode ?? (includeDraftGeneration ? undefined : snapshot.nodes.find(n =>
    n.type === "text" && !n.data.artifactReference && n.data.outputText === step.input.prompt))
  const prompt = savedPrompt ?? {
    id: newPromptNode?.id ?? `agent-prompt:${step.id}`, type: "text", position: nextPromptPosition(snapshot, refs), width: 400, height: 320,
    data: newPromptNode?.data ?? { kind: "text", title: step.input.title ?? resultTitle, outputText: step.input.prompt }
  }
  const existingGenerations = snapshot.edges.filter(e => e.source === prompt.id).map(e => snapshot.nodes.find(n => n.id === e.target)).filter(n => n && ["image", "video"].includes(n.type))
  const generated = includeDraftGeneration || taskId || outputs.length ? creativeAgentGenerationNodes({ snapshot, step, taskId, kind: step.name === "generate_image" ? "image" : "video", outputs, title,
    position: { x: prompt.position.x + getCanvasNodeLayoutSize(prompt).width + 160,
      y: Math.max(prompt.position.y, ...existingGenerations.map(n => n.position.y + getCanvasNodeLayoutSize(n).height + 80)) }, references: generationRefs }) : []
  return { nodes: [...refs, prompt, ...generated], edges: [
    ...refs.filter(n => analysisAssets.some(a => a.id === n.data.assetId)).map(n => edge(n, prompt)), ...generated.flatMap(g => [edge(prompt, g),
      ...generationRefs.map(n => edge(n, g))])
  ] }
}

// Each input has an authorized full revision and its own ordered image assets.
// Work against the accumulated graph so shared references get one node while
// even two identical prompt bodies can have independent image slots.
export const createCreativeAgentImageSetGraph = ({ snapshot, rows }) => {
  const nodes = new Map(snapshot.nodes.map(node => [node.id, node]))
  const edges = new Map(snapshot.edges.map(edge => [edge.id, edge]))
  const projectedNodes = new Map(), projectedEdges = new Map(), replacements = new Map()
  const promptIds = new Set(), managedTargets = new Set()
  for (const { step, canvasStepId = step.id, failedTaskId, referenceAssets, source, sourceText, newPromptNode, outputs = [] } of rows) {
    const id = `agent-generation:${canvasStepId}`, before = nodes.get(id)
    const retry = Boolean(before && failedTaskId && before.data.taskId === failedTaskId &&
      before.data.canvasRole === "task" && !before.data.assetId && !before.data.mediaId)
    if (step.taskId && !before || before && (before.type !== "image" || !["task", "output"].includes(before.data.canvasRole) ||
      before.data.taskId && before.data.taskId !== step.taskId && !retry || before.data.assetId && !before.data.taskId)) {
      throw creativeAgentError("VALIDATION_ERROR", "套图的图片节点已被替换，请重新核对该图位。")
    }
    // Only a verified failed attempt can release a slot for the next quote.
    // Its Task and original Step remain durable records outside the Canvas.
    if (retry) {
      const data = { ...before.data }
      delete data.taskId
      nodes.set(id, { ...before, data })
    }
    const copyId = `agent-prompt:${canvasStepId}`, copy = nodes.get(copyId)
    if (copy && (copy.type !== "text" || copy.data.artifactReference || copy.data.outputText !== sourceText)) {
      throw creativeAgentError("VALIDATION_ERROR", "套图的提示词副本已变化，请重新核对该图位。")
    }
    const prompt = copy ?? (source && !promptIds.has(source.id) ? source : undefined)
    const attachment = newPromptNode && !promptIds.has(newPromptNode.id) ? newPromptNode : undefined
    if (attachment && nodes.has(attachment.id)) throw creativeAgentError("VALIDATION_ERROR", "文稿原定位置已有其他节点，请重新核对该图位。")
    const graph = createCreativeAgentSkillGraph({ snapshot: { nodes: [...nodes.values()], edges: [...edges.values()] },
      step: { ...step, id: canvasStepId, input: { ...step.input, prompt: sourceText } }, taskId: step.taskId, outputs, analysisAssets: referenceAssets,
      generationAssets: referenceAssets, sourcePromptNode: prompt, newPromptNode: attachment,
      includeDraftGeneration: true, resultTitle: step.quote.sourceArtifact.title, title: step.quote.sourceArtifact.title })
    const generated = graph.nodes.find(node => node.id === id)
    if (!generated) throw creativeAgentError("VALIDATION_ERROR", "套图的任务节点与图位不一致，请重新核对。")
    const promptId = prompt?.id ?? attachment?.id ?? copyId
    promptIds.add(promptId)
    managedTargets.add(promptId)
    managedTargets.add(id)
    for (const node of graph.nodes) {
      nodes.set(node.id, node)
      projectedNodes.set(node.id, node)
    }
    for (const edge of graph.edges) {
      edges.set(edge.id, edge)
      projectedEdges.set(edge.id, edge)
    }
    if (before && (!before.data.taskId || retry)) {
      const data = { ...before.data, ...generated.data, title: before.data.title }
      if (retry && !generated.data.taskId) delete data.taskId
      // A requote may switch between pixel-size and aspect-ratio models.
      for (const key of ["routeKey", "aspectRatio", "resolution", "imageWidth", "imageHeight", "imageQuality", "imageOutputFormat", "imageGoogleSearch"]) {
        if (!Object.hasOwn(generated.data, key)) delete data[key]
      }
      if (!isDeepStrictEqual(before.data, data)) replacements.set(id, { ...before, data })
    } else if (before && !isDeepStrictEqual(before.data.referenceNodeIds, generated.data.referenceNodeIds)) {
      // A reference card can be replaced after submission while the actual
      // admitted Asset is still readable. Keep the result on its original card.
      replacements.set(id, { ...before, data: { ...before.data, referenceNodeIds: generated.data.referenceNodeIds,
        referenceAssetIds: generated.data.referenceAssetIds, ...(outputs.length ? { canvasRole: "output",
          assetId: generated.data.assetId, mediaId: generated.data.mediaId } : {}) } })
    }
  }
  const removedEdgeIds = new Set()
  for (const old of snapshot.edges) {
    const expected = projectedEdges.get(old.id)
    if (expected) {
      if (old.source !== expected.source || old.target !== expected.target) removedEdgeIds.add(old.id)
    } else if (managedTargets.has(old.target) && old.id === `agent-edge:${old.source}:${old.target}`) {
      removedEdgeIds.add(old.id)
      edges.delete(old.id)
    }
  }
  const edgeCount = edges.size
  if (nodes.size > CANVAS_GRAPH_LIMITS.nodes || edgeCount > CANVAS_GRAPH_LIMITS.edges) {
    const message = `加入这套图片后，画布需要 ${nodes.size} 个节点、${edgeCount} 条连线。每份画布最多支持 ${CANVAS_GRAPH_LIMITS.nodes} 个节点、${CANVAS_GRAPH_LIMITS.edges} 条连线。请减少每页的参考图，或将图位分到多份画布。`
    throw Object.assign(creativeAgentError("VALIDATION_ERROR", message), { hostReject: true })
  }
  return { nodes: [...projectedNodes.values()], edges: [...projectedEdges.values()], replacements, removedEdgeIds }
}
