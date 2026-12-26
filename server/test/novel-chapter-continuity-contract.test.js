import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID as uuid } from "node:crypto"
import { readNovelContinuityView, readNovelPreviousChapterView } from "../src/modules/narrative/novel-chapter-continuity-contract.js"
const fixture = (chapterIndex = 3) => {
  const documentId = uuid(), receipt = kind => ({ artifactId: uuid(), revisionId: uuid(), revisionNumber: 1, documentId, nodeId: `node-${uuid()}`, title: "前章文稿", kind })
  return { documentId, chapterIndex, value: { previousMemory: { chapterIndex: chapterIndex - 1, confirmationId: uuid(), ledgerRevisionId: uuid(), artifact: receipt("brief") },
    priorProse: Array.from({ length: chapterIndex === 2 ? 1 : 2 }, (_, i) => {
      const prior = chapterIndex - (chapterIndex === 2 ? 1 : 2) + i, nearest = prior === chapterIndex - 1
      return { chapterIndex: prior, proseConfirmationId: uuid(), artifact: receipt("document"), coverage: { sourceCharacters: 2200, includedCharacters: nearest ? 1920 : 720,
        complete: false, ranges: nearest ? [{ start: 0, end: 320 }, { start: 600, end: 2200 }] : [{ start: 1480, end: 2200 }] } }
    }) } }
}
test("public continuity preserves the exact previous chapters and NF ranges without extra metadata", () => {
  for (const chapterIndex of [2, 3, 200]) {
    const f = fixture(chapterIndex)
    assert.deepEqual(readNovelContinuityView(f.value, f.documentId, chapterIndex), f.value)
    assert.deepEqual(readNovelPreviousChapterView({ availability: "ready", sources: f.value }, f.documentId, chapterIndex), { availability: "ready", sources: f.value })
  }
  const f = fixture(2); f.value.priorProse[0].coverage = { sourceCharacters: 20, includedCharacters: 20, complete: true, ranges: [{ start: 0, end: 20 }] }
  assert.deepEqual(readNovelContinuityView(f.value, f.documentId, 2), f.value)
})
test("public continuity rejects mixed identity, wrong project, unknown fields and inaccurate coverage", () => {
  for (const mutate of [v => { v.previousMemory.chapterIndex = 1 }, v => { v.previousMemory.artifact.documentId = uuid() },
    v => { v.previousMemory.artifact.kind = "document" }, v => { v.priorProse.reverse() }, v => { v.priorProse.pop() },
    v => { v.priorProse[1].artifact.artifactId = v.priorProse[0].artifact.artifactId }, v => { v.priorProse[1].proseConfirmationId = v.priorProse[0].proseConfirmationId },
    v => { v.priorProse[0].artifact.revisionId = v.previousMemory.artifact.revisionId }, v => { v.priorProse[0].coverage.ranges[0].start-- },
    v => { v.priorProse[1].coverage.includedCharacters = 1919 }, v => { v.priorProse[1].coverage.complete = true },
    v => { v.priorProse[1].coverage.ranges = new Array(2) }, v => { v.previousMemory.snapshot = {} }, v => { v.priorProse[0].artifact.title = "\ud800" }]) {
    const f = fixture(); mutate(f.value); assert.throws(() => readNovelContinuityView(f.value, f.documentId, 3), { code: "NOVEL_UNAVAILABLE" })
  }
  const f = fixture(); assert.throws(() => readNovelContinuityView(f.value, f.documentId, 1), { code: "NOVEL_UNAVAILABLE" })
})
test("unavailable predecessor views cannot masquerade as ready sources", () => {
  const f = fixture()
  for (const availability of ["needs_prose", "needs_prose_confirmation", "needs_memory", "needs_current_memory"]) {
    assert.deepEqual(readNovelPreviousChapterView({ availability, sources: null }, f.documentId, 3), { availability, sources: null })
    assert.throws(() => readNovelPreviousChapterView({ availability, sources: f.value }, f.documentId, 3), { code: "NOVEL_UNAVAILABLE" })
  }
  for (const value of [{ availability: "ready", sources: null }, { availability: "unknown", sources: null }, { availability: "needs_memory", sources: null, extra: true }]) {
    assert.throws(() => readNovelPreviousChapterView(value, f.documentId, 3), { code: "NOVEL_UNAVAILABLE" })
  }
})
