import { readNovelMemorySnapshot } from "./novel-chapter-memory-ledger.js"
import { createHash } from "node:crypto"

// NF 42ed8c8b chapterMemoryPrompt / buildAutomaticChapterMemoryPrompt fact and delta rules.
// One explicit Task returns JSON only; no implicit automatic model call or repair.
export const novelChapterMemoryInstruction = `你是章节连续性记录员。剥离修辞，只记录正文明确发生的事实、状态变化和未闭合线索。宁可少记，不得臆造。
只返回本章相对上一章台账发生的增量；未变化的状态由后端确定性继承，不要重复抄写。key 必须使用稳定、简短、可复用的角色名、关系对、道具名或线索名。
正文和上一章完整台账是本次依据，只记录其中能够证明的事实。后端会继承未变化项、覆盖同 key 状态，先关闭 threads_resolved 再打开 threads_opened；同一key先关闭再打开表示重新打开，不删除其已解决历史。handoff_zh 使用本章数组替换前章提醒。
只返回一个合法 JSON object，不要 Markdown、代码块、XML 标签或解释。必须包含全部七字段：
{
 "brief_zh":"200-400字因果清楚的章节摘要",
 "character_state_updates":[{"key":"角色或阵营稳定名称","value":"本章结束后的新状态"}],
 "relationship_state_updates":[{"key":"角色A|角色B","value":"本章结束后的关系状态"}],
 "prop_state_updates":[{"key":"道具或线索稳定名称","value":"本章结束后的位置与状态"}],
 "threads_opened":[{"key":"新悬念稳定名称","value":"仍待解决的具体问题"}],
 "threads_resolved":[{"key":"上一章台账中的悬念名称","resolution":"本章给出的明确答案"}],
 "handoff_zh":["下一章承接提醒，最多5条"]
}
每类状态或线索增量最多12项；key最多80个Unicode字符、value或resolution最多240，brief_zh最多800，handoff_zh最多5条且各160。每个数组内规范化key必须唯一（忽略空白与字母大小写）；关闭与打开两数组可使用同key表示重开。无变化的数组返回[]，但摘要须真实非空，不用“已完成三提”或“台账已更新”占位。本步骤只生成记忆候选，不改正文、不自动采用、不继续生成下一章。`
const invalid = path => { throw Object.assign(new TypeError("章节记忆上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const exact = (value, keys, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== keys.length || !keys.every(key => {
    const d = Object.getOwnPropertyDescriptor(value, key); return d?.enumerable && Object.hasOwn(d, "value")
  })) invalid(path)
}
const full = (value, max, path, singleLine = false) => {
  if (typeof value !== "string" || !value.trim() || singleLine && value !== value.trim()) invalid(path)
  let count = 0
  for (const char of value) { const n = char.codePointAt(0); if (++count > max || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (singleLine || ![9, 10, 13].includes(n))) invalid(path) }
  return { sourceCharacters: count, includedCharacters: count, complete: true, ranges: [{ start: 0, end: count }] }
}
const fullLedgerHeader = "\n\n【上一章滚动承接台账：已确认完整规范snapshot JSON】\n"
const carryoverHeader = "\n\n【前章承接事实：按类别列出全部稳定 key 与状态】\n"
const firstChapter = "（第一章，没有上一章承接台账）"
const prosePrefix = (chapter, title) => `从第 ${chapter} 章《${title}》提取下一章需要的轻量记忆。\n\n【本章正文：已确认确切版本全文】\n`

export const novelMemoryContextRevision = revision => {
  if (revision === "builtin-novel-chapter-memory-v4") return "novel-chapter-memory-context-v3"
  if (revision === "builtin-novel-chapter-memory-v3") return "novel-chapter-memory-context-v2"
  return "novel-chapter-memory-context-v1"
}
export const novelMemoryRequiresEvidence = input => ["novel-chapter-memory-context-v2", "novel-chapter-memory-context-v3"].includes(input.contextCompilerRevision)

// The caller has validated the canonical ledger. The v4 instruction defines the
// columns once, so every key, value, basis and chapter survives without repeating evidence.
export const renderNovelMemoryCarryover = snapshot => {
  if (!snapshot) return firstChapter
  const { ledger } = snapshot
  const state = item => [item.key, item.value, item.basis ?? "legacy", item.updated_chapter]
  return JSON.stringify({
    as_of_chapter: ledger.as_of_chapter, brief_zh: snapshot.brief_zh, brief_basis: ledger.brief_basis ?? "legacy",
    character_states: ledger.character_states.map(state), relationship_states: ledger.relationship_states.map(state),
    prop_states: ledger.prop_states.map(state),
    open_threads: ledger.open_threads.map(item => [item.key, item.value, item.basis ?? "legacy", item.opened_chapter, item.updated_chapter]),
    recently_resolved_threads: ledger.recently_resolved_threads.map(item => [item.key, item.resolution, item.basis ?? "legacy", item.resolved_chapter]),
    handoff_zh: ledger.handoff_zh
  })
}

