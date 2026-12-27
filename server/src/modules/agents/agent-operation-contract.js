import { IMAGE_SET_COUNTS, validateImageSetCounts } from "./creative-agent-image-set.js"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { needsIntermediateNovelMemory, readNovelRunGoal, userExcludesNovelMemory } from "../narrative/novel-run-goal.js"
import { readComicRunGoal } from "../narrative/comic-run-goal.js"
import { readCreativeAgentQuestions } from "./creative-agent-contract.js"
import { withoutDeclaredComicSourceData } from "./comic-source-intake.js"
import { formatComicAnswers } from "./comic-clarification.js"
import { resolveComicRunTarget } from "./comic-run-target.js"
import { readNovelReplanInstruction } from "../narrative/novel-chapter-replan.js"
import { AGENT_WORKFLOWS, isCanvasAgentProject, isPendingAutomaticSession } from "../../shared/agent-entry-context.js"
import { isUnifiedAgentRequest } from "../../shared/agent-entry-context.js"
import { readAgentExplicitCommand } from "./agent-operation-request.js"
import { createComicEpisodeProductionPlan } from "../../shared/comic-episode-production-plan.js"
import { checkToolArguments, readerTextHints } from "./agent-tool-schema-check.js"
import { createAgentDecisionDiagnostic } from "../../shared/agent-decision-diagnostic-summary.js"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const actions = ["create", "continue", "modify", "review"], owners = ["novel", "comic", "creative", "commerce"]
export const AGENT_VIDEO_INPUT_MODES = Object.freeze(["none", "multimodal", "video_reference", "first_frame", "first_last_frame", "frames"])
const statuses = { execute: "ready", clarify: "needs_clarification", discuss: "discussion", stop: "stopped" }
const fail = (message, facts = {}) => { throw Object.assign(new Error(message), { code: "VALIDATION_ERROR", ...facts }) }
const plain = value => value && Object.getPrototypeOf(value) === Object.prototype
const fields = (value, required, optional = []) => plain(value) && required.every(key => Object.hasOwn(value, key)) &&
  Object.keys(value).every(key => required.includes(key) || optional.includes(key))
const text = (value, maximum) => typeof value === "string" && value === value.trim() && value.length > 0 &&
  Array.from(value).length <= maximum && Array.from(value).every(character => {
    const point = character.codePointAt(0)
    return (point >= 32 || [9, 10, 13].includes(point)) && point !== 127
  })
const evidenceList = value => Array.isArray(value) && value.length >= 1 && value.length <= 6 && value.every(item => text(item, 2000))
const hash = message => createHash("sha256").update(message, "utf8").digest("hex")
const same = isDeepStrictEqual
// Model protocols and host readers consume the same published argument schema.
// Internal callers may leave known optional JS fields undefined (absent on wire).
const operationArgumentCandidate = (schema, value) => {
  if (Array.isArray(value)) return value.map(item => operationArgumentCandidate(schema?.items, item))
  if (!plain(value)) return value
  const properties = schema?.properties ?? {}
  return Object.fromEntries(Object.entries(value).filter(([key, item]) =>
    item !== undefined || !Object.hasOwn(properties, key) || schema.required?.includes(key))
    .map(([key, item]) => [key, operationArgumentCandidate(properties[key], item)]))
}
const assertOperationArguments = (schema, value, message) => {
  const candidate = operationArgumentCandidate(schema, value)
  const issues = checkToolArguments(schema, candidate)
  if (!issues.length) issues.push(...readerTextHints(candidate))
  if (issues.length) fail(message, { diagnostic: createAgentDecisionDiagnostic({ tool: "prepare_agent_operation", issues: issues.slice(0, 8) }) })
}
export const readAgentMethodSelection = value => {
  assertOperationArguments(IMAGE_SET_OPERATION_TOOL.parameters.properties.methodSelection, value,
    "创作方法或候选数量格式不正确；非默认数量须引用用户明确要求。")
  if (value.supportingSkillIds?.includes(value.skillId)) fail("主方法不能重复列为辅助方法。")
  return { skillId: value.skillId, ...(value.imageSet ? { imageSet: validateImageSetCounts(value.imageSet) } : {}), ...(value.supportingSkillIds ? { supportingSkillIds: [...value.supportingSkillIds] } : {}), ...(value.variantCount === undefined ? {} : { variantCount: value.variantCount }),
    ...(value.countEvidence === undefined ? {} : { countEvidence: value.countEvidence }) }
}
const goalFields = value => ({ ...(value.novelGoal === undefined ? {} : { novelGoal: readNovelRunGoal(value.novelGoal) }),
  ...(value.comicGoal === undefined ? {} : { comicGoal: readComicRunGoal(value.comicGoal) }) })
