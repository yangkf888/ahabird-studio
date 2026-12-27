const invalid = path => { throw Object.assign(new TypeError("章节审稿结果不符合文档契约。"), { code: "NOVEL_RESULT_INVALID", path }) }
const text = maximum => (value, path) => {
  if (typeof value !== "string" || !value.trim()) invalid(path)
  let count = 0
  for (const char of value) { const n = char.codePointAt(0); if (++count > maximum || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n)) invalid(path) }
  return value
}
const object = fields => (value, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== Object.keys(fields).length) invalid(path)
  return Object.fromEntries(Object.entries(fields).map(([key, read]) => { const d = Object.getOwnPropertyDescriptor(value, key)
    if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(`${path}.${key}`)
    return [key, read(d.value, `${path}.${key}`)] }))
}
const array = (read, max) => (value, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > max || Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  return Array.from({ length: value.length }, (_, i) => { const d = Object.getOwnPropertyDescriptor(value, String(i))
    if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(path)
    return read(d.value, `${path}[${i}]`) })
}
const enumeration = values => (value, path) => { if (!values.includes(value)) invalid(path); return value }
const reader = object({ passed: (value, path) => { if (typeof value !== "boolean") invalid(path); return value }, summary: text(4000),
  issues: array(object({ dimension: enumeration(["character", "timeline", "storyline", "foreshadowing", "originality", "ai_flavor", "viewpoint", "progression", "adaptation"]),
    severity: enumeration(["critical", "warning", "suggestion"]), location: text(2000), description: text(4000), suggestion: text(4000) }), 100),
  adaptation_readiness: object({ score: (value, path) => { if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) invalid(path); return value },
    strengths: array(text(2000), 100), risks: array(text(2000), 100) }) })
const list = values => values.length ? values.map(value => `- ${value}`).join("\n") : "（未列出）"
const render = value => ["# 原模型审稿报告", "以下判断、问题与评分来自原模型结果；人工编辑文稿不会自动同步结构化评估。",
  "## 原模型通过判断", value.reportedPassed === true ? "原模型标记为通过，但同时列出了 critical 或 warning 问题；系统保守核对后按未通过处理。问题明细和评分完整保留。" : value.passed ? "通过" : "未通过", "## 总体判断", value.summary, "## 问题明细",
  ...(value.issues.length ? value.issues.map((issue, i) => `### ${i + 1} · ${issue.dimension} · ${issue.severity}\n\n定位线索（片段或段落描述）：${issue.location}\n\n具体问题：${issue.description}\n\n最小修改建议：${issue.suggestion}`) : ["原模型未列出问题。"]),
  "## 改编准备评估", `原模型评分：${value.adaptation_readiness.score}/100`, "85 分为原方法的准备建议，不代表自动改编授权。",
  "### 优点", list(value.adaptation_readiness.strengths), "### 风险", list(value.adaptation_readiness.risks)].join("\n\n")
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
export const readNovelChapterReviewResult = value => {
  let source = value, corrected = false
  if (value && Object.hasOwn(value, "reportedPassed")) {
    if (Object.getPrototypeOf(value) !== Object.prototype) invalid("review")
    const descriptors = Object.getOwnPropertyDescriptors(value), reported = descriptors.reportedPassed
    if (!reported?.enumerable || !Object.hasOwn(reported, "value") || reported.value !== true) invalid("review.reportedPassed")
    delete descriptors.reportedPassed
    source = Object.defineProperties({}, descriptors); corrected = true
  }
  const result = reader(source, "review")
  if (corrected) {
    if (result.passed || !result.issues.some(issue => issue.severity !== "suggestion")) invalid("review.reportedPassed")
    result.reportedPassed = true
  }
  if (result.passed && result.issues.some(issue => issue.severity !== "suggestion")) invalid("review.passed")
  text(500000)(render(result), "markdown")
  return freeze(result)
}
// Provider transport fields remain strict. A contradictory self-assessment can
// only be downgraded; complete issue evidence is never discarded or promoted.
export const normalizeNovelChapterReviewResult = value => {
  const result = reader(value, "review")
  if (result.passed && result.issues.some(issue => issue.severity !== "suggestion")) return readNovelChapterReviewResult({ ...result, passed: false, reportedPassed: true })
  return readNovelChapterReviewResult(result)
}
const countLabel = value => String(value).replace(/\B(?=(\d{3})+(?!\d))/gu, ",")
const bounded = (value, maximum) => Array.from(value).slice(0, maximum).join("")
export const enforceNovelChapterReviewLength = (value, { targetWordsPerChapter, sourceCharacters }) => {
  const review = readNovelChapterReviewResult(value)
  if (!Number.isSafeInteger(targetWordsPerChapter) || targetWordsPerChapter < 200 || targetWordsPerChapter > 20000 ||
    !Number.isSafeInteger(sourceCharacters) || sourceCharacters < 1 || sourceCharacters > 500000) invalid("review.length")
  const referenceMinimum = Math.ceil(targetWordsPerChapter * 0.5), referenceMaximum = Math.floor(targetWordsPerChapter * 2)
  if (sourceCharacters >= referenceMinimum && sourceCharacters <= referenceMaximum) return review
  const extremeMinimum = Math.ceil(targetWordsPerChapter * 0.25), extremeMaximum = Math.floor(targetWordsPerChapter * 3)
  const blocking = sourceCharacters < extremeMinimum || sourceCharacters > extremeMaximum
  const tooLong = sourceCharacters > referenceMaximum
  const description = blocking
    ? `正文共 ${countLabel(sourceCharacters)} 个 Unicode 字符，篇幅参考为 ${countLabel(targetWordsPerChapter)}，极端保护范围为 ${countLabel(extremeMinimum)}–${countLabel(extremeMaximum)}。`
    : `正文共 ${countLabel(sourceCharacters)} 个 Unicode 字符，篇幅参考为 ${countLabel(targetWordsPerChapter)}，建议参考区间为 ${countLabel(referenceMinimum)}–${countLabel(referenceMaximum)}；当前属于可接受的章节长短变化。`
  const issue = { dimension: "progression", severity: blocking ? "warning" : "suggestion", location: "全文篇幅（Unicode 字符计数）", description,
    suggestion: tooLong ? "在不删除关键事件和因果链的前提下，优先压缩重复解释、同义心理描写与无变化过渡。" : "只补充能推进动作、冲突、感官证据或前后承接的内容，避免无功能注水。" }
  const risk = blocking
    ? `全文篇幅${tooLong ? "超过" : "低于"}极端保护范围，可能存在失控冗长或正文残缺，不能直接视为审稿通过。`
    : `全文篇幅${tooLong ? "高于" : "低于"}建议参考区间，但仍属于可接受的剧情节奏变化。`
  return readNovelChapterReviewResult({ passed: blocking ? false : review.passed,
    ...(review.reportedPassed === true ? { reportedPassed: true } : {}),
    summary: bounded(`${blocking ? "全文篇幅触发极端异常保护" : "全文篇幅偏离参考值但不影响审稿通过"}；${review.summary}`, 4000), issues: [issue, ...review.issues.slice(0, 99)],
    adaptation_readiness: { ...review.adaptation_readiness, score: blocking ? Math.min(review.adaptation_readiness.score, 84) : review.adaptation_readiness.score,
      risks: [risk, ...review.adaptation_readiness.risks.slice(0, 99)] } })
}
export const renderNovelChapterReviewMarkdown = value => render(readNovelChapterReviewResult(value))
