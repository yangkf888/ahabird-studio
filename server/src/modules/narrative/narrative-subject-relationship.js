export const NARRATIVE_SUBJECT_RELATIONSHIP_FORMAT = "主体甲 -> 关系 -> 主体乙：证据：可核对的事实依据。"
export const NARRATIVE_SUBJECT_RELATIONSHIP_INSTRUCTION = `主体关系单行契约：每条关系写成“- ${NARRATIVE_SUBJECT_RELATIONSHIP_FORMAT}”。两个连接符固定使用 ASCII ->；来源与目标逐字使用本批主体卡或允许复用的正典名称。证据是标签之后的完整非空文本，不靠引号充当字段边界；保留确认稿中的真实措辞，可包含多段引用和正常句末标点。需要引用时引号必须成对闭合，不编造关系、端点或证据。不要把同镜头、危险、任务等抽象概念当成未登记主体。`
const invalid = reason => Object.assign(new TypeError(`Narrative Subject relationship ${reason}`), { path: "subjectMarkdown.relationships.syntax" })
const pairs = new Map([["“", "”"], ["‘", "’"], ['"', '"'], ["'", "'"]])
const closing = new Set(pairs.values())
const word = value => typeof value === "string" && /^[\p{Script=Latin}\p{N}]$/u.test(value)
const evidenceText = value => {
  const characters = Array.from(value), stack = []; let outerEnd = -1
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index]
    if (character === "\\" && index + 1 < characters.length) { index++; continue }
    if (stack.at(-1)?.end === character) {
      const opening = stack.pop()
      if (!stack.length && opening.index === 0) outerEnd = index
    } else if (["'", "’"].includes(character) && word(characters[index - 1]) &&
      (word(characters[index + 1]) || !stack.some(item => item.end === character))) {
      // Word apostrophes and possessives are text, rather than quote delimiters.
      continue
    } else if (pairs.has(character)) stack.push({ end: pairs.get(character), index })
    else if (closing.has(character)) throw invalid("has mismatched evidence delimiters")
  }
  if (stack.length) throw invalid("has unclosed evidence delimiters")
  const evidence = outerEnd === characters.length - 1 ? characters.slice(1, -1).join("").trim() : value
  if (!evidence || Array.from(evidence).length > 2000) throw invalid("evidence is missing or too long")
  return evidence
}

// A relationship has three explicit identity fields and one complete evidence
// field. Quotation style and sentence punctuation do not determine ownership.
export const parseNarrativeSubjectRelationshipLine = value => {
  if (typeof value !== "string" || value !== value.trim() || /[\r\n]/u.test(value)) throw invalid("must occupy one complete line")
  const match = /^(.+?)\s*->\s*(.{1,20}?)\s*->\s*(.+?)[：:]\s*证据(.*)$/u.exec(value)
  if (!match) throw invalid("is missing required fields")
  const source = match[1].trim(), relation = match[2].trim(), target = match[3].trim()
  if (!source || !relation || !target || Array.from(source).length > 200 || Array.from(target).length > 200 ||
    [source, relation, target].some(field => field.includes("->"))) throw invalid("identity fields are invalid")
  const tail = match[4].trim().replace(/^[：:]\s*/u, "")
  return { source, relation, target, evidence: evidenceText(tail) }
}
