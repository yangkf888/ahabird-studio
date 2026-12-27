// Keep only validation details needed to correct an Agent decision.
// Only rule names, schema paths, lengths and parse offsets are recorded: never
// argument values, model text, reasoning or provider bodies.
const MARKER = " (agent diagnostic: "
const plain = value => Boolean(value && typeof value === "object" && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype)
const PATH = /^(?:\$|[A-Za-z_$][A-Za-z0-9_]{0,63})(?:\.[A-Za-z_][A-Za-z0-9_]{0,63}|\[(?:\?|0|[1-9][0-9]{0,3})\])*$/u
const RULE = /^[A-Za-z]{1,40}(?::[A-Za-z0-9_|.-]{1,64})?$/u
const TOOL = /^[a-z][a-z0-9_]{0,63}$/u
const PARSE_KINDS = ["unexpected_end", "syntax", "not_object", "empty"]
const safeInteger = (value, max = 10_000_000) => Number.isSafeInteger(value) && value >= 0 && value <= max

export const readAgentDecisionDiagnostic = value => {
  if (!plain(value) || !Object.keys(value).every(key => ["tool", "issues", "argumentsLength", "parse"].includes(key))) return null
  if (value.tool !== undefined && (typeof value.tool !== "string" || !TOOL.test(value.tool))) return null
  if (value.argumentsLength !== undefined && !safeInteger(value.argumentsLength)) return null
  if (value.parse !== undefined && (!plain(value.parse) || !PARSE_KINDS.includes(value.parse.kind) ||
    !Object.keys(value.parse).every(key => ["kind", "position"].includes(key)) ||
    value.parse.position !== undefined && !safeInteger(value.parse.position))) return null
  if (value.issues !== undefined && (!Array.isArray(value.issues) || value.issues.length > 8 ||
    !value.issues.every(issue => plain(issue) && Object.keys(issue).length === 2 &&
      typeof issue.path === "string" && issue.path.length <= 160 && PATH.test(issue.path) &&
      typeof issue.rule === "string" && RULE.test(issue.rule)))) return null
  return Object.freeze(structuredClone(value))
}

export const createAgentDecisionDiagnostic = ({ tool, issues, argumentsLength, parse } = {}) => readAgentDecisionDiagnostic({
  ...(typeof tool === "string" && TOOL.test(tool) ? { tool } : {}),
  ...(Array.isArray(issues) && issues.length ? { issues: issues.filter(issue =>
    typeof issue?.path === "string" && PATH.test(issue.path) && typeof issue.rule === "string" && RULE.test(issue.rule)).slice(0, 8) } : {}),
  ...(safeInteger(argumentsLength) ? { argumentsLength } : {}),
  ...(parse ? { parse } : {}) })

export const jsonParseDiagnostic = raw => {
  if (typeof raw !== "string") return { kind: "syntax" }
  if (!raw.trim()) return { kind: "empty" }
  try {
    const parsed = JSON.parse(raw)
    return plain(parsed) ? null : { kind: "not_object" }
  } catch (error) {
    const message = String(error?.message ?? "")
    if (/Unexpected end of JSON input|Unterminated string/u.test(message)) return { kind: "unexpected_end", position: raw.length }
    const position = Number(message.match(/position (\d+)/u)?.[1])
    return { kind: "syntax", ...(safeInteger(position) ? { position } : {}) }
  }
}

export const withAgentDecisionDiagnostic = (summary, diagnostic) => {
  const checked = readAgentDecisionDiagnostic(diagnostic)
  if (!checked) return summary
  const encoded = `${summary}${MARKER}${JSON.stringify(checked)})`
  return encoded.length <= 2048 ? encoded : summary
}

export const readAgentDecisionDiagnosticSummary = summary => {
  if (typeof summary !== "string" || summary.length > 2048) return null
  const start = summary.indexOf(MARKER)
  if (start < 0 || !summary.endsWith(")")) return null
  try { return readAgentDecisionDiagnostic(JSON.parse(summary.slice(start + MARKER.length, -1))) } catch { return null }
}

// Failures where the model produced a response the host could not execute.
// Nothing was run, so the same decision can be asked again with feedback.
export const AGENT_DECISION_FORMAT_FAILURES = Object.freeze(["AGENT_DECISION_INVALID_OUTPUT"])
export const isAgentDecisionFormatFailure = code => typeof code === "string" &&
  (/^NATIVE_AGENT_[A-Z_]+$/u.test(code) || AGENT_DECISION_FORMAT_FAILURES.includes(code))

