import { bindNovelMemoryEvidence, readNovelMemoryEvidence, readNovelMemoryEvidenceRanges, novelMemoryEvidenceEntries } from "./novel-memory-evidence.js"
const invalid = (path, code = "NOVEL_RESULT_INVALID") => { throw Object.assign(new TypeError("章节记忆事实不符合契约。"), { code, path }) }
const identity = key => key.replace(/\s+/gu, "").toLocaleLowerCase("zh-CN")
const count = value => Array.from(value).length
const text = (max, singleLine = false) => (value, path) => {
  if (typeof value !== "string") invalid(path)
  const normalized = value.trim()
  if (!normalized || count(normalized) > max) invalid(path)
  for (const char of value) { const n = char.codePointAt(0); if (n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n)) invalid(path) }
  if (singleLine && /[\r\n\t]/u.test(normalized)) invalid(path)
  return normalized
}
const integer = (value, max, path, min = 1) => { if (!Number.isSafeInteger(value) || value < min || value > max) invalid(path); return value }
const object = fields => (value, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== Object.keys(fields).length) invalid(path)
  return Object.fromEntries(Object.entries(fields).map(([key, read]) => { const d = Object.getOwnPropertyDescriptor(value, key)
    if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(`${path}.${key}`)
    return [key, read(d.value, `${path}.${key}`)] }))
}
const array = (read, max, keyed = false) => (value, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > max || Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  const seen = new Set()
  return Array.from({ length: value.length }, (_, i) => { const d = Object.getOwnPropertyDescriptor(value, String(i)); if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(path)
    const item = read(d.value, `${path}[${i}]`)
    if (keyed) { const key = identity(item.key); if (seen.has(key)) invalid(`${path}[${i}].key`); seen.add(key) }
    return item })
}
const state = object({ key: text(80, true), value: text(240) }), resolution = object({ key: text(80, true), resolution: text(240) })
const handoff = array(text(160), 5)
const deltaReader = object({ brief_zh: text(800), character_state_updates: array(state, 12, true), relationship_state_updates: array(state, 12, true),
  prop_state_updates: array(state, 12, true), threads_opened: array(state, 12, true), threads_resolved: array(resolution, 12, true), handoff_zh: handoff })
const factsReader = object({ brief_zh: text(800), character_states: array(state, 10000, true), relationship_states: array(state, 10000, true),
  prop_states: array(state, 10000, true), open_threads: array(state, 10000, true), recently_resolved_threads: array(resolution, 20, true), handoff_zh: handoff })
const chapterNumber = (value, path) => integer(value, 200, path)
const historicalState = object({ key: text(80, true), value: text(240), updated_chapter: chapterNumber })
const ledgerReader = object({ version: (value, path) => { if (value !== 1) invalid(path); return value }, as_of_chapter: chapterNumber,
  character_states: array(historicalState, 10000, true), relationship_states: array(historicalState, 10000, true), prop_states: array(historicalState, 10000, true),
  open_threads: array(object({ key: text(80, true), value: text(240), opened_chapter: chapterNumber, updated_chapter: chapterNumber }), 10000, true),
  recently_resolved_threads: array(object({ key: text(80, true), resolution: text(240), resolved_chapter: chapterNumber }), 20, true), handoff_zh: handoff })
const snapshotReader = object({ brief_zh: text(800), ledger: ledgerReader })
const basis = (value, path) => { if (!["observed", "manual", "legacy"].includes(value)) invalid(path); return value }
const provenState = object({ key: text(80, true), value: text(240), evidence: readNovelMemoryEvidenceRanges })
const provenResolution = object({ key: text(80, true), resolution: text(240), evidence: readNovelMemoryEvidenceRanges })
const deltaV2Reader = object({ version: (v, p) => { if (v !== 2) invalid(p); return v }, brief_zh: text(800), brief_evidence: readNovelMemoryEvidenceRanges,
  character_state_updates: array(provenState, 12, true), relationship_state_updates: array(provenState, 12, true), prop_state_updates: array(provenState, 12, true),
  threads_opened: array(provenState, 12, true), threads_resolved: array(provenResolution, 12, true), handoff_zh: handoff, suggestions_zh: handoff })
