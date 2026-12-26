// A written source chapter substitutes only its own missing plan card. Its exact
// adopted canonical revision is already part of the preceding confirmed memory.
const invalid = () => { throw Object.assign(new TypeError("滚动规划的来源正文身份不完整。"), { code: "NOVEL_VALIDATION_ERROR", path: "sourceProsePredecessors" }) }
const fields = ["chapterIndex", "proseConfirmationId", "artifactId", "revisionId", "sourceInputRevisionId", "sourceArtifactId", "sourceRevisionId"]
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
export const readNovelRollingSourcePredecessors = (value, { continuity, previousCards, startChapter, inputRevisionId = null }) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < 1 || value.length > 2 || Reflect.ownKeys(value).length !== value.length + 1) invalid()
  let last = 0
  const sources = Array.from(value, source => {
    if (!source || Object.getPrototypeOf(source) !== Object.prototype || Reflect.ownKeys(source).length !== fields.length || !fields.every(field => {
      const descriptor = Object.getOwnPropertyDescriptor(source, field); return descriptor?.enumerable && Object.hasOwn(descriptor, "value")
    }) || !Number.isInteger(source.chapterIndex) || source.chapterIndex <= last || fields.slice(1).some(field => !uuid(source[field])) ||
      inputRevisionId !== null && source.sourceInputRevisionId !== inputRevisionId) invalid()
    const prior = continuity?.priorProse.find(item => item.chapterIndex === source.chapterIndex)
    if (!prior || ["proseConfirmationId", "artifactId", "revisionId"].some(field => source[field] !== prior[field]) ||
      source.sourceArtifactId === source.artifactId || source.sourceRevisionId === source.revisionId) invalid()
    last = source.chapterIndex
    return Object.fromEntries(fields.map(field => [field, source[field]]))
  })
  const pair = [...previousCards, ...sources].map(item => item.chapterIndex).sort((a, b) => a - b)
  if (pair.length !== 2 || pair[0] !== startChapter - 2 || pair[1] !== startChapter - 1) invalid()
  return sources
}
