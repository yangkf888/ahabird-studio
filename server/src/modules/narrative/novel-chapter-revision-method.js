import { compileNovelContextParts } from "./novel-bible-method.js"
import { compileNovelChapterContinuity } from "./novel-chapter-continuity.js"

// NF 42ed8c8b chapterRevisionPrompt + originalityRule + humanProseRule.
// JSON text transport and explicit report-mode authority replace implicit mixed Markdown/JSON authority.
const chapterRevisionInstruction = sequential => `你是严谨的中文小说修订编辑。根据审稿报告修订当前章节，只处理报告中有证据、可执行的问题，不做无关重写。
保留原稿已经成立的情节、细节、人物声音和作者风格；修改必须服从故事圣经锁定事实、总纲、章节制作卡和前章既成事实。
critical 与 warning 必须逐项解决；suggestion 仅在不破坏节奏、人物动机和锁定事实时采用。审稿建议若与更高优先级事实冲突，以高优先级事实为准。
修订后仍需保持完整章节，而不是输出改动说明、补丁、对照表或审稿回复。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经或总纲中的 user_edited_markdown 是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以 user_edited_markdown 为准。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
消除模板化 AI 文风：不用‘命运的齿轮开始转动’‘嘴角勾起一抹弧度’‘眼底闪过一丝’‘空气仿佛凝固’等高频套话。
不堆砌形容词、排比金句、同义反复和段尾总结；让人物通过带目的的动作、具体反应、打断、停顿和有信息差的对白显露情绪。
每场戏都要由在场人物眼下的目标和阻力托住；场景结束时至少让信息、关系、计划、风险或局势发生一项可感知变化，没有变化的寒暄、设定说明和氛围段落应压缩。
人物性格落实在选择、退让、隐瞒、犯错和付出的代价上；对白必须承担试探、遮掩、说服、拖延、靠近或推开等作用，共同知道的背景不要借对白重念。
细节服从当前视角和行动：近距离视角不写人物此刻无法知道的事；动作或对白已经显出情绪时，不再追加同义解释。
关键选择、关系变化、秘密暴露和不可逆动作使用完整场景；重复劳动、移动和读者已知的过程允许概述，避免全章都像剧情摘要或均匀的场景切片。
每个角色的措辞、观察重点和应对习惯要可区分；场景细节必须参与冲突或人物选择，不写无功能的氛围填充。
修订要求：
1. 对 issues 中每个 critical 和 warning 在正文中落实修复，不遗漏时间、地点、身份、人物动机、信息知情范围和原创性问题。
2. suggestion 只做最小必要修改；不要借机更换主线、增加无关角色、扩写下一章或重置人物关系。
3. location 是定位线索，不要求机械保留原句；以 description 和 suggestion 指向的问题为准。
4. 保持原章事件顺序、核心因果、有效细节与大致篇幅，除非审稿问题本身要求调整。
5. 修订后静默复核所有审稿问题，并确保正文从开头到结尾完整连贯。
本次问题清单的来源必须遵守输入中的报告模式。original 模式的全部原 issues 已在确定性报告 Markdown 中完整呈现；edited_markdown 模式以所选人工报告全文为最新要求，不得从旧 JSON 恢复被作者删去的问题，不得将旧 passed 或 score 当成当前强制清单。以上逐项修订要求只应用于本次有效清单；无可执行意见时保留原稿，不制造无关修改或暗中重新审稿。
已确认正式文稿和当前正文以本次确切版本全文为准；${sequential ? "本章必须承接提供的确切前章事实；前章记忆以完整snapshot提供，前章正文只含披露范围的节选，未展示的正文不代表已读，用户材料按覆盖说明使用，不得编造。" : "第一章没有前章正文或记忆，不能编造。"}材料覆盖范围以说明为准。85分或passed不是修订、采用或改编授权。
只返回一个合法 JSON object，唯一字段 text 为完整修订后的纯净小说正文。不输出标题、提纲、注释、自评、修改说明、patch、审稿回复或 Markdown 代码围栏，不在JSON外输出内容。本次只生成修订候选，不自动采用、审稿、生成记忆或改编。`
export const novelChapterRevisionInstruction = chapterRevisionInstruction(false)
export const novelChapterRevisionInstructionV2 = chapterRevisionInstruction(true)
const lengthAwareRevisionInstruction = sequential => chapterRevisionInstruction(sequential).replace(
  "只返回一个合法 JSON object",
  "篇幅控制：读取用户消息中的每章目标字数，以 Unicode 字符数（含标点和换行、不含 JSON 转义开销）近似计数。若报告指出篇幅超限或不足，这是必须解决的 warning。为抵消模型常见的少算偏差，修订时把目标字数的 85%—95% 作为安全目标（例如目标 800 字时写到约 680—760 个 Unicode 字符），绝不能超过目标的 120%。完成关键事件后优先删去重复解释、同义心理描写、可合并的环境句和无变化过渡，不得靠截断事件达标；低于下限时只补有功能的动作、冲突、感官证据或承接。输出前从头到尾静默复核一次，拿不准时继续压缩，不在正文中报告计数。\n只返回一个合法 JSON object"
)
export const novelChapterRevisionInstructionV1_1 = lengthAwareRevisionInstruction(false)
export const novelChapterRevisionInstructionV3 = lengthAwareRevisionInstruction(true)
const flexibleLengthRevisionInstruction = sequential => chapterRevisionInstruction(sequential).replace(
  "只返回一个合法 JSON object",
  "篇幅原则：目标字数仅作为篇幅参考，不是硬性上下限。章节可随剧情密度自然长短变化，优先保留关键事件、人物动机、情感节奏和完整场景。只有审稿报告明确标记为 warning 的极端篇幅异常才必须调整；suggestion 级篇幅偏差不得单独触发压缩重写。确需调整时，优先删除重复解释和无变化过渡，或补充有功能的动作与承接；不得为了凑字数注水，也不得为了达标删除关键事件或截断场景。\n只返回一个合法 JSON object"
)
export const novelChapterRevisionInstructionV1_2 = flexibleLengthRevisionInstruction(false)
export const novelChapterRevisionInstructionV4 = flexibleLengthRevisionInstruction(true)
const focusedRevisionInstruction = sequential => flexibleLengthRevisionInstruction(sequential)
  .replace("篇幅原则：目标字数仅作为篇幅参考，不是硬性上下限。",
    "篇幅重心：尽量让修订后的章节靠近用户目标字数，同时允许剧情所需的长短变化，不把 50%—200% 参考区间当作每章都应达到上沿的目标。")
  .replace("critical 与 warning 必须逐项解决；suggestion 仅在不破坏节奏、人物动机和锁定事实时采用。",
    "critical 与 warning 只有在当前正文和已确认事实中能找到确切依据时才逐项解决；无法证实的审稿推断不强行写入正文。suggestion 仅在不破坏节奏、人物动机和锁定事实时采用。")
