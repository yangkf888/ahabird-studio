import { compileNovelContextParts } from "./novel-bible-method.js"
import { compileNovelChapterContinuity } from "./novel-chapter-continuity.js"

// NF 42ed8c8b authoring-recipes.ts chapterReviewPrompt + humanProseRule.
// JSON-only replaces display/data dual writing; a deterministic renderer presents every field.
const chapterReviewInstruction = sequential => `你是严格但务实的中文小说审稿人。检查事实和连续性硬伤，也检查模板化 AI 表达，但不要为追求挑错而改写作者风格。
只报告能定位、能修复的问题。必须检查原创性风险：熟悉作品的专有设定、角色组合、关键桥段链和标志性表达一旦疑似复刻，至少标为 warning。
消除模板化 AI 文风：不用‘命运的齿轮开始转动’‘嘴角勾起一抹弧度’‘眼底闪过一丝’‘空气仿佛凝固’等高频套话。
不堆砌形容词、排比金句、同义反复和段尾总结；让人物通过带目的的动作、具体反应、打断、停顿和有信息差的对白显露情绪。
每场戏都要由在场人物眼下的目标和阻力托住；场景结束时至少让信息、关系、计划、风险或局势发生一项可感知变化，没有变化的寒暄、设定说明和氛围段落应压缩。
人物性格落实在选择、退让、隐瞒、犯错和付出的代价上；对白必须承担试探、遮掩、说服、拖延、靠近或推开等作用，共同知道的背景不要借对白重念。
细节服从当前视角和行动：近距离视角不写人物此刻无法知道的事；动作或对白已经显出情绪时，不再追加同义解释。
关键选择、关系变化、秘密暴露和不可逆动作使用完整场景；重复劳动、移动和读者已知的过程允许概述，避免全章都像剧情摘要或均匀的场景切片。
每个角色的措辞、观察重点和应对习惯要可区分；场景细节必须参与冲突或人物选择，不写无功能的氛围填充。
只输出一个合法 JSON object，不输出代码块或 display/data 标签，人读 Markdown 由系统确定性渲染。严格返回以下四个字段：
{
 "passed":true,
 "summary":"总体判断",
 "issues":[{"dimension":"character/timeline/storyline/foreshadowing/originality/ai_flavor/viewpoint/progression/adaptation","severity":"critical/warning/suggestion","location":"可定位的原文片段或段落描述","description":"具体问题","suggestion":"最小修改建议"}],
 "adaptation_readiness":{"score":0,"strengths":["可直接转成剧本和画面的优点"],"risks":["进入一提前需要注意的风险"]}
}
审稿时逐场检查目标、阻力和状态变化；视角越界归入 viewpoint，场景或段落没有新增动作、信息、选择或后果归入 progression，动作后重复解释、万能段落和统一句式归入 ai_flavor。
没有 critical 或 warning、没有明显原创性风险、没有连续模板化 AI 表达时 passed 才为 true；score 为 0-100，达到 85 才视为可直接进入一提。这个评分是原模型建议，不是用户授权，不自动触发改编或费用。
本次正文、制作卡和正式上游文稿均按确切版本全文提供；以人工确认的 Markdown 事实为准，不从旧 JSON 猜测被编辑的内容。${sequential ? "本章必须承接提供的确切前章事实；前章记忆以完整snapshot提供，前章正文只含披露范围的节选，未展示的正文不代表已读，用户材料按覆盖说明使用，不得编造。" : "第一章没有前章正文或承接记忆，不得编造；用户材料覆盖范围以说明为准。"}
summary 最多4000个Unicode字符，issues最多100条；每条location最多2000，description和suggestion各最多4000；strengths和risks各最多100条、每条最多2000。只报告可定位证据，不把段落描述冒充精确字符坐标。本步骤只生成审稿报告，不改正文、不自动修订或生成记忆。`
export const novelChapterReviewInstruction = chapterReviewInstruction(false)
export const novelChapterReviewInstructionV2 = chapterReviewInstruction(true)
const evidenceReviewInstruction = sequential => chapterReviewInstruction(sequential).replace(
  "只报告能定位、能修复的问题。",
  "只报告能定位、能修复的问题。critical 和 warning 的 location 要引用当前正文中的确切原文短片段，并指出相冲突的已确认事实或本章较早的原文位置；同章内核对道具损坏与持有人、地点、时间和人物知情范围。找不到确切证据或仅凭推测时不得宣称硬伤，应标为 suggestion 或在总体判断中注明待人工核实。篇幅在 50%—200% 参考区间外但未达 25%/300% 极端异常时，只作 suggestion，不单独否定审稿通过。"
)
export const novelChapterReviewInstructionV1_1 = evidenceReviewInstruction(false)
export const novelChapterReviewInstructionV3 = evidenceReviewInstruction(true)
export const novelChapterReviewInstructionV1_2 = `${evidenceReviewInstruction(false)}
提交前结构自检：只输出一个 JSON object，顶层恰好包含 passed、summary、issues、adaptation_readiness 四字段。每条 issues.dimension 只能从 character、timeline、storyline、foreshadowing、originality、ai_flavor、viewpoint、progression、adaptation 中选一个；无法归类的观察写入 summary，不新增无效 issue。adaptation_readiness 必须始终是 {"score":0到100的数字,"strengths":[],"risks":[]} 形状，即使没有优点或风险也保留空数组。不得省略该字段、输出 Markdown 或附加说明。`
const invalid = path => { throw Object.assign(new TypeError("章节全文审稿上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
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
const compileNovelChapterReviewContextFor = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, confirmedOutlineMarkdown, chapterIndex, chapterCard, production, prose, continuity }, sequential) => {
  if (sequential) {
    if (!continuity || Object.getPrototypeOf(continuity) !== Object.prototype || Reflect.ownKeys(continuity).length !== 2 ||
      !["previousMemory", "priorProse"].every(key => { const d = Object.getOwnPropertyDescriptor(continuity, key); return d?.enumerable && Object.hasOwn(d, "value") })) invalid("continuity")
    if (chapterIndex > brief?.targetChapters) invalid("chapterIndex")
  } else if (chapterIndex !== 1) invalid("chapterIndex")
  const sequentialContext = sequential ? compileNovelChapterContinuity({ chapterIndex, previousMemory: continuity.previousMemory, priorProse: continuity.priorProse }) : null
  const confirmedBible = full(confirmedBibleMarkdown, 200000, "confirmedBibleMarkdown"), confirmedOutline = full(confirmedOutlineMarkdown, 200000, "confirmedOutlineMarkdown")
  const card = manuscript(chapterCard, "chapterCard"), productionCoverage = manuscript(production, "production")
  exact(prose, ["artifactId", "revisionId", "text"], "prose")
  if (!uuid(prose.artifactId) || !uuid(prose.revisionId)) invalid("prose")
  const proseCoverage = { artifactId: prose.artifactId, revisionId: prose.revisionId, ...full(prose.text, 500000, "prose.text") }
  const parts = compileNovelContextParts({ projectTitle, brief, sourceChapters }), coverage = { ...parts.coverage }; delete coverage.previousBible
  const compressionLog = sequentialContext ? [...parts.compressionLog, ...sequentialContext.compressionLog] : parts.compressionLog
  const userText = `审查第 ${chapterIndex} 章《${chapterCard.title}》。\n\n项目：《${projectTitle}》\n\n${parts.briefText}\n\n${parts.materialsText}\n\n【故事圣经：已确认完整正文】\n${confirmedBibleMarkdown}\n\n【故事总纲：已确认完整正文】\n${confirmedOutlineMarkdown}\n\n【当前原始章节卡/作者补充：确切版本全文】\n${chapterCard.markdown}\n\n【章节制作卡：已确认确切版本全文】\n${production.markdown}\n\n【分层前章承接台账】\n${sequentialContext ? sequentialContext.memoryText : "这是第一章，没有前章记忆，不得编造。"}\n\n【近章节选】\n${sequentialContext ? sequentialContext.proseText : "这是第一章，没有前章正文。"}\n\n【正文：本章canonical确切版本全文】\n${prose.text}\n\n【用户来源材料：按明确覆盖范围阅读】\n${parts.sourceText}\n\n【材料覆盖说明】\n${compressionLog.length ? compressionLog.join("\n") : "提供的材料均完整呈现。"}\n被审查正文、制作卡及正式上游文稿均为全文；仅返回四字段原模型审稿报告，不输出修订正文。`
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { userText, compressionLog, coverage: { ...coverage, confirmedBible, confirmedOutline, chapterCard: card,
    priorSourceChapters: sequentialContext?.priorSourceChapters ?? [], priorMemory: sequentialContext?.priorMemoryCoverage ?? { provided: false }, production: productionCoverage, prose: proseCoverage } }
}

export const compileNovelChapterReviewContext = input => compileNovelChapterReviewContextFor(input, false)
export const compileNovelChapterReviewContextV2 = input => compileNovelChapterReviewContextFor(input, true)