const compileContext = ({ chapterIndex, chapterTitle, prose, previousMemory }, compact) => {
  if (!Number.isSafeInteger(chapterIndex) || chapterIndex < 1 || chapterIndex > 200) invalid("chapterIndex")
  full(chapterTitle, 200, "chapterTitle", true)
  exact(prose, ["artifactId", "revisionId", "text"], "prose")
  if (!uuid(prose.artifactId) || !uuid(prose.revisionId)) invalid("prose")
  const proseCoverage = { artifactId: prose.artifactId, revisionId: prose.revisionId, title: chapterTitle, ...full(prose.text, 500000, "prose.text") }
  if (Array.from(prose.text.trim()).length < 20) invalid("prose.text")
  let previousCoverage = null, previousText = firstChapter
  if (chapterIndex === 1) { if (previousMemory !== null) invalid("previousMemory") }
  else {
    exact(previousMemory, ["confirmationId", "ledgerRevisionId", "artifact", "snapshot"], "previousMemory")
    exact(previousMemory.artifact, ["artifactId", "revisionId"], "previousMemory.artifact")
    if (![previousMemory.confirmationId, previousMemory.ledgerRevisionId, previousMemory.artifact.artifactId, previousMemory.artifact.revisionId].every(uuid)) invalid("previousMemory")
    let snapshot
    try { snapshot = readNovelMemorySnapshot(previousMemory.snapshot) } catch { invalid("previousMemory.snapshot") }
    if (snapshot.ledger.as_of_chapter !== chapterIndex - 1) invalid("previousMemory.snapshot.ledger.as_of_chapter")
    const serialized = JSON.stringify(snapshot)
    previousText = compact ? renderNovelMemoryCarryover(snapshot) : serialized
    previousCoverage = { confirmationId: previousMemory.confirmationId, ledgerRevisionId: previousMemory.ledgerRevisionId,
      artifactId: previousMemory.artifact.artifactId, revisionId: previousMemory.artifact.revisionId, ...full(previousText, 500000, "previousMemory.snapshot"),
      ...(compact ? { snapshotCharacters: Array.from(serialized).length } : {}),
      snapshotDigest: createHash("sha256").update(serialized, "utf8").digest("hex") }
  }
  const body = prosePrefix(chapterIndex, chapterTitle) + prose.text
  const userText = compact ? body + carryoverHeader + previousText : body + fullLedgerHeader + previousText +
    "\n\n【材料覆盖说明】\n本章正文完整提供；前章若存在则完整提供全部snapshot事实，不使用24/30项摘要窗口。前章coverage范围指上述规范JSON文本，不是Artifact Markdown坐标。只返回七字段增量JSON，由系统完整继承并合并，不重复抄写未变化项。"
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { userText, compressionLog: [], coverage: { unit: "unicode_codepoints", rangeEnd: "exclusive", prose: proseCoverage, previousMemory: previousCoverage } }
}

export const compileCompactNovelChapterMemoryContext = input => compileContext(input, true)
export const compileNovelChapterMemoryContext = input => compileContext(input, false)

export const compileNovelChapterMemoryEvidenceContext = input => {
  const context = compileNovelChapterMemoryContext(input)
  return { ...context, userText: context.userText.replace("只返回七字段增量JSON，由系统完整继承并合并，不重复抄写未变化项。",
    "返回version=2的证据增量JSON：每项变化和摘要的evidence优先仅提供{quote}，不必计算字符位置。逐字复制本章正文中只出现一次的引用；重复时多复制相邻原文以唯一定位，不能改写或省略。宿主拒绝缺失、重复或重叠重复的匹配，不做模糊匹配。若提供start/end/quote三字段，仍严格校验Unicode码点[start,end)，错误坐标不自动修正。依据不足的判断只放suggestions_zh。上章未变化事实和证据由系统完整继承。") }
}

// The admitted Task contains the full, immutable prose with codepoint coverage.
// Read the compiler's exact envelope and declared length; never search model output for source IDs.
export const readFrozenNovelMemorySource = (input, expectedCarryover) => {
  const coverage = input.context?.coverage?.prose, text = input.context?.userText
  const prefix = prosePrefix(input.chapterIndex, coverage?.title)
  if (typeof text !== "string" || !text.startsWith(prefix) || !Number.isSafeInteger(coverage.sourceCharacters) || !coverage.complete ||
    input.prose.artifactId !== coverage.artifactId || input.prose.revisionId !== coverage.revisionId) invalid("context.prose")
  const points = Array.from(text.slice(prefix.length)), end = coverage.sourceCharacters
  const suffix = input.contextCompilerRevision === "novel-chapter-memory-context-v3" ? carryoverHeader : fullLedgerHeader
  const proseText = points.slice(0, end).join(""), tail = text.slice(prefix.length + proseText.length)
  if (!tail.startsWith(suffix)) invalid("context.prose")
  if (expectedCarryover !== undefined) {
    const base = suffix + expectedCarryover
    if (tail !== base && !tail.startsWith(base + "\n\n【系统格式校验反馈】\n")) invalid("context.previousMemory")
  }
  return { documentId: input.documentId, chapterIndex: input.chapterIndex, proseConfirmationId: input.proseConfirmationId,
    artifactId: input.prose.artifactId, revisionId: input.prose.revisionId, text: proseText }
}