const RULE_TEXT = {
  required: field => `缺少必填字段 ${field}`, unknownField: field => `包含工具未定义的字段 ${field}`,
  forbiddenField: () => "此字段不适用于当前参数组合，请省略；保持本轮意图、交付类型和范围不变",
  availableTool: () => "该工具不在本次工具目录中，请从当前可用工具重新选择；不要重复提交此工具，保持原有授权与业务事实不变",
  type: types => `类型应为 ${types.replaceAll("|", " 或 ")}`, enum: () => "取值不在允许的枚举范围内", const: () => "取值不符合固定值",
  minLength: value => `长度至少 ${value}`, maxLength: value => `长度不能超过 ${value}`,
  minItems: value => `至少 ${value} 项`, maxItems: value => `不能超过 ${value} 项`, uniqueItems: () => "数组项不能重复",
  uniquePlanStepId: () => "计划步骤 id 不能重复", maxInProgress: value => `最多 ${value} 个计划步骤可以进行中`,
  minimum: value => `不能小于 ${value}`, maximum: value => `不能大于 ${value}`, pattern: () => "格式不符合要求",
  anyOf: () => "不符合任一允许的写法", oneOf: () => "不符合唯一允许的写法",
  noLeadingOrTrailingWhitespace: () => "不能有首尾空白或换行", nonEmpty: () => "不能为空",
  allowedScope: value => `仅允许在 scope=${value} 时填写`,
  nonEmptyEdit: () => "至少提交一项修改，或明确填写要修改的 title 或参考素材",
  utteranceSource: () => "请填写 candidateId，或同时填写 unitId 和 quote",
  candidateRoleFields: () => "spoken 和 repeat 只关联 utteranceId。仅 non_spoken 填写 reason、unitId 和原文 quote",
  fieldPlacement: () => "存在重复或位置不符的字段。按当前表单直接填写每一项，只提交一份，省略外层包装和系统已绑定的字段",
  maxCodeUnits: value => `长度不能超过 ${value} 个 UTF-16 代码单元`,
  disjointAssetIds: () => "同一素材不能同时列为使用与排除",
  noControlCharacters: () => "不能包含控制字符", businessRule: () => "未通过业务规则校验（例如 ID 必须来自工具结果、版本须为本轮读取的确切版本）",
  shape: () => "整体结构不符合要求"
}
export const describeAgentDecisionIssue = ({ path, rule }) => {
  const [name, argument = ""] = rule.split(":")
  const text = RULE_TEXT[name]?.(argument) ?? name
  return path === "$" ? text : `${path}：${text}`
}

const CODE_TEXT = {
  NATIVE_AGENT_TOOL_ARGS_JSON: "工具参数不是合法 JSON",
  NATIVE_AGENT_TOOL_ARGS_EMPTY: "工具参数为空，没有提交任何字段",
  NATIVE_AGENT_OUTPUT_TRUNCATED: "输出超过长度上限被截断",
  NATIVE_AGENT_LEGACY_JSON: "在正文中输出了 action JSON，而不是调用工具",
  NATIVE_AGENT_UNKNOWN_TOOL: "调用了当前不可用的工具",
  NATIVE_AGENT_TOOL_BATCH: "一次调用了多个工具或把 finish 与其他工具一起调用",
  NATIVE_AGENT_DUPLICATE_CALL_ID: "重复使用了已存在的工具调用 ID",
  NATIVE_AGENT_FINAL_TEXT_SHAPE: "最终答复为空或格式不正确",
  NATIVE_AGENT_ASSISTANT_SHAPE: "响应结构不符合工具调用协议", NATIVE_AGENT_TOOL_CALL_SHAPE: "工具调用结构不正确",
  NATIVE_AGENT_DECISION_SHAPE: "工具调用未通过决策校验", AGENT_DECISION_INVALID_OUTPUT: "返回的决策不符合协议",
}
const PARSE_TEXT = { unexpected_end: "参数在结尾处中断（可能被截断或缺少收尾括号/引号）", syntax: "参数存在 JSON 语法错误",
  not_object: "参数必须是 JSON 对象", empty: "参数为空" }

export const describeAgentDecisionFailure = (code, diagnostic) => {
  const base = /^NATIVE_AGENT_TOOL_ARGS_SCHEMA_/u.test(code ?? "") ? "工具参数未通过校验" : CODE_TEXT[code] ?? "返回内容无法执行"
  const parts = [diagnostic?.tool ? `${base}（工具 ${diagnostic.tool}）` : base]
  if (diagnostic?.parse) parts.push(`${PARSE_TEXT[diagnostic.parse.kind]}${diagnostic.parse.position !== undefined ? `，位置约第 ${diagnostic.parse.position} 个字符` : ""}${diagnostic.argumentsLength !== undefined ? `，参数共 ${diagnostic.argumentsLength} 个字符` : ""}`)
  if (diagnostic?.issues?.length) parts.push(diagnostic.issues.map(describeAgentDecisionIssue).join("；"))
  return parts.join("：")
}
