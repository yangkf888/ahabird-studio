import { MAX_COMIC_SHOT_SECONDS } from "../../shared/comic-shot-duration.js"
const RATIOS = new Set(["1:1", "3:4", "4:3", "9:16", "16:9"])
const SUBJECT_TYPES = new Set(["character", "scene", "prop"])
const SYNC_SOURCES = new Set(["initial-extract", "manual-rebuild", "ai-restructure", "undo-ai-restructure"])
const ROOT_FIELDS = new Set([
  "schemaVersion", "inputKind", "extractionMode", "assistOptions", "scriptTitle",
  "chapterSummary", "scriptContent", "visualAnchors", "sceneOutline", "analysisSummary",
  "suggestedShotCount", "shotDurationSeconds", "suggestedLanguage", "suggestedAspectRatio",
  "suggestedSplitMode", "stylePresetId", "stylePresetTitle", "suggestedSubjects",
  "sourceSubjectBlueprints", "structureSync"
])

const isPlainObject = (value) =>
  Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype)
const exactFields = (value, fields) =>
  isPlainObject(value) && Object.keys(value).length === fields.size && Object.keys(value).every((field) => fields.has(field))

const readText = (value, label, maxLength, { empty = false, multiline = false, unicode = false, preserveWhitespace = false } = {}) => {
  if (
    typeof value !== "string" || !preserveWhitespace && value !== value.trim() || (!empty && value.length === 0) ||
    (unicode ? Array.from(value).length : value.length) > maxLength || Array.from(value).some((character) => {
      const point = character.codePointAt(0)
      return (point <= 31 && !(multiline && [9, 10, 13].includes(point))) || point === 127 || unicode && point >= 0xd800 && point <= 0xdfff
    })
  ) throw new TypeError(`${label} must be safe bounded text`)
  return value
}

const readTextArray = (value, label, { maximum, itemLength, allowEmpty = true, multiline = false } = {}) => {
  if (!Array.isArray(value) || value.length > maximum || (!allowEmpty && value.length === 0)) {
    throw new TypeError(`${label} must be a bounded array`)
  }
  const items = []
  const seen = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw new TypeError(`${label} must be dense`)
    const item = readText(value[index], `${label}[${index}]`, itemLength, { multiline })
    if (seen.has(item)) throw new TypeError(`${label} must be unique`)
    seen.add(item)
    items.push(item)
  }
  return Object.freeze(items)
}

const readPositiveInteger = (value, label, { nullable = false, maximum = Number.MAX_SAFE_INTEGER } = {}) => {
  if (nullable && value === null) return null
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new TypeError(`${label} must be a bounded positive integer`)
  }
  return value
}

const readSceneOutline = (value) => {
  if (!Array.isArray(value) || value.length > 200) throw new TypeError("sceneOutline must be bounded")
  const scenes = []
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw new TypeError("sceneOutline must be dense")
    const scene = value[index]
    if (!exactFields(scene, new Set([
      "sceneTitle", "dramaticGoal", "locationHint", "characterFocus", "propFocus", "estimatedShots"
    ]))) throw new TypeError("sceneOutline item is invalid")
    scenes.push(Object.freeze({
      sceneTitle: readText(scene.sceneTitle, "sceneTitle", 200),
      dramaticGoal: readText(scene.dramaticGoal, "dramaticGoal", 2000, { empty: true, multiline: true }),
      locationHint: readText(scene.locationHint, "locationHint", 500, { empty: true, multiline: true }),
      characterFocus: readTextArray(scene.characterFocus, "characterFocus", { maximum: 64, itemLength: 200 }),
      propFocus: readTextArray(scene.propFocus, "propFocus", { maximum: 64, itemLength: 200 }),
      estimatedShots: readPositiveInteger(scene.estimatedShots, "estimatedShots", { nullable: true, maximum: 1000 })
    }))
  }
  return Object.freeze(scenes)
}

const readSuggestedSubjects = (value) => {
  if (!exactFields(value, new Set(["characters", "scenes", "props"]))) {
    throw new TypeError("suggestedSubjects is invalid")
  }
  return Object.freeze({
    characters: readTextArray(value.characters, "suggestedSubjects.characters", { maximum: 128, itemLength: 200 }),
    scenes: readTextArray(value.scenes, "suggestedSubjects.scenes", { maximum: 128, itemLength: 200 }),
    props: readTextArray(value.props, "suggestedSubjects.props", { maximum: 128, itemLength: 200 })
  })
}

