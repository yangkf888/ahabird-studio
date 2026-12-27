import { createHash } from "node:crypto"
import { bindComicMemoryEvidence, readComicMemoryEvidence, readComicMemoryEvidenceRanges } from "./comic-memory-evidence.js"

const fail = message => { throw Object.assign(new Error(message), { code: "STORYBOARD_CONFLICT" }) }
const keyOf = value => value.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase("zh-CN")
// Match jsonb::text byte limits, including its separator spaces. Counting JS
// UTF-16 units would let Chinese/emoji payloads reach opaque DB constraints.
const serializedBytes = value => Array.isArray(value)
  ? 2 + value.reduce((sum, item) => sum + serializedBytes(item), 0) + Math.max(0, value.length - 1) * 2
  : value && typeof value === "object"
    ? 2 + Object.entries(value).reduce((sum, [key, item]) => sum + Buffer.byteLength(JSON.stringify(key)) + 2 + serializedBytes(item), 0) + Math.max(0, Object.keys(value).length - 1) * 2
    : Buffer.byteLength(JSON.stringify(value))
const text = (value, max) => {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > max || Array.from(value).some(c => { const n = c.codePointAt(0); return n < 32 && ![9, 10, 13].includes(n) || n === 127 })) fail("连载事实格式不正确。")
  return value.trim()
}
const entries = (value, max, mode = "legacy") => {
  if (!Array.isArray(value) || value.length > max) fail("连载事实数量超出范围。")
  const seen = new Set()
  return value.map(item => {
    const fields = mode === "ranges" ? ["key", "value", "evidence"] : mode === "bound" ? ["key", "value", "episodeIndex", "basis", "evidence"] : ["key", "value", "episodeIndex"]
    if (!item || Object.keys(item).some(key => !fields.includes(key)) ||
      mode === "ranges" && (!Object.hasOwn(item, "evidence") || Object.hasOwn(item, "episodeIndex"))) fail("连载事实字段不正确。")
    const key = text(item.key, 80), normalized = keyOf(key)
    if (seen.has(normalized)) fail("连载事实名称重复。")
    seen.add(normalized)
    let provenance = {}
    if (mode === "ranges") provenance = { evidence: readComicMemoryEvidenceRanges(item.evidence) }
    if (mode === "bound") {
      if (!["script_evidence", "legacy_adopted"].includes(item.basis)) fail("连载事实依据不正确。")
      const evidence = readComicMemoryEvidence(item.evidence)
      if (item.basis === "script_evidence" && !evidence.length || item.basis === "legacy_adopted" && evidence.length) fail("连载事实依据不正确。")
      provenance = { basis: item.basis, evidence }
    }
    return { key, value: text(item.value, 500), ...(item.episodeIndex === undefined ? {} : { episodeIndex: item.episodeIndex }), ...provenance }
  })
}
export const comicSourceDigest = value => {
  const sorted = item => Array.isArray(item) ? item.map(sorted) : item && typeof item === "object"
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, sorted(item[key])])) : item
  return createHash("sha256").update(JSON.stringify(sorted(value))).digest("hex")
}
export const readComicMemoryDelta = value => {
  const version = value?.version === 2 ? 2 : 1
  const categories = ["characters", "relationships", "scenes", "props", "openedThreads", "resolvedThreads"]
  const fields = ["brief", ...categories, "handoff", ...(version === 2 ? ["version", "suggestions"] : [])]
  if (!value || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key))) fail("连载记忆必须包含完整的事实分类。")
  if (!Array.isArray(value.handoff) || value.handoff.length > 8) fail("下集承接项过多。")
  if (version === 2 && (!Array.isArray(value.suggestions) || value.suggestions.length > 8)) fail("推测与建议数量超出范围。")
  const result = { ...(version === 2 ? { version: 2 } : {}), brief: text(value.brief, 1600),
    ...Object.fromEntries(categories.map(key => [key, entries(value[key], 24, version === 2 ? "ranges" : "legacy")])),
    handoff: value.handoff.map(item => {
      if (version === 1) return text(item, 500)
      if (!item || Object.keys(item).length !== 2 || !Object.hasOwn(item, "value") || !Object.hasOwn(item, "evidence")) fail("下集承接事实字段不正确。")
      return { value: text(item.value, 500), evidence: readComicMemoryEvidenceRanges(item.evidence) }
    }), ...(version === 2 ? { suggestions: value.suggestions.map(item => text(item, 500)) } : {}) }
  if (serializedBytes(result) > 50000) fail("连载记忆增量超出当前存储容量。")
  return result
}
export const mergeComicMemory = ({ episodeIndex, previous, delta, source }) => {
  if (!Number.isSafeInteger(episodeIndex) || episodeIndex < 1 || episodeIndex > 10000 ||
    (episodeIndex === 1 ? previous !== null : previous?.episodeIndex !== episodeIndex - 1)) fail("前集承接记忆缺失或顺序已变化。")
  const update = readComicMemoryDelta(delta)
  const version = update.version === 2 || previous?.version === 2 ? 2 : 1
  if (update.version === 2 && source?.episodeIndex !== episodeIndex) fail("连载记忆正式剧本来源不正确。")
  // Validate every citation before building a snapshot. Return all bad paths
  // together so a correction can fix the complete delta without guessing or
  // choosing an arbitrary occurrence of a repeated line.
  const evidence = new Map(), issues = []
  if (update.version === 2) {
    for (const category of ["characters", "relationships", "scenes", "props", "openedThreads", "resolvedThreads", "handoff"]) {
      update[category].forEach((item, index) => {
        const bound = []
        item.evidence.forEach((citation, citationIndex) => {
          try { bound.push(...bindComicMemoryEvidence([citation], source)) }
          catch (error) {
            if (error?.code !== "STORYBOARD_CONFLICT" || !error.comicMemoryEvidenceReason) throw error
            issues.push({ path: `delta.${category}[${index}].evidence[${citationIndex}].quote`, reason: error.comicMemoryEvidenceReason })
          }
        })
        evidence.set(item, bound)
      })
    }
    if (issues.length) throw Object.assign(new Error("承接记忆证据引用未通过校验，请按正式剧本逐字修正，重复引用须补充上下文以唯一定位。"),
      { code: "STORYBOARD_CONFLICT", comicMemoryEvidenceIssues: issues })
  }
  const priorEntries = prior => entries(prior ?? [], 5000, previous?.version === 2 ? "bound" : "legacy")
    .map(item => version === 2 && previous?.version !== 2 ? { ...item, basis: "legacy_adopted", evidence: [] } : item)
  const changed = item => ({ key: item.key, value: item.value, episodeIndex,
    ...(version === 2 ? update.version === 2 ? { basis: "script_evidence", evidence: evidence.get(item) }
      : { basis: "legacy_adopted", evidence: [] } : {}) })
  const merge = (prior, changes) => {
    const result = new Map(priorEntries(prior).map(item => [keyOf(item.key), item]))
    for (const item of changes) result.set(keyOf(item.key), changed(item))
    if (result.size > 5000) fail("项目记忆容量已满，请先整理已完成线索。")
    return [...result.values()]
  }
  const open = new Map(priorEntries(previous?.openThreads).map(item => [keyOf(item.key), item]))
  for (const item of update.resolvedThreads) open.delete(keyOf(item.key))
  for (const item of update.openedThreads) open.set(keyOf(item.key), changed(item))
  if (open.size > 5000) fail("项目记忆容量已满，请先整理已完成线索。")
  const handoff = version === 1 ? update.handoff : update.handoff.map(item => update.version === 2
    ? { value: item.value, basis: "script_evidence", evidence: evidence.get(item) }
    : { value: item, basis: "legacy_adopted", evidence: [] })
  const snapshot = { version, episodeIndex, brief: update.brief,
    ...Object.fromEntries(["characters", "relationships", "scenes", "props"].map(key => [key, merge(previous?.[key], update[key])])),
    openThreads: [...open.values()], resolvedThreads: merge(previous?.resolvedThreads, update.resolvedThreads), handoff,
    ...(version === 2 ? { suggestions: update.suggestions ?? [] } : {}) }
  if (serializedBytes(snapshot) > 300000) fail("连载记忆超出当前模型上下文容量。")
  return snapshot
}
export const renderComicMemory = snapshot => {
  const labels = { characters: "人物状态", relationships: "关系状态", scenes: "场景状态", props: "道具归属", openThreads: "未解线索", resolvedThreads: "已解线索" }
  return [`# 第 ${snapshot.episodeIndex} 集承接记忆`, snapshot.brief,
    ...Object.entries(labels).map(([key, label]) => `## ${label}\n${snapshot[key].map(item => `- ${item.key}：${item.value}`).join("\n") || "（无）"}`),
    `## 下集承接\n${snapshot.handoff.map(item => `- ${typeof item === "string" ? item : item.value}`).join("\n") || "（无）"}`,
    ...(snapshot.version === 2 ? [`## 推测与建议（并非已发生事实）\n${snapshot.suggestions.map(item => `- ${item}`).join("\n") || "（无）"}`] : [])].join("\n\n")
}
