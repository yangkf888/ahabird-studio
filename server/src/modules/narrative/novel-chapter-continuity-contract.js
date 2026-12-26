const invalid = () => { throw Object.assign(new TypeError("前章连续性公开事实不完整。"), { code: "NOVEL_UNAVAILABLE" }) }
const exact = (value, fields) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== fields.length || !fields.every(field => {
    const d = Object.getOwnPropertyDescriptor(value, field); return d?.enumerable && Object.hasOwn(d, "value")
  })) invalid()
}
const uuid = value => { if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)) invalid() }
const integer = (value, minimum, maximum) => { if (!Number.isSafeInteger(value) || value < minimum || value > maximum) invalid() }
const label = (value, maximum) => {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || Array.from(value).length > maximum) invalid()
  for (const char of value) { const n = char.codePointAt(0); if (n < 32 || n === 127 || n >= 0xd800 && n <= 0xdfff) invalid() }
}
const dense = (value, length) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length !== length || Reflect.ownKeys(value).length !== length + 1) invalid()
  for (let i = 0; i < length; i++) { const d = Object.getOwnPropertyDescriptor(value, String(i)); if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid() }
}
const artifact = (value, documentId, kind, identities) => {
  exact(value, ["artifactId", "revisionId", "revisionNumber", "documentId", "nodeId", "title", "kind"])
  uuid(value.artifactId); uuid(value.revisionId); integer(value.revisionNumber, 1, Number.MAX_SAFE_INTEGER)
  if (value.documentId !== documentId || value.kind !== kind || identities.artifacts.has(value.artifactId) || identities.revisions.has(value.revisionId)) invalid()
  label(value.nodeId, 128); label(value.title, 200)
  identities.artifacts.add(value.artifactId); identities.revisions.add(value.revisionId)
}
const coverage = (value, nearest) => {
  exact(value, ["sourceCharacters", "includedCharacters", "complete", "ranges"])
  integer(value.sourceCharacters, 20, 500000)
  const total = value.sourceCharacters, maximum = nearest ? 1920 : 720
  const expected = total <= maximum ? [{ start: 0, end: total }] : nearest ? [{ start: 0, end: 320 }, { start: total - 1600, end: total }] : [{ start: total - 720, end: total }]
  if (value.includedCharacters !== Math.min(total, maximum) || value.complete !== (total <= maximum)) invalid()
  dense(value.ranges, expected.length)
  value.ranges.forEach((range, i) => { exact(range, ["start", "end"]); if (range.start !== expected[i].start || range.end !== expected[i].end) invalid() })
}
export const readNovelContinuityView = (value, documentId, chapterIndex) => {
  uuid(documentId); integer(chapterIndex, 2, 200); exact(value, ["previousMemory", "priorProse"])
  const identities = { artifacts: new Set(), revisions: new Set(), confirmations: new Set() }
  const memory = value.previousMemory
  exact(memory, ["chapterIndex", "confirmationId", "ledgerRevisionId", "artifact"])
  if (memory.chapterIndex !== chapterIndex - 1) invalid()
  uuid(memory.confirmationId); uuid(memory.ledgerRevisionId); identities.confirmations.add(memory.confirmationId)
  artifact(memory.artifact, documentId, "brief", identities)
  const length = chapterIndex === 2 ? 1 : 2
  dense(value.priorProse, length)
  value.priorProse.forEach((prose, i) => {
    exact(prose, ["chapterIndex", "proseConfirmationId", "artifact", "coverage"])
    if (prose.chapterIndex !== chapterIndex - length + i) invalid()
    uuid(prose.proseConfirmationId)
    if (identities.confirmations.has(prose.proseConfirmationId)) invalid()
    identities.confirmations.add(prose.proseConfirmationId)
    artifact(prose.artifact, documentId, "document", identities); coverage(prose.coverage, i === length - 1)
  })
  return value
}
export const readNovelPreviousChapterView = (value, documentId, chapterIndex) => {
  uuid(documentId); integer(chapterIndex, 2, 200); exact(value, ["availability", "sources"])
  if (!["ready", "needs_prose", "needs_prose_confirmation", "needs_memory", "needs_current_memory"].includes(value.availability)) invalid()
  if (value.availability === "ready") readNovelContinuityView(value.sources, documentId, chapterIndex)
  else if (value.sources !== null) invalid()
  return value
}