const evidenceFields = { basis, evidence: readNovelMemoryEvidence }
const historicalV2 = object({ key: text(80, true), value: text(240), updated_chapter: chapterNumber, ...evidenceFields })
const ledgerV2Reader = object({ version: (v, p) => { if (v !== 2) invalid(p); return v }, as_of_chapter: chapterNumber,
  character_states: array(historicalV2, 10000, true), relationship_states: array(historicalV2, 10000, true), prop_states: array(historicalV2, 10000, true),
  open_threads: array(object({ key: text(80, true), value: text(240), opened_chapter: chapterNumber, updated_chapter: chapterNumber, ...evidenceFields }), 10000, true),
  recently_resolved_threads: array(object({ key: text(80, true), resolution: text(240), resolved_chapter: chapterNumber, ...evidenceFields }), 20, true),
  handoff_zh: handoff, brief_basis: basis, brief_evidence: readNovelMemoryEvidence, suggestions_zh: handoff })
const snapshotV2Reader = object({ brief_zh: text(800), ledger: ledgerV2Reader })
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const budget = (value, path) => { if (count(value) > 500000) invalid(path) }
const lines = (values, format) => values.length ? values.map(format).join("\n") : "（无）"
const render = (snapshot, revisionNumber) => {
  const ledger = snapshot.ledger
  const parts = [`# 第${ledger.as_of_chapter}章承接记忆`, `事实版本：${revisionNumber}`, "## 本章摘要", snapshot.brief_zh,
    "## 人物状态", lines(ledger.character_states, item => `- ${item.key}：${item.value}（更新于第${item.updated_chapter}章）`),
    "## 关系状态", lines(ledger.relationship_states, item => `- ${item.key}：${item.value}（更新于第${item.updated_chapter}章）`),
    "## 道具状态", lines(ledger.prop_states, item => `- ${item.key}：${item.value}（更新于第${item.updated_chapter}章）`),
    "## 未闭合线索", lines(ledger.open_threads, item => `- ${item.key}：${item.value}（第${item.opened_chapter}章开启，第${item.updated_chapter}章更新）`),
    "## 最近解决线索", lines(ledger.recently_resolved_threads, item => `- ${item.key}：${item.resolution}（第${item.resolved_chapter}章解决）`),
    "## 下一章承接", lines(ledger.handoff_zh, item => `- ${item}`)]
  if (ledger.version === 2) {
    const names = { brief_zh: "摘要", character_states: "人物状态", relationship_states: "关系状态", prop_states: "道具状态", open_threads: "未闭合线索", recently_resolved_threads: "最近解决线索" }
    const proofs = novelMemoryEvidenceEntries(snapshot).map(item => `- ${names[item.field]}${item.key ? ` · ${item.key}` : ""}：${item.basis === "observed" ? "正文证据" : item.basis === "manual" ? "人工事实（未声明原文证据）" : "历史事实（无逐项证据）"}` +
      item.evidence.map(anchor => `\n  第${anchor.chapterIndex}章；版本 ${anchor.revisionId}；区间 [${anchor.start},${anchor.end})：${anchor.quote}`).join(""))
    parts.push("## 证据与依据", lines(proofs, item => item), "## 待核实建议（不作为已发生事实）", lines(ledger.suggestions_zh, item => `- ${item}`))
  }
  return parts.join("\n\n")
}
export const readNovelMemoryDelta = value => freeze((value?.version === 2 ? deltaV2Reader : deltaReader)(value, "delta"))
export const readNovelMemoryFacts = value => {
  try { const result = factsReader(value, "facts"); budget(JSON.stringify(result), "facts"); return freeze(result) }
  catch (error) { if (error?.code === "NOVEL_RESULT_INVALID") error.code = "NOVEL_VALIDATION_ERROR"; throw error }
}
export const readNovelMemorySnapshot = value => {
  const result = (value?.ledger?.version === 2 ? snapshotV2Reader : snapshotReader)(value, "snapshot"), ledger = result.ledger
  for (const field of ["character_states", "relationship_states", "prop_states", "open_threads"]) for (const item of ledger[field]) {
    if (item.updated_chapter > ledger.as_of_chapter || field === "open_threads" && item.opened_chapter > item.updated_chapter) invalid(`ledger.${field}`)
  }
  if (ledger.recently_resolved_threads.some(item => item.resolved_chapter > ledger.as_of_chapter)) invalid("ledger.recently_resolved_threads")
  if (ledger.version === 2) {
    const chapters = new Map([['brief_zh:', ledger.as_of_chapter], ...["character_states", "relationship_states", "prop_states", "open_threads", "recently_resolved_threads"].flatMap(field =>
      ledger[field].map(item => [`${field}:${item.key}`, item[field === "recently_resolved_threads" ? "resolved_chapter" : "updated_chapter"]]))])
    for (const item of novelMemoryEvidenceEntries(result)) {
      if ((item.basis === "observed") !== (item.evidence.length > 0)) invalid("ledger.evidence")
      const sourceChapter = chapters.get(`${item.field}:${item.key ?? ""}`)
      if (item.evidence.some(anchor => anchor.chapterIndex !== sourceChapter)) invalid("ledger.evidence.chapterIndex")
    }
    const anchors = novelMemoryEvidenceEntries(result).flatMap(item => item.evidence)
    if (anchors.some(anchor => anchor.documentId !== anchors[0].documentId)) invalid("ledger.evidence.documentId")
  }
  budget(JSON.stringify(result), "snapshot"); budget(render(result, 1), "markdown")
  return freeze(result)
}
const previous = (chapterIndex, snapshot) => {
  if (!Number.isSafeInteger(chapterIndex) || chapterIndex < 1 || chapterIndex > 200) invalid("chapterIndex", "NOVEL_VALIDATION_ERROR")
  if (chapterIndex === 1) {
    if (snapshot !== null) invalid("previousSnapshot", "NOVEL_VALIDATION_ERROR")
    return { character_states: [], relationship_states: [], prop_states: [], open_threads: [], recently_resolved_threads: [], handoff_zh: [] }
  }
  const normalized = readNovelMemorySnapshot(snapshot)
  if (normalized.ledger.as_of_chapter !== chapterIndex - 1) invalid("previousSnapshot.ledger.as_of_chapter", "NOVEL_VALIDATION_ERROR")
  return normalized.ledger
}
const map = values => new Map(values.map(item => [identity(item.key), item]))
const v2Item = item => Object.hasOwn(item, "basis") ? item : { ...item, basis: "legacy", evidence: [] }
export const mergeNovelMemory = ({ chapterIndex, previousSnapshot, delta, evidenceSource }) => {
  const previousLedger = previous(chapterIndex, previousSnapshot), raw = readNovelMemoryDelta(delta), v2 = raw.version === 2 || previousLedger.version === 2
  if (raw.version === 2 && evidenceSource?.chapterIndex !== chapterIndex) invalid("evidenceSource.chapterIndex")
  const prior = v2 ? { ...previousLedger, ...Object.fromEntries(["character_states", "relationship_states", "prop_states", "open_threads", "recently_resolved_threads"].map(field => [field, previousLedger[field].map(v2Item)])) } : previousLedger
  const update = v2 ? { ...raw, ...Object.fromEntries(["character_state_updates", "relationship_state_updates", "prop_state_updates", "threads_opened", "threads_resolved"].map(field => [field,
    raw[field].map(item => raw.version === 2 ? { ...item, basis: "observed", evidence: bindNovelMemoryEvidence(item.evidence, evidenceSource) } : v2Item(item))])) } : raw
  const states = (before, changes) => { const result = map(before); for (const item of changes) result.set(identity(item.key), { ...item, updated_chapter: chapterIndex }); return [...result.values()] }
  const open = map(prior.open_threads), resolved = map(prior.recently_resolved_threads)
  for (const item of update.threads_resolved) { open.delete(identity(item.key)); resolved.set(identity(item.key), { ...item, resolved_chapter: chapterIndex }) }
  for (const item of update.threads_opened) { const old = open.get(identity(item.key)); open.set(identity(item.key), { ...item, opened_chapter: old?.opened_chapter ?? chapterIndex, updated_chapter: chapterIndex }) }
  return readNovelMemorySnapshot({ brief_zh: update.brief_zh, ledger: { version: v2 ? 2 : 1, as_of_chapter: chapterIndex,
    character_states: states(prior.character_states, update.character_state_updates), relationship_states: states(prior.relationship_states, update.relationship_state_updates),
    prop_states: states(prior.prop_states, update.prop_state_updates), open_threads: [...open.values()],
    recently_resolved_threads: [...resolved.values()].sort((a, b) => a.resolved_chapter - b.resolved_chapter).slice(-20), handoff_zh: update.handoff_zh,
    ...(v2 ? { brief_basis: raw.version === 2 ? "observed" : "legacy", brief_evidence: raw.version === 2 ? bindNovelMemoryEvidence(raw.brief_evidence, evidenceSource) : [], suggestions_zh: raw.suggestions_zh ?? [] } : {}) } })
}
export const buildManualNovelMemory = ({ chapterIndex, previousSnapshot, facts, sourceSnapshot, evidenceSource }) => {
  const prior = previous(chapterIndex, previousSnapshot), current = readNovelMemoryFacts(facts)
  const states = (before, items) => { const known = map(before); return items.map(item => ({ ...item, updated_chapter: known.get(identity(item.key))?.value === item.value ? known.get(identity(item.key)).updated_chapter : chapterIndex })) }
  const knownResolved = map(prior.recently_resolved_threads), newResolutions = new Set()
  const resolved = current.recently_resolved_threads.map(item => {
    const old = knownResolved.get(identity(item.key)), same = old?.resolution === item.resolution
    if (!same) newResolutions.add(identity(item.key))
    return { ...item, resolved_chapter: same ? old.resolved_chapter : chapterIndex }
  }).sort((a, b) => a.resolved_chapter - b.resolved_chapter)
  const knownOpen = map(prior.open_threads)
  const open = current.open_threads.map(item => {
    const old = knownOpen.get(identity(item.key)), reopened = newResolutions.has(identity(item.key))
    return { ...item, opened_chapter: reopened ? chapterIndex : old?.opened_chapter ?? chapterIndex,
      updated_chapter: !reopened && old?.value === item.value ? old.updated_chapter : chapterIndex }
  })
  const result = { brief_zh: current.brief_zh, ledger: { version: 1, as_of_chapter: chapterIndex,
    character_states: states(prior.character_states, current.character_states), relationship_states: states(prior.relationship_states, current.relationship_states),
    prop_states: states(prior.prop_states, current.prop_states), open_threads: open, recently_resolved_threads: resolved, handoff_zh: current.handoff_zh } }
  if (sourceSnapshot || evidenceSource || prior.version === 2) {
    const selected = sourceSnapshot ? readNovelMemorySnapshot(sourceSnapshot) : null
    if (selected && selected.ledger.as_of_chapter !== chapterIndex) invalid("sourceSnapshot")
    const permitted = (item, inherited = false) => item.evidence.every(anchor => anchor.chapterIndex < chapterIndex ? inherited : evidenceSource &&
      ["documentId", "proseConfirmationId", "artifactId", "revisionId"].every(field => anchor[field] === evidenceSource[field]))
    for (const field of ["character_states", "relationship_states", "prop_states", "open_threads", "recently_resolved_threads"]) {
      const known = map(selected?.ledger[field] ?? prior[field]), previousItems = map(prior[field]), property = field === "recently_resolved_threads" ? "resolution" : "value"
      result.ledger[field] = result.ledger[field].map(item => {
        const old = known.get(identity(item.key)), evidence = old ? v2Item(old) : null
        const inherited = old && JSON.stringify(previousItems.get(identity(item.key))) === JSON.stringify(old)
        return old?.[property] === item[property] && permitted(evidence, inherited) ? { ...item, ...evidence, key: item.key } : { ...item, basis: "manual", evidence: [] }
      })
    }
    const sameBrief = selected?.brief_zh === current.brief_zh && selected.ledger.version === 2 && permitted({ evidence: selected.ledger.brief_evidence })
    Object.assign(result.ledger, { version: 2, brief_basis: sameBrief ? selected.ledger.brief_basis : "manual",
      brief_evidence: sameBrief ? selected.ledger.brief_evidence : [], suggestions_zh: selected?.ledger.suggestions_zh ?? [] })
  }
  return readNovelMemorySnapshot(result)
}
export const novelMemoryFacts = snapshot => {
  const normalized = readNovelMemorySnapshot(snapshot), ledger = normalized.ledger, values = items => items.map(({ key, value }) => ({ key, value }))
  return readNovelMemoryFacts({ brief_zh: normalized.brief_zh, character_states: values(ledger.character_states), relationship_states: values(ledger.relationship_states),
    prop_states: values(ledger.prop_states), open_threads: values(ledger.open_threads), recently_resolved_threads: ledger.recently_resolved_threads.map(({ key, resolution }) => ({ key, resolution })), handoff_zh: ledger.handoff_zh })
}
export const renderNovelMemory = (snapshot, { revisionNumber }) => {
  integer(revisionNumber, Number.MAX_SAFE_INTEGER, "revisionNumber")
  const markdown = render(readNovelMemorySnapshot(snapshot), revisionNumber); budget(markdown, "markdown"); return markdown
}
