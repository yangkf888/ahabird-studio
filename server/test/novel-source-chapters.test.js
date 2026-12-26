import test from "node:test"
import assert from "node:assert/strict"
import { splitNovelSourceChapters, readNovelSourceChapterText } from "../src/modules/narrative/novel-source-chapters.js"

test("novel continuation keeps raw source and exact Unicode ranges for all imported chapters", () => {
  const source = "  序言：铜铃还没有响。🌱\r\n第一章 铜铃\r\n青禾擦完桌子，听见檐下的雨声。🌱\r\n\r\n第十二章 木窗\n她推开木窗，看见有人把一封信放在阶前。\n  "
  const result = splitNovelSourceChapters(source)
  assert.equal(result.characterCount, Array.from(source).length)
  assert.deepEqual(result.chapters.map(chapter => [chapter.chapterIndex, chapter.title]), [[1, "铜铃"], [12, "木窗"]])
  assert.equal(readNovelSourceChapterText(source, result.chapters[0]), "  序言：铜铃还没有响。🌱\r\n\n青禾擦完桌子，听见檐下的雨声。🌱\r\n\r\n")
  assert.equal(readNovelSourceChapterText(source, result.chapters[1]), "她推开木窗，看见有人把一封信放在阶前。\n  ")
  assert.equal(JSON.stringify(result).includes("青禾擦完桌子"), false)
})

test("unheaded prose remains one complete source chapter, including boundary whitespace", () => {
  const source = "\n  青禾握住铜铃推开木窗，雨停时她终于看见那封信。🌱\n"
  const result = splitNovelSourceChapters(source)
  assert.equal(result.chapters.length, 1)
  assert.equal(readNovelSourceChapterText(source, result.chapters[0]), source)
})

test("invalid, duplicate, reversed and empty chapters are rejected without silently dropping original material", () => {
  const body = "青禾握住铜铃推开木窗，雨停时看见那封信。"
  for (const source of [`第1章 起点\n${body}\n第1章 重复\n${body}`, `第201章 超限\n${body}`, `第0章 零\n${body}`,
    `第2章 先到\n${body}\n第1章 后到\n${body}`, `第1章 没正文\n第2章 有正文\n${body}`, "🌱".repeat(500001), `${body}\uD800`]) {
    assert.throws(() => splitNovelSourceChapters(source), { code: "NOVEL_VALIDATION_ERROR" })
  }
  const source = "🌱".repeat(500000)
  const result = splitNovelSourceChapters(source)
  assert.equal(result.characterCount, 500000)
  assert.equal(readNovelSourceChapterText(source, result.chapters[0]), source)
  assert.throws(() => readNovelSourceChapterText(source, { ...result.chapters[0], contentRanges: [{ start: 0, end: 500001 }] }), { code: "NOVEL_VALIDATION_ERROR" })
})
