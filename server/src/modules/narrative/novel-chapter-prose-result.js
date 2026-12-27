const invalid = () => { throw Object.assign(new TypeError("章节正文结果不符合契约。"), { code: "NOVEL_RESULT_INVALID" }) }
export const novelChapterLengthBounds = targetWordsPerChapter => {
  if (!Number.isSafeInteger(targetWordsPerChapter) || targetWordsPerChapter < 200 || targetWordsPerChapter > 20000) invalid()
  return Object.freeze({ minimum: Math.ceil(targetWordsPerChapter * 0.8), maximum: Math.floor(targetWordsPerChapter * 1.2) })
}
export const readNovelChapterProseResult = (value, { targetWordsPerChapter = null } = {}) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== 1) invalid()
  const field = Object.getOwnPropertyDescriptor(value, "text")
  if (!field?.enumerable || !Object.hasOwn(field, "value") || typeof field.value !== "string" || !field.value.trim()) invalid()
  let count = 0
  for (const char of field.value) {
    const n = char.codePointAt(0)
    if (++count > 500000 || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n)) invalid()
  }
  if (targetWordsPerChapter !== null) {
    const bounds = novelChapterLengthBounds(targetWordsPerChapter)
    if (count < bounds.minimum || count > bounds.maximum) invalid()
  }
  return Object.freeze({ text: field.value })
}
