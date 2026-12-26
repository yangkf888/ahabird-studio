import { creativeBriefWindow } from "./creative-agent-conversation-brief.js"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const isId = value => typeof value === "string" && UUID.test(value)
const invalid = message => Object.assign(new Error(message), { code: "VALIDATION_ERROR" })
const unique = values => [...new Set(values)]
const plain = value => value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
const idSchema = { type: "string", format: "uuid", pattern: UUID.source }

export const CREATIVE_VIDEO_REFERENCE_SELECTION_SCHEMA = Object.freeze({ type: "object", additionalProperties: false,
  properties: {
    mode: { type: "string", enum: ["inherit", "independent"], description: "inherit 保留来源视频与本轮显式参考；independent 提议独立制作，仍须处理本轮显式参考。" },
    baseGenerationStepId: idSchema,
    excludedAssetIds: { type: "array", maxItems: 100, uniqueItems: true, items: idSchema,
      description: "明确提议移除的来源或本轮参考，不能以新增素材或漏写代替移除声明。" },
    reason: { type: "string", minLength: 1, maxLength: 500, description: "提议删除、替换或独立制作的具体原因；这是待用户确认的模型提案，不能称为已获用户授权。" }
  }, required: ["mode"] })

export const readCreativeVideoReferenceSelection = value => {
  if (value === undefined) return undefined
  if (!plain(value) || Object.keys(value).some(key => !["mode", "baseGenerationStepId", "excludedAssetIds", "reason"].includes(key)) ||
    !["inherit", "independent"].includes(value.mode) ||
    value.baseGenerationStepId !== undefined && !isId(value.baseGenerationStepId) ||
    value.excludedAssetIds !== undefined && (!Array.isArray(value.excludedAssetIds) || value.excludedAssetIds.length > 100 ||
      !Array.from(value.excludedAssetIds).every(isId) || new Set(value.excludedAssetIds).size !== value.excludedAssetIds.length) ||
    value.reason !== undefined && (typeof value.reason !== "string" || !value.reason.trim() || value.reason !== value.reason.trim() ||
      Array.from(value.reason).length > 500 || Array.from(value.reason).some(character => {
        const point = character.codePointAt(0)
        return point < 32 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xD800 && point <= 0xDFFF
      }))) throw invalid("视频参考选择格式不正确，请使用明确的模式、素材 ID 和最多 500 字的原因。")
  if ((value.mode === "independent" || value.excludedAssetIds?.length) && !value.reason) {
    throw invalid("独立制作或移除参考素材须填写 referenceSelection.reason；此声明只是待确认的模型提案。")
  }
  return { ...value, ...(value.excludedAssetIds ? { excludedAssetIds: [...value.excludedAssetIds] } : {}) }
}

const planReferences = step => {
  for (const parameters of [step.generationPlan?.intent?.params, step.generationPlan?.parameters]) {
    if (!plain(parameters) || !["referenceImages", "referenceVideos", "referenceAudios"].some(key => Object.hasOwn(parameters, key))) continue
    const refs = ["referenceImages", "referenceVideos", "referenceAudios"].flatMap(key => parameters[key] ?? [])
    if (!refs.every(value => typeof value === "string" && isId(value.startsWith("ahabird-asset:") ? value.slice(14) : value))) {
      throw invalid("来源视频的最终参考素材身份不完整，请重新读取来源任务。")
    }
    return unique(refs.map(value => value.startsWith("ahabird-asset:") ? value.slice(14) : value))
  }
  return unique(step.input?.referenceAssetIds ?? [])
}

const matchesArtifact = (candidate, artifact) => {
  const source = candidate.step.generationPlan?.sourceArtifact
  // Ancestors are supplied only by the server's scoped revision traversal, never
  // by a model argument. An older selected version cannot inherit descendants.
  const revisions = new Set([artifact.revisionId, ...(artifact.ancestorRevisionIds ?? [])])
  return source?.artifactId === artifact.artifactId && revisions.has(source?.revisionId) &&
    (!source.documentId || !artifact.documentId || source.documentId === artifact.documentId)
}

