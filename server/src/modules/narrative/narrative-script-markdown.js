import { readComicEpisodeProductionPlan } from "../../shared/comic-episode-production-plan.js"
import { readStoryboardScriptDocumentContent } from "../storyboards/storyboard-script-document.js"

const MODES = Object.freeze({ scene: "按场次提炼", rhythm: "按节奏提炼", relationship: "按角色关系提炼" })
const ASSISTS = Object.freeze({ "scene-notes": "自动补全场景说明", relationships: "自动提取角色关系",
  "preserve-narration": "优先保留原文旁白" })
const RATIOS = new Set(["1:1", "3:4", "4:3", "9:16", "16:9"])
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const fieldLinePattern = labels => new RegExp(`^\\s*(?:[-*]\\s*)?(?:${labels.map(escapeRegExp).join("|")})[：:]\\s*(.*)$`, "iu")
const hasFieldLine = (value, labels) => {
  const pattern = fieldLinePattern(labels)
  return value.split(/\r?\n/u).some(line => pattern.test(line))
}
const hasLabeledField = (value, labels) => new RegExp(
  `^\\s*(?:[-*]\\s*)?(?:${labels.map(escapeRegExp).join("|")})\\s*[：:]\\s*\\S+`, "imu").test(value)
const sectionBody = (markdown, patterns) => {
  const lines = markdown.split(/\r?\n/u)
  let start = -1, startLevel = 0
  for (let index = 0; index < lines.length; index += 1) {
    const heading = /^(#{1,6})\s+(.+)$/u.exec(lines[index])
    if (heading && patterns.some(pattern => pattern.test(heading[2]))) {
      start = index + 1; startLevel = heading[1].length; break
    }
  }
  if (start === -1) return ""
  const body = []
  for (let index = start; index < lines.length; index += 1) {
    const heading = /^(#{1,6})\s+/u.exec(lines[index])
    if (heading && heading[1].length <= startLevel) break
    body.push(lines[index])
  }
  return body.join("\n").trim()
}
const firstUsefulLine = value => value.split(/\r?\n/u).map(line => line.replace(/^[-*]\s*/u, "").trim()).find(Boolean) ?? ""
const parseList = value => value.split(/\r?\n/u).map(line => line.trim())
  .filter(line => /^[-*]\s+/u.test(line) || /^\d+[.、]\s+/u.test(line))
  .map(line => line.replace(/^[-*]\s+/u, "").replace(/^\d+[.、]\s+/u, "").trim()).filter(Boolean)
const parseLabel = (value, labels) => {
  for (const label of labels) {
    const match = new RegExp(`${escapeRegExp(label)}[：:]\\s*([^\\n]+)`, "u").exec(value)
    if (match?.[1]) return match[1].trim()
  }
  return undefined
}
const parseNames = value => {
  if (!value) return undefined
  const names = value.split(/[、,，/]/u).map(item => item.trim()).filter(Boolean)
  return names.length ? names : undefined
}
export const parseNarrativeScriptScenes = markdown => {
  const scenes = []
  let current = null
  for (const line of markdown.split(/\r?\n/u)) {
    const heading = /^(#{2,4})\s*(场次\s*\d+|场景\s*\d+|镜头段落\s*\d+|Beat\s*\d+)[｜|:：\s]*(.*)$/iu.exec(line)
    if (heading) {
      if (current) scenes.push({ title: current.title, body: current.body.join("\n").trim() })
      current = { title: heading[3]?.trim() ? `${heading[2].trim()}｜${heading[3].trim()}` : heading[2].trim(), body: [] }
    } else if (current) current.body.push(line)
  }
  if (current) scenes.push({ title: current.title, body: current.body.join("\n").trim() })
  return scenes
}

export const narrativeScriptValidationIssues = (markdown, { productionPlan } = {}) => {
  const issues = []
  const add = (code, path, message) => issues.push(Object.freeze({ code, path: `scriptMarkdown.${path}`, message }))
  if (!/^#\s+.+/mu.test(markdown)) add("SCRIPT_TITLE_MISSING", "title", "缺少一级标题；仅补全前置标题，保留已有场次正文。")
  if (!/一句话摘要|章节摘要|故事摘要/u.test(markdown)) add("SCRIPT_SUMMARY_MISSING", "summary", "缺少摘要区块；仅补全来源支持的摘要，保留已有场次正文。")
  const scenes = parseNarrativeScriptScenes(markdown)
  const plan = readComicEpisodeProductionPlan(productionPlan ?? null)
  if (plan && scenes.length !== plan.targetShotCount) add("SCRIPT_PRODUCTION_SCENE_COUNT", "scenes.count", `本集计划${plan.targetDurationSeconds}秒、每镜精确${plan.shotDurationSeconds}秒，共${plan.targetShotCount}场/镜（计划实际${plan.plannedDurationSeconds}秒）；当前${scenes.length}场。请在既定来源内合并或组织剧情节拍，不改变时长预算。`)
  if (!scenes.length) add("SCRIPT_SCENES_MISSING", "document", "缺少可解析场次区块；依据本集确切来源整理场次标题与既有正文，不增加其他剧集。")
  if (!/剧本正文|画面推进|生产剧本|制作稿/u.test(markdown) && !scenes.length) add("SCRIPT_BODY_MISSING", "document", "缺少剧本正文或画面推进。")
  for (const [index, scene] of scenes.entries()) {
    if (!hasLabeledField(scene.body, ["戏剧目标", "场次目标", "目标"])) add("SCRIPT_SCENE_GOAL_MISSING", `scenes[${index}].goal`, `${scene.title} 缺少戏剧目标；仅补齐本场次目标，保留其他场次。`)
    if (!hasFieldLine(scene.body, ["画面推进"])) add("SCRIPT_SCENE_MOVEMENT_MISSING", `scenes[${index}].movement`, `${scene.title} 缺少画面推进；仅修正本场次的对应字段，保留其他场次。`)
  }
  return Object.freeze(issues)
}
export const validateNarrativeScriptMarkdown = markdown => Object.freeze(narrativeScriptValidationIssues(markdown).map(issue => issue.message))

const parse = markdown => {
  const title = markdown.split(/\r?\n/u).map(line => (/^#\s+(.+)$/u.exec(line)?.[1] ?? "").trim()).find(Boolean) || "未命名剧本"
  const summary = firstUsefulLine(sectionBody(markdown, [/一句话摘要/u, /章节摘要/u, /故事摘要/u])) || firstUsefulLine(markdown) || "摘要待补充"
  const anchors = parseList(sectionBody(markdown, [/可视化锚点/u, /视觉锚点/u, /视觉资产/u])).slice(0, 12)
  const scenes = parseNarrativeScriptScenes(markdown).map(scene => ({ sceneTitle: scene.title,
    dramaticGoal: parseLabel(scene.body, ["戏剧目标", "场次目标", "目标"]) ?? firstUsefulLine(scene.body) ?? "待确认",
    locationHint: parseLabel(scene.body, ["地点", "场景状态", "场景", "位置"]) ?? "",
    characterFocus: parseNames(parseLabel(scene.body, ["出场主体", "角色", "人物"])) ?? [],
    propFocus: parseNames(parseLabel(scene.body, ["场景/道具", "道具", "关键道具"])) ?? [], estimatedShots: null }))
  return { title, summary, anchors, scenes }
}

export const materializeNarrativeScriptMarkdown = ({ markdown, input } = {}) => {
  const count = typeof markdown === "string" ? Array.from(markdown).length : 0
  if (typeof markdown !== "string" || markdown !== markdown.trim() || count < 200 || count > 500_000 ||
    Array.from(markdown).some(character => { const point = character.codePointAt(0); return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127 }) ||
    !input || !Object.hasOwn(MODES, input.extractionMode) || !Array.isArray(input.assistOptions) ||
    input.assistOptions.some(option => !Object.hasOwn(ASSISTS, option)) || new Set(input.assistOptions).size !== input.assistOptions.length ||
    !RATIOS.has(input.outputRatio)) throw new TypeError("Narrative Script Markdown is invalid")
  const productionPlan = readComicEpisodeProductionPlan(input.productionPlan ?? null)
  const issues = narrativeScriptValidationIssues(markdown, { productionPlan })
  if (issues.length) throw Object.assign(new TypeError(`Narrative Script Markdown failed validation: ${issues.map(item => item.message).join("; ")}`), { path: issues[0].path })
  const value = parse(markdown)
  return readStoryboardScriptDocumentContent({ schemaVersion: 1, inputKind: "chapter-source",
    extractionMode: MODES[input.extractionMode], assistOptions: input.assistOptions.map(option => ASSISTS[option]),
    scriptTitle: value.title, chapterSummary: value.summary, scriptContent: markdown, visualAnchors: value.anchors,
    sceneOutline: value.scenes, analysisSummary: [], suggestedShotCount: productionPlan?.targetShotCount ?? null, shotDurationSeconds: productionPlan?.shotDurationSeconds ?? 5,
    suggestedLanguage: "中文", suggestedAspectRatio: input.outputRatio, suggestedSplitMode: MODES[input.extractionMode],
    stylePresetId: "custom", stylePresetTitle: "自定义", suggestedSubjects: { characters: [], scenes: [], props: [] },
    sourceSubjectBlueprints: { characters: [], scenes: [], props: [] }, structureSync: { source: "initial-extract",
      scriptTitle: value.title, scriptContent: markdown, suggestedShotCount: productionPlan?.targetShotCount ?? null, shotDurationSeconds: productionPlan?.shotDurationSeconds ?? 5 } })
}
