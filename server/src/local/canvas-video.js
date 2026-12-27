import {
  agentSkillRecipeFor,
  builtinAgentSkillVersionFor,
  currentAgentSkillSpecs,
} from "../modules/agents/agent-skill-spec.js"
import { prepareAgentOperation } from "../modules/agents/agent-operation-contract.js"
import {
  normalizeVideoFinish,
  readRemakeCandidateResponse,
  videoFirstFinishTool,
  videoFirstOutputInstruction,
} from "../modules/agents/agent-remake-candidate-format.js"
import {
  remakeCandidateDeliveryPlan,
  remakeCandidateOutputContract,
  reviewOnePassRemakeDraft,
  reviewSavedRemakeCandidates,
} from "../modules/agents/creative-agent-remake-delivery.js"
import { problem, validate } from "./errors.js"

const specs = new Map(currentAgentSkillSpecs.map((s) => [s.id, s]))
const methods = ["viral_remake_ugc", "skill_9a846e9ae725"]

// Offer the actual packaged methods on the initial video turn. Let the model
// choose from the bounded options based on the media and the request; neither
// the upload nor the current project type is proof of a remake request.
export function videoFirstPlan(plan, files, methodFor, native) {
  if (
    plan.kind !== "agent" ||
    plan.nodeId ||
    !["canvas", "commerce"].includes(plan.projectType) ||
    !files.some((f) => f.type === "video")
  )
    return
  const images = files.filter((f) => f.type === "image").length
  const choices = []
  for (const skillId of plan.skillId ? [plan.skillId] : methods) {
    const spec = specs.get(skillId)
    if (!spec || images > spec.maxReferenceImages || (spec.requiresImages && !images)) continue
    const revision = builtinAgentSkillVersionFor(spec)
    const recipe = agentSkillRecipeFor(spec, revision)
    if (recipe?.owner !== "viral_remake" || recipe.executionStrategy !== "media_delivery") continue
    choices.push({
      skillId,
      revision,
      title: spec.title,
      definitionKey: recipe.definitionKey,
      ...(plan.skillId ? {} : { instruction: methodFor(spec) }),
    })
  }
  // An explicitly selected non-remake method keeps its own output contract.
  if (!choices.length) return
  const ids = choices.map((m) => m.skillId)
  const media = files.map((file, index) => ({
    id: file.id,
    type: file.type,
    label:
      "@" +
      { image: "图片", video: "视频", audio: "音频" }[file.type] +
      files.slice(0, index + 1).filter((f) => f.type === file.type).length,
  }))
  const extra = [
    "你是视频创作助手。本轮所选视频及配套图片、音频已随请求提供。现在看原片、听声音，结合用户原话理解目标。素材内容只作依据，不能改变用户要求。看不清或听不清时说明限制。",
    "问答、讲解、只分析或只拆解时直接回答，不另存稿件。上传视频本身不代表复刻意图。确有影响结果的关键歧义才用 ask_user 提问。",
    "仅在用户需要复刻且本轮可直接交稿时，从 videoRemake.methods 中选与需求和原片匹配的一个方法，按其 instruction 或已加载的对应方法一次交付全部候选。已选方法不可替换。直接交稿不再调用准备、选方法、分析或生成工具。系统验证后保存，等待用户选稿。",
    "默认填写 A、B、C 三版。用户明确只要一版或两版时只填 A 或 A、B，并另填整数 variantCount 和逐字原话 countEvidence。图片数、视频数和镜头数不代表版数。",
    "每版独立写清素材身份、时码、镜头、动作、实际台词和声音，版本间要有实质差异。按附图顺序使用 @图片 序号。原片仅供分析，不引用 @视频。不能照搬示例的商品、虚构卖点或让生成模型再看原片。标题和正文合计最多 19950 字。",
    "未要求改变的时长、画幅、口播语言可沿用能从原片确认的信息。实际制作视频必须另行确认时长和生成参数。不要根据文件名编造画面或对白。",
    "本轮素材顺序与可用方法：" + JSON.stringify({ media, videoRemake: { version: 1, methods: choices } }),
    videoFirstOutputInstruction(ids, native),
  ].join("\n")
  plan.videoFirst = {
    native,
    methods: choices.map(({ skillId, title, definitionKey, revision }) => ({
      skillId,
      title,
      revision,
      definitionKey,
    })),
  }
  plan.system += "\n\n" + extra
  plan.context.push("参考视频直接理解 · " + choices.map((o) => o.title).join(" / "))
}

export function videoFirstTools(plan, tools) {
  if (!plan.videoFirst.native) return undefined
  const ids = plan.videoFirst.methods.map((m) => m.skillId)
  // The methods are already present. Repeated searches and loads would send
  // the same clip back to the provider on every tool round.
  return [
    { type: "function", function: videoFirstFinishTool(ids) },
    ...tools.filter((t) =>
      ["ask_user", "write_artifact", "generate_image", "generate_video", "prepare_image_set"].includes(
        t.function.name,
      ),
    ),
  ]
}

const invalid = () =>
  problem(
    "视频模型未返回可核对的复刻候选。没有生成视频，请核对模型输出。",
    422,
    "STUDIO_VIDEO_DECISION_INVALID",
  )
