import { compileNovelContextParts } from "./novel-bible-method.js"

// NF 42ed8c8b authoring-recipes.ts buildAuthoringOutlineMacroPrompt + originalityRule.
// One JSON result replaces display/data dual writing; the owner renders Markdown deterministically.
export const novelMacroOutlineInstructionV1 = `你是长篇小说的宏观总纲编辑。先锁定全书主线、阶段边界与结局，不展开逐章章节卡。
阶段必须覆盖全书并形成连续因果链；用户锁定事实和已有大纲优先级最高。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经或总纲中的 user_edited_markdown 是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以 user_edited_markdown 为准。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
已确认故事圣经全文是人物、世界与锁定事实的依据；上一版已确认宏观总纲是修订基线。没有明确修订授权时不得推翻已确认事实。待规划大纲和正文节选不构成自动覆盖已确认版本的授权；材料覆盖说明之外的内容不能声称已读。
只输出一个合法 JSON object，不输出 Markdown、代码块或 display/data 标签；系统按该对象确定性渲染中文文稿。
只返回以下四个字段：
{
  "main_arc": "500-800字完整主线，明确开局、升级、重大反转、高潮和结局",
  "core_conflict": "贯穿全书且持续升级的底层矛盾",
  "ending": "明确的最终结局和主要人物归宿",
  "phases": [{"title":"阶段名","chapter_range":"连续章节范围","goal":"阶段任务","turning_point":"进入下一阶段的实质转折"}]
}
phases 必须从第 1 章连续覆盖到目标末章，范围使用起止整数如 1-3，不得重叠或留空；只做宏观规划，不要输出逐章章节卡。`

export const novelMacroOutlineInstruction = `${novelMacroOutlineInstructionV1}
输出前只在内部完成以下结构自检，不要输出自检过程：
- 顶层键必须且只能是 main_arc、core_conflict、ending、phases；不得增加 outline、result、data、markdown 或说明字段。
- phases 必须是非空 JSON array；每个 phase 的键必须且只能是 title、chapter_range、goal、turning_point，四个值都必须是非空字符串。
- chapter_range 只写两个十进制整数及连字符，例如 1-3；第一段从 1 开始、相邻范围首尾连续、最后一段结束于目标末章。
- 最终响应第一个字符必须是 {，最后一个字符必须是 }；不得使用代码块、前后缀或额外文字。`

const invalid = path => { throw Object.assign(new TypeError("宏观总纲上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const confirmed = (value, path, required) => {
  if (typeof value !== "string" || required && !value.trim()) invalid(path)
  const characters = Array.from(value)
  if (characters.length > 200000 || characters.some(char => { const point = char.codePointAt(0); return point >= 0xd800 && point <= 0xdfff || point === 127 || point < 32 && ![9, 10, 13].includes(point) })) invalid(path)
  return { sourceCharacters: characters.length, includedCharacters: characters.length, complete: true, ranges: characters.length ? [{ start: 0, end: characters.length }] : [] }
}
export const compileNovelMacroOutlineContext = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, previousOutlineMarkdown = "" }) => {
  const confirmedBible = confirmed(confirmedBibleMarkdown, "confirmedBibleMarkdown", true), previousOutline = confirmed(previousOutlineMarkdown, "previousOutlineMarkdown", false)
  // Reuse the existing bounded intake/source compiler without changing its Bible contract.
  const base = compileNovelContextParts({ projectTitle, brief, sourceChapters, previousBibleMarkdown: confirmedBibleMarkdown })
  if (brief.startMode === "continuation" && brief.targetChapters <= Math.max(...sourceChapters.map(chapter => chapter.chapterIndex))) invalid("brief.targetChapters")
  const coverage = { ...base.coverage }; delete coverage.previousBible
  const userText = `为《${projectTitle}》规划一份覆盖全书 ${brief.targetChapters} 章的宏观总纲。\n\n${base.briefText}\n\n${base.materialsText}\n\n【已确认故事圣经：完整正文，未经明确修订不得替换】\n${confirmedBibleMarkdown}\n\n${base.sourceText}\n\n【材料覆盖说明】\n${base.compressionLog.length ? base.compressionLog.join("\n") : "所提供材料均完整呈现。"}\n\n【上一版已确认宏观总纲：完整正文，修订基线】\n${previousOutlineMarkdown || "暂无已确认宏观总纲"}\n\nphases 必须从第 1 章连续覆盖到第 ${brief.targetChapters} 章；每段 chapter_range 写成起止数字，如 1-3；末段若只覆盖第 ${brief.targetChapters} 章，也写 ${brief.targetChapters}-${brief.targetChapters}，不得越过目标章数。只做宏观规划，不要输出逐章章节卡。`
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { userText, compressionLog: base.compressionLog, coverage: { ...coverage, confirmedBible, previousOutline } }
}
