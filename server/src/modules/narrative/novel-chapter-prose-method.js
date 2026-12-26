import { compileNovelContextParts } from "./novel-bible-method.js"
import { compileNovelChapterContinuity } from "./novel-chapter-continuity.js"

// NF 42ed8c8b chapterDraftPrompt, originalityRule and humanProseRule, including all nine writing requirements.
// Transport changes to one JSON text field; the text remains the full canonical prose candidate.
const chapterProseInstruction = sequential => `你是面向漫剧改编的中文小说单章作者。章节制作卡中的事件链、角色范围、锁定事实和章末变化是硬约束。
可以在表现层自由补充动作、神态、感官细节、潜台词和自然过渡，但不得改变事件因果、人物关系和世界规则。
使用清晰短段落；对白独立成段；优先用可见动作和场景细节推进，减少解释性总结、空洞抒情和模板化心理描写。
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
写作要求：
1. 按 event_chain 顺序完整落地，不用总结句跳过关键事件。
2. 只使用制作卡列出的核心角色；无名路人仅可承担必要环境功能。
3. key_dialogues 要转化为自然对白或等价冲突动作，保留 intent 和 subtext，不机械照抄。
4. 分层承接台账和近章节选属于既成事实：人物状态、道具位置、关系、时间地点与信息知情范围必须无缝延续，但不要复述上一章。
5. 当前章节已有正文若非空，保留其中作者已经确认的事实和有效细节，可以重写表达，但不要无故删掉人工补充的设定。
6. 故事总纲控制全局方向，当前章节制作卡控制本章事件；如有措辞差异，以故事圣经 locked_facts 和已经发生的前章事实为最高约束。
7. 章尾落在 ending_state_change 和 ending_hook 上，不续写下一章。
8. 每 300-500 字至少发生一次可感知的新动作、信息变化、关系反应或局势变化；不得靠总结和内心独白虚增篇幅。
9. 完稿前静默检查：删除可替换到任何小说里的万能句，修正连续三个相同句式开头，并确保主要人物对白遮住姓名后仍能区分。
已确认故事圣经、宏观总纲、章节卡和制作卡以提供的确切 Markdown 全文为准，不能用旧结构化字段覆盖人工编辑。${sequential ? "本章必须承接提供的确切前章事实；前章记忆以完整snapshot提供，前章正文只含披露范围的节选，未展示的正文不代表已读，用户材料按覆盖说明使用，不得编造。" : "第一章没有前章正文与记忆，不得编造；用户来源材料中未展示的范围不能声称已读。"}
只返回一个合法 JSON object，唯一字段为 text。text 必须是从开头到结尾的完整纯净小说正文，不是摘要、标题、提纲、patch、修改说明或审稿意见；不在 text 中输出注释、自评或 Markdown 代码围栏，不在 JSON 外输出任何内容。只生成当前章节的正文候选，不自动审稿、生成记忆或改编。`
export const novelChapterProseInstruction = chapterProseInstruction(false)
export const novelChapterProseInstructionV2 = chapterProseInstruction(true)
export const novelChapterProseInstructionV3 = novelChapterProseInstructionV2.replace(
  "只返回一个合法 JSON object",
  "篇幅控制：读取用户消息中的每章目标字数，以 Unicode 字符数（含标点、不含 JSON 转义开销）近似计数；完整落地制作卡事件后，将正文静默压缩或补足到目标的 80%—120%。超过上限时优先删除重复解释、同义心理描写和无变化过渡，不截断关键事件；低于下限时只补有功能的动作、冲突、感官证据或承接，不注水。输出前静默复核一次篇幅，不在正文中报告计数。\n只返回一个合法 JSON object"
)
const flexibleLengthInstruction = sequential => chapterProseInstruction(sequential).replace(
  "只返回一个合法 JSON object",
  "篇幅参考：用户消息中的每章目标字数只用于控制作品量级，不是硬性上下限。优先完整落地关键事件、人物选择、情感节奏和章末变化，允许不同章节随剧情密度自然长短变化；不得为了凑字数注水，也不得为了达标删掉关键事件或截断场景。输出前只需静默检查正文是否明显残缺或失控冗长，不在正文中报告计数。\n只返回一个合法 JSON object"
)
export const novelChapterProseInstructionV1_2 = flexibleLengthInstruction(false)
export const novelChapterProseInstructionV4 = flexibleLengthInstruction(true)
const focusedLengthInstruction = sequential => flexibleLengthInstruction(sequential)
  .replace("篇幅参考：用户消息中的每章目标字数只用于控制作品量级，不是硬性上下限。",
    "篇幅重心：用户消息中的每章目标字数是通常应靠近的作品量级，不是必须截断的硬上限。50%—200% 只是允许剧情伸缩的参考区间，不是每章都写到上沿的目标。汉字数与含标点换行的 Unicode 字符数不同，不要声称能精确计数；若明显超过目标，先确认增加的场景、选择与后果确有叙事作用。")
  .replace("1. 按 event_chain 顺序完整落地，不用总结句跳过关键事件。",
    "1. 按 event_chain 顺序保留必要因果。关键选择和不可逆转折写成完整场景；无状态变化的移动、重复劳动与读者已知过程可用短过渡承接，不把每个事件都等量扩写。")
  .replace("8. 每 300-500 字至少发生一次可感知的新动作、信息变化、关系反应或局势变化；不得靠总结和内心独白虚增篇幅。",
    "8. 让每个场景产生可感知的新动作、信息、关系或局势变化；不得为满足固定字数频次虚构无关事件，也不得靠总结和内心独白虚增篇幅。")