export const novelChapterRevisionInstructionV1_3 = focusedRevisionInstruction(false)
export const novelChapterRevisionInstructionV5 = focusedRevisionInstruction(true)
const invalid = path => { throw Object.assign(new TypeError("章节修订上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const exact = (value, keys, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== keys.length || !keys.every(key => {
    const d = Object.getOwnPropertyDescriptor(value, key); return d?.enumerable && Object.hasOwn(d, "value")
  })) invalid(path)
}
const full = (value, maximum, path, singleLine = false) => {
  if (typeof value !== "string" || !value.trim() || singleLine && value !== value.trim()) invalid(path)
  let count = 0
  for (const char of value) { const n = char.codePointAt(0); if (++count > maximum || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (singleLine || ![9, 10, 13].includes(n))) invalid(path) }
  return { sourceCharacters: count, includedCharacters: count, complete: true, ranges: [{ start: 0, end: count }] }
}
const manuscript = (value, path) => {
  exact(value, ["artifactId", "revisionId", "title", "markdown"], path)
  if (!uuid(value.artifactId) || !uuid(value.revisionId)) invalid(path)
  full(value.title, 200, `${path}.title`, true)
  return { artifactId: value.artifactId, revisionId: value.revisionId, title: value.title, ...full(value.markdown, 200000, `${path}.markdown`) }
}
const compileNovelChapterRevisionContextFor = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, confirmedOutlineMarkdown, chapterIndex, chapterCard, production, existingProse, review, continuity }, sequential) => {
  if (sequential) {
    if (!continuity || Object.getPrototypeOf(continuity) !== Object.prototype || Reflect.ownKeys(continuity).length !== 2 ||
      !["previousMemory", "priorProse"].every(key => { const d = Object.getOwnPropertyDescriptor(continuity, key); return d?.enumerable && Object.hasOwn(d, "value") })) invalid("continuity")
    if (chapterIndex > brief?.targetChapters) invalid("chapterIndex")
  } else if (chapterIndex !== 1) invalid("chapterIndex")
  const sequentialContext = sequential ? compileNovelChapterContinuity({ chapterIndex, previousMemory: continuity.previousMemory, priorProse: continuity.priorProse }) : null
  const confirmedBible = full(confirmedBibleMarkdown, 200000, "confirmedBibleMarkdown"), confirmedOutline = full(confirmedOutlineMarkdown, 200000, "confirmedOutlineMarkdown")
  const card = manuscript(chapterCard, "chapterCard"), productionCoverage = manuscript(production, "production")
  exact(existingProse, ["artifactId", "revisionId", "text"], "existingProse")
  if (!uuid(existingProse.artifactId) || !uuid(existingProse.revisionId)) invalid("existingProse")
  const proseCoverage = { artifactId: existingProse.artifactId, revisionId: existingProse.revisionId, ...full(existingProse.text, 500000, "existingProse.text") }
  if (Array.from(existingProse.text.trim()).length < 20) invalid("existingProse.text")
  exact(review, ["taskId", "artifactId", "revisionId", "mode", "title", "markdown"], "review")
  if (![review.taskId, review.artifactId, review.revisionId].every(uuid) || !["original", "edited_markdown"].includes(review.mode)) invalid("review")
  full(review.title, 200, "review.title", true)
  const reviewCoverage = { taskId: review.taskId, artifactId: review.artifactId, revisionId: review.revisionId, mode: review.mode, title: review.title, ...full(review.markdown, 500000, "review.markdown") }
  const parts = compileNovelContextParts({ projectTitle, brief, sourceChapters }), coverage = { ...parts.coverage }; delete coverage.previousBible
  const authority = review.mode === "original" ? "original：本次清单为原模型报告，全部严格原issues已由确定性Markdown完整呈现。" : "edited_markdown：本次清单仅以人工报告全文为最新要求；不回填旧JSON问题、评分或通过判断，不恢复被删建议。"
  const compressionLog = sequentialContext ? [...parts.compressionLog, ...sequentialContext.compressionLog] : parts.compressionLog
  const userText = `请按审稿报告修订第 ${chapterIndex} 章《${chapterCard.title}》。\n\n项目：《${projectTitle}》\n\n${parts.briefText}\n\n${parts.materialsText}\n\n【故事圣经：已确认完整正文】\n${confirmedBibleMarkdown}\n\n【故事总纲：已确认完整正文】\n${confirmedOutlineMarkdown}\n\n【当前原始章节卡/作者补充：确切版本全文】\n${chapterCard.markdown}\n\n【章节制作卡：已确认确切版本全文】\n${production.markdown}\n\n【分层前章承接台账】\n${sequentialContext ? sequentialContext.memoryText : "这是第一章，没有前章记忆，不得编造。"}\n\n【近章节选】\n${sequentialContext ? sequentialContext.proseText : "这是第一章，没有前章正文。"}\n\n【本次审稿报告模式与依据】\n${authority}\n\n【本次审稿报告：所选版本全文】\n${review.markdown}\n\n【当前正文：canonical确切版本全文】\n${existingProse.text}\n\n【用户来源材料：按明确覆盖范围阅读】\n${parts.sourceText}\n\n【材料覆盖说明】\n${compressionLog.length ? compressionLog.join("\n") : "提供的材料均完整呈现。"}\n报告、当前正文及正式上游文稿均完整提供；只返回完整修订正文 {"text":"..."}。`
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { userText, compressionLog, coverage: { ...coverage, confirmedBible, confirmedOutline, chapterCard: card,
    priorSourceChapters: sequentialContext?.priorSourceChapters ?? [], priorMemory: sequentialContext?.priorMemoryCoverage ?? { provided: false }, production: productionCoverage, existingProse: proseCoverage, review: reviewCoverage } }
}

export const compileNovelChapterRevisionContext = input => compileNovelChapterRevisionContextFor(input, false)
export const compileNovelChapterRevisionContextV2 = input => compileNovelChapterRevisionContextFor(input, true)
