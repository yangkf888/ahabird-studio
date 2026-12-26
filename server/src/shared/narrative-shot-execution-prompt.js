// The separate constraint field belongs to the confirmed shot. Video providers
// consume one prompt, so both direct adoption and segmentation compile it here.
const OPEN = "【执行负面约束】"
const CLOSE = "【执行负面约束结束】"
const LINE = "约束｜"

// Only a complete generated block at the start can be excluded from timeline
// and style parsing. Every payload line is quoted, including empty lines and
// text resembling a closing marker, source field or a timed instruction.
export const stripNarrativeShotExecutionConstraints = prompt => {
  const opening = `${OPEN}\n`, separator = `\n${CLOSE}\n\n`
  if (typeof prompt !== "string" || !prompt.startsWith(opening)) return prompt
  const end = prompt.indexOf(separator, opening.length)
  if (end < 0) return prompt
  const payload = prompt.slice(opening.length, end), lines = payload.split("\n")
  if (!payload || lines.some(line => !line.startsWith(LINE) || /[\r\u2028\u2029]/u.test(line))) return prompt
  const body = prompt.slice(end + separator.length)
  return body.trim() ? body : prompt
}

export const compileNarrativeShotExecutionPrompt = ({ prompt, negativePrompt }) => {
  if (typeof prompt !== "string" || !prompt.trim() || typeof negativePrompt !== "string" || !negativePrompt.trim()) {
    throw new TypeError("Narrative Shot execution prompt is invalid")
  }
  const constraintLines = negativePrompt.trim().split(/\r\n|[\n\r\u2028\u2029]/u).map(line => `${LINE}${line}`)
  const block = [OPEN, ...constraintLines, CLOSE].join("\n")
  const compiled = `${block}\n\n${stripNarrativeShotExecutionConstraints(prompt).trimEnd()}`
  // Match the existing stored Shot/public-read contract. The selected video
  // quote retains its own stricter input budget; never truncate either field.
  if (compiled.length > 100_000) throw Object.assign(new Error("分镜执行提示词含负面约束后超过 100000 字符，请编辑或拆分后重试。"), {
    code: "STORYBOARD_CONFLICT"
  })
  return compiled
}