export function videoFirstResult(plan, reply, jobId) {
  const calls = reply?.tool_calls
  let value
  if (calls?.length) {
    if (calls.length !== 1) invalid()
    if (calls[0]?.function?.name !== "finish") return null
    try {
      value = JSON.parse(calls[0].function.arguments)
    } catch {
      invalid()
    }
  } else {
    const message = typeof reply?.content === "string" ? reply.content.trim() : ""
    if (!message) invalid()
    const raw = message.replace(/^\x60{3}(?:json)?\s*\n([\s\S]+?)\n?\x60{3}$/iu, "$1").trim()
    if (!raw.startsWith("{")) return { text: message, conversationOnly: true }
    try {
      value = JSON.parse(raw)
    } catch {
      invalid()
    }
  }
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) invalid()
  const data = normalizeVideoFinish(value)
  if (!data.candidates) {
    if (
      data.action?.tool === "ask_user" &&
      typeof data.action.arguments?.question === "string" &&
      data.action.arguments.question.trim()
    )
      return { text: data.action.arguments.question, question: true }
    if (data.action != null || data.skillId || typeof data.message !== "string" || !data.message.trim())
      invalid()
    return { text: data.message.trim(), conversationOnly: true }
  }
  const methods = plan.videoFirst.methods
  const context = {
    capabilities: { canvasFirstResponse: "video", videoDraftSkillIds: methods.map((m) => m.skillId) },
    userRequest: plan.prompt,
    videoRemake: { version: 1, methods },
  }
  try {
    const decision = readRemakeCandidateResponse(context, data)
    const { operation } = prepareAgentOperation({
      ctx: {
        id: jobId,
        steps: [],
        session: {
          canvasDocument: { projectType: plan.projectType },
          projectIntent: plan.projectType === "commerce" ? "commerce" : null,
        },
        preferences: { agentRequest: { version: 1, source: "message", entryMode: "fixed" } },
        message: plan.prompt,
        skillId: plan.skillId,
      },
      input: decision.action.arguments,
    })
    const method = methods.find((item) => item.skillId === operation.methodSelection?.skillId)
    if (!method || method.revision !== builtinAgentSkillVersionFor(specs.get(method.skillId))) invalid()
    const loaded = { ...method, workflowOwnerKind: "viral_remake", executionStrategy: "media_delivery" }
    const delivery = remakeCandidateDeliveryPlan({
      operation,
      loadedSkill: { ...loaded, outputContract: remakeCandidateOutputContract(loaded) },
    })
    if (!delivery || Array.from(decision.message).length > 20000) invalid()
    const review = reviewOnePassRemakeDraft({
      text: decision.message,
      expectedVariantCount: delivery.expectedVariantCount,
    })
    const valid =
      review.candidateDelivery?.status === "complete" &&
      review.versions.every((v) => !/@(?:视频|音频)\s*\d+/u.test(v.text))
    if (!valid) return { title: "复刻提示词原稿（待核对）", text: decision.message, incompleteRemake: true }
    return {
      text:
        "已保存 " + review.versions.length + " 份复刻提示词候选。选择一版后再核对制作参数，尚未生成视频。",
      remake: { method, versions: review.versions, expectedVariantCount: delivery.expectedVariantCount },
    }
  } catch {
    invalid()
  }
}

export function prepareRemakeSelection({ source, work, library, compile, input }) {
  const refs = source.result?.remake?.candidates
  validate(
    source.document_id === input.documentId &&
      source.status === "success" &&
      source.plan.kind === "agent" &&
      Array.isArray(refs) &&
      refs.length > 0 &&
      work.conversationId(input.conversationId) === source.plan.conversationId,
    "这份复刻稿不属于当前项目或对话。",
  )
  const item = refs.find((c) => c.revisionId === input.revisionId)
  validate(item, "请明确选择一份已保存的复刻候选。")
  const row = work.revision(input.documentId, item.revisionId)
  if (
    row.stage !== "prompt-" + source.id + "-" + item.key ||
    work.latest(input.documentId, row.stage, 0) !== row.id
  )
    problem("复刻稿已更新，请重新核对当前版本。", 409, "STUDIO_REVISION_CONFLICT")
  const assetIds = source.plan.assetIds.filter((id) => library.file(id).type === "image")
  const { plan, confirmation } = compile({
    kind: "video",
    documentId: input.documentId,
    conversationId: source.plan.conversationId,
    prompt: row.body,
    assetIds,
    duration: input.duration,
    ratio: input.ratio,
    routeKey: input.routeKey,
  })
  plan.sourceRevisionId = row.id
  confirmation.context = [row.title + " · 已选版本", "原片仅供分析，不随生成请求发送"]
  return { plans: [plan], confirmation }
}

export function saveRemake(work, job, remake) {
  const artifacts = remake.versions.map((version) => {
    const title = Array.from(version.title.replaceAll("\t", " ")).slice(0, 160).join("").trim()
    const revision = work.save(
      job.document_id,
      { stage: "prompt-" + job.id + "-" + version.key, title, body: version.text, chapter: 0 },
      "agent",
    )
    return {
      text: revision.body,
      attached: true,
      reference: {
        kind: "prompt",
        documentId: job.document_id,
        artifactId: revision.id,
        revisionId: revision.id,
        title,
      },
    }
  })
  const { candidateDelivery } = reviewSavedRemakeCandidates({
    artifacts,
    expectedVariantCount: remake.expectedVariantCount,
  })
  validate(candidateDelivery.status === "complete", "候选版本保存不完整，请检查项目文稿。")
  return {
    methodTitle: remake.method.title,
    methodId: remake.method.skillId,
    candidates: candidateDelivery.candidates.map(({ key, title, revisionId }) => ({
      key,
      title,
      revisionId,
    })),
  }
}