const readBlueprintArray = (value, type) => {
  if (!Array.isArray(value) || value.length > 128) throw new TypeError("subject blueprints must be bounded")
  const items = []
  const names = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw new TypeError("subject blueprints must be dense")
    const item = value[index]
    if (!exactFields(item, new Set([
      "type", "name", "description", "prompt", "tags", "sourceEvidence", "relatedSceneTitles"
    ])) || !SUBJECT_TYPES.has(item.type) || item.type !== type) {
      throw new TypeError("subject blueprint item is invalid")
    }
    const name = readText(item.name, "blueprint.name", 200)
    if (names.has(name)) throw new TypeError("subject blueprint names must be unique")
    names.add(name)
    items.push(Object.freeze({
      type,
      name,
      description: readText(item.description, "blueprint.description", 5000, { empty: true, multiline: true }),
      prompt: readText(item.prompt, "blueprint.prompt", 20_000, { empty: true, multiline: true }),
      tags: readTextArray(item.tags, "blueprint.tags", { maximum: 32, itemLength: 100 }),
      sourceEvidence: readText(item.sourceEvidence, "blueprint.sourceEvidence", 5000, { empty: true, multiline: true }),
      relatedSceneTitles: readTextArray(item.relatedSceneTitles, "blueprint.relatedSceneTitles", { maximum: 64, itemLength: 200 })
    }))
  }
  return Object.freeze(items)
}

const readBlueprintGroups = (value) => {
  if (!exactFields(value, new Set(["characters", "scenes", "props"]))) {
    throw new TypeError("sourceSubjectBlueprints is invalid")
  }
  return Object.freeze({
    characters: readBlueprintArray(value.characters, "character"),
    scenes: readBlueprintArray(value.scenes, "scene"),
    props: readBlueprintArray(value.props, "prop")
  })
}

const readStructureSync = (value) => {
  if (value === null) return null
  if (!exactFields(value, new Set([
    "source", "scriptTitle", "scriptContent", "suggestedShotCount", "shotDurationSeconds"
  ])) || !SYNC_SOURCES.has(value.source)) throw new TypeError("structureSync is invalid")
  return Object.freeze({
    source: value.source,
    scriptTitle: readText(value.scriptTitle, "structureSync.scriptTitle", 200, { unicode: true }),
    scriptContent: readText(value.scriptContent, "structureSync.scriptContent", 500_000, { empty: true, multiline: true, unicode: true, preserveWhitespace: true }),
    suggestedShotCount: readPositiveInteger(value.suggestedShotCount, "structureSync.suggestedShotCount", { nullable: true, maximum: 1000 }),
    shotDurationSeconds: readPositiveInteger(value.shotDurationSeconds, "structureSync.shotDurationSeconds", { maximum: MAX_COMIC_SHOT_SECONDS })
  })
}

export const readStoryboardScriptDocumentContent = (value) => {
  if (!exactFields(value, ROOT_FIELDS) || value.schemaVersion !== 1) {
    throw new TypeError("Storyboard Script Document must use the exact schema")
  }
  if (!["chapter-source", "script-draft"].includes(value.inputKind)) {
    throw new TypeError("Storyboard Script Document inputKind is invalid")
  }
  const aspectRatio = readText(value.suggestedAspectRatio, "suggestedAspectRatio", 16)
  if (!RATIOS.has(aspectRatio)) throw new TypeError("suggestedAspectRatio is invalid")
  const stylePresetId = readText(value.stylePresetId, "stylePresetId", 64)
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(stylePresetId)) {
    throw new TypeError("stylePresetId is invalid")
  }
  return Object.freeze({
    schemaVersion: 1,
    inputKind: value.inputKind,
    extractionMode: readText(value.extractionMode, "extractionMode", 200),
    assistOptions: readTextArray(value.assistOptions, "assistOptions", { maximum: 16, itemLength: 200 }),
    scriptTitle: readText(value.scriptTitle, "scriptTitle", 200, { unicode: true }),
    chapterSummary: readText(value.chapterSummary, "chapterSummary", 5000, { empty: true, multiline: true }),
    scriptContent: readText(value.scriptContent, "scriptContent", 500_000, { empty: true, multiline: true, unicode: true, preserveWhitespace: true }),
    visualAnchors: readTextArray(value.visualAnchors, "visualAnchors", { maximum: 128, itemLength: 500 }),
    sceneOutline: readSceneOutline(value.sceneOutline),
    analysisSummary: readTextArray(value.analysisSummary, "analysisSummary", {
      maximum: 128, itemLength: 2000, multiline: true
    }),
    suggestedShotCount: readPositiveInteger(value.suggestedShotCount, "suggestedShotCount", { nullable: true, maximum: 1000 }),
    shotDurationSeconds: readPositiveInteger(value.shotDurationSeconds, "shotDurationSeconds", { maximum: MAX_COMIC_SHOT_SECONDS }),
    suggestedLanguage: readText(value.suggestedLanguage, "suggestedLanguage", 64),
    suggestedAspectRatio: aspectRatio,
    suggestedSplitMode: readText(value.suggestedSplitMode, "suggestedSplitMode", 200),
    stylePresetId,
    stylePresetTitle: readText(value.stylePresetTitle, "stylePresetTitle", 200),
    suggestedSubjects: readSuggestedSubjects(value.suggestedSubjects),
    sourceSubjectBlueprints: readBlueprintGroups(value.sourceSubjectBlueprints),
    structureSync: readStructureSync(value.structureSync)
  })
}
