const shortText = maximum => ({ type: "string", minLength: 1, maxLength: maximum })
const freeze = value => {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
export const AGENT_REQUEST_ASSESSMENT_SCHEMA = freeze({ type: "object", additionalProperties: false,
  properties: {
    goal: { ...shortText(500), description: "用户已确认的目标，用简短客观结论描述。" },
    deliverable: { ...shortText(500), description: "本次具体输出形态和范围，例如一张同一角色的综合设定板；不要只写媒体类型。" },
    selectionReason: { ...shortText(500), description: "所选 Skill 与目标及具体交付物的匹配理由，只记录可审查的短结论，不写内部推理过程。" },
    basis: { type: "string", enum: ["user_request", "confirmed_context", "delegated"], description: "当前明确请求、已确认用户上下文，或用户明确授权自主决定；delegated 仍须引用真实用户授权。" },
    evidence: { type: "array", minItems: 1, maxItems: 4, items: shortText(500), description: "支持选择的用户原话短引用，不能引用模型草稿或 Skill 默认要求。" },
    unresolvedChoices: { type: "array", maxItems: 4, items: shortText(300), description: "只填会改变所选 Skill 或成品类型的未决选择；人物出镜、口播方式、购买引导等可在 Skill 内处理或默认的细节不要填。首次选择方法时存在未决选择须先用 ask_user 澄清。" }
  }, required: ["goal", "deliverable", "selectionReason", "basis", "evidence", "unresolvedChoices"] })

const ASK = "请使用 ask_user 澄清影响交付的选择，再按真实用户要求评估。"
const invalid = (message, next = ASK) => Object.assign(new Error(`${message} ${next}`), { code: "VALIDATION_ERROR" })
const readText = (value, maximum) => {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || Array.from(value).length > maximum ||
    Array.from(value).some(character => { const point = character.codePointAt(0); return point < 32 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xD800 && point <= 0xDFFF })) {
    throw invalid("请求评估字段必须是长度受限的有效文字。")
  }
  return value
}
export const readAgentRequestAssessment = value => {
  if (value === undefined) return undefined
  const fields = AGENT_REQUEST_ASSESSMENT_SCHEMA.required
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key)) ||
    !AGENT_REQUEST_ASSESSMENT_SCHEMA.properties.basis.enum.includes(value.basis)) throw invalid("请求评估格式不正确。")
  const list = (values, minimum, maximum) => {
    if (!Array.isArray(values) || values.length < minimum || values.length > 4) throw invalid("请求评估引用或未决选择数量不正确。")
    return Array.from(values, item => readText(item, maximum))
  }
  return freeze({ goal: readText(value.goal, 500), deliverable: readText(value.deliverable, 500),
    selectionReason: readText(value.selectionReason, 500), basis: value.basis,
    evidence: list(value.evidence, 1, 500), unresolvedChoices: list(value.unresolvedChoices, 0, 300) })
}

const normalized = value => typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : ""
// Quotes are checked for origin, not punctuation or filler words a model drops
// when quoting ("复刻这个带货视频" for "复刻一下这个带货视频").
const compact = value => normalized(value).toLowerCase()
  .replace(/[\s\p{P}\p{S}]/gu, "").replace(/一下|一个|这个|这条|那个|帮我|请|吧|呢|啊|的|了/gu, "")
const quoted = (quote, source) => {
  const needle = compact(quote)
  return needle.length > 0 && compact(source).includes(needle)
}
// This verifies the origin of the short decision record, not its semantics.
// In particular a real quote alone does not prove delegation or grant Task
// admission; the existing generation permissions and quote confirmation apply.
// The assessment gates only the first method selection of a conversation.
// Once a method is in use or the user has answered a clarification, later
// loads (support methods, refinements, switches) are recorded when valid and
// never rejected: a bookkeeping slip must not stop a run.
export const validateAgentRequestAssessment = ({ assessment, userRequest, brief, required = false, clarified = false, prepared = false }) => {
  if (clarified || prepared) {
    try { return validateAgentRequestAssessment({ assessment, userRequest, brief }) } catch { return undefined }
  }
  const checked = readAgentRequestAssessment(assessment)
  if (!checked) {
    if (required) throw invalid("加载技能前缺少对用户目标与具体交付物的评估。")
    return undefined
  }
  if (checked.unresolvedChoices.length) throw invalid("请求评估仍有影响交付方向的未决选择。",
    "若这些选择会改变所选 Skill 或成品类型，请先 ask_user；若只是人物、口播、购买引导等可在该 Skill 内处理或默认的细节，清空 unresolvedChoices 后重新 load_skill。")
  // Any confirmed user text is valid evidence; basis only labels the reason.
  // Rejecting a real earlier user answer because of its label stopped runs.
  const sources = [userRequest, brief?.rootRequest, ...(Array.isArray(brief?.updates) ? brief.updates : [])]
    .map(normalized).filter(Boolean)
  // Keep the real quotes; only a record with none is ungrounded.
  const grounded = checked.evidence.filter(quote => sources.some(source => quoted(quote, source)))
  if (grounded.length && grounded.length < checked.evidence.length) return freeze({ ...checked, evidence: grounded })
  if (!grounded.length) {
    throw invalid("请求评估引用未对应允许使用的用户原话，不能以模型稿件或技能默认项作为用户决定。",
      "请从用户当前原话中逐字复制短句作为 evidence，再重新 load_skill；不要为此向用户提问。")
  }
  return checked
}
