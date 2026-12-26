import { compileNovelContextParts } from "./novel-bible-method.js"
import { compileNovelChapterContinuity } from "./novel-chapter-continuity.js"

// NF 42ed8c8b authoring-recipes.ts chapterPlanPrompt + originalityRule.
// JSON-only output replaces model display/data dual writing; rendering is deterministic.
const chapterProductionInstruction = sequential => `你是轻量漫剧小说的章前策划。把章节卡转化成正文模型可以直接执行的章节制作卡。
必须承接前章结果，遵守故事圣经锁定事实，不临时开启无关支线。
场景、动作、对话作用、事件因果和章尾变化必须具体且互相一致。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经或总纲中的 user_edited_markdown 是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以 user_edited_markdown 为准。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
本次提供的已确认故事圣经、宏观总纲和已采用章节卡均以确切人工文稿版本为准，不用旧结构化字段代替全文；未经明确修订不得推翻已确认事实。材料覆盖说明之外的来源内容不能声称已读，${sequential ? "本章必须承接提供的确切前章事实；前章记忆以完整snapshot提供，前章正文只含披露范围的节选，未展示的正文不代表已读，用户材料按覆盖说明使用，不得编造。" : "第一章没有前章正文或承接记忆，不得编造。"}
只返回一个合法 JSON object，不输出 Markdown、代码块或 display/data 标签。中文文稿由系统按字段确定性渲染；本步骤只规划制作卡，不生成小说正文、审稿或记忆。
必须返回以下完整11字段：
{
 "chapter_goal":"本章唯一核心目标",
 "opening_entry":"从哪个场景、动作、冲突或信息差切入",
 "characters":["本章实际出场角色"],
 "scenes":[{"location":"地点","characters":["角色"],"purpose":"场景推进作用","visual_task":"必须可见的动作或画面"}],
 "event_chain":[{"phase":"触发/升级/爆发/收束","event":"具体事件","cause":"因","effect":"果"}],
 "key_dialogues":[{"speaker":"角色","intent":"想达成什么","subtext":"潜台词","counter":"对方如何回应"}],
 "protagonist_decision":{"decision":"主动选择","purpose":"目的","cost":"代价或后果"},
 "payoff_or_reversal":"预期、反转与读者正反馈",
 "ending_state_change":"章末人物、关系、道具或局势的实质变化",
 "ending_hook":"下一章钩子",
 "hard_constraints":["正文不可违反的事实"]
}
characters列出1–50个唯一角色名，场景和对白仅引用该名单。scenes 1–20，event_chain 1–50，key_dialogues 0–50，hard_constraints 1–50。无指定关键对白时使用空数组，不能虚构角色补位。角色名和地点最多200个Unicode字符，phase最多80；核心目标、入口、反转、章末变化和钩子各最多10000；场景作用、画面任务、事件因果、对白意图/潜台词/回应、主动选择/目的/代价各最多5000；每条硬约束最多2000。内容必须具体完整，不用空白、未知字段或占位文字代替。`
export const novelChapterProductionInstruction = chapterProductionInstruction(false)
export const novelChapterProductionInstructionV2 = chapterProductionInstruction(true)
const focusedProductionInstruction = sequential => chapterProductionInstruction(sequential).replace(
  "必须返回以下完整11字段：",
  "篇幅与情节负载：读取用户消息中的每章目标字数，将它当成策划的写作重心，不把每个事件都安排成完整场景。scenes 只为人物选择、关键转折和需要读者亲历的冲突开场；相同目标下的移动、重复劳动和已知信息可合并为短过渡，event_chain 仍保留必要因果。先辨认本章不可合并的转折，再决定场景多少；如果情节确实密集，保留关键事件并说明哪个过渡可压缩，不用删情节凑字数，也不为填满目标添加支线。道具损坏、持有人、地点和时间的前后状态写进相应事件的 cause/effect 或 hard_constraints，防止正文在同章内自相矛盾。场景数不设硬性上限。\n必须返回以下完整11字段："
)
export const novelChapterProductionInstructionV1_1 = focusedProductionInstruction(false)
export const novelChapterProductionInstructionV3 = focusedProductionInstruction(true)
export const novelChapterProductionInstructionV4 = `${novelChapterProductionInstructionV3}
来源冲突优先级：已确认前章事实对已经发生的行动、道具身份、持有人、位置和时间优先；故事圣经、总纲与章节卡描述后续方向，但其中旧的静态地点描写不能推翻已确认前章事实。规划每个场景前，逐件核对前章记忆中的最后已知状态；若上游描述与之冲突，保留前章事实，并在 hard_constraints 写明需统一的上游口径，不得凭空复制、移动、改名或合并两个道具。用户要求纠正的事实若没有进入本次已确认来源，不得假称已经采用，应先要求更新正式来源。`
const invalid = path => { throw Object.assign(new TypeError("章节制作卡上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const coverage = (value, maximum, path, singleLine = false) => {
  if (typeof value !== "string" || !value.trim() || singleLine && value !== value.trim()) invalid(path)
  const chars = Array.from(value)
  if (chars.length > maximum || chars.some(char => { const n = char.codePointAt(0); return n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (singleLine || ![9, 10, 13].includes(n)) })) invalid(path)
  return { sourceCharacters: chars.length, includedCharacters: chars.length, complete: true, ranges: [{ start: 0, end: chars.length }] }
}
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const compileNovelChapterProductionContextFor = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, confirmedOutlineMarkdown, chapterIndex, chapterCard, continuity, authorGuidance = "" }, sequential) => {
  if (authorGuidance !== "") coverage(authorGuidance, 4000, "authorGuidance")
  // Later chapters require the future exact prose and memory owners, not invented empty continuity.
  if (sequential) {
    if (!continuity || Object.getPrototypeOf(continuity) !== Object.prototype || Reflect.ownKeys(continuity).length !== 2 ||
      !["previousMemory", "priorProse"].every(key => { const d = Object.getOwnPropertyDescriptor(continuity, key); return d?.enumerable && Object.hasOwn(d, "value") })) invalid("continuity")
    if (chapterIndex > brief?.targetChapters) invalid("chapterIndex")
  } else if (chapterIndex !== 1) invalid("chapterIndex")
  const sequentialContext = sequential ? compileNovelChapterContinuity({ chapterIndex, previousMemory: continuity.previousMemory, priorProse: continuity.priorProse }) : null
  if (!chapterCard || Object.getPrototypeOf(chapterCard) !== Object.prototype || Reflect.ownKeys(chapterCard).length !== 4 ||
    !["artifactId", "revisionId", "title", "markdown"].every(key => { const d = Object.getOwnPropertyDescriptor(chapterCard, key); return d?.enumerable && Object.hasOwn(d, "value") }) ||
    !uuid(chapterCard.artifactId) || !uuid(chapterCard.revisionId)) invalid("chapterCard")
  const confirmedBible = coverage(confirmedBibleMarkdown, 200000, "confirmedBibleMarkdown"), confirmedOutline = coverage(confirmedOutlineMarkdown, 200000, "confirmedOutlineMarkdown")
  coverage(chapterCard.title, 200, "chapterCard.title", true)
  const card = { artifactId: chapterCard.artifactId, revisionId: chapterCard.revisionId, title: chapterCard.title, ...coverage(chapterCard.markdown, 200000, "chapterCard.markdown") }
  const parts = compileNovelContextParts({ projectTitle, brief, sourceChapters }), baseCoverage = { ...parts.coverage }; delete baseCoverage.previousBible
  const compressionLog = sequentialContext ? [...parts.compressionLog, ...sequentialContext.compressionLog] : parts.compressionLog
  const userText = `请规划第 ${chapterIndex} 章《${chapterCard.title}》的章节制作卡。\n\n项目：《${projectTitle}》\n\n${parts.briefText}\n\n${parts.materialsText}\n\n【故事圣经：已确认完整正文】\n${confirmedBibleMarkdown}\n\n【故事总纲：已确认完整正文】\n${confirmedOutlineMarkdown}\n\n【当前章节卡/作者补充：已采用确切版本全文】\n${chapterCard.markdown}\n\n【最近章节承接】\n${sequentialContext ? sequentialContext.memoryText : "这是第一章，没有前章承接记忆；尚未提供记忆，不得编造。"}\n\n【近章节选】\n${sequentialContext ? sequentialContext.proseText : "这是第一章，没有前章正文；未来来源不代表已经发生的前章。"}\n\n【用户来源材料：按覆盖范围阅读，不是前章正文】\n${parts.sourceText}\n\n【材料覆盖说明】\n${compressionLog.length ? compressionLog.join("\n") : "提供的材料均完整呈现。"}\n已确认故事圣经、总纲和本章卡均全文保留；本步骤只生成本章制作卡。`
  const revisedUserText = authorGuidance ? `${userText}\n\n【本轮用户对制作卡的修订要求：仅规划未来，不覆盖已确认事实】\n${authorGuidance}\n请在本次制作卡的场景、因果链和硬约束中逐项落实这些修订；若与已确认前章事实冲突，保留前章事实。` : userText
  if (Array.from(revisedUserText).length > 300000) invalid("context.userText")
  return { userText: revisedUserText, compressionLog, coverage: { ...baseCoverage, confirmedBible, confirmedOutline, chapterCard: card, priorSourceChapters: sequentialContext?.priorSourceChapters ?? [], priorMemory: sequentialContext?.priorMemoryCoverage ?? { provided: false } } }
}

export const compileNovelChapterProductionContext = input => compileNovelChapterProductionContextFor(input, false)
export const compileNovelChapterProductionContextV2 = input => compileNovelChapterProductionContextFor(input, true)
