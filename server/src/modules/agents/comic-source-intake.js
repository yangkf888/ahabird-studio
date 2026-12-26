export const COMIC_SOURCE_KIND_SELECTION_REQUIRED = "AGENT_COMIC_SOURCE_KIND_SELECTION_REQUIRED"
export const comicSourceKindSelectionMessage = "所选文稿保存为普通文档。请选择按小说原文改编，或用作现成剧本。"

// Use the scoped read receipt, never the manuscript title, formatting or model classification.
export const selectedComicArtifactKind = (ctx, artifactId, revisionId, beforeOrdinal) => {
  const documentId = ctx.session?.canvasDocumentId
  if (!documentId || ctx.session.projectIntent !== "comic" && ctx.session.canvasDocument?.projectType !== "comic" ||
    !ctx.artifactReferences?.some(ref => ref.artifactId === artifactId && ref.revisionId === revisionId)) return null
  const read = ctx.steps?.findLast(step => (beforeOrdinal === undefined || step.ordinal < beforeOrdinal) &&
    step.kind === "tool" && step.name === "read_artifact" && step.status === "completed" &&
    step.input?.artifactId === artifactId && step.input?.revisionId === revisionId)
  const artifact = read?.result?.artifact
  return artifact?.documentId === documentId && artifact.id === artifactId && artifact.revision?.id === revisionId &&
    artifact.currentRevisionId === revisionId ? artifact.kind : null
}
export const hasSelectedComicDocumentRead = (ctx, artifactId, revisionId, beforeOrdinal) =>
  selectedComicArtifactKind(ctx, artifactId, revisionId, beforeOrdinal) === "document"

// Measure coverage from completed receipts, independently of which bodies fit
// in the model window. A gap never counts, and an empty EOF page adds nothing.
export const comicArtifactCoverage = (ctx, artifactId, revisionId, start = 0) => {
  const ranges = (ctx.steps ?? []).filter(step => step.name === "read_artifact" && step.status === "completed" &&
    step.input?.artifactId === artifactId && step.input?.revisionId === revisionId && step.result?.content)
    .map(step => step.result.content).sort((left, right) => left.start - right.start)
  let end = start, total = null
  for (const item of ranges) {
    if (!Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) || !Number.isSafeInteger(item.totalCharacters) ||
      item.start < 0 || item.end < item.start || item.end > item.totalCharacters ||
      item.end === item.start && item.end !== item.totalCharacters ||
      total !== null && total !== item.totalCharacters) return null
    if (item.start <= end) end = Math.max(end, item.end)
    total = item.totalCharacters
  }
  return { end, total }
}

// Opening plans with multiple episodes still need the wider source directory
// for split planning. Other explicit selections have a known stopping point.
export const selectedComicManuscript = ctx => {
  const request = ctx.preferences?.agentRequest, goal = request?.explicitCommand?.comicGoal
  if (request?.source !== "ui_action" || request.explicitCommand?.action !== "create" || request.replyTo ||
    goal?.scope?.kind !== "new_episode" || ctx.artifactReferences?.length !== 1 ||
    !goal.scope.after && goal.adaptationPlan?.episodeCount > 1) return null
  const ref = ctx.artifactReferences[0], source = (goal.scope.sources ?? goal.adaptationPlan?.firstEpisodeSources)?.[0]
  const { artifactId, revisionId } = ref
  if (source ? source.sourceKind !== "novel_artifact" || source.artifactId !== artifactId || source.artifactRevisionId !== revisionId
    : selectedComicArtifactKind(ctx, artifactId, revisionId) !== "script") return null
  return { artifactId, revisionId, source }
}

// Page through the exact selected excerpt or confirmed script before deciding.
export const nextComicManuscriptRead = ctx => {
  const manuscript = selectedComicManuscript(ctx)
  if (!manuscript || ctx.steps.some(step => step.kind === "decision" || step.name === "read_artifact" && step.status !== "completed")) return null
  const { artifactId, revisionId, source } = manuscript
  const coverage = comicArtifactCoverage(ctx, artifactId, revisionId, source?.rangeStart)
  if (!coverage) return null
  const end = source?.rangeEnd ?? coverage.total
  if (end === null || coverage.end >= end || coverage.total !== null && coverage.end >= coverage.total) return null
  return { name: "read_artifact", input: { artifactId, revisionId, offset: coverage.end, limit: Math.min(20_000, end - coverage.end) },
    message: source ? "读取本集选定的小说原文。" : "继续读取已选剧本的确切版本。" }
}