const checkOwnerGoals = (owner, goals) => {
  if (goals.novelGoal && owner !== "novel" || goals.comicGoal && owner !== "comic") fail("操作目标不属于当前真实项目。")
}
export const agentOperationOwner = ctx => {
  if (ctx.operationPlanningWorkflow) return ctx.operationPlanningWorkflow
  if (ctx.preferences?.agentRequest?.entryMode === "auto") {
    const step = ctx.steps?.findLast(item => item.kind === "tool" && item.name === "prepare_agent_operation" && item.status === "completed")
    if (step) return readAgentOperationInput(step.input).workflow ?? "creative"
  }
  const project = ctx.session?.canvasDocument?.projectType, intent = ctx.session?.projectIntent
  if (owners.includes(project) && owners.includes(intent) && project !== intent) fail("项目与会话类型不一致，请重新读取。")
  const uiOwner = ctx.preferences?.agentRequest?.source === "ui_action" && ctx.preferences.agentRequest.explicitCommand?.owner
  const scopedUiOwner = (uiOwner === "comic" || ctx.preferences?.agentRequest?.bounds?.owner === "comic") && ctx.preferences?.comicRunGoal ? "comic"
    : uiOwner === "novel" && ctx.preferences?.novelRunGoal ? "novel" : null
  return ["novel", "comic", "commerce"].find(owner => owner === project || owner === intent) ?? scopedUiOwner ??
    (ctx.unifiedLegacyRequest ? ctx.preferences?.novelRunGoal ? "novel" : ctx.preferences?.comicRunGoal ? "comic" : null : null) ?? "creative"
}
export const isAutoAgentEntry = ctx => isPendingAutomaticSession(ctx.session)
export const resolveAgentOperationWorkflow = (ctx, input) => {
  const value = readAgentOperationInput(input)
  if (ctx.operationPlanningWorkflow && value.workflow && ctx.operationPlanningWorkflow !== value.workflow) fail("工作流提案与当前规划上下文不一致。")
  if (isAutoAgentEntry(ctx)) {
    if (value.intent === "execute" && !value.workflow) fail("自动入口开始执行前需选择真实工作流。")
    if (value.workflow === "comic" && value.comicGoal?.scope.kind === "episode") fail("未绑定的新项目不能选择已有剧集。")
    return value.workflow ?? "creative"
  }
  const owner = agentOperationOwner(ctx)
  if (value.workflow && value.workflow !== owner) fail("已有项目不能通过模型重定向到其他工作流。")
  return owner
}
export const planningAgentOperationContext = (ctx, workflow) => {
  if (!AGENT_WORKFLOWS.includes(workflow) || !isAutoAgentEntry(ctx) && agentOperationOwner(ctx) !== workflow) fail("工作流规划不属于当前项目。")
  return { ...ctx, operationPlanningWorkflow: workflow }
}

// Models repeat meaning-preserving label slips: an enum in another case, a
// Chinese label for the published value, or the intent copied into action.
// Only exact synonyms are rewritten; an unknown value keeps failing, because a
// guessed intent would run an operation the user never asked for.
const INTENT_LABELS = { execute: ["执行", "直接执行", "开始执行"], clarify: ["澄清", "询问", "确认信息"],
  discuss: ["讨论", "聊聊", "咨询"], stop: ["停止", "结束"] }
const DELIVERABLE_LABELS = { text: ["文字", "文本", "文稿", "文案"], image: ["图片", "图像", "主图", "海报"], video: ["视频", "影片", "成片"] }
const WORKFLOW_LABELS = { creative: ["创作", "通用创作"], novel: ["小说"], comic: ["漫剧", "漫画", "短剧"], commerce: ["电商", "电商项目", "商品"] }
const ACTION_LABELS = { create: ["新建", "创建", "新做"], continue: ["续作", "继续"], modify: ["修改", "改稿"], review: ["审阅", "评审"] }
const settleLabel = (value, allowed, labels) => {
  if (typeof value !== "string") return value
  const trimmed = value.trim(), lower = trimmed.toLowerCase()
  if (allowed.includes(lower)) return lower
  for (const [name, aliases] of Object.entries(labels)) {
    if (aliases.includes(trimmed) || aliases.includes(lower)) return name
  }
  return value
}
export const normalizeAgentOperationArguments = value => {
  if (!plain(value)) return value
  const intent = settleLabel(value.intent, Object.keys(statuses), INTENT_LABELS)
  const next = { ...value,
    ...(intent !== value.intent ? { intent } : {}),
    ...(value.deliverable === undefined ? {} : { deliverable: settleLabel(value.deliverable, ["text", "image", "video"], DELIVERABLE_LABELS) }),
    ...(value.workflow === undefined ? {} : { workflow: settleLabel(value.workflow, AGENT_WORKFLOWS, WORKFLOW_LABELS) }),
    ...(value.action === undefined ? {} : { action: settleLabel(value.action, actions, ACTION_LABELS) }) }
  // action is optional and the host derives it. A value that only repeats the
  // intent ("execute" copied into action) proposes nothing new, so it is dropped
  // instead of rejecting a decision whose intent is unambiguous.
  if (Object.hasOwn(next, "action") && !actions.includes(next.action) && next.action === intent) delete next.action
  return next
}

export const readAgentOperationInput = value => {
  const scope = value?.comicGoal?.scope
  assertOperationArguments(scope?.after || scope?.sources ? anchoredOperationParameters : IMAGE_SET_OPERATION_TOOL.parameters, value, "操作意图格式不正确。")
  const questions = value.questions === undefined ? undefined : readCreativeAgentQuestions(value.questions)
  const methodSelection = value.methodSelection === undefined ? undefined : readAgentMethodSelection(value.methodSelection)
  return { intent: value.intent, summary: value.summary, evidence: [...value.evidence], source: value.source,
    ...goalFields(value), ...(value.action === undefined ? {} : { action: value.action }), ...(questions ? { questions } : {}),
    ...(value.workflow === undefined ? {} : { workflow: value.workflow }), ...(value.deliverable === undefined ? {} : { deliverable: value.deliverable }),
    ...(value.videoInputMode === undefined ? {} : { videoInputMode: value.videoInputMode }), ...(methodSelection ? { methodSelection } : {}) }
}

