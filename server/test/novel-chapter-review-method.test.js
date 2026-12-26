import test from "node:test"
import assert from "node:assert/strict"
import { compileNovelChapterReviewContext, novelChapterReviewInstruction, novelChapterReviewInstructionV1_2 } from "../src/modules/narrative/novel-chapter-review-method.js"
import { defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const fixture = () => ({ projectTitle: "夜航之声", chapterIndex: 1, brief: { schemaVersion: 1, startMode: "idea", premise: "青禾在修钟时听见失踪船只留下的声音。", genre: "奇幻", genreTags: [], lockedCanon: "青禾没有超能力。", userOutline: "", targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "克制", specialRequirements: "", creativeOptions: defaultNovelCreativeOptions() },
  confirmedBibleMarkdown: "已确认设定全文。", confirmedOutlineMarkdown: "已确认全书总纲。", chapterCard: { artifactId: id(1), revisionId: id(2), title: "日志", markdown: "先核对日志，再公开录音。" },
  production: { artifactId: id(3), revisionId: id(4), title: "日志制作卡", markdown: "【正文】这是人工制作卡内的原样字面量。" },
  prose: { artifactId: id(5), revisionId: id(6), text: " \n青禾核对日志后公开录音。\n " } })
test("review includes exact full prose and production with explicit coverage, never a summary", () => {
  const input = fixture(); input.prose.text = ` \n${"雨".repeat(30000)}中段人工事实🌱${"钟".repeat(30000)}\n `
  const before = structuredClone(input), result = compileNovelChapterReviewContext(input)
  for (const text of [input.prose.text, input.production.markdown, input.chapterCard.markdown, input.confirmedBibleMarkdown, input.confirmedOutlineMarkdown]) assert.ok(result.userText.includes(text))
  assert.equal(Object.keys(result.coverage).length, 15); assert.equal("existingProse" in result.coverage, false)
  assert.equal(result.coverage.prose.revisionId, id(6)); assert.equal(result.coverage.prose.complete, true)
  assert.deepEqual(result.coverage.prose.ranges, [{ start: 0, end: Array.from(input.prose.text).length }])
  assert.deepEqual(result.coverage.priorMemory, { provided: false }); assert.deepEqual(result.coverage.priorSourceChapters, [])
  assert.doesNotMatch(result.userText, /提交前结构自检/u)
  assert.match(novelChapterReviewInstructionV1_2, /提交前结构自检/u)
  assert.match(novelChapterReviewInstructionV1_2, /issues\.dimension 只能从 character/u)
  assert.match(novelChapterReviewInstructionV1_2, /adaptation_readiness 必须始终是/u)
  assert.deepEqual(input, before)
  for (const text of ["只报告能定位、能修复的问题", "消除模板化 AI 文风", "逐场检查目标", "达到 85", "0-100"]) assert.ok(novelChapterReviewInstruction.includes(text))
})
test("review refuses empty prose, fabricated refs, later chapters and excess total capacity", () => {
  const f = fixture()
  for (const changes of [{ prose: null }, { prose: { ...f.prose, text: " \n" } }, { chapterIndex: 2 }, { prose: { ...f.prose, revisionId: "bad" } },
    { production: { ...f.production, markdown: "🌱".repeat(200001) } }, { prose: { ...f.prose, text: "🌱".repeat(300000) } },
    { prose: { ...f.prose, text: "\ud800" } }]) assert.throws(() => compileNovelChapterReviewContext({ ...f, ...changes }), { code: "NOVEL_VALIDATION_ERROR" })
})
