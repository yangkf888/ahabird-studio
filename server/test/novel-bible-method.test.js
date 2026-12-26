import assert from "node:assert/strict"
import test from "node:test"
import { createHash } from "node:crypto"
import { compileNovelBibleContext, novelBibleInstruction, novelBibleInstructionV2 } from "../src/modules/narrative/novel-bible-method.js"
import { defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"

const brief = () => ({ schemaVersion: 1, startMode: "idea", premise: "雨夜修钟师发现铜铃会回应人的动作。", genre: "general", genreTags: ["悬疑"], lockedCanon: "", userOutline: "",
  targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "克制细腻", specialRequirements: "人物关系必须可信", creativeOptions: defaultNovelCreativeOptions() })

test("shared material extraction preserves pre-refactor Bible context bytes and frozen coverage", () => {
  // Captured from the original compiler before extracting compileNovelContextParts.
  const hashes = ["e57ee7a83fec9435a039cfe45d4435c3836a5b67d4e26e7451c4983f259dfba1", "d8f89d98ef2d18e445863df25870dfba235ff0022748de661e230f98237ae1c4"]
  for (const [index, long] of [false, true].entries()) {
    const result = compileNovelBibleContext({ projectTitle: "字节兼容", brief: { ...brief(), ...(long ? { userOutline: "🌱旧大纲".repeat(10000), lockedCanon: "原样锁定事实" } : {}) },
      previousBibleMarkdown: "\n# 已确认设定\n原文保留。\n", sourceChapters: long ? [{ chapterIndex: 1, title: "第一章", content: "旧正文🌱".repeat(5000) }] : [] })
    assert.equal(createHash("sha256").update(JSON.stringify(result)).digest("hex"), hashes[index])
  }
})

test("four starting modes require their generation material in Unicode codepoints", () => {
  const compile = (changes, sourceChapters = []) => compileNovelBibleContext({ projectTitle: "生成门槛", brief: { ...brief(), ...changes }, sourceChapters })
  assert.ok(compile({ startMode: "idea" }).userText)
  assert.throws(() => compile({ premise: "🌱".repeat(9) }), { code: "NOVEL_VALIDATION_ERROR" })
  assert.ok(compile({ premise: "🌱".repeat(10) }).userText)
  for (const [startMode, field, minimum] of [["setup", "lockedCanon", 5], ["outline", "userOutline", 20]]) {
    assert.throws(() => compile({ startMode, [field]: `  ${"🌱".repeat(minimum - 1)}  ` }), { code: "NOVEL_VALIDATION_ERROR" })
    assert.ok(compile({ startMode, [field]: ` ${"🌱".repeat(minimum)} ` }).userText)
  }
  assert.throws(() => compile({ startMode: "continuation" }), { code: "NOVEL_VALIDATION_ERROR" })
  assert.throws(() => compileNovelBibleContext({ projectTitle: "不能拿设定代替正文", brief: { ...brief(), startMode: "continuation" }, previousBibleMarkdown: "已确认设定全文" }), { code: "NOVEL_VALIDATION_ERROR" })
  assert.ok(compile({ startMode: "continuation" }, [{ chapterIndex: 1, title: "开篇", content: "🌱" }]).userText)
})

test("Bible method retains full explicit canon, premise and prior confirmed Bible without modifying input", () => {
  const input = { projectTitle: "雨夜铜铃", brief: brief(), previousBibleMarkdown: `\n# 已确认设定\n${"已确认事实🌱".repeat(5000)}\n` }
  input.brief.premise = "原始创意".repeat(4500)
  input.brief.lockedCanon = `${"前".repeat(2490)}中段不可遗漏的身份${"后".repeat(2490)}`
  input.brief.userOutline = "待规划大纲🌱".repeat(15000)
  const before = structuredClone(input), result = compileNovelBibleContext(input)
  assert.ok(result.userText.includes(input.brief.premise))
  assert.ok(result.userText.includes(input.brief.lockedCanon))
  assert.ok(result.userText.includes(input.previousBibleMarkdown))
  assert.equal(result.coverage.lockedCanon.complete, true)
  assert.equal(result.coverage.previousBible.complete, true)
  assert.equal(result.coverage.userOutline.complete, false)
  assert.ok(result.coverage.intakeCharacters <= 8000)
  assert.ok(result.compressionLog.length > 0)
  assert.deepEqual(input, before)
  assert.match(novelBibleInstruction, /上一版已确认/u)
  assert.match(novelBibleInstruction, /明确修订/u)
  assert.match(result.userText, /未展示全文/u)
})

test("twelve-thousand-codepoint chapter sampling preserves the first and latest chapter and discloses exact excerpts", () => {
  const sourceChapters = Array.from({ length: 200 }, (_, index) => ({ chapterIndex: index + 1, title: `第${index + 1}章${"名".repeat(80)}`,
    content: `首段标记${index + 1}🌱${"雨🌱".repeat(600)}末段标记${index + 1}終` })).reverse()
  const before = structuredClone(sourceChapters)
  const result = compileNovelBibleContext({ projectTitle: "采样测试", brief: { ...brief(), startMode: "continuation" }, sourceChapters })
  const coverage = result.coverage.sourceChapters
  assert.equal(coverage.totalChapters, 200)
  assert.equal(coverage.selectedChapterIndices[0], 1)
  assert.equal(coverage.selectedChapterIndices.at(-1), 200)
  assert.ok(coverage.selectedChapterIndices.length < 200)
  assert.ok(coverage.contextCharacters <= 12000)
  assert.ok(coverage.omittedChapterIndices.length > 0)
  assert.ok(result.userText.includes("首段标记1🌱"))
  assert.ok(result.userText.includes("末段标记200終"))
  assert.ok(result.compressionLog.some(log => /抽样/u.test(log)))
  assert.match(result.userText, /未展示全文/u)
  assert.doesNotMatch(result.userText, /[\uD800-\uDFFF]/u)
  for (const chapter of coverage.chapters) {
    if (!chapter.selected) { assert.equal(chapter.includedCharacters, 0); assert.deepEqual(chapter.ranges, []); continue }
    assert.equal(chapter.ranges[0].start, 0)
    assert.equal(chapter.ranges.at(-1).end, chapter.sourceCharacters)
    assert.equal(chapter.includedCharacters, chapter.ranges.reduce((sum, range) => sum + range.end - range.start, 0))
  }
  assert.deepEqual(sourceChapters, before)
})

test("source validation accepts a complete 500000-codepoint chapter but rejects duplicate, missing and invalid chapter identities", () => {
  const context = { projectTitle: "来源校验", brief: brief() }
  const source = { chapterIndex: 1, title: "开篇", content: "🌱".repeat(500000) }
  const result = compileNovelBibleContext({ ...context, sourceChapters: [source] })
  assert.equal(result.coverage.sourceChapters.chapters[0].sourceCharacters, 500000)
  assert.equal(result.coverage.sourceChapters.chapters[0].complete, false)
  assert.ok(result.coverage.sourceChapters.contextCharacters <= 12000)
  for (const sourceChapters of [[source, source], [{ ...source, chapterIndex: 0 }], [{ ...source, chapterIndex: 201 }], [{ ...source, chapterIndex: 1.5 }],
    [{ ...source, title: "名".repeat(101) }], [{ ...source, content: `${source.content}x` }], [{ ...source, content: "\ud800" }],
    [{ ...source, content: "   " }], new Array(1), Array.from({ length: 201 }, (_, index) => ({ chapterIndex: index + 1, title: "章", content: "文" }))]) {
    assert.throws(() => compileNovelBibleContext({ ...context, sourceChapters }), { code: "NOVEL_VALIDATION_ERROR" })
  }
  assert.throws(() => compileNovelBibleContext({ ...context, previousBibleMarkdown: "\udc00" }), { code: "NOVEL_VALIDATION_ERROR" })
})

test("small inputs expose full coverage and the business instruction retains every NF Bible schema branch", () => {
  const source = { chapterIndex: 7, title: "已有章", content: "已经发生的原创事实。" }
  const result = compileNovelBibleContext({ projectTitle: "完整材料", brief: brief(), sourceChapters: [source] })
  assert.deepEqual(result.compressionLog, [])
  assert.equal(result.coverage.sourceChapters.chapters[0].complete, true)
  assert.deepEqual(result.coverage.sourceChapters.omittedChapterIndices, [])
  assert.ok(result.userText.includes(source.content))
  for (const field of ["logline", "theme", "originality_design", "distinctive_core", "trope_rebuilds", "identity_anchors", "similarity_red_flags",
    "style_convention", "point_of_view", "tone", "pacing", "dialogue", "visual_language", "avoid", "world", "era_and_scope", "core_rules", "social_pressure", "visual_motifs",
    "characters", "appearance_anchor", "public_profile", "hidden_profile", "core_belief", "want", "need", "flaw", "voice", "relationships", "target", "relation", "tension",
    "locations", "type", "visual_anchor", "story_function", "related_characters", "locked_facts"]) assert.ok(novelBibleInstruction.includes(`"${field}"`), field)
  assert.match(novelBibleInstruction, /人物控制在 3-6 名，核心地点控制在 3-8 个/u)
  assert.match(novelBibleInstruction, /确定性渲染/u)
  assert.match(novelBibleInstruction, /只有一个|一个合法 JSON object/u)
})

test("Bible v2 closes every character-name reference before returning JSON", () => {
  assert.notEqual(novelBibleInstructionV2, novelBibleInstruction)
  assert.match(novelBibleInstructionV2, /relationships.*target.*逐字/u)
  assert.match(novelBibleInstructionV2, /related_characters.*逐字/u)
  assert.match(novelBibleInstructionV2, /简称|身份称谓/u)
  assert.match(novelBibleInstructionV2, /组织名|地点名|抽象概念/u)
  assert.match(novelBibleInstructionV2, /删除整条关系/u)
})
