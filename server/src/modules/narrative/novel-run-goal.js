const invalid = () => Object.assign(new Error("本轮小说目标不正确或与当前要求冲突，请明确章节范围和停止阶段。"), { code: "VALIDATION_ERROR" })
const exact = (value, fields) => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
const chapter = value => Number.isSafeInteger(value) && value >= 1 && value <= 200
const writeStops = { none: ["chapter_plan", "production", "prose", "memory"],
  report_only: ["review", "memory"], revise_once: ["revision", "verification", "memory"] }

// Later writing stages require the preceding chapter's adopted prose and memory.
export const needsIntermediateNovelMemory = (goal, chapterIndex) => goal?.operation === "write" &&
  ["prose", "review", "revision", "verification"].includes(goal.stopAfter) && Number.isSafeInteger(chapterIndex) &&
  chapterIndex >= goal.chapterRange.startChapter && chapterIndex < goal.chapterRange.endChapter

// This is immutable execution authorization, never a persistent creation preference.
export const readNovelRunGoal = value => {
  if (!exact(value, ["version", "operation", "chapterRange", "reviewPolicy", "stopAfter"]) || value.version !== 1) throw invalid()
  const { operation, chapterRange, reviewPolicy, stopAfter } = value
  if (![operation, reviewPolicy, stopAfter].every(field => typeof field === "string")) throw invalid()
  if (chapterRange === null) {
    if (operation !== "write" || reviewPolicy !== "none" || !["bible", "outline"].includes(stopAfter)) throw invalid()
  } else {
    if (!exact(chapterRange, ["startChapter", "endChapter"]) || !chapter(chapterRange.startChapter) ||
      !chapter(chapterRange.endChapter) || chapterRange.endChapter < chapterRange.startChapter) throw invalid()
    if (operation === "write") {
      if (!Object.hasOwn(writeStops, reviewPolicy) || !writeStops[reviewPolicy].includes(stopAfter)) throw invalid()
    } else if (operation === "review") {
      if (reviewPolicy !== "report_only" || stopAfter !== "review") throw invalid()
    } else if (operation === "review_revise") {
      if (reviewPolicy !== "revise_once" || !["revision", "verification"].includes(stopAfter) ||
        chapterRange.startChapter !== chapterRange.endChapter) throw invalid()
    } else if (operation === "replan") {
      if (reviewPolicy !== "none" || stopAfter !== "chapter_plan" || chapterRange.endChapter - chapterRange.startChapter >= 3) throw invalid()
    } else throw invalid()
  }
  return { version: 1, operation, chapterRange: chapterRange === null ? null : { ...chapterRange }, reviewPolicy, stopAfter }
}

