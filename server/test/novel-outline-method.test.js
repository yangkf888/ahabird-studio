import test from "node:test"
import assert from "node:assert/strict"
import { compileNovelMacroOutlineContext, novelMacroOutlineInstruction } from "../src/modules/narrative/novel-outline-method.js"
import { defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"
const input = () => ({ projectTitle: "夜航铜铃", brief: { schemaVersion: 1, startMode: "idea", premise: "青禾在铜铃中听见失踪船只的回声。", genre: "奇幻", genreTags: [], lockedCanon: "铜铃只会回放过去的声音。", userOutline: "", targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "克制", specialRequirements: "", creativeOptions: defaultNovelCreativeOptions() }, confirmedBibleMarkdown: "# 已确认\n青禾没有超能力。", previousOutlineMarkdown: "" })
test("macro preserves full confirmed documents and explicit source coverage without rewriting inputs", () => {
  const source = input(); source.confirmedBibleMarkdown += "🌱".repeat(150000); source.previousOutlineMarkdown = "上版总纲".repeat(10000)
  source.brief.userOutline = "旧大纲🌱".repeat(25000)
  const before = structuredClone(source), result = compileNovelMacroOutlineContext(source)
  assert.ok(result.userText.includes(source.confirmedBibleMarkdown)); assert.ok(result.userText.includes(source.previousOutlineMarkdown))
  assert.ok(result.userText.includes(source.brief.lockedCanon)); assert.equal(result.coverage.confirmedBible.complete, true)
  assert.equal(result.coverage.previousOutline.complete, true); assert.equal(result.coverage.userOutline.complete, false)
  assert.deepEqual(source, before); assert.match(novelMacroOutlineInstruction, /不要输出逐章章节卡/u)
  assert.match(novelMacroOutlineInstruction, /500-800/u); assert.match(novelMacroOutlineInstruction, /两处实质性重构/u)
})
test("macro requires a confirmed Bible and continuation target after the last real source chapter", () => {
  assert.throws(() => compileNovelMacroOutlineContext({ ...input(), confirmedBibleMarkdown: " " }), { code: "NOVEL_VALIDATION_ERROR" })
  const source = input(); source.brief.startMode = "continuation"
  assert.throws(() => compileNovelMacroOutlineContext(source), { code: "NOVEL_VALIDATION_ERROR" })
  source.sourceChapters = [{ chapterIndex: 12, title: "旧结局", content: "铜铃停了。" }]
  assert.throws(() => compileNovelMacroOutlineContext(source), { code: "NOVEL_VALIDATION_ERROR" })
  source.brief.targetChapters = 13
  assert.ok(compileNovelMacroOutlineContext(source).userText.includes("13 章"))
  assert.throws(() => compileNovelMacroOutlineContext({ ...input(), previousOutlineMarkdown: "\ud800" }), { code: "NOVEL_VALIDATION_ERROR" })
})

test("literal Bible headings inside user material are never rewritten as template headings", () => {
  const source = input(), heading = "【上一版已确认 Bible：全文，未经明确修订不得替换】"
  source.brief.premise = `青禾读到一行原文：${heading}，她把它抄在纸上。`
  source.brief.lockedCanon = `墙上的铭文必须保持原样：${heading}`
  const before = structuredClone(source), result = compileNovelMacroOutlineContext(source)
  assert.ok(result.userText.includes(source.brief.premise)); assert.ok(result.userText.includes(source.brief.lockedCanon))
  assert.ok(result.userText.includes(`【已确认故事圣经：完整正文，未经明确修订不得替换】\n${source.confirmedBibleMarkdown}`))
  assert.deepEqual(source, before)
})
