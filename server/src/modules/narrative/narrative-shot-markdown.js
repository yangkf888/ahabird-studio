import { MAX_COMIC_SHOT_SECONDS } from "../../shared/comic-shot-duration.js"
import { parseShotDocument, validateShotDocument } from "./narrative-artifact-document.js"
import { assertShotContinuityFits, readStoryboardShotCamera } from "../../shared/storyboard-shot-fields.js"

const RATIOS = new Set(["1:1", "3:4", "4:3", "9:16", "16:9"])
const invalid = (message, path) => Object.assign(new TypeError(message), { path })
const safe = (value, path, maximum, { empty = false } = {}) => {
  if (typeof value !== "string" || value !== value.trim() || (!empty && !value) ||
    Array.from(value).length > maximum || Array.from(value).some(character => {
      const point = character.codePointAt(0)
      return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127
    })) throw invalid("Narrative Shot field is invalid", path)
  return value
}
const sections = markdown => {
  const result = []; let current = null
  for (const line of markdown.split(/\r?\n/u)) {
    const match = /^(#{2,4})\s*(镜头\s*\d+)[｜|:：\s]*(.*)$/iu.exec(line)
    if (match) {
      if (current) result.push({ ...current, body: current.lines.join("\n").trim() })
      current = { title: match[3]?.trim() ? `${match[2].trim()}｜${match[3].trim()}` : match[2].trim(), lines: [] }
    } else if (current) current.lines.push(line)
  }
  if (current) result.push({ ...current, body: current.lines.join("\n").trim() })
  return result
}
const label = (body, name) => new RegExp(`^\\s*[-*]\\s*${name}[：:]\\s*(.+)$`, "imu").exec(body)?.[1]?.trim()
const names = value => (value ?? "").split(/[、,，/]/u).map(item => item.trim()).filter(Boolean)
export const readShotPromptReferences = (prompt, knownNames) => {
  const references = new Set(), unknown = []
  const sorted = [...knownNames].sort((a, b) => b.length - a.length)
  for (const match of prompt.matchAll(/@/gu)) {
    const rest = prompt.slice(match.index + 1)
    const token = /^[^\s@，。；：、！？,;:!?“”"'（）()[\]{}<>]+/u.exec(rest)?.[0] ?? ""
    const known = sorted.find(name => rest.startsWith(name) &&
      (!/[A-Za-z0-9_]$/u.test(name) || !/[A-Za-z0-9_]/u.test(rest[name.length] ?? "")))
    if (known) references.add(known)
    else unknown.push(token)
  }
  return { references, unknown }
}
// A visual reference already names its asset. Keep the candidate's Markdown
// and the derived IDs in sync before validating the new single-shot card.
export const bindExplicitShotVisualReferences = (cardMarkdown, canonicalSubjects) => {
  if (!canonicalSubjects?.length) return cardMarkdown
  const card = parseShotDocument(cardMarkdown).legacy.shot_cards_zh[0]
  const bindings = [...cardMarkdown.matchAll(/^[\t ]*[-*][\t ]*(?:绑定主体|主体|关联主体)[：:][^\r\n]+/gmu)]
  if (!card || bindings.length !== 1 || !card.linked_subjects_zh?.length) return cardMarkdown
  const visual = card.prompt_zh.split(/\r?\n/u).filter(line => /^[\t ]*画面内容[：:]/u.test(line)).join("\n")
  const { references } = readShotPromptReferences(visual, canonicalSubjects.map(item => item.name))
  const missing = [...references].filter(name => !card.linked_subjects_zh.includes(name))
  if (!missing.length) return cardMarkdown
  const end = bindings[0].index + bindings[0][0].trimEnd().length
  return cardMarkdown.slice(0, end) + "、" + missing.join("、") + cardMarkdown.slice(end)
}

const documentIssuePath = (issues, raw) => {
  const index = raw.findIndex(section => issues.some(issue => issue.startsWith(`${section.title} 缺少`)))
  if (index >= 0) return `shotMarkdown.groups[${index}].fields`
  if (issues.includes("缺少一级标题")) return "shotMarkdown.title"
  if (issues.includes("缺少镜头条目")) return "shotMarkdown.groups"
  return "shotMarkdown.document"
}
const slices = (values, duration, path, flexibleTiming, storyTiming) => {
  if (!Array.isArray(values)) throw invalid("Narrative Shot timeline is missing", `${path}.missing`)
  const result = values.map((value, index) => {
    const match = /^(\d+(?:\.\d+)?)\s*(?:s|秒)?\s*[-–—至]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)?\s*[：:]\s*(.+)$/su.exec(value)
    if (!match) throw invalid("Narrative Shot timeline is invalid", `${path}.slices[${index}].format`)
    return Object.freeze({ startMilliseconds: Math.round(Number(match[1]) * 1000),
      endMilliseconds: Math.round(Number(match[2]) * 1000),
      text: safe(match[3].trim(), `${path}.slices[${index}].text`, 100000) })
  })
  for (let index = 0; index < result.length; index += 1) {
    if (result[index].startMilliseconds !== (index ? result[index - 1].endMilliseconds : 0) ||
      result[index].endMilliseconds <= result[index].startMilliseconds) {
      throw invalid("Narrative Shot timeline is discontinuous", `${path}.continuity`)
    }
  }
  if (result.at(-1)?.endMilliseconds !== duration) {
    throw invalid("Narrative Shot timeline does not cover duration", `${path}.coverage`)
  }
  const count = result.length
  const adaptive = storyTiming || (flexibleTiming && duration >= 15000)
  if (adaptive ? count < 1
    : duration <= 4000 && count !== 1 || duration >= 5000 && duration <= 12000 && (count < 2 || count > 5) ||
      duration >= 13000 && (count < 4 || count > 8)) {
    throw invalid("Narrative Shot timeline density is invalid", `${path}.density`)
  }
  return Object.freeze(result)
}

export const materializeNarrativeShotMarkdown = ({ markdown, canonicalSubjects, outputRatio, targetShotCount, flexibleTiming = false, storyTiming = false } = {}) => {
  if (typeof markdown !== "string" || markdown !== markdown.trim() || Array.from(markdown).length < 200 ||
    Array.from(markdown).length > 1000000 || !RATIOS.has(outputRatio) || !Number.isSafeInteger(targetShotCount) ||
    targetShotCount < 0 || targetShotCount > 500 || !Array.isArray(canonicalSubjects) ||
    canonicalSubjects.length < 1 || canonicalSubjects.length > 200) {
    throw invalid("Narrative Shot Markdown is invalid", "shotMarkdown.envelope")
  }
  safe(markdown, "shotMarkdown.document", 1000000)
  for (const heading of [/^##\s+生产说明\s*$/mu, /^##\s+分镜关系线索\s*$/mu, /^##\s+分镜卡\s*$/mu]) {
    if (!heading.test(markdown)) throw invalid("Narrative Shot section is missing", "shotMarkdown.sections")
  }
  const raw = sections(markdown), issues = validateShotDocument(markdown)
  if (issues.length) throw invalid("Narrative Shot document validation failed", documentIssuePath(issues, raw))
  const parsed = parseShotDocument(markdown)
  if (parsed.legacy.shot_cards_zh.length !== raw.length || targetShotCount > 0 && raw.length !== targetShotCount) {
    throw invalid("Narrative Shot count drifted", "shotMarkdown.count")
  }
  const byName = new Map(canonicalSubjects.map(subject => [subject.name, subject]))
  if (byName.size !== canonicalSubjects.length) {
    throw invalid("Narrative Shot canon is ambiguous", "shotMarkdown.subjects.unique")
  }
  const groups = parsed.legacy.shot_cards_zh.map((card, index) => {
    const section = raw[index], path = `shotMarkdown.groups[${index}]`
    assertShotContinuityFits(card.continuity_note_zh, `${path}.continuityNote`)
    if (card.shot_number !== index + 1 || card.aspect_ratio !== outputRatio ||
      !Number.isFinite(card.duration_seconds) || card.duration_seconds < 1 ||
      (storyTiming ? !Number.isSafeInteger(card.duration_seconds) || card.duration_seconds > MAX_COMIC_SHOT_SECONDS : card.duration_seconds > 30) ||
      !card.scene_title_zh || !card.scene_location_zh || !card.camera_zh.length || !card.visual_task_zh ||
      !card.negative_prompt_zh || !card.continuity_note_zh || !/^\s*[-*]\s*旁白\/对白[：:]/imu.test(section.body)) {
      throw invalid("Narrative Shot fields are invalid", `${path}.fields`)
    }
    const linked = card.linked_subjects_zh.map(name => byName.get(name))
    if (!linked.length || linked.some(subject => !subject)) {
      throw invalid("Narrative Shot references an unknown Subject", `${path}.subjects.linked`)
    }
    const appearing = names(label(section.body, "出场主体"))
    if (appearing.some(name => !byName.has(name))) {
      throw invalid("Narrative Shot appearance references an unknown Subject", `${path}.subjects.appearing`)
    }
    const duration = Math.round(card.duration_seconds * 1000)
    return Object.freeze({ shotNumber: index + 1, title: safe(card.title_zh, `${path}.title`, 200),
      durationMilliseconds: duration, aspectRatio: outputRatio,
      sceneTitle: safe(card.scene_title_zh, `${path}.sceneTitle`, 200),
      sceneLocation: safe(card.scene_location_zh, `${path}.sceneLocation`, 200),
      camera: readStoryboardShotCamera(card.camera_zh, `${path}.camera`, { required: true }),
      narration: safe(card.narration_zh ?? "", `${path}.narration`, 5000, { empty: true }),
      appearingSubjectNames: Object.freeze(appearing), linkedSubjectIds: Object.freeze(linked.map(subject => subject.id)),
      linkedSubjectNames: Object.freeze(card.linked_subjects_zh),
      visualTask: safe(card.visual_task_zh, `${path}.visualTask`, 5000), prompt: safe(card.prompt_zh, `${path}.prompt`, 200000),
      timeSlices: slices(card.time_slices_zh, duration, `${path}.timeline`, flexibleTiming, storyTiming),
      negativePrompt: safe(card.negative_prompt_zh, `${path}.negativePrompt`, 100000),
      continuityNote: safe(card.continuity_note_zh, `${path}.continuityNote`, 100000) })
  })
  const relationships = Object.freeze((parsed.legacy.shot_relations_zh ?? []).map((item, index) => {
    const source = byName.get(item.source), target = byName.get(item.target), path = `shotMarkdown.relationships[${index}]`
    if (!source || !target || source.id === target.id || item.shot_number !== undefined &&
      (!Number.isSafeInteger(item.shot_number) || item.shot_number < 1 || item.shot_number > groups.length)) {
      throw invalid("Narrative Shot relationship is invalid", `${path}.identity`)
    }
    return Object.freeze({ shotNumber: item.shot_number ?? null, sourceSubjectId: source.id,
      relation: safe(item.relation, `${path}.relation`, 20), targetSubjectId: target.id,
      evidence: safe(item.evidence ?? "", `${path}.evidence`, 2000, { empty: true }) })
  }))
  return Object.freeze({ shotMarkdown: markdown, analysisSummary: Object.freeze(parsed.legacy.analysis_summary_zh.slice(0, 12)),
    groups: Object.freeze(groups), relationships })
}