export const readAgentOperationReceipt = value => {
  if (!fields(value, ["version", "status", "owner", "action", "summary", "evidence", "sourceExecutionId", "sourceMessageHash"],
    ["novelGoal", "comicGoal", "continuationFromExecutionId", "deliverable", "videoInputMode", "methodSelection"]) || value.version !== 1 || !Object.values(statuses).includes(value.status) ||
    !owners.includes(value.owner) || !actions.includes(value.action) || !text(value.summary, 1000) || !evidenceList(value.evidence) ||
    !UUID.test(value.sourceExecutionId) || !/^[a-f0-9]{64}$/u.test(value.sourceMessageHash) ||
    value.continuationFromExecutionId !== undefined && !UUID.test(value.continuationFromExecutionId) ||
    value.deliverable !== undefined && !["text", "image", "video"].includes(value.deliverable) ||
    value.videoInputMode !== undefined && (!AGENT_VIDEO_INPUT_MODES.includes(value.videoInputMode) || value.status !== "ready" || value.deliverable !== "video")) fail("已保存的操作回执无效。")
  const goals = goalFields(value); checkOwnerGoals(value.owner, goals)
  const methodSelection = value.methodSelection === undefined ? undefined : readAgentMethodSelection(value.methodSelection)
  if (methodSelection && (value.status !== "ready" || !["creative", "commerce"].includes(value.owner))) fail("创作方法不属于当前操作。")
  if (value.status === "ready" && (value.owner === "novel" && !goals.novelGoal || value.owner === "comic" && !goals.comicGoal)) fail("专业操作缺少有界目标。")
  return { ...value, evidence: [...value.evidence], ...goals, ...(methodSelection ? { methodSelection } : {}) }
}

