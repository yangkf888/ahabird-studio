import { creativeAgentError } from "./creative-agent-contract.js"
import { createCreativeAgentSkillGraph } from "./creative-agent-skill-graph.js"
import { remakeVersionHeading as heading } from "./agent-remake-candidate-format.js"

const candidateContract = Object.freeze({ kind: "prompt_candidates", mediaType: "video", defaultVariantCount: 3, selectionRequired: true })
const duplicateBodies = bodies => new Set(bodies.map(body => body.replace(/\r\n?/gu, "\n"))).size !== bodies.length
const plain = value => value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
const sameContract = value => plain(value) && Object.keys(value).length === 4 && Object.entries(candidateContract).every(([key, item]) => value[key] === item)
export const remakeCandidateOutputContract = ({ workflowOwnerKind, executionStrategy } = {}) =>
  workflowOwnerKind === "viral_remake" && executionStrategy === "media_delivery" ? { ...candidateContract } : null
export const remakeCandidateDeliveryPlan = ({ operation, loadedSkill } = {}) => {
  if (operation?.status !== "ready" || operation.deliverable !== "text" || ["modify", "review"].includes(operation.action) || loadedSkill?.workflowOwnerKind !== "viral_remake" ||
    loadedSkill.executionStrategy !== "media_delivery" || !sameContract(loadedSkill.outputContract)) return null
  const selection = operation.methodSelection
  if (selection && ![loadedSkill.skillId, loadedSkill.canonicalSkillId].includes(selection.skillId)) throw creativeAgentError("AGENT_DELIVERY_INVALID", "当前加载方法与本轮候选合同不一致。")
  const count = selection?.variantCount ?? candidateContract.defaultVariantCount
  if (!Number.isInteger(count) || count < 1 || count > 3 || count !== 3 && (typeof selection?.countEvidence !== "string" || !selection.countEvidence.trim())) throw creativeAgentError("AGENT_DELIVERY_INVALID", "候选数量须沿用本轮已核验的用户要求。")
  return { ...candidateContract, expectedVariantCount: count }
}

