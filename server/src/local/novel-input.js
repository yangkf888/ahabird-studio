import { inferNovelRunGoal, userExcludesNovelMemory } from "../modules/narrative/novel-run-goal.js"
import { validate } from "./errors.js"

// These values prefill the confirmation UI. Missing or conflicting numbers
// stay empty; project titles and model responses are never used as authority.
function number(token) {
  if (/^\d+$/u.test(token)) return Number(token)
  const digits = "零一二三四五六七八九"
  let total = 0,
    digit = 0
  for (const c of token.replaceAll("两", "二").replaceAll("〇", "零")) {
    if (digits.includes(c)) digit = digits.indexOf(c)
    else {
      total += (digit || 1) * { 十: 10, 百: 100, 千: 1000, 万: 10000 }[c]
      digit = 0
    }
  }
  return total + digit
}
function unique(matches, low, high) {
  const values = new Set(matches)
  const [value] = values
  return values.size === 1 && Number.isInteger(value) && value >= low && value <= high ? value : null
}
export function novelIntake(message = "") {
  const line = message.normalize("NFKC").replace(/(\d),(?=\d{3}\s*字)/gu, "$1")
  const count = /(?<![第\d.])([0-9]+|[零〇一二两三四五六七八九十百]+)\s*章(?!节)/gu
  const length = /(?<![\d.])([0-9]+|[零〇一二两三四五六七八九十百千万]+)\s*字/gu
  const counts = [...line.matchAll(count)]
  const statedTotal = counts.filter((m) =>
    /(?:共|总计|全书|总共|总章数|计划|总计写)\s*[:为]?\s*$/u.test(line.slice(0, m.index)),
  )
  const chapters = unique(
    (statedTotal.length ? statedTotal : counts).map((m) => number(m[1])),
    1,
    200,
  )
  const lengths = [...line.matchAll(length)]
  const perChapter = lengths.filter((m) =>
    /(?:每章|每一章|单章|每章节)[^\n,。;]{0,12}$/u.test(line.slice(0, m.index)),
  )
  const words = unique(
    (perChapter.length ? perChapter : chapters === 1 ? lengths : []).map((m) => number(m[1])),
    200,
    20000,
  )
  const goal =
    inferNovelRunGoal(message) ??
    (chapters === 1 &&
    (userExcludesNovelMemory(message) || /(?:只要|只写|只到|写到)(?:章节)?正文/u.test(line))
      ? {
          version: 1,
          operation: "write",
          chapterRange: { startChapter: 1, endChapter: 1 },
          reviewPolicy: "none",
          stopAfter: "prose",
        }
      : null)
  return { targetChapters: chapters, targetWordsPerChapter: words, goal }
}

export function novelTarget(value) {
  const { targetChapters, targetWordsPerChapter } = value ?? {}
  validate(
    Number.isInteger(targetChapters) && targetChapters >= 1 && targetChapters <= 200,
    "请确认本书计划写几章（1–200 章）。",
  )
  validate(
    Number.isInteger(targetWordsPerChapter) && targetWordsPerChapter >= 200 && targetWordsPerChapter <= 20000,
    "请确认每章目标字数（200–20000 字）。",
  )
  return { targetChapters, targetWordsPerChapter }
}
