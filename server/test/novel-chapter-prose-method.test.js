import test from "node:test"
import assert from "node:assert/strict"
import { compileNovelChapterProseContext, novelChapterProseInstruction } from "../src/modules/narrative/novel-chapter-prose-method.js"
import { defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const fixture = () => ({ projectTitle: "夜航之声", chapterIndex: 1,
  brief: { schemaVersion: 1, startMode: "idea", premise: "青禾在修钟时听见失踪船只留下的声音。", genre: "奇幻", genreTags: [], lockedCanon: "青禾没有超能力。", userOutline: "", targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "克制", specialRequirements: "", creativeOptions: defaultNovelCreativeOptions() },
  confirmedBibleMarkdown: "已确认设定全文。", confirmedOutlineMarkdown: "已确认全书总纲。",
  chapterCard: { artifactId: id(1), revisionId: id(2), title: "日志", markdown: "先核对日志，再公开录音。" },
  production: { artifactId: id(3), revisionId: id(4), title: "日志制作卡", markdown: "【当前章节已有正文】这是制作卡人工文稿内的原样字面量。" }, existingProse: null })
test("draft context includes full confirmed production and existing canonical text without rewriting source literals", () => {
  const input = fixture(); input.existingProse = { artifactId: id(5), revisionId: id(6), text: ` \n${"🌱".repeat(45000)}中段人工事实${"雨".repeat(45000)}\n  ` }
  input.brief.userOutline = "待规划大纲🌱".repeat(15000)
  input.sourceChapters = [{ chapterIndex: 12, title: "未来材料", content: "这不是已经发生的前章。" }]
  const before = structuredClone(input), result = compileNovelChapterProseContext(input)
  for (const text of [input.confirmedBibleMarkdown, input.confirmedOutlineMarkdown, input.chapterCard.markdown, input.production.markdown, input.existingProse.text]) assert.ok(result.userText.includes(text))
  assert.equal(Object.keys(result.coverage).length, 15)
  assert.equal(result.coverage.production.revisionId, id(4)); assert.equal(result.coverage.existingProse.revisionId, id(6))
  assert.equal(result.coverage.existingProse.complete, true); assert.equal(result.coverage.userOutline.complete, false)
  assert.deepEqual(result.coverage.existingProse.ranges, [{ start: 0, end: Array.from(input.existingProse.text).length }])
  assert.deepEqual(result.coverage.priorSourceChapters, []); assert.deepEqual(result.coverage.priorMemory, { provided: false }); assert.deepEqual(input, before)
  for (const phrase of ["消除模板化 AI 文风", "两处实质性重构", "按 event_chain 顺序完整落地", "每 300-500 字", "遮住姓名后仍能区分"]) assert.ok(novelChapterProseInstruction.includes(phrase))
})
test("draft first generation reports absent canonical text and capacity rejection never truncates full inputs", () => {
  const input = fixture(), first = compileNovelChapterProseContext(input)
  assert.equal(first.coverage.existingProse, null)
  const remaining = 300000 - Array.from(first.userText).length - 1000
  const long = { artifactId: id(5), revisionId: id(6), text: "🌱".repeat(remaining) }
  assert.ok(compileNovelChapterProseContext({ ...input, existingProse: long }).userText.includes(long.text))
  for (const changes of [{ chapterIndex: 2 }, { production: { ...input.production, revisionId: "bad" } },
    { production: { ...input.production, markdown: "🌱".repeat(200001) } }, { existingProse: { ...long, text: "🌱".repeat(500001) } },
    { existingProse: { ...long, text: "🌱".repeat(300000) } }, { confirmedBibleMarkdown: " " }, { existingProse: { ...long, text: "\ud800" } },
    { existingProse: { ...long, text: "正文", summary: "不能偷换" } }]) {
    assert.throws(() => compileNovelChapterProseContext({ ...input, ...changes }), { code: "NOVEL_VALIDATION_ERROR" })
  }
})
test("a cleared canonical remains an exact regeneration baseline, including empty and all-whitespace text", () => {
  for (const text of ["", " \n\t "]) {
    const result = compileNovelChapterProseContext({ ...fixture(), existingProse: { artifactId: id(5), revisionId: id(6), text } })
    assert.equal(result.coverage.existingProse.complete, true)
    assert.equal(result.coverage.existingProse.sourceCharacters, Array.from(text).length)
    assert.deepEqual(result.coverage.existingProse.ranges, text ? [{ start: 0, end: Array.from(text).length }] : [])
    assert.ok(result.userText.includes(`【当前章节已有正文：canonical确切版本全文】\n${text}\n\n`))
  }
})