export const splitRemakePromptVersions = text => {
  if (typeof text !== "string" || !text.trim()) throw creativeAgentError("AGENT_DELIVERY_INVALID")
  const matches = [...text.matchAll(heading)]
  if (!matches.length) return [{ key: "A", title: "完整复刻提示词", text: text.trim() }]
  const versions = matches.map((match, index) => ({
    key: match[1], title: match[0].replace(/^##\s*/u, "").trim(),
    text: text.slice(match.index, matches[index + 1]?.index ?? text.length).trim()
  }))
  if (versions.some((version, index) => version.key !== "ABC"[index] || !version.text) ||
    new Set(versions.map(version => version.text)).size !== versions.length) {
    throw creativeAgentError("AGENT_DELIVERY_INVALID", "复刻提示词版本不完整，请保持每版独立且顺序清楚。")
  }
  return versions
}

// Explicit Artifact delivery already has independent manuscripts. Validate their
// exact bodies and receipts; the chat summary is not another candidate.
export const reviewSavedRemakeCandidates = ({ artifacts, expectedVariantCount }) => {
  if (!Number.isInteger(expectedVariantCount) || expectedVariantCount < 1 || expectedVariantCount > 3) throw creativeAgentError("AGENT_DELIVERY_INVALID")
  let reason = artifacts.length !== expectedVariantCount ? "variant_count_mismatch" : null
  const bodies = artifacts.map(({ text }) => {
    const matches = [...text.matchAll(heading)]
    return matches.length === 1 ? text.slice(matches[0].index + matches[0][0].length).trim() : text.trim()
  })
  if (artifacts.some(({ reference, text, attached }, index) => reference.kind !== "prompt" || !attached || !text.trim() ||
    [...text.matchAll(heading)].some((match, ordinal, matches) => matches.length !== 1 || match[1] !== "ABC"[index])) ||
    bodies.some(body => !body) || duplicateBodies(bodies) ||
    new Set(artifacts.map(item => item.reference.artifactId)).size !== artifacts.length) reason = "invalid_variant_structure"
  const candidateDelivery = { version: 1, status: reason ? "incomplete" : "complete", mediaType: "video", selectionRequired: true,
    expectedVariantCount, actualVariantCount: artifacts.length, ...(reason ? { reason, errorCode: "AGENT_REMAKE_CANDIDATES_INCOMPLETE", preservedOriginal: true } : {}),
    candidates: reason ? [] : artifacts.map(({ reference }, index) => ({ key: "ABC"[index], ...reference })) }
  return { candidateDelivery, reviewIssues: [], voiceoverReviews: [] }
}

// Validate the candidate bundle while treating each prompt body as opaque.
export const reviewOnePassRemakeDraft = ({ text, expectedVariantCount, externalDelivery = false }) => {
  const strict = expectedVariantCount !== undefined
  if (strict && (!Number.isInteger(expectedVariantCount) || expectedVariantCount < 1 || expectedVariantCount > 3)) throw creativeAgentError("AGENT_DELIVERY_INVALID")
  let versions, count = 0, reason
  if (strict) {
    if (typeof text !== "string" || !text.trim()) throw creativeAgentError("AGENT_DELIVERY_INVALID")
    const headings = [...text.matchAll(heading)]
    count = headings.length || 1
    try { versions = splitRemakePromptVersions(text) } catch (error) { if (error?.code !== "AGENT_DELIVERY_INVALID") throw error; reason = "invalid_variant_structure" }
    if (count !== expectedVariantCount) reason = "variant_count_mismatch"
    if (versions) {
      const bodies = versions.map(version => headings.length ? version.text.slice(version.text.indexOf("\n") + 1).trim() : version.text.trim())
      if (headings.length && (headings.some((value, index) => value[1] !== "ABC"[index]) || versions.some(version => !version.text.includes("\n"))) ||
        bodies.some(body => !body) || duplicateBodies(bodies)) reason = "invalid_variant_structure"
    }
    if (externalDelivery) reason = "unexpected_external_delivery"
    if (reason) return { versions: [{ key: "original", title: "复刻提示词完整原稿（候选合同待核对）", text }], artifactKind: "document", reviewIssues: [], voiceoverReviews: [],
      candidateDelivery: { version: 1, status: "incomplete", mediaType: "video", selectionRequired: true, expectedVariantCount, actualVariantCount: count,
        errorCode: "AGENT_REMAKE_CANDIDATES_INCOMPLETE", reason, preservedOriginal: true } }
  } else versions = splitRemakePromptVersions(text)
  return { versions, reviewIssues: [], voiceoverReviews: [], ...(strict ? { artifactKind: "prompt", candidateDelivery: { version: 1, status: "complete", mediaType: "video",
    selectionRequired: true, expectedVariantCount, actualVariantCount: versions.length } } : {}) }
}

const sameVersion = (left, right) => left?.artifactId === right.artifactId && left?.revisionId === right.revisionId
const isDeliveredRemakeCandidate = (ctx, reference, history) => {
  const documentId = ctx.session?.canvasDocumentId
  if (!documentId || !reference?.artifactId || !reference.revisionId) return false
  return history.filter(run => run.sessionId === ctx.sessionId).some(run => (run.steps ?? []).some(step => {
    const value = step.result?.candidateDelivery
    return step.kind === "tool" && step.name === "deliver_artifact" && step.status === "completed" && value?.version === 1 && value.status === "complete" &&
      value.selectionRequired === true && value.mediaType === "video" && Number.isInteger(value.expectedVariantCount) && value.expectedVariantCount >= 1 && value.expectedVariantCount <= 3 &&
      value.actualVariantCount === value.expectedVariantCount && Array.isArray(value.candidates) && value.candidates.length === value.expectedVariantCount &&
      value.candidates.every((item, index) => item.key === "ABC"[index] && item.kind === "prompt" && item.documentId === documentId &&
        step.result.artifactRefs?.some(ref => sameVersion(ref, item) && ref.documentId === documentId && ref.kind === "prompt")) &&
      value.candidates.some(item => sameVersion(item, reference))
  }))
}

// A reply can carry an actual earlier selection through its durable reply links.
// Reads, model suggestions and cancelled turns cannot choose a version.
const requestedVersion = (ctx, history) => {
  const visited = new Set()
  let turn = ctx
  while (turn && !visited.has(turn.id) && visited.size < 20) {
    if (turn.artifactReferences?.length) return turn.artifactReferences.length === 1 ? turn.artifactReferences[0] : null
    visited.add(turn.id)
    const reply = turn.preferences?.agentRequest?.replyTo ?? turn.preferences?.agentReply
    if (!reply) break
    turn = history.find(run => run.id === reply.executionId && run.sessionId === ctx.sessionId && run.userId === ctx.userId &&
      run.workspaceType === ctx.workspaceType && run.workspaceId === ctx.workspaceId && run.status === "waiting_input" &&
      (!reply.stepId || run.steps?.some(step => step.id === reply.stepId)))
  }
  return null
}

export const selectedRemakeCandidateReference = (ctx, history) => {
  const reference = requestedVersion(ctx, history)
  return isDeliveredRemakeCandidate(ctx, reference, history) ? reference : null
}

export const assertRemakeCandidateSelection = ({ ctx, sourceArtifact, history = [] }) => {
  if (!sourceArtifact || sourceArtifact.documentId !== ctx.session?.canvasDocumentId) return false
  const candidate = isDeliveredRemakeCandidate(ctx, sourceArtifact, history)
  if (candidate && !sameVersion(requestedVersion(ctx, history), sourceArtifact)) throw creativeAgentError("VALIDATION_ERROR",
    "这份提示词属于已交付的复刻候选，请先由用户选择一个确切版本再准备生成；不能自行挑选一版或把多版全部报价。")
  return candidate
}

export const composeOnePassRemakeGraph = ({ snapshot, stepId, versions,
  analysisAssets, title }) => {
  if (!Array.isArray(versions) || !versions.length || versions.length > 3) {
    throw creativeAgentError("AGENT_DELIVERY_INVALID")
  }
  let current = snapshot
  const outputNodes = new Map(), outputEdges = new Map()
  for (const version of versions) {
    // A Canvas label is limited to 200 code points. The manuscript keeps its full heading.
    const nodeTitle = Array.from(version.title.replaceAll("\t", " ")).slice(0, 200).join("").trimEnd()
    const next = createCreativeAgentSkillGraph({ snapshot: current,
      step: { id: `${stepId}:${version.key}`, input: { title: nodeTitle, prompt: version.text } },
      analysisAssets, generationAssets: [], title })
    for (const node of next.nodes) outputNodes.set(node.id, node)
    for (const edge of next.edges) outputEdges.set(edge.id, edge)
    current = { ...current,
      nodes: [...new Map([...current.nodes, ...next.nodes].map(node => [node.id, node])).values()],
      edges: [...new Map([...current.edges, ...next.edges].map(edge => [edge.id, edge])).values()] }
  }
  return { nodes: [...outputNodes.values()], edges: [...outputEdges.values()] }
}
