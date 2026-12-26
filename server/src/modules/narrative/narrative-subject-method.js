import { directorRevisions, directorProfile, compilePackagedNarrativeInstruction, narrativeUserResources } from "../structured-generation/narrative-runtime-methods.js"
import { subjectRecipe, subjectTemplateSourceAssets, systemPrompt, userPromptTemplate } from
  "./narrative-subject-recipe-registry.js"
import { getSubjectDensityProfile, getSubjectRerunModeProfile, getSubjectStyleProfile,
  getSubjectTemplateProfile, subjectDensityValues, subjectRerunModeValues, subjectStylePresetValues,
  subjectTemplateValues } from "./narrative-subject-template-registry.js"
import { narrativeSubjectSkillRefinement } from "./narrative-stage-skill-refinements.js"
import { comicSubjectStageMethod } from "./comic-production-methods.js"
import { evidencePrecisionMethod } from "./story-craft-methods.js"
import { createHash } from "node:crypto"
import { NARRATIVE_SUBJECT_RELATIONSHIP_INSTRUCTION } from "./narrative-subject-relationship.js"

const PREVIOUS_PROFILE_REVISION = "builtin-narrative-subject-v1.7.1"
const COMIC_PRODUCTION_PROFILE_REVISION = "builtin-narrative-subject-v1.8.0"
const STORY_CRAFT_PROFILE_REVISION = "builtin-narrative-subject-v1.9.0"
const PROFILE_REVISION = "builtin-narrative-subject-v1.9.1"
const revisions = [PREVIOUS_PROFILE_REVISION, COMIC_PRODUCTION_PROFILE_REVISION, STORY_CRAFT_PROFILE_REVISION, PROFILE_REVISION, directorRevisions.subject]
const storyCraftStageMethod = [evidencePrecisionMethod,
  "二提适用边界：仅依已确认剧本与已有正典区分事实和角色说法，不回读原文补答案，不把指控、误信或未证实身份写成主体正典、信息栏或关系事实。必要差异留在既有描述、证据或生成说明中，不为解释误信新造来源不支持的主体；仍按原有范围提取本集允许新增或重提的主体卡。不增加状态字段、表格或业务区块，也不改已冻结正典。"].join("\n\n")
const outputTransport = `V2 结构化传输契约：
- 原方法里的“不要输出 JSON”约束适用于 subjectMarkdown 字符串正文；传输外层必须返回 JSON。
- 外层只能有一个字段，精确形状为 {"subjectMarkdown":"..."}。
- subjectMarkdown 必须是完整 Markdown 主体正典库，不得在 JSON 外输出文字或代码块。
- 不输出主体 UUID、SubjectPlan ID、Task、模型、费用、图片或分镜；这些身份和后续操作由 V2 服务端负责。`
const finalOutputCheck = `机器输出协议（最终自检）：
1. 外层只能是一个合法 JSON object，唯一顶层键必须是 subjectMarkdown；不得有代码块、前缀、后缀或第二个键。
2. subjectMarkdown 必须依次包含且只交付完整的“## 生成说明”“## 复用主体”“## 主体关系线索”“## 主体卡”四个业务区块。
3. 每张主体卡必须完整包含类型、名称、描述、生成提示词、标签、证据、关联场次；名称逐字唯一。
4. 每条关系必须使用“主体名 -> 关系 -> 主体名：证据”格式，来源与目标逐字命中本批主体卡名称或输入中的已有正典名称；危险、任务、证据、情绪等抽象概念没有主体卡时删除整条关系。
5. 无新增主体时仍返回四个业务区块，在主体卡区明确“无新增主体”；full_regenerate 只处理本集可编辑主体，有复用主体时允许无新增主体。
6. 每张生成提示词必须是按类型组织的综合设定板，含主视觉、多角度/局部、细节与简要信息；名称与信息文字仅来自确认稿，不输出纯四视图作为默认布局。
输出前静默逐项复核，只返回 JSON，不解释自检。`

// Preserve the original recipes for pinned historical Tasks. The new revision
// publishes one explicit evidence field, independently of quotation typography.
const relationshipExamples = value => value
  .replaceAll("来源主体 -> 关系 -> 目标主体：证据“确认稿中的短证据”", "来源主体 -> 关系 -> 目标主体：证据：确认稿中的短证据")
  .replaceAll("来源主体 -> 关系 -> 目标主体：证据‘短证据’", "来源主体 -> 关系 -> 目标主体：证据：短证据")
  .replaceAll("主体名 -> 关系 -> 主体名：证据", "主体名 -> 关系 -> 主体名：证据：确认稿短证据")