const numberPattern = "(?:[1-9][0-9]{0,2}|[一二两三四五六七八九十百零〇]+)"
const chineseNumber = value => {
  if (/^[1-9][0-9]*$/u.test(value)) return Number(value)
  const normalized = value.replaceAll("两", "二").replaceAll("〇", "零"), digits = "零一二三四五六七八九"
  let total = 0, current = 0
  for (const character of normalized) {
    if (digits.includes(character)) current = digits.indexOf(character)
    else { total += (current || 1) * (character === "百" ? 100 : 10); current = 0 }
  }
  const result = total + current
  if (!chapter(result)) return NaN
  const remainder = result % 100, tens = Math.floor(remainder / 10), units = remainder % 10
  const canonical = (result >= 100 ? `${digits[Math.floor(result / 100)]}百${remainder > 0 && remainder < 10 ? "零" : ""}` : "") +
    (tens ? `${result < 100 && tens === 1 ? "" : digits[tens]}十` : "") + (units ? digits[units] : "")
  return canonical === normalized ? result : NaN
}
const commandText = message => typeof message === "string" && Array.from(message).length <= 300 &&
  !/[\n\r`"“”「」『』<>]/u.test(message) ? message.trim().replace(/[。.!！]+$/u, "") : null
const constraints = /^(?:不要改写|不要重写|不要修订|不改写|不重写|不修订|只审稿|仅审稿|只给建议|不要继续下一章|不继续下一章|不要再审稿|不再审稿)$/u
// Manuscript quotations are data. Only text outside explicit quoted/code blocks
// may veto the UI's bounded goal; removing a quote never grants a new goal.
const restrictionText = message => typeof message !== "string" ? null : message
  .replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/gu, " ")
  .replace(/^\s*>.*$/gmu, " ")
  .replace(/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/gu, " ")
export const userExcludesNovelMemory = message => Boolean(restrictionText(message)?.split(/[，,。；;!！\n\r]/u).some(part =>
  /^(?:请|本轮|这次|本次|全程|也|先|暂时)*(?:(?:不要|不用|不必|无需|不需要|禁止|别|不)(?:再|自动|额外|继续)?(?:整理|生成|做)?|跳过)(?:章节)?(?:承接)?记忆(?:候选)?(?:吧|了)?$/u.test(part.trim())))
const vetoesReplan = (text, goal) => goal.operation === "replan" && text.split(/[，,。；;!！\n\r]/u).some(clause => {
  if (/(?:只|仅)(?:做)?(?:查看|检查|分析|预览|看)(?:本次|这次)?(?:重规划)?(?:的)?(?:影响|范围)|(?:只|仅)(?:做)?影响分析|(?:只|仅)(?:查看|阅读|看|分析)(?:现有|已有|当前)?(?:文稿|正文|版本|章卡)/u.test(clause)) return true
  const negative = /(?:不要|不再|禁止|取消|停止|先别|暂不|别再|无需|不需要|不(?=重规划|重新规划))/u.exec(clause)
  if (!negative) return false
  const scope = clause.slice(negative.index + negative[0].length)
  if (!/(?:重规划|重新规划)|(?:生成|重做|替换).{0,120}(?:章卡|章节卡|细纲)/u.test(scope)) return false
  const rangePattern = new RegExp(`第?(${numberPattern})(?:章?(?:到|至|[-—–])第?(${numberPattern}))?章`, "gu")
  const ranges = [...scope.matchAll(rangePattern)]
  if (ranges.length) {
    const unresolved = scope.replace(rangePattern, " ")
    if (new RegExp(`第?${numberPattern}(?=\\s*(?:$|[、和及与到至—–-]))`, "u").test(unresolved) || /(?:和|及|与|、)(?:其他|其余|别的)/u.test(scope)) return true
    return ranges.some(range => {
      const start = chineseNumber(range[1]), end = chineseNumber(range[2] ?? range[1])
      return !chapter(start) || !chapter(end) || start <= goal.chapterRange.endChapter && end >= goal.chapterRange.startChapter
    })
  }
  return !/(?:其他|其余|别的|未指定|范围外)/u.test(scope)
})
const vetoesPaidWork = (text, goal) => text.split(/[，,。；;!！\n\r]/u).some(part => {
  // Clarification forms serialize each answer after its question label. Match
  // explicit run controls, not arbitrary creative prohibitions or quoted prose.
  const clause = part.split(/[：:]/u).at(-1).trim().replace(/^(?:(?:请|先|现在|暂时|本轮|本次|这次|当前|我想|我要|我希望)\s*)+/u, "")
  if (/^(?:任务|创作|生成|执行|操作|工作)?(?:取消|停止|结束|暂停)(?:本轮|本次|这次|当前)?(?:任务|创作|生成|执行|操作|工作)?(?:吧|了|即可)?$/u.test(clause) ||
    /^(?:不要|不再|无需|不需要|别|暂不|不)继续(?:吧|了|即可)?$/u.test(clause) ||
    /^(?:只|仅)(?:讨论|交流|聊聊)/u.test(clause) ||
    /^(?:只|仅)(?:做)?(?:分析|查看|阅读|检查|预览|读|看|给建议)/u.test(clause)) return true
  const prohibited = /^(?:不要|不再|无需|不需要|别|暂不|不)(?:再|继续)?(生成|创作|执行)((?:任何|新的?|本轮|本次)?(?:内容|候选|稿件|新稿|结果|任务))?(?:吧|了|即可)?$/u.exec(clause)
  // A review report is permitted by a review-only goal that forbids a new
  // manuscript. Bare "不生成" remains a global stop, including for review.
  return Boolean(prohibited && !(goal.operation === "review" && prohibited[1] !== "执行" && /^(?:新稿|新的?稿件)$/u.test(prohibited[2] ?? "")))
})
const conflicts = (text, goal) => {
  if (!text) return false
  if (vetoesPaidWork(text, goal)) return true
  if (vetoesReplan(text, goal)) return true
  const onlyReview = /只审稿|仅审稿|只给建议/u.test(text)
  const noRevision = /(?:不要|不)(?:改写|重写|修订)/u.test(text)
  const noNext = /(?:不要|不)继续下一章/u.test(text)
  const noReview = /(?:不要|不)再审稿/u.test(text)
  return onlyReview && goal.operation !== "review" || noRevision && goal.reviewPolicy === "revise_once" ||
    noNext && goal.chapterRange !== null && goal.chapterRange.startChapter !== goal.chapterRange.endChapter ||
    noReview && (goal.reviewPolicy === "report_only" || goal.stopAfter === "verification" || goal.reviewPolicy === "revise_once" && goal.stopAfter === "memory")
}

export const inferNovelRunGoal = message => {
  const text = commandText(message)
  if (!text) return null
  const make = (operation, startChapter, endChapter, stopAfter, reviewPolicy = "none") => {
    try {
      const goal = readNovelRunGoal({ version: 1, operation,
        chapterRange: startChapter === null ? null : { startChapter, endChapter }, reviewPolicy, stopAfter })
      return conflicts(text, goal) ? null : goal
    } catch { return null }
  }
  const initialNovel = /^(?:(?:请帮我|帮我|请)\s*)?(?:(?:我想|我要|我希望)\s*)?(?:写|创作)(?:一本|一部|一个)?小说/u.exec(text)
  if (initialNovel) {
    const firstWrite = new RegExp(`(?:先|首先|优先)(?:写|撰写|创作|生成)\\s*(前)?\\s*(?:第\\s*)?(${numberPattern})(?:\\s*章?(?:到|至|[-—–])\\s*第?(${numberPattern}))?\\s*章`, "u").exec(text)
    if (firstWrite) {
      const [, prefix, firstText, lastText] = firstWrite, first = chineseNumber(firstText), last = lastText ? chineseNumber(lastText) : first
      const count = !lastText && (Boolean(prefix) || !firstWrite[0].includes("第"))
      return make("write", count ? 1 : first, last, count || Boolean(lastText) ? "memory" : "prose")
    }
    // A descriptive new-book request authorizes its foundation only unless it
    // explicitly bounds the first chapter-writing batch.
    return make("write", null, null, "bible")
  }
  const [raw, ...limits] = text.split(/[，,；;]/u).map(part => part.trim())
  if (limits.some(limit => !constraints.test(limit))) return null
  const command = raw.replace(/^(?:请帮我|帮我|请)/u, "").replace(/^(?:只|仅)/u, "")
  // A new-book request authorizes one foundation stage, never its unstated
  // chapter count. Intake can carry this visible bounded goal through replies.
  if (/^(?:我想|我要|我希望)?(?:写|创作)(?:一本|一部)?小说$/u.test(command)) return make("write", null, null, "bible")
  if (/^(?:生成|写|创作|制作)(?:故事设定|小说设定|世界观设定|设定)$/u.test(command)) return make("write", null, null, "bible")
  if (/^(?:生成|写|创作|制作)(?:宏观总纲|小说总纲|总纲|大纲)$/u.test(command)) return make("write", null, null, "outline")
  const replan = new RegExp(`^(?:重规划|重新规划)第?(${numberPattern})(?:章?(?:到|至|[-—–])第?(${numberPattern}))?章(?:细纲|章节卡)?$`, "u").exec(command)
  if (replan) return make("replan", chineseNumber(replan[1]), chineseNumber(replan[2] ?? replan[1]), "chapter_plan")
  const range = new RegExp(`^(写|撰写|创作|生成|审稿|审阅|审核|审查|审稿并修订)第?(${numberPattern})(?:章?(?:到|至|[-—–])第?(${numberPattern}))?章(正文)?$`, "u").exec(command)
  if (range) {
    const [, verb, first, last, prose] = range, start = chineseNumber(first), end = last ? chineseNumber(last) : start
    if (verb === "审稿并修订") return make("review_revise", start, end, "verification", "revise_once")
    if (["审稿", "审阅", "审核", "审查"].includes(verb)) return make("review", start, end, "review", "report_only")
    // Without 第, a bare count means chapters 1..N; an explicit chapter is a prose-only request.
    const count = !command.includes("第") && !last && !prose
    return make("write", count ? 1 : start, end, count || last ? "memory" : "prose")
  }
  return null
}

export const resolveNovelRunGoal = ({ message, explicitGoal }) => {
  if (explicitGoal === undefined) return inferNovelRunGoal(message)
  const goal = readNovelRunGoal(explicitGoal)
  if (goal.operation === "replan" && (typeof message !== "string" || !message.trim() || Array.from(message).length > 2000)) throw invalid()
  const text = commandText(message), inferred = inferNovelRunGoal(message)
  // The length/shape limit applies only to positive inference. It must never
  // erase an explicit current-message restriction when a UI goal is supplied.
  if (conflicts(restrictionText(message), goal) || inferred?.operation === "review" && goal.operation !== "review") throw invalid()
  if (inferred?.chapterRange && (!goal.chapterRange || goal.chapterRange.startChapter < inferred.chapterRange.startChapter ||
    goal.chapterRange.endChapter > inferred.chapterRange.endChapter)) throw invalid()
  if (text && /^(?:请帮我|帮我|请)?(?:只|仅)/u.test(text) && inferred &&
    (goal.operation !== inferred.operation || goal.stopAfter !== inferred.stopAfter || goal.reviewPolicy !== inferred.reviewPolicy ||
      inferred.chapterRange && (!goal.chapterRange || goal.chapterRange.startChapter < inferred.chapterRange.startChapter ||
        goal.chapterRange.endChapter > inferred.chapterRange.endChapter))) throw invalid()
  return goal
}
