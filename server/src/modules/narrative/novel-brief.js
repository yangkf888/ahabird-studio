const FIELDS = ["schemaVersion", "startMode", "premise", "genre", "genreTags", "lockedCanon", "userOutline",
  "targetChapters", "targetWordsPerChapter", "writingStyle", "specialRequirements", "creativeOptions"]
const OPTIONS = Object.freeze({ protagonistArchetype: "普通人成长", protagonistGender: "不限", openingHook: "危机突发", coreDrive: "逆袭成长",
  growthMode: "逐级升级", worldScale: "城市与周边", emotionalArc: "伙伴羁绊", storyTone: "高燃爽感", oppositionMode: "强敌持续压迫",
  twistStrategy: "递进揭密", payoffMode: "智谋破局", narrativePerspective: "第三人称限知", endingType: "圆满收束", proseStyle: "画面动作型",
  chapterPacing: "紧凑推进", dialogueStyle: "对白与动作均衡" })
const invalid = () => Object.assign(new Error("小说创作简报参数不正确。"), { code: "NOVEL_VALIDATION_ERROR" })
const exact = (value, fields) => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
const text = (value, maximum, minimum = 0) => {
  if (typeof value !== "string") throw invalid()
  const clean = value.trim(), characters = Array.from(clean)
  if (characters.length < minimum || characters.length > maximum || characters.some(char => {
    const point = char.codePointAt(0)
    return point < 32 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xD800 && point <= 0xDFFF
  })) throw invalid()
  return clean
}
const integer = (value, minimum, maximum) => {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw invalid()
  return value
}
export const defaultNovelCreativeOptions = () => ({ ...OPTIONS })
// Chapter pacing can describe several beats, unlike the short preference labels.
export const NOVEL_CHAPTER_PACING_LIMIT = 500
const optionLimit = key => key === "chapterPacing" ? NOVEL_CHAPTER_PACING_LIMIT : key === "protagonistGender" ? 40 : 80
export const readNovelBrief = value => {
  if (!exact(value, FIELDS) || value.schemaVersion !== 1 || !["idea", "setup", "outline", "continuation"].includes(value.startMode) ||
    !exact(value.creativeOptions, Object.keys(OPTIONS)) || !Array.isArray(value.genreTags) || value.genreTags.length > 30) throw invalid()
  const tags = []
  for (let index = 0; index < value.genreTags.length; index++) {
    if (!Object.hasOwn(value.genreTags, index)) throw invalid()
    const tag = text(value.genreTags[index], 40, 1)
    if (tags.includes(tag)) throw invalid()
    tags.push(tag)
  }
  return Object.freeze({ schemaVersion: 1, startMode: value.startMode, premise: text(value.premise, 20000, 10), genre: text(value.genre, 80, 1),
    genreTags: Object.freeze(tags), lockedCanon: text(value.lockedCanon, 5000), userOutline: text(value.userOutline, 100000),
    targetChapters: integer(value.targetChapters, 1, 200), targetWordsPerChapter: integer(value.targetWordsPerChapter, 200, 20000),
    writingStyle: text(value.writingStyle, 2000), specialRequirements: text(value.specialRequirements, 3000),
    creativeOptions: Object.freeze(Object.fromEntries(Object.keys(OPTIONS).map(key => [key, text(value.creativeOptions[key], optionLimit(key))]))) })
}
