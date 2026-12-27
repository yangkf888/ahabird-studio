const fail = () => { throw Object.assign(new Error("连载记忆证据不属于本集正式剧本的确切区间。"), { code: "STORYBOARD_CONFLICT" }) }
const invalidQuote = reason => { throw Object.assign(new Error("连载记忆证据不属于本集正式剧本的确切区间。"),
  { code: "STORYBOARD_CONFLICT", comicMemoryEvidenceReason: reason }) }
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const fields = ["documentId", "episodeId", "episodeIndex", "episodeRevisionId", "scriptArtifactId", "scriptRevisionId"]
const exact = (value, names) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== names.length ||
    names.some(key => { const d = Object.getOwnPropertyDescriptor(value, key); return !d?.enumerable || !Object.hasOwn(d, "value") })) fail()
}
const identity = value => {
  if (!fields.filter(key => key !== "episodeIndex").every(key => uuid(value[key])) ||
    !Number.isSafeInteger(value.episodeIndex) || value.episodeIndex < 1 || value.episodeIndex > 10000) fail()
  return Object.fromEntries(fields.map(key => [key, value[key]]))
}
const read = (value, bound) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1 ||
    value.length > 4 || !bound && !value.length) fail()
  return Array.from({ length: value.length }, (_, index) => {
    const d = Object.getOwnPropertyDescriptor(value, String(index)); if (!d?.enumerable || !Object.hasOwn(d, "value")) fail()
    const item = d.value, quoteOnly = !bound && item && !Object.hasOwn(item, "start") && !Object.hasOwn(item, "end")
    exact(item, quoteOnly ? ["quote"] : [...(bound ? fields : []), "start", "end", "quote"])
    if (typeof item.quote !== "string" || !item.quote.trim()) fail()
    const points = Array.from(item.quote)
    if (points.length > 2000 || points.some(char => { const n = char.codePointAt(0); return n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n) })) fail()
    if (quoteOnly) return { quote: item.quote }
    if (!Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) || item.start < 0 || item.end <= item.start ||
      item.end > 500000 || points.length !== item.end - item.start) fail()
    return { ...(bound ? identity(item) : {}), start: item.start, end: item.end, quote: item.quote }
  })
}
export const readComicMemoryEvidenceRanges = value => read(value, false)
export const readComicMemoryEvidence = value => read(value, true)
// Only the formal script owner can supply source identity and text. Models send
// literal quotes (or strict codepoint ranges), never authoritative source IDs.
export const bindComicMemoryEvidence = (value, source) => {
  const owner = identity(source)
  if (typeof source.text !== "string") fail()
  let points
  return readComicMemoryEvidenceRanges(value).map(item => {
    if (!Object.hasOwn(item, "start")) {
      const offset = source.text.indexOf(item.quote)
      if (offset < 0) invalidQuote("quote_not_found")
      if (source.text.indexOf(item.quote, offset + 1) !== -1) invalidQuote("quote_ambiguous")
      const start = Array.from(source.text.slice(0, offset)).length, end = start + Array.from(item.quote).length
      if (end > 500000) fail()
      return { ...owner, start, end, quote: item.quote }
    }
    points ??= Array.from(source.text)
    if (item.end > points.length || points.slice(item.start, item.end).join("") !== item.quote) invalidQuote("range_mismatch")
    return { ...owner, ...item }
  })
}