// Current-message data boundaries only. Never search history, observations or
// arbitrary substrings of instructions for a source manuscript.
const fenceStart = /^[ \t]{0,3}(`{3,}|~{3,})[^\r\n]*$/u
export const declaredComicSourceBlocks = message => {
  if (typeof message !== "string") return []
  const lines = [...message.matchAll(/[^\n]*(?:\n|$)/gu)].filter(match => match[0])
  const blocks = []
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index], text = line[0].replace(/\r?\n$/u, "")
    const fence = fenceStart.exec(text)
    if (fence) {
      const close = new RegExp(`^[ \\t]{0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`, "u")
      let end = index + 1
      while (end < lines.length && !close.test(lines[end][0].replace(/\r?\n$/u, ""))) end++
      // An unfinished fence remains data for instruction recognition, but is
      // not a complete declared source that can authorize an archive.
      const start = line.index, bodyStart = start + line[0].length
      if (end === lines.length) { blocks.push({ start, end: message.length, text: null }); break }
      const body = message.slice(bodyStart, lines[end].index).replace(/\r?\n$/u, "")
      blocks.push({ start, end: lines[end].index + lines[end][0].length, text: body })
      index = end
      continue
    }
    const label = /^[ \t]*(?:小说原文|小说片段|剧本原文|素材内容|原文)[ \t]*[：:]/u.exec(text)
    if (!label) continue
    const tail = text.slice(label[0].length)
    // A label introducing an immediately following fenced block uses that
    // explicit closing boundary; real instructions after the fence stay live.
    if (/^[ \t]*$/u.test(tail)) {
      let next = index + 1
      while (next < lines.length && !lines[next][0].trim()) next++
      if (next < lines.length && fenceStart.test(lines[next][0].replace(/\r?\n$/u, ""))) continue
    }
    // A label on its own line frames the following tail; inline body spacing
    // is content. All remaining text is data, including command-like dialogue.
    const bodyStart = line.index + (/^[ \t]*$/u.test(tail) ? line[0].length : label[0].length)
    blocks.push({ start: line.index, end: message.length, text: message.slice(bodyStart) })
    break
  }
  return blocks
}
export const withoutDeclaredComicSourceData = message => {
  const text = typeof message === "string" ? message : "", blocks = declaredComicSourceBlocks(text)
  let result = "", cursor = 0
  for (const block of blocks) { result += text.slice(cursor, block.start) + "\n"; cursor = block.end }
  return result + text.slice(cursor)
}

// The proof is an in-process capability derived by the host, never a public
// tool argument, persisted wire field, or model-supplied declaration.
const proofs = new WeakMap()
const archiveInput = step => step.name === "write_artifact" && step.input?.kind === "document" &&
  ["artifactId", "sourceRevisionId", "expectedRevisionId"].every(key => step.input[key] == null) &&
  Object.keys(step.input).every(key => ["artifactId", "sourceRevisionId", "expectedRevisionId", "kind", "title", "text", "summary", "referenceUsage"].includes(key))
export const comicSourceIntakeProof = (message, step) => {
  if (!archiveInput(step) || typeof step.input.text !== "string" || !step.input.text.trim() || Array.from(step.input.text).length > 20_000 ||
    !declaredComicSourceBlocks(message).some(block => block.text === step.input.text)) return null
  const proof = Object.freeze({})
  proofs.set(proof, { stepId: step.id, text: step.input.text })
  return proof
}
export const hasComicSourceIntakeProof = (proof, step) => {
  const source = proof && proofs.get(proof)
  return Boolean(source && archiveInput(step) && source.stepId === step.id && source.text === step.input.text)
}
