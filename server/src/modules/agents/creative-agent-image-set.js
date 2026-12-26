import { IMAGE_SET_TOOL, MAX_IMAGE_SET_ITEMS, imageSetMember, imageSetSuccess } from "../../shared/agent-image-set.js"
import { checkToolArguments } from "./agent-tool-schema-check.js"
import { creativeAgentError } from "./creative-agent-contract.js"

const id = { type: "string", format: "uuid" }
const text = maximum => ({ type: "string", minLength: 1, maxLength: maximum, pattern: "\\S" })
const count = { type: "integer", minimum: 0, maximum: MAX_IMAGE_SET_ITEMS }
export const IMAGE_SET_COUNTS = { type: "object", additionalProperties: false, required: ["mainCount", "detailCount"],
  properties: { mainCount: count, detailCount: count } }
const pageFields = { role: { enum: ["main", "detail"] }, title: text(120) }
const production = { ...pageFields, referenceAssetIds: { type: "array", maxItems: 30, uniqueItems: true, items: id },
  aspectRatio: text(32), resolution: text(32) }
const withPrompt = { ...production, prompt: text(5000) }
const withVersion = { ...production, promptArtifactId: id, promptRevisionId: id }
const reused = { ...pageFields, reusedTaskId: id }
const row = (props, required) => ({ type: "object", additionalProperties: false, properties: props, required: ["role", "title", ...required] })
export const IMAGE_SET_DEFINITION = { name: IMAGE_SET_TOOL,
  description: "准备完整商品套图并连接所有画布节点。列出已约定的全部主图和详情图，按需求数量逐项给出独立可执行正文及实际使用的参考素材 ID，也可指定确切的独立提示词版本。补做时将已交付页按真实 reusedTaskId 列入清单。宿主负责整套生成方案、一次人工确认、自动排队与逐图进度。",
  parameters: { type: "object", additionalProperties: false, required: ["mainCount", "detailCount", "items"],
    properties: { ...IMAGE_SET_COUNTS.properties, items: { type: "array", minItems: 2, maxItems: MAX_IMAGE_SET_ITEMS,
      items: { oneOf: [row(withPrompt, ["prompt", "referenceAssetIds"]), row(withVersion, ["promptArtifactId", "promptRevisionId", "referenceAssetIds"]),
        row(reused, ["reusedTaskId"])] } } } } }

export function validateImageSetCounts(value) {
  if (checkToolArguments(IMAGE_SET_COUNTS, value).length || value.mainCount + value.detailCount < 2 ||
    value.mainCount + value.detailCount > MAX_IMAGE_SET_ITEMS) throw creativeAgentError("VALIDATION_ERROR", `请明确每类图片数量，一套支持 2 至 ${MAX_IMAGE_SET_ITEMS} 张。`)
  return { mainCount: value.mainCount, detailCount: value.detailCount }
}
const normalize = value => value.normalize("NFKC").trim().replace(/\s+/gu, " ")
export function readImageSetInput(input) {
  if (checkToolArguments(IMAGE_SET_DEFINITION.parameters, input).length) throw creativeAgentError("VALIDATION_ERROR", "套图清单格式无效。每一项须写明用途、标题和独立正文或确切来源。")
  validateImageSetCounts({ mainCount: input.mainCount, detailCount: input.detailCount })
  const main = input.items.filter(item => item.role === "main").length
  if (main !== input.mainCount || input.items.length - main !== input.detailCount) throw creativeAgentError("VALIDATION_ERROR", "清单中的主图、详情图数量须分别匹配整套约定。请补齐遗漏的图位。")
  for (const field of ["title", "prompt", "promptRevisionId", "reusedTaskId"]) {
    const values = input.items.flatMap(item => item[field] ? [normalize(item[field])] : [])
    if (new Set(values).size !== values.length) throw creativeAgentError("VALIDATION_ERROR", "每个图位都需要独立的标题与制作内容，请去掉重复的图位或文稿。")
  }
  return input
}

export function listingImageSetRequired(ctx) {
  const operation = ctx.operation
  if (operation?.status !== "ready" || operation.deliverable !== "image" || !["creative", "commerce"].includes(operation.owner) ||
    !["create", "continue", "modify"].includes(operation.action)) return false
  const selection = operation.methodSelection
  if (selection?.imageSet || ctx.preferences?.imageSetSourceExecutionId) return true
  const planned = ctx.steps.findLast(step => step.name === "prepare_agent_operation" && step.status === "completed")
  const origin = planned?.runtimeKey && ctx.steps.find(step => step.kind === "decision" && step.taskId && planned.runtimeKey === `tool:task:${step.taskId}`)
  if (origin && origin.input?.capabilities?.imageSetProtocol !== 1) return false
  const methods = new Set(selection?.skillId ? [selection.skillId, ...(selection.supportingSkillIds ?? [])]
    : ctx.steps.filter(s => s.name === "load_skill" && s.status === "completed").map(s => s.result?.skillId))
  return methods.has("ecommerce_main_images") && methods.has("ecommerce_detail_images")
}

export function acceptImageSet(ctx, input, recovery) {
  if (!listingImageSetRequired(ctx)) throw creativeAgentError("VALIDATION_ERROR", "请先确定本轮需要制作多张商品图片，以及主图和详情图的范围。")
  readImageSetInput(input)
  const counts = ctx.operation.methodSelection?.imageSet
  if (recovery?.counts && (input.mainCount !== recovery.counts.mainCount || input.detailCount !== recovery.counts.detailCount)) {
    throw creativeAgentError("VALIDATION_ERROR", `原套图已确认 ${recovery.counts.mainCount} 张主图和 ${recovery.counts.detailCount} 张详情图，复用与待制作页面须合计匹配原清单。`)
  }
  if (counts && (counts.mainCount !== input.mainCount || counts.detailCount !== input.detailCount)) {
    throw creativeAgentError("VALIDATION_ERROR", `本轮已确定 ${counts.mainCount} 张主图、${counts.detailCount} 张详情图。请按原数量提交完整清单。`)
  }
  const completed = new Map((recovery?.completedItems ?? []).map(item => [item.taskId, item]))
  for (const step of ctx.steps) if (step.name === "generate_image" && !imageSetMember(step) && imageSetSuccess(step)) {
    completed.set(step.taskId, { taskId: step.taskId, title: step.generationPlan?.sourceArtifact?.title, prompt: step.input.prompt, promptRevisionId: step.input.promptRevisionId })
  }
  const incorporated = []
  for (const [i, item] of input.items.entries()) {
    if (item.reusedTaskId) {
      const previous = completed.get(item.reusedTaskId)
      if (!previous) throw creativeAgentError("VALIDATION_ERROR", "只能复用原请求中实际成功的图片任务。")
      incorporated.push({ index: i + 1, taskId: previous.taskId, title: previous.title || item.title, ...(previous.nodeId ? { nodeId: previous.nodeId } : {}) })
    } else if ([...completed.values()].some(prev => item.promptRevisionId && prev.promptRevisionId === item.promptRevisionId ||
      item.prompt && prev.prompt && normalize(item.prompt) === normalize(prev.prompt))) {
      throw creativeAgentError("VALIDATION_ERROR", "清单中有已成功的图片，请用它原有的任务编号复用，避免重复生成。")
    }
  }
  if (completed.size !== incorporated.length) throw creativeAgentError("VALIDATION_ERROR", "补做清单必须包含已有成图并标记复用，只为其余图位准备生成方案。")
  return { imageSet: { version: 1, reused: incorporated }, summary: `已列入 ${input.mainCount} 张主图、${input.detailCount} 张详情图，正在准备整套画布与生成方案。` }
}
