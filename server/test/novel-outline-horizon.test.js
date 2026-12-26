import test from "node:test"
import assert from "node:assert/strict"
import { initialNovelOutlineRanges, nextNovelOutlineBatch, replanNovelOutlineBatch } from "../src/modules/narrative/novel-outline-horizon.js"
const chapters = target => Array.from({ length: target }, (_, index) => ({ chapterIndex: index + 1, planningStatus: index < 12 ? "detailed" : "deferred", hasContent: false }))
test("initial detail budget is twelve chapters in batches of at most three with an exact final tail", () => {
  for (let target = 1; target <= 200; target++) {
    const ranges = initialNovelOutlineRanges(target)
    assert.deepEqual(ranges.flatMap(([start, end]) => Array.from({ length: end - start + 1 }, (_, index) => start + index)), Array.from({ length: Math.min(target, 12) }, (_, index) => index + 1))
    assert.ok(ranges.every(([start, end]) => end - start <= 2))
  }
  assert.deepEqual(initialNovelOutlineRanges(200), [[1, 3], [4, 6], [7, 9], [10, 12]])
  assert.deepEqual(initialNovelOutlineRanges(5), [[1, 3], [4, 5]])
})
test("distant requests expand the first eligible deferred gap instead of skipping continuity", () => {
  const input = { targetChapters: 20, requestedChapter: 20, chapters: chapters(20).reverse() }, before = structuredClone(input)
  assert.deepEqual(nextNovelOutlineBatch(input), { startChapter: 13, endChapter: 15, previousChapterIndices: [11, 12] })
  assert.deepEqual(input, before)
  assert.equal(nextNovelOutlineBatch({ ...input, requestedChapter: 10 }), null)
  const tail = chapters(20).map(chapter => ({ ...chapter, planningStatus: chapter.chapterIndex < 20 ? "detailed" : "deferred" }))
  assert.deepEqual(nextNovelOutlineBatch({ ...input, chapters: tail }), { startChapter: 20, endChapter: 20, previousChapterIndices: [18, 19] })
})
test("rolling generation does not cross manual cards or existing prose, including imported deferred prose", () => {
  for (const protection of [{ planningStatus: "custom" }, { hasContent: true }]) {
    const state = chapters(20); Object.assign(state[13], protection)
    assert.deepEqual(nextNovelOutlineBatch({ targetChapters: 20, requestedChapter: 20, chapters: state }), { startChapter: 13, endChapter: 13, previousChapterIndices: [11, 12] })
    assert.equal(nextNovelOutlineBatch({ targetChapters: 20, requestedChapter: 14, chapters: state }), null)
  }
  const imported = chapters(20); imported[12].hasContent = true
  assert.deepEqual(nextNovelOutlineBatch({ targetChapters: 20, requestedChapter: 20, chapters: imported }), { startChapter: 14, endChapter: 16, previousChapterIndices: [12, 13] })
})
test("explicit local replan stops before the first protected chapter and rejects a protected starting chapter", () => {
  const state = chapters(20); state[5].planningStatus = "custom"; state[8].hasContent = true
  assert.deepEqual(replanNovelOutlineBatch({ targetChapters: 20, requestedChapter: 4, chapters: state }), { startChapter: 4, endChapter: 5, previousChapterIndices: [2, 3] })
  assert.deepEqual(replanNovelOutlineBatch({ targetChapters: 20, requestedChapter: 7, chapters: state }), { startChapter: 7, endChapter: 8, previousChapterIndices: [5, 6] })
  for (const requestedChapter of [6, 9]) assert.throws(() => replanNovelOutlineBatch({ targetChapters: 20, requestedChapter, chapters: state }), { code: "NOVEL_CONFLICT" })
})
test("planning rejects missing or duplicate identities, coerced values and invalid scope without repairing metadata", () => {
  for (const target of [0, 201, 1.5, "12", NaN]) assert.throws(() => initialNovelOutlineRanges(target), { code: "NOVEL_VALIDATION_ERROR" })
  const input = { targetChapters: 20, requestedChapter: 13, chapters: chapters(20) }
  for (const state of [chapters(19), [...chapters(19), chapters(20)[0]], new Array(20), chapters(20).map((item, index) => index ? item : { ...item, hasContent: 1 }),
    chapters(20).map((item, index) => index ? item : { ...item, planningStatus: "success" })]) {
    for (const plan of [nextNovelOutlineBatch, replanNovelOutlineBatch]) assert.throws(() => plan({ ...input, chapters: state }), { code: "NOVEL_VALIDATION_ERROR" })
  }
  for (const requestedChapter of [0, 21, "13", 1.5]) assert.throws(() => nextNovelOutlineBatch({ ...input, requestedChapter }), { code: "NOVEL_VALIDATION_ERROR" })
})
