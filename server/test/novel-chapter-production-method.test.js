import test from "node:test"
import assert from "node:assert/strict"
import { compileNovelChapterProductionContext, novelChapterProductionInstruction,
  novelChapterProductionInstructionV4 } from "../src/modules/narrative/novel-chapter-production-method.js"
import { defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"
const input = () => ({ projectTitle: "夜航之声", chapterIndex: 1, brief: { schemaVersion: 1, startMode: "idea", premise: "青禾在修钟时听见失踪船只留下的声音。", genre: "奇幻", genreTags: [], lockedCanon: "青禾没有超能力。", userOutline: "", targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "克制", specialRequirements: "", creativeOptions: defaultNovelCreativeOptions() },
  confirmedBibleMarkdown: "# 已确认设定\n铜铃只能重放过去的声音。", confirmedOutlineMarkdown: "# 已确认总纲\n核查日志后再公开证据。",
  chapterCard: { artifactId: "10000000-0000-4000-8000-000000000001", revisionId: "10000000-0000-4000-8000-000000000002", title: "原始日志", markdown: "【故事圣经】这是人工改版的原文标记。" } })
test("production context preserves full confirmed versions and explicit first-chapter absence of prior memory", () => {
  const source = input(); source.confirmedBibleMarkdown += "🌱".repeat(40000); source.chapterCard.markdown += "人工事实".repeat(10000)
  source.brief.userOutline = "待规划大纲🌱".repeat(15000)
  source.sourceChapters = [{ chapterIndex: 20, title: "未来来源", content: "未来情节不等于已发生前章。" }]
  const before = structuredClone(source), context = compileNovelChapterProductionContext(source)
  for (const text of [source.confirmedBibleMarkdown, source.confirmedOutlineMarkdown, source.chapterCard.markdown, source.brief.lockedCanon]) assert.ok(context.userText.includes(text))
  assert.equal(context.coverage.chapterCard.complete, true); assert.equal(context.coverage.chapterCard.revisionId, source.chapterCard.revisionId)
  assert.deepEqual(context.coverage.priorSourceChapters, []); assert.deepEqual(context.coverage.priorMemory, { provided: false })
  assert.equal(context.coverage.userOutline.complete, false); assert.match(context.userText, /第一章.*前章/u)
  assert.match(novelChapterProductionInstruction, /场景、动作、对话作用、事件因果/u)
  assert.match(novelChapterProductionInstructionV4, /已确认前章事实.*优先/u)
  assert.match(novelChapterProductionInstruction, /两处实质性重构/u); assert.deepEqual(source, before)
})
test("production context rejects unsupported later chapters, forged card identities and full-text overflow", () => {
  for (const changes of [{ chapterIndex: 2 }, { confirmedBibleMarkdown: " " }, { confirmedOutlineMarkdown: "\ud800" },
    { chapterCard: { ...input().chapterCard, artifactId: "bad" } }, { chapterCard: { ...input().chapterCard, extra: "old JSON" } },
    { chapterCard: { ...input().chapterCard, markdown: "🌱".repeat(200001) } },
    { confirmedBibleMarkdown: "🌱".repeat(180000), confirmedOutlineMarkdown: "🌱".repeat(180000) }]) {
    assert.throws(() => compileNovelChapterProductionContext({ ...input(), ...changes }), { code: "NOVEL_VALIDATION_ERROR" })
  }
})

test("production context carries bounded current-turn revision guidance into the frozen model input", () => {
  const source = { ...input(), authorGuidance: "清晨先导清场、下午正式拆解；排水泵只排水，电喇叭由随身应急电池供电。" }
  const context = compileNovelChapterProductionContext(source)
  assert.match(context.userText, /本轮用户对制作卡的修订要求/u)
  assert.match(context.userText, /排水泵只排水，电喇叭由随身应急电池供电/u)
  assert.throws(() => compileNovelChapterProductionContext({ ...input(), authorGuidance: "修".repeat(4001) }), { code: "NOVEL_VALIDATION_ERROR" })
})
