const invalid = path => { throw Object.assign(new TypeError("承接记忆证据不属于已确认正文的确切区间。"), { code: "NOVEL_RESULT_INVALID", path }) }
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const exact = (value, fields, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== fields.length ||
    !fields.every(key => { const d = Object.getOwnPropertyDescriptor(value, key); return d?.enumerable && Object.hasOwn(d, "value") })) invalid(path)
}
const sourceFields = ["documentId", "chapterIndex", "proseConfirmationId", "artifactId", "revisionId"]
const readSource = (source, path) => {
  if (!sourceFields.filter(key => key !== "chapterIndex").every(key => uuid(source[key])) ||
    !Number.isSafeInteger(source.chapterIndex) || source.chapterIndex < 1 || source.chapterIndex > 200) invalid(path)
  return Object.fromEntries(sourceFields.map(key => [key, source[key]]))
}
const read = (value, bound, path, allowEmpty) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1 ||
    value.length > 4 || !allowEmpty && !value.length) invalid(path)
  return Array.from({ length: value.length }, (_, i) => {
    const d = Object.getOwnPropertyDescriptor(value, String(i)); if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(path)
    const item = d.value, quoteOnly = !bound && item && !Object.hasOwn(item, "start") && !Object.hasOwn(item, "end")
    exact(item, quoteOnly ? ["quote"] : [...(bound ? sourceFields : []), "start", "end", "quote"], `${path}[${i}]`)
    if (typeof item.quote !== "string" || !item.quote.trim()) invalid(`${path}[${i}]`)
    const quotePoints = Array.from(item.quote)
    if (quotePoints.length > 2000 || quotePoints.some(char => { const n = char.codePointAt(0); return n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n) })) invalid(`${path}[${i}]`)
    if (quoteOnly) return { quote: item.quote }
    if (!Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) || item.start < 0 || item.end <= item.start || item.end > 500000 ||
      quotePoints.length !== item.end - item.start) invalid(`${path}[${i}]`)
    return { ...(bound ? readSource(item, path) : {}), start: item.start, end: item.end, quote: item.quote }
  })
}
export const readNovelMemoryEvidenceRanges = (value, path = "evidence") => read(value, false, path, false)
export const readNovelMemoryEvidence = (value, path = "evidence") => read(value, true, path, true)
export const bindNovelMemoryEvidence = (value, source) => {
  exact(source, [...sourceFields, "text"], "evidenceSource")
  const identity = readSource(source, "evidenceSource")
  if (typeof source.text !== "string") invalid("evidenceSource.text")
  let points
  return readNovelMemoryEvidenceRanges(value).map(item => {
    if (!Object.hasOwn(item, "start")) {
      const offset = source.text.indexOf(item.quote)
      // Advance by one UTF-16 unit to include overlapping literal matches.
      // Valid Unicode quotes never start in the middle of a surrogate pair.
      if (offset < 0 || source.text.indexOf(item.quote, offset + 1) !== -1) invalid("evidence.quote")
      const start = Array.from(source.text.slice(0, offset)).length, end = start + Array.from(item.quote).length
      if (end > 500000) invalid("evidence.quote")
      return { ...identity, start, end, quote: item.quote }
    }
    points ??= Array.from(source.text)
    if (item.end > points.length || points.slice(item.start, item.end).join("") !== item.quote) invalid("evidence.quote")
    return { ...identity, ...item }
  })
}
export const novelMemoryEvidenceEntries = snapshot => snapshot.ledger.version === 2 ? [
  { field: "brief_zh", key: null, basis: snapshot.ledger.brief_basis, evidence: snapshot.ledger.brief_evidence },
  ...["character_states", "relationship_states", "prop_states", "open_threads", "recently_resolved_threads"]
    .flatMap(field => snapshot.ledger[field].map(item => ({ field, key: item.key, basis: item.basis, evidence: item.evidence })))
] : []
