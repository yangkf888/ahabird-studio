import { subjectReferenceBoardInstruction } from "../../shared/subject-reference-board.js"

const SHORTCUT_INSTRUCTIONS = Object.freeze({
  "multi-view-subject": subjectReferenceBoardInstruction,
  "storyboard-sheet": "Create one coherent storyboard sheet with a strict readable panel grid. Preserve subject identity and continuity, and give every panel a distinct shot composition that follows the supplied narrative.",
  "product-white-grid": "Create one strict white-background 3x3 product contact sheet showing the same product from nine useful angles. Preserve shape, proportions, color, material, logo position, stitching, controls, and packaging details."
})
const STORYBOARD_STYLES = Object.freeze({
  auto: "Automatically match the storyboard style to the supplied subject and narrative.",
  ugc: "Use credible handheld UGC staging, natural light, and practical everyday composition.",
  commercial: "Use premium commercial art direction, refined lighting, and clean visual hierarchy.",
  comic: "Use comic-drama storyboard language, consistent characters, and clear emotional progression.",
  general: "Use a neutral production storyboard with accurate action and readable shot composition."
})
const STYLE_PRESETS = new Set([
  "cinematic", "documentary", "fashion-editorial", "analog-film", "commercial", "anime",
  "guofeng", "storybook", "watercolor", "oil-painting", "ink-wash", "colored-pencil",
  "flat-vector", "three-d-animation", "clay", "pixel-art", "cyberpunk", "surreal",
  "retro-poster", "isometric", "hong-kong-wuxia", "poetic-wuxia", "realistic-wuxia",
  "xianxia-animation", "chinese-3d", "urban-anime", "chinese-cel", "gongbi", "dunhuang",
  "blue-green-shanshui", "folk-horror", "wasteland-anime", "healing-animation",
  "ink-wuxia-comic", "oriental-fantasy-game", "short-drama-realism", "costume-drama",
  "live-action-xianxia", "western-cinematic", "ancient-romance-anime", "urban-chase-anime",
  "hard-sci-fi", "chibi-3d"
])
const safeText = (value, label, { empty = false, maximum = 5_000 } = {}) => {
  if (typeof value !== "string" || value !== value.trim() || (!empty && !value) ||
    value.length > maximum || Array.from(value).some((character) => {
      const point = character.codePointAt(0)
      return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127
    })) throw new TypeError(`${label} is invalid`)
  return value
}

export const compileStoryboardSubjectImagePrompt = ({ prompt, shortcutId = null,
  storyboardStyleId = "auto", stylePresetId = null } = {}) => {
  const userPrompt = safeText(prompt, "Storyboard Subject prompt")
  if (shortcutId !== null && !Object.hasOwn(SHORTCUT_INSTRUCTIONS, shortcutId)) {
    throw new TypeError("Storyboard Subject shortcut is invalid")
  }
  if (!Object.hasOwn(STORYBOARD_STYLES, storyboardStyleId) ||
    (stylePresetId !== null && !STYLE_PRESETS.has(stylePresetId))) {
    throw new TypeError("Storyboard Subject style is invalid")
  }
  if (shortcutId === null && stylePresetId === null) return userPrompt
  const sections = []
  if (shortcutId) {
    sections.push(`Internal image layout instruction:\n${SHORTCUT_INSTRUCTIONS[shortcutId]}`)
    if (shortcutId === "storyboard-sheet") {
      sections.push(`Storyboard style instruction:\n${STORYBOARD_STYLES[storyboardStyleId]}`)
    }
  }
  if (stylePresetId) {
    sections.push(`Visual style preset instruction:\nUse ${stylePresetId.replaceAll("-", " ")} as the authoritative visual treatment while preserving all subject identity and layout constraints.`)
  }
  sections.push(`User subject prompt:\n${userPrompt}`)
  const compiled = sections.join("\n\n")
  if (compiled.length > 5_000) throw new TypeError("Storyboard Subject compiled prompt is too long")
  return compiled
}

export const isStoryboardSubjectImageShortcut = (value) => value === null ||
  Object.hasOwn(SHORTCUT_INSTRUCTIONS, value)
export const isStoryboardSubjectImageStoryboardStyle = (value) => Object.hasOwn(STORYBOARD_STYLES, value)
export const isStoryboardSubjectImageStylePreset = (value) => value === null || STYLE_PRESETS.has(value)

export const readStoryboardSubjectImageAdvancedSettings = (value = {}) => {
  const imagePromptShortcutId = value.imagePromptShortcutId ?? null
  const imageStoryboardStyleId = value.imageStoryboardStyleId ?? "auto"
  const imageStylePresetId = value.imageStylePresetId ?? null
  if (!isStoryboardSubjectImageShortcut(imagePromptShortcutId) ||
    !isStoryboardSubjectImageStoryboardStyle(imageStoryboardStyleId) ||
    !isStoryboardSubjectImageStylePreset(imageStylePresetId)) {
    throw new TypeError("Storyboard Subject Image advanced settings are invalid")
  }
  return Object.freeze({ imagePromptShortcutId, imageStoryboardStyleId, imageStylePresetId })
}

// Version 1 identifies the image-workflow transport format. Current layout
// instructions are shared with Agent workflows and the subject reference board.
export const imageWorkflowInstructionV1 = ({ shortcutId, storyboardStyleId }) => {
  if (!Object.hasOwn(SHORTCUT_INSTRUCTIONS, shortcutId) || !Object.hasOwn(STORYBOARD_STYLES, storyboardStyleId) ||
    (shortcutId !== "storyboard-sheet" && storyboardStyleId !== "auto")) throw new TypeError("Invalid image workflow")
  return `${SHORTCUT_INSTRUCTIONS[shortcutId]}${shortcutId === "storyboard-sheet" ? ` ${STORYBOARD_STYLES[storyboardStyleId]}` : ""}`
}
