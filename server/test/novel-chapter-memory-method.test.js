import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { compileNovelChapterMemoryContext, novelChapterMemoryInstruction } from "../src/modules/narrative/novel-chapter-memory-method.js"
import { buildManualNovelMemory } from "../src/modules/narrative/novel-chapter-memory-ledger.js"
const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const prose = { artifactId: id(1), revisionId: id(2), text: " \n青禾在码头核对原始航图，发现船名被人改写，决定寻找目击者。\n " }
const snapshot = () => buildManualNovelMemory({ chapterIndex: 1, previousSnapshot: null, facts: { brief_zh: "青禾找到旧日志。", character_states: Array.from({ length: 35 }, (_, i) => ({ key: `居民${i}`, value: "记得旧航道的入口。" })), relationship_states: [], prop_states: [], open_threads: [], recently_resolved_threads: [], handoff_zh: [] } })
test("memory context contains full prose and full canonical previous snapshot beyond old formatter limits", () => {
  const previousMemory = { confirmationId: id(3), ledgerRevisionId: id(4), artifact: { artifactId: id(5), revisionId: id(6) }, snapshot: snapshot() }
  const input = { chapterIndex: 2, chapterTitle: "航图", prose, previousMemory }, before = structuredClone(input)
  const result = compileNovelChapterMemoryContext(input)
  assert.ok(result.userText.includes(prose.text)); assert.ok(result.userText.includes(JSON.stringify(previousMemory.snapshot)))
  assert.ok(result.userText.includes("居民34")); assert.equal(Object.keys(result.coverage).length, 4)
  assert.equal(result.coverage.prose.title, "航图"); assert.equal(result.coverage.previousMemory.confirmationId, id(3))
  assert.equal(result.coverage.previousMemory.sourceCharacters, Array.from(JSON.stringify(previousMemory.snapshot)).length)
  assert.equal(result.coverage.previousMemory.snapshotDigest, createHash("sha256").update(JSON.stringify(previousMemory.snapshot), "utf8").digest("hex"))
  const changed = structuredClone(input); changed.previousMemory.snapshot.brief_zh = "青禾找到新日志。"
  const other = compileNovelChapterMemoryContext(changed)
  assert.equal(other.coverage.previousMemory.sourceCharacters, result.coverage.previousMemory.sourceCharacters)
  assert.notEqual(other.coverage.previousMemory.snapshotDigest, result.coverage.previousMemory.snapshotDigest)
  assert.equal(result.coverage.previousMemory.complete, true); assert.deepEqual(result.compressionLog, []); assert.deepEqual(input, before)
  assert.match(novelChapterMemoryInstruction, /关闭.*再.*打开/u)
})
test("first chapter has no previous memory and invalid or incomplete source sequences are rejected", () => {
  assert.equal(compileNovelChapterMemoryContext({ chapterIndex: 1, chapterTitle: "航图", prose, previousMemory: null }).coverage.previousMemory, null)
  const previousMemory = { confirmationId: id(3), ledgerRevisionId: id(4), artifact: { artifactId: id(5), revisionId: id(6) }, snapshot: snapshot() }
  for (const input of [{ chapterIndex: 1, previousMemory }, { chapterIndex: 2, previousMemory: null }, { chapterIndex: 3, previousMemory },
    { chapterIndex: 2, previousMemory: { ...previousMemory, artifact: { ...previousMemory.artifact, url: "private" } } },
    { chapterIndex: 1, previousMemory: null, prose: { ...prose, text: "🌱".repeat(19) } },
    { chapterIndex: 1, previousMemory: null, prose: { ...prose, text: "🌱".repeat(300000) } }]) {
    assert.throws(() => compileNovelChapterMemoryContext({ chapterTitle: "航图", prose, ...input }), { code: "NOVEL_VALIDATION_ERROR" })
  }
})