const choose = (values, getter, value, label) => {
  if (!values.includes(value)) throw new TypeError(`Narrative Subject ${label} is invalid`)
  return getter(value)
}
const selections = input => ({
  template: choose(subjectTemplateValues, getSubjectTemplateProfile, input?.subjectTemplateId, "template"),
  style: choose(subjectStylePresetValues, getSubjectStyleProfile, input?.stylePresetId, "style"),
  density: choose(subjectDensityValues, getSubjectDensityProfile, input?.subjectDensity, "density"),
  rerun: choose(subjectRerunModeValues, getSubjectRerunModeProfile, input?.subjectRerunMode, "rerun mode")
})
const safe = (value, label, maximum, { empty = false } = {}) => {
  if (typeof value !== "string" || value !== value.trim() || (!empty && !value) || Array.from(value).length > maximum ||
    Array.from(value).some(character => { const point = character.codePointAt(0)
      return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127 })) throw new TypeError(`Narrative Subject ${label} is invalid`)
  return value
}
const manuscript = (value, label, maximum) => {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > maximum ||
    Array.from(value).some(character => { const point = character.codePointAt(0)
      return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127 })) throw new TypeError(`Narrative Subject ${label} is invalid`)
  return value
}

export const narrativeSubjectOptions = Object.freeze({ templates: Object.freeze([...subjectTemplateValues]),
  styles: Object.freeze([...subjectStylePresetValues]), densities: Object.freeze([...subjectDensityValues]),
  rerunModes: Object.freeze([...subjectRerunModeValues]) })

export const compileNarrativeSubjectInstruction = (input, revision = directorRevisions.subject) => {
  if (revision === directorRevisions.subject) return compilePackagedNarrativeInstruction("subject", input, revision)
  if (!revisions.includes(revision)) throw new TypeError("Narrative Subject profile revision is invalid")
  const selected = selections(input)
  const legacyInstruction = [systemPrompt,
    `方法版本：Narrative Forge subject recipe ${subjectRecipe.version}；模板治理 ${subjectRecipe.version}。`,
    `模板来源（只用于版本溯源）：\n${subjectTemplateSourceAssets.join("；")}`,
    `主体模板：${selected.template.label}\n${selected.template.instruction}`,
    `风格预设：${selected.style.label}\n${selected.style.instruction}`,
    `主体数量：${selected.density.label}\n${selected.density.instruction}`,
    `重提方式：${selected.rerun.label}\n${selected.rerun.instruction}`,
    outputTransport,
    "跨集正典复用：生成说明之后增加## 复用主体一节，以每行- 正典名称列出本集实际使用的已有主体，名称逐字沿用已有主体索引；无复用时写（无）。复用主体不要重新输出主体卡，不改写其描述或提示词。主体卡只列新增或本集允许重提的可编辑主体；没有新增时写无新增主体，仍保留所有固定区块和关系。关系端点只能引用复用列表或本次新增卡。角色、场景和道具图片设定均为16:9横版，与分镜画幅无关。",
    narrativeSubjectSkillRefinement,
    ...(revision !== PREVIOUS_PROFILE_REVISION ? [comicSubjectStageMethod] : []),
    ...([STORY_CRAFT_PROFILE_REVISION, PROFILE_REVISION].includes(revision) ? [storyCraftStageMethod] : []), finalOutputCheck].join("\n\n")
  const instruction = revision === PROFILE_REVISION ? `${relationshipExamples(legacyInstruction)}\n\n${NARRATIVE_SUBJECT_RELATIONSHIP_INSTRUCTION}` : legacyInstruction
  if (instruction.length > 32_000) throw new TypeError("Narrative Subject method exceeds its instruction budget")
  return instruction
}

const existingMarkdown = subjects => {
  if (!Array.isArray(subjects) || subjects.length > 200) throw new TypeError("Narrative Subject existing canon is invalid")
  if (!subjects.length) return "（无）"
  const seen = new Set()
  return subjects.map((subject, index) => {
    if (!subject || typeof subject !== "object" || Array.isArray(subject) ||
      !["character", "scene", "prop"].includes(subject.type) || typeof subject.frozen !== "boolean") {
      throw new TypeError("Narrative Subject existing canon is invalid")
    }
    const name = safe(subject.name, `existingSubjects[${index}].name`, 200)
    if (seen.has(name)) throw new TypeError("Narrative Subject existing canon is duplicated")
    seen.add(name)
    const type = { character: "角色", scene: "场景", prop: "道具" }[subject.type]
    return `- ${type}｜${name}｜${subject.frozen ? "已冻结" : "可编辑"}｜${safe(subject.description ?? "", `existingSubjects[${index}].description`, 5000, { empty: true }) || "无补充描述"}`
  }).join("\n")
}
const fill = (template, values) => template.replace(/\{\{([A-Za-z]+)\}\}/gu, (_match, key) => {
  if (!Object.hasOwn(values, key)) throw new TypeError(`Narrative Subject prompt placeholder ${key} is unavailable`)
  return values[key]
})
const currentVisualAnchors = anchors => {
  const lines = []
  let length = 0
  for (const anchor of anchors) {
    const line = `- ${anchor}`
    if (length + line.length + 1 > 2920) continue
    lines.push(line)
    length += line.length + 1
  }
  if (lines.length < anchors.length) lines.push(`- （其余 ${anchors.length - lines.length} 条未逐条列出；仍以剧本确认稿为准）`)
  return lines.join("\n") || "（无）"
}