// These identities describe a proposed continuation, not an automatic media
// attachment or proof that an asset was analyzed. The caller applies ownership,
// media policy and model capability checks before preparing the generation plan.
export const buildCreativeVideoReferencePlan = ({ ctx, turns = [], step, sourceArtifact, sourceTaskReferences,
  inheritedReferenceAssetIds = [], sourceReferenceAssetIds = [], sourceReferenceUsage, blockedAssetIds = [], mediaKind = "video" }) => {
  const selection = readCreativeVideoReferenceSelection(step?.input?.referenceSelection) ?? { mode: "inherit" }
  const sourceTurns = mediaKind === "image" ? [] : [...turns.filter(turn => turn.id !== ctx.id), ctx]
  const window = new Set(creativeBriefWindow(turns, ctx).map(turn => turn.id))
  const candidates = sourceTurns.filter(turn => turn.sessionId === ctx.sessionId &&
    (!turn.userId || !ctx.userId || turn.userId === ctx.userId) &&
    (!turn.workspaceType || !ctx.workspaceType || turn.workspaceType === ctx.workspaceType) &&
    (!turn.workspaceId || !ctx.workspaceId || turn.workspaceId === ctx.workspaceId))
    .flatMap(turn => (turn.steps ?? []).filter(previous => previous.name === "generate_video" && previous.kind !== "decision" &&
      previous.status !== "failed" && (previous.status === "completed" || previous.taskId) && previous.id !== step?.id &&
      !(turn.id === ctx.id && Number.isInteger(step?.ordinal) && Number.isInteger(previous.ordinal) && previous.ordinal >= step.ordinal))
      .map(previous => ({ step: previous, turn })))
  const matchesSource = candidate => (!ctx.sourceTaskId || candidate.step.taskId === ctx.sourceTaskId) &&
    (!sourceArtifact || matchesArtifact(candidate, sourceArtifact))
  const scoped = candidates.filter(candidate => window.has(candidate.turn.id) && matchesSource(candidate))
  const exact = sourceArtifact ? scoped.filter(candidate =>
    candidate.step.generationPlan?.sourceArtifact?.revisionId === sourceArtifact.revisionId) : []
  // Switching back to a saved version must restore that version's own video,
  // even if an ancestor was generated again more recently.
  const defaultBase = (exact.length ? exact : scoped).at(-1)
  let base
  if (selection.baseGenerationStepId) {
    base = candidates.find(candidate => candidate.step.id === selection.baseGenerationStepId)
    if (!base || !matchesSource(base)) throw invalid("指定的视频参考基线不属于当前创作或与选定来源不一致，请使用当前会话的有效生成步骤。")
    if (base.step.id !== defaultBase?.step.id && !selection.reason) {
      throw invalid("切换到非默认的视频参考基线须填写 referenceSelection.reason，作为待用户确认的调整提案。")
    }
  } else base = defaultBase
  // This optional evidence comes from an authorized server-side read_task, not
  // from a tool argument. Its Task identity never implies an Artifact relation.
  const taskBase = !base && plain(sourceTaskReferences) && isId(sourceTaskReferences.taskId) &&
    sourceTaskReferences.taskId === ctx.sourceTaskId && Array.isArray(sourceTaskReferences.assetIds) &&
    sourceTaskReferences.assetIds.length <= 50 && Array.from(sourceTaskReferences.assetIds).every(isId) &&
    new Set(sourceTaskReferences.assetIds).size === sourceTaskReferences.assetIds.length ? sourceTaskReferences : null
  const baseReferenceAssetIds = base ? planReferences(base.step) : [...taskBase?.assetIds ?? []]
  const baseSource = base?.step.generationPlan?.sourceArtifact
  const sameRevisionBase = Boolean(sourceArtifact && baseSource?.artifactId === sourceArtifact.artifactId &&
    baseSource.revisionId === sourceArtifact.revisionId)
  // A generation from this exact saved version may have added references or
  // intentionally used fewer. Its final admitted set is the continuation base;
  // a declaration on a newer revision still overrides an ancestor's video.
  const useManuscriptDefaults = sourceReferenceUsage && !sameRevisionBase
  const manuscriptReferences = useManuscriptDefaults ? unique(sourceReferenceUsage.activeAssetIds) : !base && !taskBase ? unique(sourceReferenceAssetIds) : []
  const current = unique(ctx.referenceAssetIds ?? [])
  const inherited = unique(inheritedReferenceAssetIds)
  const known = new Set([...baseReferenceAssetIds, ...manuscriptReferences, ...(sourceReferenceUsage?.activeAssetIds ?? []),
    ...(sourceReferenceUsage?.excludedAssetIds ?? []), ...current, ...inherited])
  // Execution attachments are immutable. A submitted generation may already
  // have excluded one of them; do not revive it in the next step of that same
  // execution. A new declaration or a new user turn starts a fresh proposal.
  let carried
  if (step?.input?.referenceSelection === undefined && base?.turn.id === ctx.id) {
    const stored = base.step.generationPlan?.referenceSelection ?? base.step.input?.referenceSelection
    if (stored) carried = readCreativeVideoReferenceSelection({ mode: stored.mode,
      ...(stored.baseGenerationStepId ? { baseGenerationStepId: stored.baseGenerationStepId } : {}),
      ...(stored.excludedAssetIds ? { excludedAssetIds: stored.excludedAssetIds } : {}),
      ...(stored.reason ? { reason: stored.reason } : {}) })
  }
  const inheritedExclusions = carried?.excludedAssetIds?.filter(id => known.has(id) && !baseReferenceAssetIds.includes(id)) ?? []
  const excludedAssetIds = unique([...(sourceReferenceUsage?.excludedAssetIds ?? []), ...(selection.excludedAssetIds ?? inheritedExclusions)])
  const reason = selection.reason ?? sourceReferenceUsage?.reason ?? (inheritedExclusions.length ? carried.reason : undefined)
  if (excludedAssetIds.some(id => !known.has(id))) throw invalid("只能排除本次来源视频或当前显式参考中的素材，不能排除无关素材。")
  const excluded = new Set([...blockedAssetIds, ...excludedAssetIds])
  const mayInheritBrief = !base && !taskBase && !ctx.sourceTaskId && !sourceArtifact
  const requiredAssetIds = unique([...(selection.mode === "independent" ? [] : [...(useManuscriptDefaults ? [] : baseReferenceAssetIds), ...manuscriptReferences,
    ...(mayInheritBrief ? inherited : [])]), ...current])
    .filter(id => !excluded.has(id))
  const receipt = readCreativeVideoReferenceSelection({ mode: selection.mode, ...(base ? { baseGenerationStepId: base.step.id } : {}),
    excludedAssetIds: [...excludedAssetIds], ...(reason ? { reason } : {}) })
  const baseTaskId = base?.step.taskId ?? taskBase?.taskId
  return { ...receipt, ...(baseTaskId ? { baseTaskId } : {}),
    baseReferenceAssetIds, requiredAssetIds, receipt }
}