// Structural data boundaries, not a second natural-language intent recognizer.
const userInstructionText = message => withoutDeclaredComicSourceData(message)
  .replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/gu, " ")
  .replace(/^\s*>.*$/gmu, " ")
  .replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|‘[^’]*(?:’|$)|"(?:[^"\\]|\\.)*(?:"|$)|`[^`]*(?:`|$)/gu, " ")
  .replace(/(?<![\p{L}\p{N}])'[^'\n]*(?:'|$)(?![\p{L}\p{N}])/gu, " ")
export const novelRequestExcludesMemory = message => userExcludesNovelMemory(userInstructionText(message))
const instructionEvidence = (source, quote) => {
  if (!source.includes(quote)) return false
  const instruction = userInstructionText(quote).trim()
  return Boolean(instruction) && userInstructionText(source).includes(instruction)
}

// A short, standalone Canvas instruction is already an exact quotation. Do
// not pick an excerpt from a document, quoted material or a reply chain.
export function canvasRequestEvidence(ctx) {
  const request = ctx.preferences?.agentRequest
  if (!isCanvasAgentProject(ctx) || !ctx.session?.canvasDocumentId || ctx.unifiedLegacyRequest ||
    request?.source !== "message" || request.replyTo || request.bounds || ctx.preferences.agentReply ||
    ctx.preferences.skillTrial || ctx.session.preferences?.skillTrial || !text(ctx.message, 1000) ||
    userInstructionText(ctx.message) !== ctx.message) return null
  return ctx.message
}
// The bridge verifies each question, raw answer and the exact displayed text.
// A manuscript label can consume one answer, never the other fields. Titles
// can be echoed with a complete answer but confer no authority on their own.
const comicAnswerEvidence = (form, quote) => form.answers.some((answer, index) => {
  const line = formatComicAnswers([form.questions[index]], [answer])
  const part = line === quote ? answer : quote
  return instructionEvidence(answer, part) && instructionEvidence(line, part)
})
const boundedNovel = (goal, limit, narrowStage = false) => {
  if (!limit) return
  const before = readNovelRunGoal(limit), after = readNovelRunGoal(goal)
  const ranks = { bible: 0, outline: 1, chapter_plan: 2, production: 3, prose: 4, review: 5, revision: 6, verification: 7, memory: 8 }
  if (after.operation !== before.operation || (narrowStage ? ranks[after.stopAfter] > ranks[before.stopAfter] : after.stopAfter !== before.stopAfter) || after.reviewPolicy !== before.reviewPolicy ||
    before.chapterRange === null && after.chapterRange !== null || before.chapterRange !== null && (!after.chapterRange ||
      after.chapterRange.startChapter < before.chapterRange.startChapter || after.chapterRange.endChapter > before.chapterRange.endChapter)) fail("本轮操作不能扩大已指定小说范围或改变阶段。")
}
const boundedComic = (goal, limit, narrowStage = false, stageExplicit = true) => {
  if (!limit) return
  const before = readComicRunGoal(limit), after = readComicRunGoal(goal), rank = { script: 0, subjects: 1, shots: 2 }
  const stageAllowed = !stageExplicit || after.stopAfter === before.stopAfter || narrowStage &&
    Number.isInteger(rank[after.stopAfter]) && Number.isInteger(rank[before.stopAfter]) && rank[after.stopAfter] <= rank[before.stopAfter]
  if (!same(after.scope, before.scope) || !same(after.adaptationPlan, before.adaptationPlan) || !stageAllowed) fail("本轮操作不能改变剧集、来源或扩大阶段。")
}

const candidateStageForPreparation = (ctx, receipt, preparationId) => {
  // A primary selected after preparation may narrow the current stage to prompt
  // selection. Rebuild from the host's bound receipt on every worker claim.
  if (receipt?.deliverable === "video" && receipt.status === "ready" && ["create", "continue"].includes(receipt.action) &&
    !receipt.methodSelection && isCanvasAgentProject(ctx) && UUID.test(preparationId)) {
    const load = ctx.steps?.find(item => item.kind === "tool" && item.name === "load_skill" && item.status === "completed" &&
      item.executionId === ctx.id && item.result?.candidatePreparationId === preparationId &&
      item.result.skillId === item.input?.skillId && item.result.outputContract?.kind === "prompt_candidates")
    if (load) {
      const candidateStage = { ...receipt, deliverable: "text", methodSelection: { skillId: load.result.skillId } }
      delete candidateStage.videoInputMode
      return candidateStage
    }
  }
  return receipt
}

export const preparedAgentOperation = (ctx, { includeExplicit = true } = {}) => {
  const step = ctx.steps?.findLast(item => item.kind === "tool" && item.name === "prepare_agent_operation" && item.status === "completed")
  if (!step) {
    if (!includeExplicit || ctx.preferences?.agentRequest?.source !== "ui_action" || !ctx.preferences.agentRequest.explicitCommand) return null
    const receipt = compileExplicitAgentOperation(ctx, ctx.preferences.agentRequest.explicitCommand)?.operation ?? null
    return candidateStageForPreparation(ctx, receipt, ctx.id)
  }
  const receipt = readAgentOperationReceipt(step.result?.operation), input = readAgentOperationInput(step.input)
  const strictDeliverable = isUnifiedAgentRequest(ctx) && !ctx.unifiedLegacyRequest
  const expectedDeliverable = input.deliverable ?? (["novel", "comic"].includes(receipt.owner) ? "text" : undefined)
  if (receipt.status === "ready" && ctx.preferences?.agentRequest?.entryMode === "auto" && !ctx.operationPlanningWorkflow) {
    const project = ctx.session?.canvasDocument?.projectType, intent = ctx.session?.projectIntent
    const actualOwner = ["novel", "comic", "commerce"].find(owner => owner === project || owner === intent) ?? "creative"
    if (isAutoAgentEntry(ctx) || receipt.owner !== actualOwner) fail("执行回执必须匹配已完成绑定的真实项目。")
  }
  if (receipt.sourceExecutionId !== ctx.id || receipt.sourceMessageHash !== hash(ctx.message) || receipt.owner !== agentOperationOwner(ctx) ||
    receipt.status !== statuses[input.intent] || receipt.action !== (input.action ?? (input.source === "continuation" ? "continue" : "create")) ||
    receipt.summary !== input.summary || !same(receipt.evidence, input.evidence) || !same(receipt.methodSelection, input.methodSelection) ||
    (strictDeliverable || input.deliverable !== undefined) && receipt.deliverable !== expectedDeliverable || receipt.videoInputMode !== input.videoInputMode ||
    input.novelGoal && !same(receipt.novelGoal, input.novelGoal) || input.comicGoal && !same((() => {
      let expectedComicGoal = input.comicGoal.adaptationPlan ? receipt.comicGoal
        : Object.fromEntries(Object.entries(receipt.comicGoal ?? {}).filter(([key]) => key !== "adaptationPlan"))
      if (expectedComicGoal?.scope?.kind === "new_episode") {
        const scope = { ...expectedComicGoal.scope }
        if (!input.comicGoal.scope.after) delete scope.after
        if (!input.comicGoal.scope.sources) delete scope.sources
        expectedComicGoal = { ...expectedComicGoal, scope }
      }
      return expectedComicGoal
    })(), input.comicGoal)) fail("操作回执与本轮用户请求不一致。")
  return candidateStageForPreparation(ctx, receipt, step.id)
}
export const hasPreparedAgentOperation = ctx => preparedAgentOperation(ctx)?.status === "ready"
const privateOperationContext = ctx => {
  const step = ctx.steps?.findLast(item => item.kind === "tool" && item.name === "prepare_agent_operation" && item.status === "completed")
  const value = step?.result?.operationContext
  if (value === undefined) return null
  if (!fields(value, ["version", "userRequests", "replanInstruction"]) || value.version !== 1 || !Array.isArray(value.userRequests) ||
    value.userRequests.length < 1 || value.userRequests.length > 20 || value.userRequests.some(request => !fields(request, ["executionId", "messageHash", "message"]) ||
      !UUID.test(request.executionId) || typeof request.message !== "string" || request.messageHash !== hash(request.message)) ||
    value.userRequests.at(-1).executionId !== ctx.id || value.userRequests.at(-1).message !== ctx.message) fail("重规划原要求上下文与本轮来源不一致。")
  const expected = value.userRequests.map(request => request.message).join("\n\n本次补充：\n")
  if (value.replanInstruction !== expected) fail("重规划要求不能使用模型摘要替换原始用户要求。")
  return { ...value, replanInstruction: readNovelReplanInstruction(value.replanInstruction) }
}
export const agentOperationReplanInstruction = ctx => {
  const operation = preparedAgentOperation(ctx)
  return operation?.status === "ready" && operation.novelGoal?.operation === "replan"
    ? privateOperationContext(ctx)?.replanInstruction ?? ctx.message : ctx.message
}
export const withAgentOperation = ctx => {
  // The original request is immutable. A later user opt-in is execution state.
  if (ctx.autoCompleteEnabledAt) ctx = { ...ctx, preferences: { ...ctx.preferences, autoComplete: true } }
  const operation = preparedAgentOperation(ctx)
  if (!operation) return ctx
  const operationContext = privateOperationContext(ctx)
  return { ...ctx, operation, ...(operationContext ? { operationContext } : {}), preferences: { ...ctx.preferences, ...(operation.status === "ready" ? {
    ...(operation.novelGoal ? { novelRunGoal: operation.novelGoal } : {}), ...(operation.comicGoal ? { comicRunGoal: operation.comicGoal } : {})
  } : {}) } }
}

export const prepareAgentOperation = ({ ctx, input, previousExecutions = [], hostExplicit = false }) => {
  const value = readAgentOperationInput(input), owner = resolveAgentOperationWorkflow(ctx, value), status = statuses[value.intent]
  if (!UUID.test(ctx.id) || typeof ctx.message !== "string") fail("本轮用户请求标识无效。")
  const existing = preparedAgentOperation(ctx, { includeExplicit: false })
  const rawPreferences = ctx.preferences ?? {}, envelope = rawPreferences.agentRequest
  const preferences = envelope ? { ...rawPreferences, agentReply: envelope.replyTo, agentOperationBounds: envelope.bounds } : rawPreferences
  let prior = null, priorGoal = null, userRequestChain = []
  if (envelope && !ctx.unifiedLegacyRequest && !preferences.agentReply && value.source === "continuation") {
    fail("本轮为独立新请求，没有可续答的暂停提问；请改用 source=\"current_request\"。")
  }
  if (preferences.agentReply || ((ctx.unifiedLegacyRequest || !envelope) && value.source === "continuation")) {
    prior = previousExecutions.filter(run => run.id !== ctx.id && run.sessionId === ctx.sessionId && run.userId === ctx.userId &&
      run.workspaceType === ctx.workspaceType && run.workspaceId === ctx.workspaceId).at(-1)
    if (!prior || prior.status !== "waiting_input" || !UUID.test(prior.id) ||
      ctx.createdAt && prior.createdAt && new Date(prior.createdAt) > new Date(ctx.createdAt) ||
      preferences.agentReply?.executionId && preferences.agentReply.executionId !== prior.id) fail("只能继续当前会话最近暂停的请求。", { hostReject: true })
    let linked = prior
    const visited = new Set()
    while (linked) {
      if (visited.has(linked.id) || visited.size >= 20 || linked.status === "cancelled") fail("续答来源链已变化或超过本轮范围。")
      visited.add(linked.id); userRequestChain.push(linked)
      const reply = linked.preferences?.agentRequest?.replyTo ?? linked.preferences?.agentReply
      if (!reply) break
      const next = previousExecutions.find(run => run.id === reply.executionId && run.sessionId === ctx.sessionId && run.userId === ctx.userId &&
        run.workspaceType === ctx.workspaceType && run.workspaceId === ctx.workspaceId)
      if (!next) fail("续答原要求不属于当前会话。")
      linked = next
    }
    const previousOperation = preparedAgentOperation({ ...prior, session: ctx.session })
    const executed = previousOperation?.status === "ready" ? previousOperation : null
    priorGoal = owner === "novel" ? executed?.novelGoal ?? prior.preferences?.novelRunGoal ?? prior.novelRunGoal
      : owner === "comic" ? executed?.comicGoal ?? prior.preferences?.comicRunGoal ?? prior.comicRunGoal : null
    let goalSource = prior
    if (!priorGoal) for (const source of userRequestChain.slice(1)) {
      const operation = preparedAgentOperation({ ...source, session: ctx.session })
      const candidate = owner === "novel" ? operation?.status === "ready" && operation.novelGoal || source.preferences?.novelRunGoal
        : owner === "comic" ? operation?.status === "ready" && operation.comicGoal || source.preferences?.comicRunGoal : null
      if (candidate) { priorGoal = candidate; goalSource = source; break }
    }
    if (owner === "comic" && priorGoal?.scope.kind === "new_episode") {
      const target = resolveComicRunTarget({ ...goalSource, preferences: { ...goalSource.preferences, comicRunGoal: priorGoal } })
      if (target.state === "creation_pending" && status === "ready") fail("原建集步骤尚待核对，不能另建一集。")
      if (target.state === "bound") priorGoal = readComicRunGoal({ version: 1, scope: {
        kind: "episode", episodeId: target.episodeId, expectedEpisodeRevisionId: target.episodeRevisionId }, stopAfter: priorGoal.stopAfter })
    }
  }
  const form = owner === "comic" && ctx.comicClarification
  const sources = [...(form ? [] : [ctx.message]), ...userRequestChain.map(source => source.message)]
  if (!hostExplicit && !value.evidence.every(quote => sources.some(source => instructionEvidence(source, quote)) ||
    form && comicAnswerEvidence(form, quote))) fail("操作依据必须逐字来自本轮用户要求或最近暂停的原要求。")
  if (value.methodSelection) {
    if (!["creative", "commerce"].includes(owner) || ctx.skillId && ctx.skillId !== value.methodSelection.skillId) fail("不能替换用户明确选择的创作方法。")
    if (value.methodSelection.imageSet && value.deliverable !== "image") fail("套图数量只用于本轮实际制作图片的请求。")
    const quote = value.methodSelection.countEvidence
    if (quote && !sources.some(source => source.includes(quote) && userInstructionText(quote).trim() &&
      userInstructionText(source).includes(userInstructionText(quote).trim()))) fail("候选数量依据必须来自真实用户原话。")
  }
  const goals = goalFields(value)
  const trustedComicGoal = preferences.comicRunGoal ?? preferences.agentOperationBounds?.comicGoal ?? (owner === "comic" ? priorGoal : null)
  const selected = trustedComicGoal?.scope
  if (goals.comicGoal?.scope.sources && !same(goals.comicGoal.scope.sources, selected?.sources)) fail("本集只能使用用户已确认的取材范围。")
  if (goals.comicGoal?.scope.kind === "new_episode" && selected?.kind === "new_episode" && (selected.after || selected.sources)) {
    // The model may narrow the stopping stage, but only the host can supply
    // the predecessor and manual source boundaries of this selection.
    goals.comicGoal = readComicRunGoal({ ...goals.comicGoal, scope: { ...selected, ...goals.comicGoal.scope } })
  }
  if (goals.comicGoal?.adaptationPlan && (!trustedComicGoal?.adaptationPlan || !same(goals.comicGoal.adaptationPlan, trustedComicGoal.adaptationPlan))) fail("改编来源只能沿用用户已选择并绑定的计划。")
  if (goals.comicGoal && !goals.comicGoal.adaptationPlan && trustedComicGoal?.adaptationPlan && same(goals.comicGoal.scope, trustedComicGoal.scope)) {
    goals.comicGoal = readComicRunGoal({ ...goals.comicGoal, adaptationPlan: trustedComicGoal.adaptationPlan })
  }
  if (status === "ready") {
    if (owner === "novel" && !goals.novelGoal && preferences.novelRunGoal) goals.novelGoal = readNovelRunGoal(preferences.novelRunGoal)
    if (owner === "comic" && !goals.comicGoal && preferences.comicRunGoal) goals.comicGoal = readComicRunGoal(preferences.comicRunGoal)
    if (owner === "novel" && !goals.novelGoal || owner === "comic" && !goals.comicGoal) fail("明确执行前需给出合法、有限的专业目标。")
  }
  checkOwnerGoals(owner, goals)
  const deliverable = value.deliverable ?? (["novel", "comic"].includes(owner) ? "text" : undefined)
  if (["novel", "comic"].includes(owner) && deliverable !== "text") fail("专业文字目标不能自行改成媒体制作。")
  if (status === "ready" && isUnifiedAgentRequest(ctx) && ["creative", "commerce"].includes(owner) && !deliverable) fail("明确执行前需确定本轮最终交付是文字、图片还是视频。")
  if (goals.novelGoal) {
    boundedNovel(goals.novelGoal, preferences.novelRunGoal, Boolean(preferences.agentReply))
    boundedNovel(goals.novelGoal, existing?.novelGoal)
    if (priorGoal) boundedNovel(goals.novelGoal, priorGoal, true)
  }
  if (goals.comicGoal) {
    boundedComic(goals.comicGoal, preferences.comicRunGoal, isUnifiedAgentRequest(ctx) && !hostExplicit)
    boundedComic(goals.comicGoal, existing?.comicGoal)
    if (priorGoal) boundedComic(goals.comicGoal, priorGoal, isUnifiedAgentRequest(ctx))
    if (!priorGoal && prior?.preferences?.agentOperationBounds?.comicGoal) boundedComic(goals.comicGoal,
      prior.preferences.agentOperationBounds.comicGoal, true, prior.preferences.agentOperationBounds.stageExplicit !== false)
    if (preferences.agentOperationBounds) {
      if (preferences.agentOperationBounds.owner !== owner) fail("操作范围不属于当前项目。")
      boundedComic(goals.comicGoal, preferences.agentOperationBounds.comicGoal, true, preferences.agentOperationBounds.stageExplicit !== false)
    }
    if (status === "ready" && isUnifiedAgentRequest(ctx) && goals.comicGoal.adaptationPlan && preferences.comicShotDurationSeconds != null) {
      createComicEpisodeProductionPlan({ episodeCount: goals.comicGoal.adaptationPlan.episodeCount,
        episodeDurationMinutes: goals.comicGoal.adaptationPlan.episodeDurationMinutes, shotDurationSeconds: preferences.comicShotDurationSeconds })
    }
  }
  if (existing && (existing.status !== status || existing.action !== (value.action ?? (value.source === "continuation" ? "continue" : "create")))) fail("同轮已准备的操作不能自行改为其他操作。")
  if (existing?.deliverable && existing.deliverable !== deliverable || existing?.videoInputMode && existing.videoInputMode !== value.videoInputMode) fail("同轮不能自行改变最终交付或视频输入模式。")
  if (existing?.methodSelection && !same(existing.methodSelection, value.methodSelection)) fail("同轮不能丢弃或改换已确定的创作方法。")
  const operation = readAgentOperationReceipt({ version: 1, status, owner, action: value.action ?? (value.source === "continuation" ? "continue" : "create"),
    summary: value.summary, evidence: value.evidence, ...goals, sourceExecutionId: ctx.id, sourceMessageHash: hash(ctx.message),
    ...(deliverable === undefined ? {} : { deliverable }), ...(value.videoInputMode === undefined ? {} : { videoInputMode: value.videoInputMode }),
    ...(value.methodSelection ? { methodSelection: value.methodSelection } : {}),
    ...(prior ? { continuationFromExecutionId: prior.id } : {}) })
  let operationContext
  if (status === "ready" && goals.novelGoal?.operation === "replan") {
    const previousRequests = []
    // Preserve original instructions through any number of clarification
    // turns; a model summary or the last short answer cannot replace them.
    for (const source of userRequestChain.toReversed()) {
      const requests = privateOperationContext(source)?.userRequests ?? [{ executionId: source.id, messageHash: hash(source.message), message: source.message }]
      for (const request of requests) if (!previousRequests.some(saved => saved.executionId === request.executionId)) previousRequests.push(request)
    }
    const userRequests = [...previousRequests, { executionId: ctx.id, messageHash: hash(ctx.message), message: ctx.message }]
    if (userRequests.length > 20) fail("重规划补充次数超过本次范围，请重新明确完整要求。")
    operationContext = { version: 1, userRequests,
      replanInstruction: readNovelReplanInstruction(userRequests.map(request => request.message).join("\n\n本次补充：\n")) }
  }
  const intermediateMemory = status === "ready" && needsIntermediateNovelMemory(goals.novelGoal, goals.novelGoal?.chapterRange?.startChapter)
  return { operation, ...(operationContext ? { operationContext } : {}),
    ...(intermediateMemory ? { novelIntermediateMemoryExcluded: sources.some(novelRequestExcludesMemory) } : {}),
    ...(value.questions ? { question: value.summary, questions: value.questions } : {}) }
}

// This adapter consumes only the server-frozen typed UI command, never model arguments.
export const compileExplicitAgentOperation = (ctx, command) => {
  const value = readAgentExplicitCommand(command)
  if (ctx.preferences?.agentRequest?.replyTo || ctx.preferences?.agentReply || isAutoAgentEntry(ctx) || ["creative", "commerce"].includes(value.owner) && !value.deliverable) return null
  if (value.owner !== agentOperationOwner(ctx)) fail("明确操作不属于当前真实项目。")
  return prepareAgentOperation({ ctx, hostExplicit: true, input: { intent: "execute", source: "current_request", action: value.action,
    summary: Array.from(ctx.message).slice(0, 1000).join(""), evidence: [Array.from(ctx.message).slice(0, 2000).join("")],
    ...goalFields(value), deliverable: value.deliverable ?? "text", ...(value.videoInputMode ? { videoInputMode: value.videoInputMode } : {}) } })
}

const chapterRangeSchema = { anyOf: [{ type: "null" }, { type: "object", additionalProperties: false,
  properties: { startChapter: { type: "integer", minimum: 1, maximum: 200 }, endChapter: { type: "integer", minimum: 1, maximum: 200 } }, required: ["startChapter", "endChapter"] }] }
const novelGoalSchema = { type: "object", description: "本轮用户最终要求的交付与停止范围；不是下一步工具或第一个前置步骤。正文目标可以包含设定、总纲等必要前置工作，不能因此把本轮终点缩成bible。", additionalProperties: false, properties: { version: { const: 1 },
  operation: { enum: ["write", "review", "review_revise", "replan"] }, chapterRange: chapterRangeSchema,
  reviewPolicy: { enum: ["none", "report_only", "revise_once"] }, stopAfter: { enum: ["bible", "outline", "chapter_plan", "production", "prose", "memory", "review", "revision", "verification"] } },
  required: ["version", "operation", "chapterRange", "reviewPolicy", "stopAfter"],
  oneOf: [
    { properties: { operation: { const: "write" }, chapterRange: { type: "null" }, reviewPolicy: { const: "none" }, stopAfter: { enum: ["bible", "outline"] } } },
    ...[
      ["write", "none", ["chapter_plan", "production", "prose", "memory"]],
      ["write", "report_only", ["review", "memory"]],
      ["write", "revise_once", ["revision", "verification", "memory"]],
      ["review", "report_only", ["review"]],
      ["review_revise", "revise_once", ["revision", "verification"]],
      ["replan", "none", ["chapter_plan"]]
    ].map(([operation, reviewPolicy, stops]) => ({ properties: {
      operation: { const: operation }, chapterRange: { type: "object" }, reviewPolicy: { const: reviewPolicy }, stopAfter: { enum: stops }
    } }))
  ] }
const adaptationSourceSchema = { anyOf: [
  { type: "object", additionalProperties: false, properties: { sourceKind: { const: "novel_prose" }, chapterIndex: { type: "integer", minimum: 1, maximum: 200 },
    proseConfirmationId: { type: "string", format: "uuid" }, artifactId: { type: "string", format: "uuid" }, artifactRevisionId: { type: "string", format: "uuid" } },
  required: ["sourceKind", "chapterIndex", "proseConfirmationId", "artifactId", "artifactRevisionId"] },
  { type: "object", additionalProperties: false, properties: { sourceKind: { const: "novel_artifact" }, artifactId: { type: "string", format: "uuid" }, artifactRevisionId: { type: "string", format: "uuid" },
    rangeStart: { type: "integer", minimum: 0 }, rangeEnd: { type: "integer", minimum: 1 } }, required: ["sourceKind", "artifactId", "artifactRevisionId", "rangeStart", "rangeEnd"] }
] }
const adaptationPlanSchema = { type: "object", additionalProperties: false, properties: {
  sources: { type: "array", minItems: 1, maxItems: 200, items: adaptationSourceSchema }, firstEpisodeSources: { type: "array", minItems: 1, maxItems: 20, items: adaptationSourceSchema },
  episodeCount: { type: "integer", minimum: 1, maximum: 200 }, episodeDurationMinutes: { type: "integer", minimum: 1, maximum: 60 }
}, required: ["sources", "firstEpisodeSources", "episodeCount", "episodeDurationMinutes"] }
const comicGoalSchema = { type: "object", additionalProperties: false, properties: { version: { const: 1 },
  scope: { anyOf: [{ type: "object", additionalProperties: false, properties: { kind: { const: "new_episode" } }, required: ["kind"] },
    { type: "object", additionalProperties: false, properties: { kind: { const: "episode" }, episodeId: { type: "string", format: "uuid" }, expectedEpisodeRevisionId: { type: "string", format: "uuid" } }, required: ["kind", "episodeId", "expectedEpisodeRevisionId"] }] },
  stopAfter: { enum: ["script", "subjects", "shots", "memory"] }, adaptationPlan: adaptationPlanSchema }, required: ["version", "scope", "stopAfter"] }
const operationParameters = { type: "object", additionalProperties: false, properties: {
  intent: { enum: Object.keys(statuses) }, summary: { type: "string", minLength: 1, maxLength: 1000 },
  evidence: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", minLength: 1, maxLength: 2000 } }, source: { enum: ["current_request", "continuation"] },
  workflow: { type: "string", enum: AGENT_WORKFLOWS, description: "未绑定的自动入口必须选择工作流；已有真实项目不能重定向。" },
  deliverable: { type: "string", enum: ["text", "image", "video"], description: "本轮实际交付。创作/电商execute必须明确。Skill合同为提示词候选/需用户选稿时为text；目标媒体video不等于本轮已授权制作。小说/漫剧为text。" },
  methodSelection: { type: "object", additionalProperties: false, description: "创作新稿时在同一次语义理解中选择目录里的主Skill，宿主随后加载该方法并交专用模型；无须另一次模型调用load_skill。不要凭标题臆造技能或更换用户已选Skill。只允许skillId、variantCount、countEvidence，不传reason、mode或工具回执的其他字段。", properties: {
    skillId: { type: "string", pattern: "^[a-z0-9_-]{1,128}$" }, variantCount: { type: "integer", minimum: 1, maximum: 3 },
    countEvidence: { type: "string", minLength: 1, maxLength: 500, description: "仅用户明确指定非默认候选数量时逐字引用原话；默认复刻为3版。" } }, required: ["skillId"],
  oneOf: [
    { properties: { skillId: {}, variantCount: { const: 3 }, countEvidence: {} }, required: ["variantCount"], additionalProperties: false },
    { properties: { skillId: {}, variantCount: { enum: [1, 2] }, countEvidence: {} }, required: ["variantCount", "countEvidence"], additionalProperties: false },
    { properties: { skillId: {} }, additionalProperties: false }
  ] },
  videoInputMode: { type: "string", enum: AGENT_VIDEO_INPUT_MODES, description: "仅execute video可填；本轮先交付文字提示词时必须省略。明确视频参考/首帧/首尾帧/多模态输入用途，不从题材或素材数量猜。" },
  action: { type: "string", enum: actions, description: "可省略，由宿主结合当前项目推导。若填写，只能用create（新建）、continue（续作）、modify（修改）或review（审阅）；execute/clarify/discuss/stop属于intent，不能填在action。" }, novelGoal: novelGoalSchema, comicGoal: comicGoalSchema, questions: { type: "array", minItems: 1, maxItems: 4,
    items: { type: "object", additionalProperties: false, properties: { title: { type: "string", minLength: 1, maxLength: 300 }, options: { type: "array", maxItems: 4, uniqueItems: true,
      anyOf: [{ minItems: 2 }, { maxItems: 0 }], items: { type: "string", minLength: 1, maxLength: 120 } } }, required: ["title"] } }
}, required: ["intent", "summary", "evidence", "source"] }
// Narrow conditional field sets without repeating the full nested schemas or
// adding new wire-schema keywords. All types/limits stay in root properties.
const operationFields = (excluded = [], properties = {}, required = []) => ({
  properties: { ...Object.fromEntries(Object.keys(operationParameters.properties).filter(key => !excluded.includes(key)).map(key => [key, {}])), ...properties },
  required, additionalProperties: false
})
operationParameters.oneOf = [
  { ...operationFields(["questions"], { intent: { const: "execute" } }, ["intent"]), oneOf: [
    operationFields(["questions"], { deliverable: { const: "video" } }, ["deliverable"]),
    operationFields(["questions", "videoInputMode"], { deliverable: { enum: ["text", "image"] } })
  ] },
  operationFields(["methodSelection", "videoInputMode"], { intent: { const: "clarify" } }, ["intent", "questions"]),
  operationFields(["methodSelection", "videoInputMode", "questions"], { intent: { enum: ["discuss", "stop"] } }, ["intent"])
]
export const AGENT_OPERATION_TOOL = Object.freeze({ name: "prepare_agent_operation",
  description: "将用户自然语言整理成本轮有界操作。明确请求execute直接继续；实质歧义才clarify给questions；纯讨论discuss，停止stop。evidence逐字引用真实用户要求。仅明确UI动作且没有续答关联时无需重复准备；续答即使带旧goal也先准备，旧goal只作上限。adaptationPlan只能逐字沿用已绑定来源，可省略由平台复制，不能编造。此回执不批准媒体报价、作品采用或权限。",
  parameters: operationParameters })

// Frozen decisions and professional projects keep the original wire schema.
// New ordinary creation requests can declare the active methods in one call.
const singleMethod = operationParameters.properties.methodSelection
const composedMethod = { ...singleMethod,
  description: "选择当前可用目录中的主方法。明确需要多种创作方法时，用 supportingSkillIds 列出互补方法，宿主依次加载。用户已指定的方法保留为主方法。",
  properties: { ...singleMethod.properties, supportingSkillIds: { type: "array", minItems: 1, maxItems: 3, uniqueItems: true,
    items: singleMethod.properties.skillId, description: "本轮交付实际需要的其他方法 ID，按使用顺序填写。单一方法省略。" } },
  oneOf: singleMethod.oneOf.map(branch => ({ ...branch, properties: { ...branch.properties, supportingSkillIds: {} } }))
}
export const COMPOSED_METHOD_OPERATION_TOOL = Object.freeze({ ...AGENT_OPERATION_TOOL,
  parameters: { ...operationParameters, properties: { ...operationParameters.properties, methodSelection: composedMethod } } })

const listingMethod = { ...composedMethod, properties: { ...composedMethod.properties, imageSet: { ...IMAGE_SET_COUNTS,
  description: "制作多张商品图时记录已确定的主图与详情图数量。单张或仅交付文稿时省略。数量未定时可先询问或提出清单，在整套报价中确认。" } },
  oneOf: composedMethod.oneOf.map(branch => ({ ...branch, properties: { ...branch.properties, imageSet: {} } })) }
export const IMAGE_SET_OPERATION_TOOL = Object.freeze({ ...COMPOSED_METHOD_OPERATION_TOOL,
  parameters: { ...operationParameters, properties: { ...operationParameters.properties, methodSelection: listingMethod } } })

// The host freezes the predecessor on a confirmed project action. Models do not
// select this identity, and historical tool schemas keep their exact wire shape.
const anchoredOperationParameters = structuredClone(IMAGE_SET_OPERATION_TOOL.parameters)
anchoredOperationParameters.properties.comicGoal.properties.scope.anyOf[0].properties.after = {
  type: "object", additionalProperties: false, properties: { episodeId: { type: "string", format: "uuid" }, revisionId: { type: "string", format: "uuid" } },
  required: ["episodeId", "revisionId"]
}
anchoredOperationParameters.properties.comicGoal.properties.scope.anyOf[0].properties.sources = {
  type: "array", minItems: 1, maxItems: 20, items: adaptationSourceSchema
}
