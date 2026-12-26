import { readNovelBrief } from "./novel-brief.js"

// NF 42ed8c8b: authoring-recipes.ts storyBiblePrompt + originalityRule.
// Transport changes from display/data dual output to one JSON object and a deterministic renderer.
export const novelBibleInstruction = `你是面向漫剧改编的轻量小说策划编辑。根据用户创意建立可执行的故事圣经，而不是百科全书。
原始创意和明确要求优先级最高；可以补全空白，但不能换题材、改人物关系或强加原设没有的系统、修炼和超能力。
所有设定都要服务后续章节写作和画面化改编：人物可辨认、场景可复用、冲突可表演、规则可验证。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经或总纲中的 user_edited_markdown 是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以 user_edited_markdown 为准。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
上一版已确认 Bible 是继承基线；未收到本次明确修订要求时，保留其已确认人物、关系和世界事实。本次明确锁定设定与明确修订优先；待规划大纲和导入正文节选不是自动覆盖已确认事实的授权。
节选范围以输入覆盖说明为准；没有展示的正文或大纲不能当作已经阅读全文。冲突没有明确修订要求时，不自行推翻确认事实，应在对应设定叙述中指出待确认之处。
只输出一个合法 JSON object，不输出 Markdown、代码块或 display/data 标签。人读 Markdown 由系统根据该对象确定性渲染，不需要重复生成第二份事实。
必须包含下列完整字段，字符串和数组内容使用简体中文：
{
  "logline": "一句话故事承诺",
  "theme": "核心主题与情感落点",
  "originality_design": {
    "distinctive_core": "本故事区别于常见同类作品的独特因果机制",
    "trope_rebuilds": ["采用了什么常见类型梗，以及如何在人物代价、规则或结果上实质重构"],
    "identity_anchors": ["本故事独有且可持续复用的人物、关系或视觉识别锚点"],
    "similarity_red_flags": ["后续写作必须避开的熟悉作品式组合、桥段或表达"]
  },
  "style_convention": {
    "point_of_view": "叙事视角", "tone": "整体基调", "pacing": "节奏规则", "dialogue": "对白规则",
    "visual_language": "优先使用的画面、感官和意象", "avoid": ["禁用写法或陈词滥调"]
  },
  "world": {
    "era_and_scope": "时代与故事范围", "core_rules": ["不可违反的世界规则"],
    "social_pressure": "推动人物行动的社会或现实压力", "visual_motifs": ["可重复出现的视觉意象"]
  },
  "characters": [{
    "name": "角色名", "role": "主角/对立角色/盟友/配角", "appearance_anchor": "漫剧可辨认的外观锚点",
    "public_profile": "公开身份和行为", "hidden_profile": "秘密或真实动机", "core_belief": "驱动选择的信念",
    "want": "表层目标", "need": "深层需要", "flaw": "弱点", "voice": "说话习惯和潜台词风格",
    "relationships": [{"target": "角色名", "relation": "关系", "tension": "张力"}]
  }],
  "locations": [{
    "name": "地点名", "type": "地点类型", "visual_anchor": "稳定视觉特征",
    "story_function": "承担的冲突、关系或伏笔功能", "related_characters": ["角色名"]
  }],
  "locked_facts": ["后续生成不得擅自修改的事实"]
}
人物控制在 3-6 名，核心地点控制在 3-8 个。故事圣经中不得出现任何“参考某作品”“类似某角色”的表述。`

export const novelBibleInstructionV2 = `${novelBibleInstruction}
机器输出协议（最终自检）：
1. 输出前先从 characters[].name 建立唯一角色名清单；名称必须去除首尾空白且逐字唯一。
2. 每一项 characters[].relationships[].target 必须逐字复制上述清单中的一个完整角色名，不得使用简称、身份称谓、代词或自行改名。
3. 每一项 locations[].related_characters[] 也必须逐字复制上述清单中的完整角色名。
4. 组织名、地点名、群体名、职业、任务、情绪、危险或其它抽象概念不能作为人物关系 target；需要表达时写入 relation 或 tension。
5. 如果某条人物关系无法指向本批 characters 中的明确角色，删除整条关系，不得创造清单外端点。
6. 静默逐项复核所有关系与地点引用后，只返回原定 JSON object，不解释自检过程。`

