const invalid = () => { throw Object.assign(new TypeError("重规划要求或原章节版本不正确。"), { code: "NOVEL_VALIDATION_ERROR" }) }
const exact = (value, keys) => value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
export const readNovelReplanInstruction = value => {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > 2000 || Array.from(value).some(char => {
    const code = char.codePointAt(0); return code === 127 || code >= 0xd800 && code <= 0xdfff || code < 32 && ![9, 10, 13].includes(code)
  })) invalid()
  return value
}
const readBaseCards = (value, startChapter, endChapter) => {
  if (!Array.isArray(value) || value.length !== endChapter - startChapter + 1 || value.length < 1 || value.length > 3) invalid()
  const identities = new Set()
  return Array.from(value, (card, index) => {
    if (!exact(card, ["chapterIndex", "sourceTaskId", "artifactId", "revisionId", "sourceReviewId"]) || card.chapterIndex !== startChapter + index ||
      ![card.sourceTaskId, card.artifactId, card.revisionId].every(uuid) || card.sourceReviewId !== null || identities.has(card.artifactId)) invalid()
    identities.add(card.artifactId)
    return { ...card }
  })
}
export const readNovelChapterReplan = (value, startChapter, endChapter) => {
  if (!exact(value, ["instruction", "baseCards"])) invalid()
  return { instruction: readNovelReplanInstruction(value.instruction), baseCards: readBaseCards(value.baseCards, startChapter, endChapter) }
}
export const readNovelChapterReplanReference = (value, startChapter, endChapter) => {
  if (!exact(value, ["instructionDigest", "baseCards"]) || typeof value.instructionDigest !== "string" || !/^[a-f0-9]{64}$/u.test(value.instructionDigest)) invalid()
  return { instructionDigest: value.instructionDigest, baseCards: readBaseCards(value.baseCards, startChapter, endChapter) }
}
