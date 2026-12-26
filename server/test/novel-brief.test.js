import test from "node:test"
import assert from "node:assert/strict"
import { readNovelBrief, defaultNovelCreativeOptions } from "../src/modules/narrative/novel-brief.js"

const brief = changes => ({ schemaVersion: 1, startMode: "idea", premise: "青禾在旧城守着一家只有雨夜才开门的茶室。",
  genre: "general", genreTags: ["悬疑", "人物关系"], lockedCanon: "青禾没有超能力。", userOutline: "",
  targetChapters: 12, targetWordsPerChapter: 2500, writingStyle: "以动作和对白推进。", specialRequirements: "保留铜铃这一视觉锚点。",
  creativeOptions: defaultNovelCreativeOptions(), ...changes })

test("novel brief preserves four entry modes and user-owned material within source product limits", () => {
  for (const startMode of ["idea", "setup", "outline", "continuation"]) {
    const input = brief({ startMode, userOutline: "原始总纲🌱".repeat(10000), lockedCanon: "不可擅改的设定。".repeat(100) })
    const result = readNovelBrief(input)
    assert.deepEqual(result, input)
    input.creativeOptions.openingHook = "后来修改的选项"
    input.genreTags.push("后来修改")
    assert.notEqual(result.creativeOptions.openingHook, input.creativeOptions.openingHook)
    assert.deepEqual(result.genreTags, ["悬疑", "人物关系"])
  }
})

test("novel brief retains the source's large outline and rejects invalid material instead of truncating", () => {
  assert.equal(readNovelBrief(brief({ userOutline: "纲".repeat(100000) })).userOutline.length, 100000)
  for (const change of [{ premise: "短" }, { premise: "创".repeat(20001) }, { lockedCanon: "设".repeat(5001) },
    { userOutline: "纲".repeat(100001) }, { startMode: "unknown" }, { targetChapters: "12" }, { targetChapters: 201 },
    { targetWordsPerChapter: 199 }, { targetWordsPerChapter: 20001 }, { genreTags: ["重复", "重复"] },
    { writingStyle: "损坏\uD800" }, { creativeOptions: { ...defaultNovelCreativeOptions(), provider: "hidden-route" } }, { injected: true }]) {
    assert.throws(() => readNovelBrief(brief(change)), { code: "NOVEL_VALIDATION_ERROR" })
  }
})