export const compileNarrativeSubjectUserMessage = (input, revision = directorRevisions.subject, methodResources = null) => {
  if (revision === directorRevisions.subject) methodResources ??= narrativeUserResources("subject", input, revision)
  if (!revisions.includes(revision)) throw new TypeError("Narrative Subject profile revision is invalid")
  const selected = methodResources?.selected ?? selections(input)
  const title = safe(input?.title, "title", 200)
  const scriptMarkdown = manuscript(input?.scriptMarkdown, "scriptMarkdown", 500_000)
  if (!Array.isArray(input.visualAnchors)) throw new TypeError("Narrative Subject visual anchors are invalid")
  const anchors = input.visualAnchors.map((item, index) => safe(item, `visualAnchors[${index}]`, 500))
  const userTemplate = methodResources?.userTemplate ?? userPromptTemplate.replace("[剧本确认稿]",
    "[新版跨集复用优先规则]\n项目已有主体只在本集实际出现时列入复用主体，不重新输出前集主体卡。full_regenerate 只重提本集可编辑主体；fill_missing 只补缺。输出固定四区块，关系端点仅用复用列表或新增卡名称。\n\n[剧本确认稿]")
  const template = revision === PROFILE_REVISION && !methodResources ? `${NARRATIVE_SUBJECT_RELATIONSHIP_INSTRUCTION}\n\n${relationshipExamples(userTemplate)}` : userTemplate
  const message = fill(template, { title, stylePresetTitle: selected.style.label,
    subjectDensityLabel: selected.density.label, subjectTemplateLabel: selected.template.label,
    subjectRerunModeLabel: selected.rerun.label, subjectTemplateInstruction: selected.template.instruction,
    subjectRerunModeInstruction: selected.rerun.instruction, stylePresetInstruction: selected.style.instruction,
    subjectDensityInstruction: selected.density.instruction,
    visualAnchors: currentVisualAnchors(anchors),
    existingSubjects: existingMarkdown(input.existingSubjects ?? []), scriptMarkdown })
  if (/\{\{[A-Za-z]+\}\}/u.test(message)) throw new TypeError("Narrative Subject prompt is incomplete")
  return message
}

const baseOptions = { subjectTemplateId: "balanced_canon", stylePresetId: "custom",
  subjectDensity: "auto", subjectRerunMode: "fill_missing" }
const profile = revision => Object.freeze({ profileKey: "narrative.storyboard-subject",
  revision, recipeVersion: subjectRecipe.version, templateVersion: subjectRecipe.version,
  compilerRevision: revision === PROFILE_REVISION ? "narrative-subject-compiler-v5"
    : revision === STORY_CRAFT_PROFILE_REVISION ? "narrative-subject-compiler-v4"
    : revision === COMIC_PRODUCTION_PROFILE_REVISION ? "narrative-subject-compiler-v3" : "narrative-subject-compiler-v2",
  sourceDigests: Object.freeze({ recipe: "771eec1c0987156de2ff96632d2869ef30b8d2efffe61acd98220a7bd1c249c5",
    templates: "8eb0acd71613bed0f64cc8b91a1488eb3f7b39cb848cf5f205af3a50898a2d49",
    pipeline: "15f09d2a4b43a5fbd2900a15a70d5359a34f7fd2217cec6d2bf6fc41ff70dd72",
    parser: "28f5c4b2114fe2d80ea8d7853d428a8cdc10ad87dfdb486678f50dd3ce5e4cfc",
    ...(revision !== PREVIOUS_PROFILE_REVISION ? { productionMethods: createHash("sha256").update(comicSubjectStageMethod).digest("hex") } : {}),
    ...([STORY_CRAFT_PROFILE_REVISION, PROFILE_REVISION].includes(revision) ? { storyCraftMethods: createHash("sha256").update(storyCraftStageMethod).digest("hex") } : {}) }),
  instruction: compileNarrativeSubjectInstruction(baseOptions, revision) })
export const narrativeSubjectProfiles = Object.freeze(revisions.map(revision => revision === directorRevisions.subject
  ? directorProfile("subject", revision, "narrative-subject-compiler-v6", subjectRecipe.version, subjectRecipe.version) : profile(revision)))
export const narrativeSubjectProfile = narrativeSubjectProfiles.at(-1)
export const resolveNarrativeSubjectProfile = revision => {
  const resolved = narrativeSubjectProfiles.find(item => item.revision === revision)
  if (!resolved) throw new TypeError("Narrative Subject profile revision is invalid")
  return resolved
}
