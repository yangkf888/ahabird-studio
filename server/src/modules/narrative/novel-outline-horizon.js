const invalid = () => { throw Object.assign(new TypeError("小说章节规划范围不正确。"), { code: "NOVEL_VALIDATION_ERROR" }) }
const target = value => { if (!Number.isSafeInteger(value) || value < 1 || value > 200) invalid(); return value }
const plain = value => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
const readState = input => {
  if (!plain(input)) invalid()
  const targetChapters = target(input.targetChapters), requestedChapter = target(input.requestedChapter)
  if (requestedChapter > targetChapters || !Array.isArray(input.chapters) || input.chapters.length !== targetChapters) invalid()
  const seen = new Set(), chapters = []
  for (let index = 0; index < input.chapters.length; index++) {
    if (!Object.hasOwn(input.chapters, index)) invalid()
    const chapter = input.chapters[index]
    if (!plain(chapter) || !Number.isSafeInteger(chapter.chapterIndex) || chapter.chapterIndex < 1 || chapter.chapterIndex > targetChapters ||
      seen.has(chapter.chapterIndex) || !["detailed", "deferred", "custom"].includes(chapter.planningStatus) || typeof chapter.hasContent !== "boolean") invalid()
    seen.add(chapter.chapterIndex)
    chapters.push({ chapterIndex: chapter.chapterIndex, planningStatus: chapter.planningStatus, hasContent: chapter.hasContent })
  }
  chapters.sort((left, right) => left.chapterIndex - right.chapterIndex)
  return { targetChapters, requestedChapter, chapters }
}
const protectedChapter = chapter => chapter.hasContent || chapter.planningStatus === "custom"
const eligible = chapter => chapter.planningStatus === "deferred" && !protectedChapter(chapter)
const batch = (chapters, startChapter, allowed) => {
  let endChapter = startChapter
  while (endChapter < Math.min(chapters.length, startChapter + 2) && allowed(chapters[endChapter])) endChapter++
  const previousChapterIndices = chapters.filter(chapter => chapter.chapterIndex < startChapter && (chapter.planningStatus !== "deferred" || chapter.hasContent))
    .slice(-2).map(chapter => chapter.chapterIndex)
  return { startChapter, endChapter, previousChapterIndices }
}
export const initialNovelOutlineRanges = targetChapters => {
  const end = Math.min(target(targetChapters), 12), ranges = []
  for (let start = 1; start <= end; start += 3) ranges.push([start, Math.min(end, start + 2)])
  return ranges
}
export const nextNovelOutlineBatch = input => {
  const { requestedChapter, chapters } = readState(input)
  if (!eligible(chapters[requestedChapter - 1])) return null
  const first = chapters.find(eligible)
  return batch(chapters, first.chapterIndex, eligible)
}
export const replanNovelOutlineBatch = input => {
  const { requestedChapter, chapters } = readState(input)
  if (protectedChapter(chapters[requestedChapter - 1])) {
    throw Object.assign(new Error("已有正文或人工章节卡不能被自动重规划覆盖。"), { code: "NOVEL_CONFLICT" })
  }
  return batch(chapters, requestedChapter, chapter => !protectedChapter(chapter))
}