export const assertCreativeVideoReferenceSelection = (plan, selectedAssetIds, { kind = "video" } = {}) => {
  const media = kind === "image" ? "图片" : "视频"
  if (!Array.isArray(selectedAssetIds) || !Array.from(selectedAssetIds).every(isId) || new Set(selectedAssetIds).size !== selectedAssetIds.length) {
    throw invalid(`${media}生成参考必须是没有重复的有效素材 ID 列表。`)
  }
  const selected = new Set(selectedAssetIds)
  const contradictory = plan.excludedAssetIds.filter(id => selected.has(id))
  if (contradictory.length) throw invalid(`已声明排除的素材仍出现在 referenceAssetIds：${contradictory.slice(0, 12).join("、")}。请明确本次提议的参考选择。`)
  const missing = plan.requiredAssetIds.filter(id => !selected.has(id))
  if (missing.length) throw Object.assign(invalid(`${media}生成遗漏了需保留的参考素材：${missing.slice(0, 12).join("、")}${missing.length > 12 ? `（共 ${missing.length} 份）` : ""}。请补齐 referenceAssetIds；${kind === "image" ? "所选版本尚未记录这项参考变更；请通过文稿保存工具的 referenceUsage 明确保留和排除素材，再准备图片生成方案。" : "如确需移除或替换，请用 referenceSelection.excludedAssetIds 和 reason 明确提出，不能以新增素材挤掉旧参考。"}`),
    { missingAssetIds: missing })
}
