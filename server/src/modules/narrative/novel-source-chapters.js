const invalid = () => Object.assign(new Error("续写原文或章节编号不正确，请核对后保存。"), { code: "NOVEL_VALIDATION_ERROR" })
const characters = source => {
  if (typeof source !== "string") throw invalid()
  const values = Array.from(source)
  if (Array.from(source.trim()).length < 20 || values.length > 500000 || values.some(char => {
    const point = char.codePointAt(0)
    return point < 32 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xD800 && point <= 0xDFFF
  })) throw invalid()
  return values
}
const number = value => {
  if (/^[0-9]+$/u.test(value)) return Number(value)
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (!/[十百]/u.test(value)) return Number(Array.from(value, char => digits[char]).join(""))
  let total = 0, current = 0
  for (const char of value) {
    if (Object.hasOwn(digits, char)) current = digits[char]
    else { total += (current || 1) * (char === "百" ? 100 : 10); current = 0 }
  }
  return total + current
}
const readText = (values, chapter) => {
  if (!chapter || !Number.isInteger(chapter.chapterIndex) || chapter.chapterIndex < 1 || chapter.chapterIndex > 200 ||
    !Array.isArray(chapter.contentRanges) || !chapter.contentRanges.length || chapter.contentRanges.length > 2) throw invalid()
  let previousEnd = 0
  return chapter.contentRanges.map(range => {
    if (!range || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < previousEnd ||
      range.end <= range.start || range.end > values.length) throw invalid()
    previousEnd = range.end
    return values.slice(range.start, range.end).join("")
  }).join("\n")
}
export const readNovelSourceChapterText = (source, chapter) => readText(characters(source), chapter)
export const readNovelSourceChapters = (source, chapters) => {
  const values = characters(source)
  if (!Array.isArray(chapters) || !chapters.length || chapters.length > 200) throw invalid()
  return chapters.map(chapter => ({ chapterIndex: chapter.chapterIndex, title: chapter.title, content: readText(values, chapter) }))
}
export const splitNovelSourceChapters = source => {
  const values = characters(source), headings = []
  let start = 0
  for (const line of source.split("\n")) {
    const length = Array.from(line).length, end = Math.min(start + length + 1, values.length)
    // Long prose lines are never scanned by the chapter-heading expression.
    const match = length <= 1000 ? line.trim().match(/^第?\s*([一二三四五六七八九十百零〇两0-9]+)\s*[章节回]\s*[：:、.\-—]?\s*(.*)$/u) : null
    if (match) {
      const chapterIndex = number(match[1])
      if (!Number.isSafeInteger(chapterIndex) || chapterIndex < 1 || chapterIndex > 200 ||
        headings.length && chapterIndex <= headings.at(-1).chapterIndex) throw invalid()
      headings.push({ chapterIndex, title: Array.from(match[2].trim()).slice(0, 100).join("") || `第 ${chapterIndex} 章`, start, end })
    }
    start = end
  }
  if (!headings.length) return { characterCount: values.length, chapters: [{ chapterIndex: 1, title: "第 1 章", headingRange: null,
    contentRanges: [{ start: 0, end: values.length }] }] }
  const chapters = headings.map((heading, index) => {
    const ranges = []
    if (index === 0 && heading.start > 0 && values.slice(0, heading.start).join("").trim()) ranges.push({ start: 0, end: heading.start })
    const bodyEnd = headings[index + 1]?.start ?? values.length
    if (bodyEnd > heading.end) ranges.push({ start: heading.end, end: bodyEnd })
    const chapter = { chapterIndex: heading.chapterIndex, title: heading.title, headingRange: { start: heading.start, end: heading.end }, contentRanges: ranges }
    if (!readText(values, chapter).trim()) throw invalid()
    return chapter
  })
  return { characterCount: values.length, chapters }
}