export const novelChapterProseInstructionV1_3 = focusedLengthInstruction(false)
export const novelChapterProseInstructionV5 = focusedLengthInstruction(true)

const invalid = path => { throw Object.assign(new TypeError("章节正文上下文不符合契约。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const exact = (value, keys, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== keys.length || !keys.every(key => {
    const field = Object.getOwnPropertyDescriptor(value, key); return field?.enumerable && Object.hasOwn(field, "value")
  })) invalid(path)
}
const full = (value, maximum, path, label = false, allowBlank = false) => {
  if (typeof value !== "string" || !allowBlank && !value.trim() || label && value !== value.trim()) invalid(path)
  let count = 0
  for (const char of value) { const n = char.codePointAt(0); if (++count > maximum || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (label || ![9, 10, 13].includes(n))) invalid(path) }
  return { sourceCharacters: count, includedCharacters: count, complete: true, ranges: count ? [{ start: 0, end: count }] : [] }
}
const manuscript = (value, path) => {
  exact(value, ["artifactId", "revisionId", "title", "markdown"], path)
  if (!uuid(value.artifactId) || !uuid(value.revisionId)) invalid(path)
  full(value.title, 200, `${path}.title`, true)
  return { artifactId: value.artifactId, revisionId: value.revisionId, title: value.title, ...full(value.markdown, 200000, `${path}.markdown`) }
}
const compileNovelChapterProseContextFor = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, confirmedOutlineMarkdown, chapterIndex, chapterCard, production, existingProse = null, continuity }, sequential) => {
  if (sequential) {
    if (!continuity || Object.getPrototypeOf(continuity) !== Object.prototype || Reflect.ownKeys(continuity).length !== 2 ||
      !["previousMemory", "priorProse"].every(key => { const d = Object.getOwnPropertyDescriptor(continuity, key); return d?.enumerable && Object.hasOwn(d, "value") })) invalid("continuity")
    if (chapterIndex > brief?.targetChapters) invalid("chapterIndex")
  } else if (chapterIndex !== 1) invalid("chapterIndex")
  const sequentialContext = sequential ? compileNovelChapterContinuity({ chapterIndex, previousMemory: continuity.previousMemory, priorProse: continuity.priorProse }) : null
  const confirmedBible = full(confirmedBibleMarkdown, 200000, "confirmedBibleMarkdown"), confirmedOutline = full(confirmedOutlineMarkdown, 200000, "confirmedOutlineMarkdown")
  const card = manuscript(chapterCard, "chapterCard"), productionCoverage = manuscript(production, "production")
  let proseCoverage = null
  if (existingProse !== null) {
    exact(existingProse, ["artifactId", "revisionId", "text"], "existingProse")
    if (!uuid(existingProse.artifactId) || !uuid(existingProse.revisionId)) invalid("existingProse")
    proseCoverage = { artifactId: existingProse.artifactId, revisionId: existingProse.revisionId, ...full(existingProse.text, 500000, "existingProse.text", false, true) }
  }
  const parts = compileNovelContextParts({ projectTitle, brief, sourceChapters }), coverage = { ...parts.coverage }; delete coverage.previousBible
  const compressionLog = sequentialContext ? [...parts.compressionLog, ...sequentialContext.compressionLog] : parts.compressionLog
  const userText = `请写第 ${chapterIndex} 章《${chapterCard.title}》，目标约 ${brief.targetWordsPerChapter} 字。\n\n项目：《${projectTitle}》\n\n${parts.briefText}\n\n${parts.materialsText}\n\n【故事圣经：已确认完整正文】\n${confirmedBibleMarkdown}\n\n【故事总纲：已确认完整正文】\n${confirmedOutlineMarkdown}\n\n【当前原始章节卡/作者补充：已采用确切版本全文】\n${chapterCard.markdown}\n\n【章节制作卡：已确认确切版本全文】\n${production.markdown}\n\n【分层前章承接台账】\n${sequentialContext ? sequentialContext.memoryText : "这是第一章，没有前章承接记忆，不得编造。"}\n\n【近章节选】\n${sequentialContext ? sequentialContext.proseText : "这是第一章，没有前章正文；未来来源不是已经发生的前章。"}\n\n【当前章节已有正文：canonical确切版本全文】\n${existingProse === null ? "（首次生成，暂无已有正文）" : existingProse.text}\n\n【用户来源材料：按明确覆盖范围阅读】\n${parts.sourceText}\n\n【材料覆盖说明】\n${compressionLog.length ? compressionLog.join("\n") : "所提供材料均完整呈现。"}\n所有已确认文稿及已有canonical正文均完整提供，不可遗漏其中人工补充的事实。请仅返回包含完整正文的 {"text":"..."}。`
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { userText, compressionLog, coverage: { ...coverage, confirmedBible, confirmedOutline, chapterCard: card,
    priorSourceChapters: sequentialContext?.priorSourceChapters ?? [], priorMemory: sequentialContext?.priorMemoryCoverage ?? { provided: false }, production: productionCoverage, existingProse: proseCoverage } }
}

export const compileNovelChapterProseContext = input => compileNovelChapterProseContextFor(input, false)
export const compileNovelChapterProseContextV2 = input => compileNovelChapterProseContextFor(input, true)
