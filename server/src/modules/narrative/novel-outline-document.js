// Professional NF outline fields, with strict identities and one deterministic display.
const invalid = (path, code = "NOVEL_RESULT_INVALID") => { throw Object.assign(new TypeError("小说规划内容不符合文档契约。"), { code, path }) }
const integer = (value, maximum, path) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) invalid(path, "NOVEL_VALIDATION_ERROR")
  return value
}
const text = (maximum, singleLine = false) => (value, path) => {
  if (typeof value !== "string" || !value.trim()) invalid(path)
  let count = 0
  for (const char of value) {
    const point = char.codePointAt(0)
    if (++count > maximum || point >= 0xd800 && point <= 0xdfff || point === 127 || point < 32 && (singleLine || ![9, 10, 13].includes(point))) invalid(path)
  }
  return value
}
const array = (read, maximum, minimum = 0) => (value, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < minimum || value.length > maximum || Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  return Array.from({ length: value.length }, (_, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid(`${path}[${index}]`)
    return read(descriptor.value, `${path}[${index}]`)
  })
}
const object = schema => (value, path) => {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== Object.keys(schema).length) invalid(path)
  return Object.fromEntries(Object.entries(schema).map(([key, read]) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid(`${path}.${key}`)
    return [key, read(descriptor.value, `${path}.${key}`)]
  }))
}
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const macroReader = object({ main_arc: text(20000), core_conflict: text(10000), ending: text(10000),
  phases: array(object({ title: text(200, true), chapter_range: text(40, true), goal: text(10000), turning_point: text(10000) }), 200, 1) })
const cardReader = object({ chapter_index: (value, path) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > 200) invalid(path)
  return value
}, title: text(200, true), goal: text(10000), conflict: text(10000), events: array(text(5000), 50, 3),
characters: array(text(200, true), 50), locations: array(text(200, true), 50), state_change: text(10000), hook: text(10000) })
const batchReader = object({ chapter_cards: array(cardReader, 3, 1) })
const phaseRange = (value, path) => {
  const match = /^(?:第\s*)?([1-9]\d{0,2})(?:\s*章)?\s*(?:-|—|–|~|～|至|到)\s*(?:第\s*)?([1-9]\d{0,2})(?:\s*章)?$/u.exec(value)
  if (match) return [Number(match[1]), Number(match[2]), value]
  const single = /^(?:第\s*)?([1-9]\d{0,2})(?:\s*章)?$/u.exec(value)
  if (!single) invalid(path)
  const chapter = Number(single[1])
  return [chapter, chapter, `${chapter}-${chapter}`]
}
const macroMarkdown = outline => ["# 故事总纲", "## 完整主线", outline.main_arc, "## 核心冲突", outline.core_conflict,
  "## 结局与人物归宿", outline.ending, "## 剧情阶段", ...outline.phases.map(phase =>
    `### ${phase.title} · ${phase.chapter_range}\n\n阶段任务：${phase.goal}\n\n阶段转折：${phase.turning_point}`)].join("\n\n")
const list = values => values.length ? values.map(value => `- ${value}`).join("\n") : "（未列出）"
const batchMarkdown = outline => ["# 章节细纲", ...outline.chapter_cards.map(card =>
  `## 第 ${card.chapter_index} 章 · ${card.title}\n\n本章目标：${card.goal}\n\n核心冲突：${card.conflict}\n\n### 关键事件\n${list(card.events)}\n\n### 出场人物\n${list(card.characters)}\n\n### 场景地点\n${list(card.locations)}\n\n章末变化：${card.state_change}\n\n结尾钩子：${card.hook}`)].join("\n\n")
const withinBudget = markdown => text(200000)(markdown, "markdown")

export const normalizeNovelChapterTitle = (value, chapterIndex) => {
  integer(chapterIndex, 200, "chapterIndex")
  const original = text(200, true)(value, "title").trim()
  const prefix = new RegExp(`^(?:第\\s*${chapterIndex}\\s*章\\s*(?:[·•:：—–-]\\s*)?)+`, "u")
  return text(200, true)(original.replace(prefix, "").trim(), "title")
}

export const readNovelMacroOutline = (value, targetChapters) => {
  integer(targetChapters, 200, "targetChapters")
  const outline = macroReader(value, "outline")
  let expected = 1
  outline.phases.forEach((phase, index) => {
    const [start, end, normalized] = phaseRange(phase.chapter_range, `outline.phases[${index}].chapter_range`)
    if (start !== expected || end < start || end > targetChapters) invalid(`outline.phases[${index}].chapter_range`)
    phase.chapter_range = normalized
    expected = end + 1
  })
  if (expected !== targetChapters + 1) invalid("outline.phases")
  withinBudget(macroMarkdown(outline))
  return freeze(outline)
}
export const readNovelOutlineBatch = (value, { targetChapters, startChapter, endChapter }) => {
  integer(targetChapters, 200, "targetChapters"); integer(startChapter, targetChapters, "startChapter"); integer(endChapter, targetChapters, "endChapter")
  if (endChapter < startChapter || endChapter - startChapter >= 3) invalid("range", "NOVEL_VALIDATION_ERROR")
  const outline = batchReader(value, "outline")
  if (outline.chapter_cards.length !== endChapter - startChapter + 1 || outline.chapter_cards.some((card, index) => card.chapter_index !== startChapter + index)) invalid("outline.chapter_cards")
  outline.chapter_cards = outline.chapter_cards.map(card => ({ ...card, title: normalizeNovelChapterTitle(card.title, card.chapter_index) }))
  withinBudget(batchMarkdown(outline))
  return freeze(outline)
}
export const renderNovelMacroOutline = (value, targetChapters) => macroMarkdown(readNovelMacroOutline(value, targetChapters))
export const renderNovelOutlineBatch = (value, range) => batchMarkdown(readNovelOutlineBatch(value, range))
