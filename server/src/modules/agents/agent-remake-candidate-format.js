import { createAgentDecisionDiagnostic } from "../../shared/agent-decision-diagnostic-summary.js"

const keys = ["A", "B", "C"]
export const videoFirstOutputInstruction = (ids, native = false) => {
  if (native) return "通过原生工具调用选择下一步。直接回答用 finish，只填 message。" +
    (ids?.length ? "直接交付复刻稿用 finish，只填 skillId、candidates 和必要的版数依据，不填 message。" : "")
  const standard = '返回单个 JSON 对象。直接回答用 {"message":"给用户的回复","action":null}，调用工具用 {"message":"简短说明","action":{"tool":"工具名","arguments":{}}}。'
  return !ids?.length ? standard : standard + "直接交付复刻稿用以下格式，skillId 按适用方法填写。\n" +
    JSON.stringify({ skillId: ids[0], candidates: Object.fromEntries(keys.map(key => [key, { title: "短标题", prompt: "该版独立完整正文" }])), action: null })
}

export const videoFirstFinishTool = ids => {
  const slot = { type: "object", additionalProperties: false, properties: { title: { type: "string" },
    prompt: { type: "string", minLength: 1 } }, required: ["title", "prompt"] }
  return { name: "finish", description: "普通视频问答只填 message。交付复刻提示词时只填 skillId 和 candidates，非默认版数另填 variantCount 和 countEvidence。",
    parameters: { type: "object", additionalProperties: false, properties: {
      message: { type: "string" }, skillId: { type: "string", enum: ids },
      candidates: { type: "object", additionalProperties: false, properties: Object.fromEntries(keys.map(key => [key, slot])), required: ["A"] },
      variantCount: { type: "integer", minimum: 1, maximum: 3 },
      countEvidence: { type: "string", minLength: 1, maxLength: 500 }
    } } }
}
const sectionBreak = "\n\n"
const versionPrefix = key => "## 版本 " + key
const plain = value => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
const invalid = (path = "candidates", rule = "shape") => Object.assign(new TypeError("Invalid named remake candidate response"), {
  code: "AGENT_DECISION_INVALID_OUTPUT", diagnostic: createAgentDecisionDiagnostic({ issues: [{ path, rule }] }) })

// Some providers fill the unused side of a finish with empty strings/null.
// Never discard a nonempty competing reply, tool, candidate or option.
export const normalizeVideoFinish = value => {
  const result = { ...value }
  for (const key of ["skillId", "variantCount", "countEvidence", "candidates"]) {
    if (result[key] === null || result[key] === "") delete result[key]
  }
  if (result.candidates && (result.message === null || result.message === "")) delete result.message
  return result
}

