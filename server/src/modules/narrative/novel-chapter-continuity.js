import { createHash } from "node:crypto"
import { readNovelMemorySnapshot } from "./novel-chapter-memory-ledger.js"

const invalid = path => { throw Object.assign(new TypeError("章节连续性来源不完整或不一致。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const sha = text => createHash("sha256").update(text, "utf8").digest("hex")
const exact = (value, fields, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== fields.length || !fields.every(field => {
    const d = Object.getOwnPropertyDescriptor(value, field); return d?.enumerable && Object.hasOwn(d, "value")
  })) invalid(path)
}
const uuid = (value, path) => { if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)) invalid(path); return value }
const digest = (value, path) => { if (typeof value !== "string" || !/^[0-9a-f]{64}$/u.test(value)) invalid(path); return value }
const chapter = value => { if (!Number.isSafeInteger(value) || value < 2 || value > 200) invalid("chapterIndex") }
const text = (value, maximum, path, singleLine = false) => {
  if (typeof value !== "string" || !value.trim() || singleLine && value !== value.trim()) invalid(path)
  let count = 0
  for (const char of value) { const n = char.codePointAt(0); if (++count > maximum || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (singleLine || ![9, 10, 13].includes(n))) invalid(path) }
  return count
}
const dense = (value, length, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length !== length || Reflect.ownKeys(value).length !== length + 1) invalid(path)
  return Array.from({ length }, (_, i) => { const d = Object.getOwnPropertyDescriptor(value, String(i)); if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(path); return d.value })
}
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const readMemory = (value, chapterIndex, hashed) => {
  exact(value, ["chapterIndex", "confirmationId", "ledgerRevisionId", "artifact", "snapshot", ...(hashed ? ["snapshotDigest"] : [])], "previousMemory")
  if (value.chapterIndex !== chapterIndex - 1) invalid("previousMemory.chapterIndex")
  exact(value.artifact, ["artifactId", "revisionId"], "previousMemory.artifact")
  let snapshot
  try { snapshot = readNovelMemorySnapshot(value.snapshot) } catch { invalid("previousMemory.snapshot") }
  if (snapshot.ledger.as_of_chapter !== value.chapterIndex) invalid("previousMemory.snapshot.ledger.as_of_chapter")
  const snapshotDigest = sha(JSON.stringify(snapshot))
  if (hashed && value.snapshotDigest !== snapshotDigest) invalid("previousMemory.snapshotDigest")
  return { chapterIndex: value.chapterIndex, confirmationId: uuid(value.confirmationId, "previousMemory.confirmationId"), ledgerRevisionId: uuid(value.ledgerRevisionId, "previousMemory.ledgerRevisionId"),
    artifact: { artifactId: uuid(value.artifact.artifactId, "previousMemory.artifact.artifactId"), revisionId: uuid(value.artifact.revisionId, "previousMemory.artifact.revisionId") }, snapshot, snapshotDigest }
}
const readProse = (values, chapterIndex, withText) => {
  const length = chapterIndex === 2 ? 1 : 2, seen = { proseConfirmationId: new Set(), artifactId: new Set(), revisionId: new Set() }
  return dense(values, length, "priorProse").map((value, i) => {
    const path = `priorProse[${i}]`
    exact(value, ["chapterIndex", "proseConfirmationId", "artifactId", "revisionId", ...(withText ? ["title", "text"] : ["contentDigest"])], path)
    if (value.chapterIndex !== chapterIndex - length + i) invalid(`${path}.chapterIndex`)
    const ids = {}
    for (const field of Object.keys(seen)) {
      ids[field] = uuid(value[field], `${path}.${field}`)
      if (seen[field].has(ids[field])) invalid(`${path}.${field}`)
      seen[field].add(ids[field])
    }
    if (withText) {
      text(value.title, 200, `${path}.title`, true); text(value.text, 500000, `${path}.text`)
      if (Array.from(value.text.trim()).length < 20) invalid(`${path}.text`)
      return { chapterIndex: value.chapterIndex, ...ids, title: value.title, text: value.text, contentDigest: sha(value.text) }
    }
    return { chapterIndex: value.chapterIndex, ...ids, contentDigest: digest(value.contentDigest, `${path}.contentDigest`) }
  })
}
export const readNovelChapterContinuity = (value, { chapterIndex }) => {
  chapter(chapterIndex); exact(value, ["previousMemory", "priorProse"], "continuity")
  return freeze({ previousMemory: readMemory(value.previousMemory, chapterIndex, true), priorProse: readProse(value.priorProse, chapterIndex, false) })
}
export const compileNovelChapterContinuity = ({ chapterIndex, previousMemory, priorProse }) => {
  chapter(chapterIndex)
  const memory = readMemory(previousMemory, chapterIndex, false), sources = readProse(priorProse, chapterIndex, true), memoryText = JSON.stringify(memory.snapshot)
  const memoryCharacters = Array.from(memoryText).length
  const priorMemoryCoverage = { provided: true, chapterIndex: memory.chapterIndex, confirmationId: memory.confirmationId, ledgerRevisionId: memory.ledgerRevisionId,
    artifactId: memory.artifact.artifactId, revisionId: memory.artifact.revisionId, snapshotDigest: memory.snapshotDigest,
    sourceCharacters: memoryCharacters, includedCharacters: memoryCharacters, complete: true, ranges: [{ start: 0, end: memoryCharacters }] }
  const compressionLog = [], pieces = []
  const priorSourceChapters = sources.map(source => {
    const chars = Array.from(source.text), total = chars.length, nearest = source.chapterIndex === chapterIndex - 1, maximum = nearest ? 1920 : 720
    const ranges = total <= maximum ? [{ start: 0, end: total }] : nearest ? [{ start: 0, end: 320 }, { start: total - 1600, end: total }] : [{ start: total - 720, end: total }]
    const includedCharacters = ranges.reduce((sum, range) => sum + range.end - range.start, 0), complete = includedCharacters === total
    if (!complete) compressionLog.push(`第 ${source.chapterIndex} 章正文保留 ${includedCharacters}/${total} 个Unicode码点，未展示全文；前章记忆另以完整snapshot提供，不代替被省略正文。`)
    pieces.push(`--- 第 ${source.chapterIndex} 章《${source.title}》（${complete ? "全文" : "节选，未展示全文"}；范围 ${ranges.map(range => `[${range.start},${range.end})`).join("、")}）---\n${ranges.map(range => chars.slice(range.start, range.end).join("")).join("\n\n[正文中段未展示]\n\n")}`)
    return { chapterIndex: source.chapterIndex, proseConfirmationId: source.proseConfirmationId, artifactId: source.artifactId, revisionId: source.revisionId,
      title: source.title, contentDigest: source.contentDigest, sourceCharacters: total, includedCharacters, complete, ranges }
  })
  return freeze({ continuity: { previousMemory: memory, priorProse: sources.map(({ chapterIndex, proseConfirmationId, artifactId, revisionId, contentDigest }) => ({ chapterIndex, proseConfirmationId, artifactId, revisionId, contentDigest })) },
    priorMemoryCoverage, priorSourceChapters, memoryText, proseText: pieces.join("\n\n"), compressionLog })
}
