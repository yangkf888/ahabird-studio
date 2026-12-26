import { compileNovelContextParts } from "./novel-bible-method.js"
import { compileNovelChapterContinuity } from "./novel-chapter-continuity.js"
import { readNovelRollingSourcePredecessors } from "./novel-rolling-source-contract.js"
import { readNovelChapterReplan } from "./novel-chapter-replan.js"

// NF 42ed8c8b authoring-recipes.ts buildAuthoringOutlineBatchPrompt + originalityRule.
// Transport is JSON-only; each validated card has one deterministic full Markdown document.
export const novelOutlineBatchInstruction = `你是长篇故事总纲的分批规划编辑。本批只规划指定章节区间，必须服从已经锁定的全书宏观总纲、用户大纲和故事圣经。
用户锁定事实和已提供的大纲优先级最高；上一批结尾是本批开局的既成事实。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经或总纲中的 user_edited_markdown 是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以 user_edited_markdown 为准。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
已确认故事圣经、宏观总纲和最近已采用章节卡以本次提供的确切 Markdown 版本为准，不用旧机器字段覆盖人工编辑。未经明确授权不得推翻已确认事实。
没有提供的前章记忆不得编造，来源正文节选不是已经阅读全文；依据材料覆盖说明判断可用材料。
只返回一个合法 JSON object，不输出 Markdown、代码块或 display/data 标签；系统为每章确定性渲染完整中文文稿。
只返回以下结构：
{"chapter_cards":[{"chapter_index":1,"title":"标题","goal":"本章目标","conflict":"核心冲突","events":["事件1","事件2","事件3"],"characters":["角色"],"locations":["地点"],"state_change":"章末实质变化","hook":"结尾钩子"}]}
chapter_cards 数量必须恰好等于指定范围章数，只能覆盖指定区间，序号连续且不重复；每章至少 3 个具体事件。不要提前展开下一批。`
export const novelOutlineBatchInstructionV2 = `你是长篇故事总纲的滚动规划编辑。本批只规划指定章节区间，必须服从已经锁定的全书宏观总纲、用户大纲、故事圣经、最近已采用章节卡和完整承接记忆。
用户锁定事实和已提供的大纲优先级最高；已确认承接记忆与上一批结尾是本批开局的既成事实。前章正文若标记为节选，只能使用明确显示的Unicode范围，不得声称读过省略中段，也不能让记忆摘要冒充原文。
所有内容必须原创。不得搬运、续写、改写、拼接或影射复刻任何现有小说、影视、动漫、游戏及网络作品的具体人物、专有名词、世界规则、情节链、名场面或标志性台词。
用户明确提供在本项目中的原创大纲、人物设定和已有章节属于允许续写的创作底稿，必须延续其中的锁定事实；这项许可不适用于用户没有提供正文的外部作品。
故事圣经、总纲或章节卡中的人工Markdown是用户确认后的最新编辑稿；如与同一资产的旧结构化字段冲突，以确切人工文稿为准。未经明确授权不得推翻已确认事实。
即使输入提到某部作品，也只能抽取题材、节奏、情绪等抽象偏好；人物身份、核心机制、冲突因果、关键场景、反转路径和结局必须重新设计。
常见类型梗可以使用，但至少在人物代价、规则限制、关系结构或因果结果上完成两处实质性重构，避免换名照搬。
只返回一个合法 JSON object，不输出 Markdown、代码块或 display/data 标签；系统为每章确定性渲染完整中文文稿。
只返回以下结构：
{"chapter_cards":[{"chapter_index":13,"title":"标题","goal":"本章目标","conflict":"核心冲突","events":["事件1","事件2","事件3"],"characters":["角色"],"locations":["地点"],"state_change":"章末实质变化","hook":"结尾钩子"}]}
chapter_cards 数量必须恰好等于指定范围章数，只能覆盖指定区间，序号连续且不重复；每章至少 3 个具体事件。不要提前展开下一批，不生成正文、记忆或制作卡。`
const invalid = path => { throw Object.assign(new TypeError("章节批次上下文不完整。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const exact = (value, keys) => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).length === keys.length && keys.every(key => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key); return descriptor?.enumerable && Object.hasOwn(descriptor, "value")
})
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const textCoverage = (value, max, path) => {
  if (typeof value !== "string" || !value.trim()) invalid(path)
  const chars = Array.from(value)
  if (chars.length > max || chars.some(char => { const n = char.codePointAt(0); return n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && ![9, 10, 13].includes(n) })) invalid(path)
  return { sourceCharacters: chars.length, includedCharacters: chars.length, complete: true, ranges: [{ start: 0, end: chars.length }] }
}
const compileBatchContext = ({ projectTitle, brief, sourceChapters = [], confirmedBibleMarkdown, confirmedOutlineMarkdown, previousCards = [], startChapter, endChapter, continuity, sourceProsePredecessors, replan }, rolling, sourceBacked = false) => {
  const base = compileNovelContextParts({ projectTitle, brief, sourceChapters })
  if (!Number.isSafeInteger(startChapter) || !Number.isSafeInteger(endChapter) || startChapter < (rolling ? 13 : 1) || endChapter < startChapter || endChapter - startChapter >= 3 ||
    endChapter > (rolling || replan ? brief.targetChapters : Math.min(brief.targetChapters, 12))) invalid("range")
  const confirmedBible = textCoverage(confirmedBibleMarkdown, 200000, "confirmedBibleMarkdown"), confirmedOutline = textCoverage(confirmedOutlineMarkdown, 200000, "confirmedOutlineMarkdown")
  if (!Array.isArray(previousCards) || Object.getPrototypeOf(previousCards) !== Array.prototype || previousCards.length > 2 || Reflect.ownKeys(previousCards).length !== previousCards.length + 1) invalid("previousCards")
  let last = 0
  const artifactIds = new Set(), prior = []
  for (let i = 0; i < previousCards.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(previousCards, String(i))
    if (!descriptor || !Object.hasOwn(descriptor, "value")) invalid("previousCards")
    const card = descriptor.value
    if (!exact(card, ["chapterIndex", "artifactId", "revisionId", "title", "markdown"]) || !Number.isSafeInteger(card.chapterIndex) || card.chapterIndex <= last || card.chapterIndex >= startChapter ||
      !uuid(card.artifactId) || !uuid(card.revisionId) || artifactIds.has(card.artifactId)) invalid("previousCards")
    textCoverage(card.title, 200, "previousCards.title")
    const range = textCoverage(card.markdown, 200000, "previousCards.markdown")
    prior.push({ chapterIndex: card.chapterIndex, artifactId: card.artifactId, revisionId: card.revisionId, title: card.title, ...range })
    last = card.chapterIndex; artifactIds.add(card.artifactId)
  }
  if (rolling && !sourceBacked && (prior.length !== 2 || prior[0].chapterIndex !== startChapter - 2 || prior[1].chapterIndex !== startChapter - 1)) invalid("previousCards")
  const sourcePredecessors = sourceBacked ? readNovelRollingSourcePredecessors(sourceProsePredecessors, { continuity, previousCards: prior, startChapter }) : null
  const coverage = { ...base.coverage }; delete coverage.previousBible
  let priorSourceChapters, priorMemory, priorSourceText, memoryText, compressionLog = [...base.compressionLog]
  if (rolling) {
    const compiled = compileNovelChapterContinuity({ chapterIndex: startChapter, ...continuity })
    priorSourceChapters = compiled.priorSourceChapters; priorMemory = compiled.priorMemoryCoverage
    priorSourceText = compiled.proseText; memoryText = compiled.memoryText; compressionLog.push(...compiled.compressionLog)
  } else {
    const recent = sourceChapters.filter(chapter => chapter.chapterIndex < startChapter).sort((a, b) => a.chapterIndex - b.chapterIndex).slice(-2), priorSourceParts = []
    priorSourceChapters = []
    for (const [index, chapter] of recent.entries()) {
      const characters = Array.from(chapter.content), total = characters.length, nearest = index === recent.length - 1, maximum = nearest ? 1920 : 720
      const ranges = total <= maximum ? [{ start: 0, end: total }] : nearest ? [{ start: 0, end: 320 }, { start: total - 1600, end: total }] : [{ start: total - 720, end: total }]
      const included = ranges.reduce((sum, range) => sum + range.end - range.start, 0), complete = included === total
      priorSourceChapters.push({ chapterIndex: chapter.chapterIndex, title: chapter.title, sourceCharacters: total, includedCharacters: included, complete, ranges })
      priorSourceParts.push(`--- 第 ${chapter.chapterIndex} 章《${chapter.title}》（${complete ? "全文" : "节选，未展示全文"}；Unicode范围 ${ranges.map(range => `[${range.start},${range.end})`).join("、")}）---\n${ranges.map(range => characters.slice(range.start, range.end).join("")).join("\n\n[中段未提供；承接记忆尚未接入]\n\n")}`)
    }
    priorSourceText = priorSourceParts.join("\n\n") || "未提供本批之前的来源正文。"; memoryText = "未提供：本阶段尚未接入正文完成后的承接记忆，不得编造。"; priorMemory = { provided: false }
  }
  const cardsText = previousCards.length ? previousCards.map(card => `--- 第 ${card.chapterIndex} 章《${card.title}》 ---\n${card.markdown}`).join("\n\n") : "（未提供前批已采用章节卡）"
  const coverageText = compressionLog.length ? compressionLog.join("\n") : rolling ? "正式上游、完整承接记忆和所列前章正文均按标注范围提供。" : "提供的材料均完整呈现；前章记忆未提供。"
  const userText = `为《${projectTitle}》规划全书 ${brief.targetChapters} 章中的第 ${startChapter} 到 ${endChapter} 章。\n\n${base.briefText}\n\n${base.materialsText}\n\n【故事圣经：已确认完整正文】\n${confirmedBibleMarkdown}\n\n【最近前章承接记忆】\n${memoryText}\n\n【当前输入的全局来源正文取样】\n${base.sourceText}\n\n【最近前章正文：${rolling ? "确切已确认版本的标注范围" : "当前输入中最近两章的确切节选"}】\n${priorSourceText}\n\n【上一批结尾：最近已采用章节卡的确切版本全文】\n${cardsText}\n\n【已锁定全书宏观总纲：已确认完整正文】\n${confirmedOutlineMarkdown}\n\n【材料覆盖说明】\n${coverageText}\n\nchapter_cards 必须恰好 ${endChapter - startChapter + 1} 条，只能覆盖第 ${startChapter} 到 ${endChapter} 章，序号连续且不重复；每章至少 3 个具体事件。不要提前展开下一批。`
  const output = { chapter_cards: Array.from({ length: endChapter - startChapter + 1 }, (_, index) => ({
    chapter_index: startChapter + index, title: "填写本章标题", goal: "填写本章目标", conflict: "填写核心冲突",
    events: ["填写具体事件一", "填写具体事件二", "填写具体事件三"], characters: ["填写出场人物"], locations: ["填写场景地点"],
    state_change: "填写章末实质变化", hook: startChapter + index === brief.targetChapters ? "填写最终章的收束与余韵，不能省略该字段" : "填写结尾钩子"
  })) }
  const finalText = `${userText}${sourceBacked ? `\n【已写成来源章：确切采用身份】\n${JSON.stringify(sourcePredecessors)}\n这些章没有计划卡，以本次完整承接记忆及标注范围的已确认正文作为既成事实，不补造章节卡，也不把来源材料中的未发生计划当作历史。` : ""}\n每张卡片必须包含下面全部9个字段；不能写完events就结束。最后一章同样保留characters、locations、state_change、hook，hook表达收束与余韵。用实际创作内容替换占位说明。\n【本批输出结构：所有字段必须保留】\n${JSON.stringify(output)}`
  if (Array.from(finalText).length > 300000) invalid("context.userText")
  return { userText: finalText, compressionLog, coverage: { ...coverage, confirmedBible, confirmedOutline, previousCards: prior, priorSourceChapters, priorMemory, ...(sourceBacked ? { sourceProsePredecessors: sourcePredecessors } : {}) } }
}
export const compileNovelOutlineBatchContext = input => compileBatchContext(input, false)
export const compileNovelOutlineBatchContextV2 = input => compileBatchContext(input, true)

export const compileNovelOutlineBatchContextV3 = input => compileBatchContext(input, true, true)

export const compileNovelOutlineReplanContext = input => {
  const replan = readNovelChapterReplan(input.replan, input.startChapter, input.endChapter)
  if (!Array.isArray(input.baseCardDocuments) || input.baseCardDocuments.length !== replan.baseCards.length) invalid("replan.baseCards")
  const base = compileBatchContext(input, input.startChapter > 12, Boolean(input.sourceProsePredecessors?.length))
  const baseCards = replan.baseCards.map((card, index) => {
    const document = input.baseCardDocuments[index]
    if (!exact(document, ["title", "markdown"])) invalid("replan.baseCards")
    textCoverage(document.title, 200, "replan.title")
    return { ...card, title: document.title, ...textCoverage(document.markdown, 200000, "replan.markdown") }
  })
  const userText = `${base.userText}\n\n【本轮明确重规划要求：仅作用于本批章节卡】\n${replan.instruction}\n\n【待替换章卡的确切原版本全文】\n${input.baseCardDocuments.map((card, index) => `--- 第 ${baseCards[index].chapterIndex} 章《${card.title}》 ---\n${card.markdown}`).join("\n\n")}\n\n只按本轮要求返回本批新章节卡候选。旧正文、制作卡、记忆和历史版本保持原样；候选尚未采用，不得把修改后的计划当成既成事实。`
  if (Array.from(userText).length > 300000) invalid("context.userText")
  return { ...base, userText, coverage: { ...base.coverage, replan: { instruction: replan.instruction, baseCards } } }
}