// Also used by the existing manuscript splitter. Keep its offsets and grammar
// identical for previously paid Markdown and for the canonical rendering.
export const remakeVersionHeading = /(?<!#)##[ \t]*版本[ \t]*([A-Z])(?:[：:｜|—-]([^\r\n]*))?[ \t]*$/gmu

export function remakeCandidateTemplate(context) {
  if (context?.remakeCandidateFormat !== 1 || context.executionPolicy?.mode !== "media_delivery") return null
  const assignment = context.methodAssignment, count = assignment?.expectedVariantCount
  if (assignment?.version !== 1 || assignment.selectionRequired !== true || !Number.isInteger(count) || count < 1 || count > keys.length) throw invalid()
  return { candidates: Object.fromEntries(keys.slice(0, count).map(key => [key, { title: "", prompt: "" }])), action: null }
}

// The public finish message is capped at 20,000 Unicode characters. Reserve
// the formatting that the host adds around each requested, nonempty title.
export function remakeCandidateTextBudget(template) {
  const framing = Object.keys(template.candidates).map(key => versionPrefix(key) + "：\n").join(sectionBreak)
  return 20000 - framing.length
}

function renderCandidate(key, value) {
  if (value === null) return null
  const slot = typeof value === "string" ? { prompt: value } : value
  const path = "candidates." + key
  if (!plain(slot) || Object.keys(slot).some(field => !["title", "prompt"].includes(field))) throw invalid(path)
  const rawTitle = slot.title ?? "", rawPrompt = slot.prompt ?? ""
  if (typeof rawTitle !== "string" || /[\r\n]/u.test(rawTitle.trim())) throw invalid(path + ".title")
  const prompt = Array.isArray(rawPrompt) && rawPrompt.every(line => typeof line === "string") ? rawPrompt.join("\n") : rawPrompt
  if (typeof prompt !== "string") throw invalid(path + ".prompt", "type:string")
  let title = rawTitle.trim()
  const [labelledTitle] = (title.startsWith("##") ? title : "## " + title).matchAll(remakeVersionHeading)
  if (labelledTitle?.index === 0 && labelledTitle[1] === key) title = labelledTitle[2]?.trim() ?? ""
  let body = prompt.trimEnd()
  const headings = [...body.matchAll(remakeVersionHeading)]
  if (headings.length) {
    // An inner heading may repeat this slot or supply its title. It cannot
    // introduce another candidate into the same named field.
    const [heading] = headings
    if (headings.length !== 1 || body.slice(0, heading.index).trim() || heading[1] !== key) throw invalid(path + ".prompt", "businessRule")
    const innerTitle = heading[2]?.trim()
    if (innerTitle && innerTitle !== title) title = title ? title + "｜" + innerTitle : innerTitle
    body = body.slice(heading.index + heading[0].length).replace(/^(?:\r\n|[\r\n])/u, "")
  }
  return body.trim() ? versionPrefix(key) + (title ? "：" + title : "") + "\n" + body : null
}

// A labelled list has the same stable slot identity as the requested object.
// Unlabelled shots or paragraphs are never promoted into separate versions.
function candidateSlots(value) {
  if (!Array.isArray(value)) return value
  if (value.length > keys.length) throw invalid()
  const slots = {}
  for (const entry of value) {
    if (!plain(entry)) throw invalid()
    const { key, version, ...slot } = entry
    const id = key ?? version
    if (!keys.includes(id) || key !== undefined && version !== undefined && key !== version || Object.hasOwn(slots, id)) throw invalid()
    slots[id] = slot
  }
  return slots
}

function renderCandidates(result) {
  if (Object.hasOwn(result, "action") && result.action !== null) throw invalid("action", "type:null")
  const slots = candidateSlots(result.candidates)
  if (!plain(slots)) throw invalid()
  // Qwen can place its null finish marker beside A/B/C. It contributes no
  // text; an actual action is still invalid at either level of a manuscript.
  if (Object.hasOwn(slots, "action") && slots.action !== null) throw invalid("candidates.action", "type:null")
  const present = Object.keys(slots).filter(key => key !== "action")
  if (!present.length || present.some(key => !keys.includes(key))) throw invalid()
  const sections = present.sort().map(key => renderCandidate(key, slots[key])).filter(Boolean)
  if (!sections.length) throw invalid("candidates", "nonEmpty")
  // Missing slots and duplicate bodies remain visible to the existing
  // completeness check, which preserves the manuscript and pauses selection.
  return { message: sections.join(sectionBreak), action: null }
}

export function readRemakeCandidateResponse(context, result) {
  if (plain(result) && context?.capabilities?.videoDraftSkillIds && result.action == null) result = normalizeVideoFinish(result)
  if (!plain(result) || !Object.hasOwn(result, "candidates")) return result
  if (context?.capabilities?.canvasFirstResponse === "video" && context.videoRemake?.version === 1) {
    // This response proposes only a text draft. Translate the selected option
    // to the regular operation so the same evidence, method and count checks
    // run before delivery. No raw model-provided action is executed here.
    if (Object.keys(result).some(key => !["action", "candidates", "skillId", "variantCount", "countEvidence"].includes(key))) throw invalid("$")
    const methods = context.videoRemake.methods
    const skillId = result.skillId ?? (methods.length === 1 ? methods[0].skillId : null)
    if (!methods.some(method => method.skillId === skillId)) throw invalid("skillId", "enum")
    const requested = context.capabilities.operationForm?.requestedVariants
    const variantCount = result.variantCount ?? requested
    const countEvidence = result.countEvidence ?? (requested ? context.userRequest : undefined)
    const methodSelection = { skillId, ...(variantCount !== undefined ? { variantCount } : {}),
      ...(countEvidence !== undefined ? { countEvidence } : {}) }
    const evidence = Array.from(context.userRequest).slice(0, 2000).join("").trimEnd()
    const reply = context.replyContext?.executionId
    return { message: renderCandidates(result).message, action: { tool: "prepare_agent_operation", arguments: {
      intent: "execute", source: reply ? "continuation" : "current_request", action: reply ? "continue" : "create",
      deliverable: "text", methodSelection,
      evidence: [evidence], summary: "按参考视频交付本轮复刻提示词，等待选稿。" } } }
  }
  if (!remakeCandidateTemplate(context)) return result
  if (Object.keys(result).some(key => !["action", "candidates"].includes(key))) throw invalid("$")
  return renderCandidates(result)
}