const invalid = path => { throw Object.assign(new Error("小说设定上下文参数不正确。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const plain = value => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
const count = value => {
  let size = 0, offset = 0
  while (offset < value.length) { offset += value.codePointAt(offset) > 0xFFFF ? 2 : 1; size++ }
  return size
}
const validateText = (value, path, maximum = Infinity, { nonempty = false, singleLine = false } = {}) => {
  if (typeof value !== "string" || nonempty && !value.trim()) invalid(path)
  let size = 0
  for (const character of value) {
    const point = character.codePointAt(0)
    if (++size > maximum || point >= 0xD800 && point <= 0xDFFF || point === 127 || point < 32 && (singleLine || ![9,10,13].includes(point))) invalid(path)
  }
  return size
}
const slice = (value, start, end) => {
  let index = 0, result = ""
  for (const character of value) { if (index >= end) break; if (index >= start) result += character; index++ }
  return result
}
const fullCoverage = sourceCharacters => ({ sourceCharacters, includedCharacters: sourceCharacters, complete: true,
  ranges: sourceCharacters ? [{ start: 0, end: sourceCharacters }] : [] })
const excerpt = (value, budget) => {
  const sourceCharacters = count(value)
  if (sourceCharacters <= budget) return { text: value, coverage: fullCoverage(sourceCharacters) }
  const marker = "\n\n[中段已压缩，未展示全文]\n\n", markerSize = count(marker)
  const available = Math.max(0, budget - markerSize), head = Math.ceil(available * 0.42), tail = available - head
  if (available < 2) return { text: slice(value, 0, Math.max(0, budget)), coverage: { sourceCharacters, includedCharacters: Math.max(0, budget), complete: false,
    ranges: budget > 0 ? [{ start: 0, end: budget }] : [] } }
  return { text: `${slice(value, 0, head)}${marker}${slice(value, sourceCharacters - tail, sourceCharacters)}`,
    coverage: { sourceCharacters, includedCharacters: available, complete: false, ranges: [{ start: 0, end: head }, { start: sourceCharacters - tail, end: sourceCharacters }] } }
}
const intake = brief => {
  const fixed = `【用户创作底稿】\n创作起点：${brief.startMode}\n主类型：${brief.genre}\n故事元素：${brief.genreTags.join("、") || "无"}\n人物姓名、身份、关系、世界规则、能力机制和既定事件不得擅自改名、替换或省略；只有用户明确要求时才能修改。\n\n【用户锁定设定：全文】\n${brief.lockedCanon || "未提供"}`
  const premiseLabel = "\n\n【用户简介：预算内材料，完整创意见上文】\n", outlineLabel = "\n\n【用户大纲：预算内材料，具体覆盖见下方说明】\n"
  const footer = "\n\n允许续写本项目中由用户明确提供的原创底稿；禁止照搬、仿写或续写任何外部作品。"
  // Preserve locked canon in full first; distribute the remaining NF 8k intake budget at premise:outline = 1:4.
  const available = Math.max(0, 8000 - count(fixed + premiseLabel + outlineLabel + footer))
  const premiseBudget = brief.userOutline ? Math.floor(available / 5) : available
  const premise = excerpt(brief.premise, premiseBudget), outline = excerpt(brief.userOutline, brief.userOutline ? available - premiseBudget : 0)
  return { text: `${fixed}${premiseLabel}${premise.text}${outlineLabel}${outline.text}${footer}`, premise: premise.coverage, outline: outline.coverage }
}

const sourceContext = chapters => {
  const budget = 12000
  if (!chapters.length) return { text: "", coverage: { budgetCharacters: budget, contextCharacters: 0, totalChapters: 0, selectedChapterIndices: [], omittedChapterIndices: [], chapters: [] }, logs: [] }
  const header = selectedCount => `【用户导入正文：原创续写底稿】\n共 ${chapters.length} 章，本次保留 ${selectedCount} 章；下方逐章标明全文或节选，未显示范围不代表已读，不得据此改写人物、事件与世界规则。`
  const wrapper = (chapter, complete) => `\n\n--- 第 ${chapter.chapterIndex} 章《${chapter.title}》（${complete ? "全文" : "节选"}）---\n`
  const indicesFor = size => size === 1 ? [0] : Array.from({ length: size }, (_, index) => Math.round(index * (chapters.length - 1) / (size - 1)))
  let indices = chapters.map((_, index) => index)
  const fullSize = count(header(chapters.length)) + chapters.reduce((total, chapter) => total + count(wrapper(chapter, true)) + chapter.sourceCharacters, 0)
  if (fullSize > budget) {
    let size = Math.min(chapters.length, Math.max(2, Math.floor((budget - count(header(chapters.length))) / 150)))
    for (;;) {
      indices = indicesFor(size)
      const overhead = count(header(size)) + indices.reduce((total, index) => total + count(wrapper(chapters[index], false)), 0)
      if (overhead + size * 80 <= budget || size <= 2) break
      size--
    }
  }
  const selected = new Set(indices), overhead = count(header(indices.length)) + indices.reduce((total, index) => total + count(wrapper(chapters[index], false)), 0)
  const perChapter = Math.max(0, Math.floor((budget - overhead) / indices.length))
  const logs = [], pieces = [], coverage = chapters.map((chapter, index) => {
    if (!selected.has(index)) return { chapterIndex: chapter.chapterIndex, title: chapter.title, selected: false, sourceCharacters: chapter.sourceCharacters, includedCharacters: 0, complete: false, ranges: [] }
    const part = excerpt(chapter.content, fullSize <= budget ? chapter.sourceCharacters : perChapter)
    pieces.push(wrapper(chapter, part.coverage.complete) + part.text)
    if (!part.coverage.complete) logs.push(`第 ${chapter.chapterIndex} 章仅含节选：保留 ${part.coverage.includedCharacters}/${chapter.sourceCharacters} 个码点，未展示全文。`)
    return { chapterIndex: chapter.chapterIndex, title: chapter.title, selected: true, ...part.coverage }
  })
  if (indices.length < chapters.length) logs.unshift(`导入正文按时间线抽样 ${indices.length}/${chapters.length} 章，始终保留首章和最新章。`)
  const text = header(indices.length) + pieces.join("")
  return { text, logs, coverage: { budgetCharacters: budget, contextCharacters: count(text), totalChapters: chapters.length,
    selectedChapterIndices: indices.map(index => chapters[index].chapterIndex), omittedChapterIndices: coverage.filter(item => !item.selected).map(item => item.chapterIndex), chapters: coverage } }
}

export const compileNovelContextParts = ({ projectTitle, brief: inputBrief, sourceChapters = [], previousBibleMarkdown = "" }) => {
  validateText(projectTitle, "projectTitle", 200, { nonempty: true, singleLine: true })
  const brief = readNovelBrief(inputBrief)
  // Saving an incomplete brief is allowed; only generation requires the selected entry material.
  if (brief.startMode === "setup" && count(brief.lockedCanon) < 5) invalid("brief.lockedCanon")
  if (brief.startMode === "outline" && count(brief.userOutline) < 20) invalid("brief.userOutline")
  const previousCharacters = validateText(previousBibleMarkdown, "previousBibleMarkdown")
  if (!Array.isArray(sourceChapters) || sourceChapters.length > 200) invalid("sourceChapters")
  const seen = new Set(), chapters = []
  for (let index = 0; index < sourceChapters.length; index++) {
    const chapter = sourceChapters[index]
    if (!Object.hasOwn(sourceChapters, index) || !plain(chapter) || !Number.isSafeInteger(chapter.chapterIndex) || chapter.chapterIndex < 1 || chapter.chapterIndex > 200 || seen.has(chapter.chapterIndex)) invalid(`sourceChapters[${index}].chapterIndex`)
    seen.add(chapter.chapterIndex)
    validateText(chapter.title, `sourceChapters[${index}].title`, 100, { nonempty: true, singleLine: true })
    const sourceCharacters = validateText(chapter.content, `sourceChapters[${index}].content`, 500000, { nonempty: true })
    chapters.push({ chapterIndex: chapter.chapterIndex, title: chapter.title, content: chapter.content, sourceCharacters })
  }
  chapters.sort((left, right) => left.chapterIndex - right.chapterIndex)
  if (brief.startMode === "continuation" && !chapters.length) invalid("sourceChapters")
  const materials = intake(brief), sources = sourceContext(chapters), compressionLog = [...sources.logs]
  if (!materials.premise.complete) compressionLog.unshift("8,000 码点材料包中的简介为节选；创作简报中仍保留完整 premise。")
  if (!materials.outline.complete) compressionLog.push(`用户大纲保留 ${materials.outline.includedCharacters}/${materials.outline.sourceCharacters} 个码点，未展示全文。`)
  const briefText = `【创作简报：完整字段】\n故事创意：${brief.premise}\n题材：${brief.genre}\n目标：${brief.targetChapters} 章，每章约 ${brief.targetWordsPerChapter} 字\n文风：${brief.writingStyle || "由故事创意推导，要求节奏清楚、画面可见"}\n特殊要求：${brief.specialRequirements || "无"}\n创作选项：${JSON.stringify(brief.creativeOptions, null, 2)}`
  return { briefText, materialsText: materials.text, sourceText: sources.text, compressionLog, coverage: { unit: "unicode_codepoints", rangeEnd: "exclusive", intakeBudgetCharacters: 8000, intakeCharacters: count(materials.text),
    premise: fullCoverage(count(brief.premise)), lockedCanon: fullCoverage(count(brief.lockedCanon)), userOutline: materials.outline,
    previousBible: fullCoverage(previousCharacters), sourceChapters: sources.coverage } }
}
export const compileNovelBibleContext = ({ projectTitle, brief, sourceChapters = [], previousBibleMarkdown = "" }) => {
  const parts = compileNovelContextParts({ projectTitle, brief, sourceChapters, previousBibleMarkdown })
  const { compressionLog, coverage } = parts
  const userText = `请为《${projectTitle}》生成轻量故事圣经。\n\n${parts.briefText}\n\n${parts.materialsText}\n\n【上一版已确认 Bible：全文，未经明确修订不得替换】\n${previousBibleMarkdown || "暂无已确认 Bible"}\n\n${parts.sourceText}\n\n【材料覆盖说明】\n${compressionLog.length ? compressionLog.join("\n") : "所提供材料均完整呈现。"}`
  return { userText, compressionLog, coverage }
}
