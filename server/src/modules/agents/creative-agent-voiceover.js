import { creativeAgentError } from "./creative-agent-contract.js"
import { creativeVoiceoverDialogueMarker as dialogueMarker, creativeVoiceoverProductionField,
  creativeVoiceoverUnparsedField, parseCreativeVoiceoverLine, readCreativeShotHeading } from "./creative-agent-voiceover-parser.js"
export const creativeVoiceoverPlainLine = line => line.replaceAll("**", "").replace(/^\s*(?:(?:[-*+•]|\d+[.)、]|>)\s+)+/u, "")
  .replace(/^\s*`([^`\r\n]+[:：])`\s*/u, "$1 ")
// Text-only planning heuristics, not measured rates or language-specific limits.
const paceProfiles = {
  relaxed: { label: "舒缓", wordsPerMinute: [110, 150], charactersPerSecond: [3, 4.5] },
  natural: { label: "自然", wordsPerMinute: [150, 210], charactersPerSecond: [4, 6] },
  brisk: { label: "快节奏", wordsPerMinute: [190, 240], charactersPerSecond: [5, 7] }
}
const statedPace = text => {
  const candidates = []
  const patterns = {
    relaxed: /(?:语速|说话|口播|对白|旁白|speaking|voiceover).{0,12}(?:舒缓|慢速|较慢|缓慢|slow|relaxed)|(?:舒缓|慢速|较慢|缓慢|slow|relaxed).{0,8}(?:语速|说话|口播|对白|旁白|speaking|voiceover)/giu,
    natural: /(?:语速|说话速度|口播速度|speaking\s+pace).{0,8}(?:自然|正常|natural|normal)|(?:自然|正常|natural|normal).{0,8}(?:语速|说话速度|口播速度|speaking\s+pace)/giu,
    brisk: /(?:语速|说话|口播|对白|旁白|speaking|voiceover).{0,12}(?:快节奏|较快|快速|brisk|fast)|(?:快节奏|较快|快速|brisk|fast).{0,8}(?:语速|说话|口播|对白|旁白|speaking|voiceover)/giu
  }
  for (const [pace, pattern] of Object.entries(patterns)) for (const match of text.matchAll(pattern)) {
    const prefix = text.slice(Math.max(0, match.index - 10), match.index).split(/[，,。;；\n]/u).at(-1)
    if (!/(?:不要|不必|不用|不是|避免|勿|\bnot\b|don't)/iu.test(prefix + match[0])) candidates.push({ pace, index: match.index })
  }
  return candidates.sort((a, b) => b.index - a.index)[0]?.pace
}
export const resolveCreativeVoiceoverOptions = ({ text = "", request = "", pace, timingMode, projectIntent } = {}) => {
  if (pace !== undefined && !Object.hasOwn(paceProfiles, pace) || timingMode !== undefined && !["per_shot", "continuous"].includes(timingMode)) throw creativeAgentError()
  const description = `${request}\n${text}`
  const continuous = /(?:跨镜头?|跨剪辑|跨切镜).{0,10}(?:连续口播|连续对白|连续旁白|连句)|(?:口播|对白|旁白|音轨).{0,10}(?:跨镜连续|跨镜头连续|跨镜连贯)|continuous\s+(?:voiceover|narration|speech)/iu.test(description)
  return { pace: pace ?? statedPace(request) ?? statedPace(text) ?? (projectIntent === "commerce" ? "brisk" : "natural"),
    timingMode: timingMode ?? (continuous || projectIntent === "commerce" ? "continuous" : "per_shot") }
}
export const creativeVoiceoverBudget = ({ durationSeconds, ...options }) => {
  const { pace } = resolveCreativeVoiceoverOptions(options), profile = paceProfiles[pace]
  return { pace, budgetIsAdvisory: true, suggestedWords: profile.wordsPerMinute.map(rate => Math.floor(durationSeconds * rate / 60)),
    suggestedCharacters: profile.charactersPerSecond.map(rate => Math.floor(durationSeconds * rate)) }
}
const translationLine = /^\s*[（(]?(?:中文释义|中文翻译|中文对照\s*[（(]\s*不朗读\s*[）)]|(?:Chinese\s+)?Translation|Meaning)\s*[:：].*$/iu
export const creativeVoiceoverReviewHeading = line => /^\s*#{1,6}\s+(?:(?:交稿|交付|最终稿|稿件)?自检|(?:口播|台词)(?:检查|核查|校验|与自检)|(?:Delivery\s+)?(?:Checklist|Review))(?:\s|[:：]|$)/iu.test(line)
export const creativeVoiceoverDeliveryPrefix = text => /^(?:(?:人物|角色|主角|女声|男声)?(?:现场|同期声)?(?:口播|对白|旁白|画外音))\s*(?:[（(]([^）)]+)[）)])?\s*(?:——|—|：|:)\s*/u.exec(text)
export const creativeVoiceoverPolicy = steps => ({ version: 1, voiceover: steps.some(step => step.name === "load_skill" && step.status === "completed" &&
  step.result?.workflowOwnerKind !== "viral_remake" &&
  (step.result?.validationPolicy?.voiceover === "timed-script-v1" || step.result?.workflowOwnerKind === "creative_strategy")) ? "timed-script-v1" : null })

// A saved script can contradict a known video duration even when it has no
// dialogue. Older writers stored timed manuscripts as plain documents.
export const assertDeliveredScriptDuration = ({ text, durationSeconds, kind, steps = [] }) => {
  if (durationSeconds == null) return
  const timedDocument = kind === "document" && steps.some(step => step.name === "load_skill" && step.status === "completed" &&
    step.result?.validationPolicy?.voiceover === "timed-script-v1")
  if (kind !== "script" && kind !== "prompt" && !timedDocument) return
  for (const line of text.split(/\r?\n/u)) {
    const shot = readCreativeShotHeading(creativeVoiceoverPlainLine(line))
    if (shot && Math.max(shot.startSeconds, shot.endSeconds) > durationSeconds) throw creativeAgentError("VALIDATION_ERROR",
      `镜头 ${shot.shot} 的时间段为 ${shot.startSeconds}–${shot.endSeconds} 秒，超过目标视频时长 ${durationSeconds} 秒。`)
  }
}

export const creativeVoiceoverDuration = (requested, target) => {
  if (requested != null && (!Number.isInteger(requested) || requested < 1 || requested > 120)) throw creativeAgentError()
  return requested == null ? target : target == null ? requested : Math.min(requested, target)
}

export const assertCreativeWorkflowVoiceover = ({ text, durationSeconds, skill, policy, ...options }) => {
  if (skill?.workflowOwnerKind === "viral_remake" || !(policy?.voiceover === "timed-script-v1" || skill?.workflowOwnerKind === "creative_strategy") ||
    !/(?:镜头|Shot)\s*\d+/iu.test(text) || !dialogueMarker.test(text.replaceAll("**", ""))) return
  const inferredDuration = Math.max(0, ...Array.from(text.matchAll(/\d{1,2}:\d{2}(?:\.\d+)?\s*[-–—]\s*(\d{1,2}):(\d{2}(?:\.\d+)?)/gu), m => Number(m[1]) * 60 + Number(m[2])))
  // Preserve structural validation. A statistical estimate cannot certify or
  // prohibit a spoken performance, nor require the writer to delete its meaning.
  return estimateCreativeVoiceover({ ...options, text, language: "按稿件对白语言", durationSeconds: durationSeconds ?? Math.ceil(inferredDuration) })
}

const estimate = ({ text, language, durationSeconds, availableSeconds = durationSeconds, pace, timingMode }) => {
  const syllables = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
  const characterCount = (text.match(syllables) ?? []).length
  const wordCount = (text.replace(syllables, " ").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length
  const profile = paceProfiles[pace], round = value => Math.round(value * 10) / 10
  const minSeconds = round(characterCount / profile.charactersPerSecond[1] + wordCount * 60 / profile.wordsPerMinute[1])
  const maxSeconds = round(characterCount / profile.charactersPerSecond[0] + wordCount * 60 / profile.wordsPerMinute[0])
  const requiredWordsPerMinute = availableSeconds > 0 ? round(wordCount * 60 / availableSeconds) : 0
  const requiredCharactersPerSecond = availableSeconds > 0 ? round(characterCount / availableSeconds) : 0
  const status = minSeconds > availableSeconds ? "shorten" : maxSeconds > availableSeconds ? "borderline" : "fits"
  return { version: 2, advisory: true, measurement: "text_estimate", pace, timingMode,
    characterCount, wordCount, language, durationSeconds, availableSeconds, minSeconds, maxSeconds, status, requiredWordsPerMinute, requiredCharactersPerSecond,
    summary: `按${profile.label}表达粗估 ${minSeconds}–${maxSeconds} 秒，说话窗口 ${availableSeconds} 秒${wordCount ? `，需约 ${requiredWordsPerMinute} 词/分钟` : ""}${characterCount ? `，需约 ${requiredCharactersPerSecond} 字/秒` : ""}。${status === "shorten" ? "当前分配较密，可调整说话窗口、连续音轨或精炼冗词，保留核心信息。" : status === "borderline" ? "需靠近较快语速或结合实际配音调整剪辑点。" : "在所选节奏的试算范围内。"}仅为文本估算建议，不是硬词数上限，不代表已配音或试听；未自动扣除停顿，实际时长与清晰度以配音或成片为准。` }
}

// Structured spoken tracks already distinguish actual words from silence.
// They reuse the statistical engine without parsing those words as a script.
export const estimateCreativeVoiceoverText = estimate

// The same tool accepts a complete shot script, so three variants do not require
// a separate paid reasoning turn for every short line of dialogue.
export const estimateCreativeVoiceover = ({ text, language, durationSeconds, ...options }) => {
  if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 120) throw creativeAgentError("VALIDATION_ERROR", "请先确定目标视频时长，再检查口播。")
  const resolved = resolveCreativeVoiceoverOptions({ ...options, text })
  const plain = text.split(/\r?\n/u).map(creativeVoiceoverPlainLine).join("\n")
  if (!/(?:镜头|Shot)\s*\d+/iu.test(plain) || !dialogueMarker.test(plain)) return estimate({ text, language, durationSeconds, ...resolved })
  const segments = []; let current = null, afterDialogue = false, inReview = false
  for (const [lineIndex, line] of plain.split(/\r?\n/u).entries()) {
    const { shot, dialogue, ambiguous } = parseCreativeVoiceoverLine(line)
    const field = !dialogue && creativeVoiceoverProductionField(line)
    if (shot) {
      current = { ...shot, text: "", hasDialogue: false }
      afterDialogue = false
      inReview = false
      segments.push(current)
    } else if (/^\s*#{1,6}\s/u.test(line)) {
      inReview = creativeVoiceoverReviewHeading(line)
      // A new manuscript section is outside the preceding shot. Only a timed
      // shot can reopen its dialogue scope; metadata never extends its speech.
      current = null; afterDialogue = false
    } else if (/^\s*\[?(?:音频方向|负面约束|Audio Direction|Negative Constraints)/iu.test(line)) current = null
    // Delivery review prose (for example “口播：已完成长度粗估”) is metadata,
    // not another line of speech in the last shot. A new timed shot exits it.
    if (inReview) continue
    if (current && afterDialogue && translationLine.test(line)) continue
    if (ambiguous || !dialogue && (dialogueMarker.test(line) || (current && line.trim() && !shot && !field &&
      (afterDialogue || creativeVoiceoverUnparsedField(line))))) {
      throw creativeAgentError("VALIDATION_ERROR", `第 ${lineIndex + 1} 行对白格式未完整解析；不要将台词放在表格或未标记的续行。请把对应镜头与完整台词写为：\n镜头 1（00:00 - 00:03）\n对白（语言）：完整台词\n镜头编号、时间和语言请保留该镜头的实际值。`)
    }
    // Explicit silence is evidence; a missing marker or ambient sound alone
    // is not. Preserve continuation checking across every production field.
    if (current && field?.silent) { current.hasDialogue = true; afterDialogue = true }
    if (dialogue && !current) throw creativeAgentError("VALIDATION_ERROR", "请把对白写在对应镜头的时间段内，再检查完整稿。")
    if (dialogue && current) {
      const delivery = creativeVoiceoverDeliveryPrefix(dialogue[2])
      const raw = dialogue[2].slice(delivery?.[0].length ?? 0).replace(/\s*[（(](?:语气|停顿|tone)[^）)]*[）)]\s*$/iu, "").trim()
      if ((raw.match(/"/gu) ?? []).length % 2 || (raw.match(/“/gu) ?? []).length !== (raw.match(/”/gu) ?? []).length ||
        (raw.match(/「/gu) ?? []).length !== (raw.match(/」/gu) ?? []).length) throw creativeAgentError("VALIDATION_ERROR", "对白引号未闭合，请将完整台词写在同一对白行，再检查最终稿。")
      const spoken = raw.replace(/^["“「]|["”」]$/gu, "")
      if (!spoken.trim()) throw creativeAgentError("VALIDATION_ERROR", "请把最终台词写在对白标签同一行；没有口播请明确写无。")
      if (!/^(?:无|无对白|无口播|none|no dialogue)[。.\s]*$/iu.test(spoken)) current.text += `${current.text ? " " : ""}${spoken}`
      current.language = dialogue[1] ?? delivery?.[1] ?? language
      current.hasDialogue = true
      afterDialogue = true
    }
  }
  if (segments.some(s => !s.hasDialogue)) throw creativeAgentError("VALIDATION_ERROR", "有镜头没有完整对白标记；无口播的镜头请明确写“对白：无”，不能据缺失台词判定长度通过。")
  if (!segments.length || segments.some(s => s.startSeconds < 0 || s.endSeconds <= s.startSeconds || s.endSeconds > durationSeconds)) {
    throw creativeAgentError("VALIDATION_ERROR", "镜头时间段无效或超过目标视频时长，请先修正时间轴。")
  }
  const spoken = segments.filter(s => s.text.trim())
  const groups = []
  for (const segment of spoken) {
    const previous = groups.at(-1)
    const adjacent = previous && Math.abs(previous.endSeconds - segment.startSeconds) < .001 && previous.language === segment.language
    const connected = previous && /(?:\.{3}|…)["”」]?\s*$/u.test(previous.text) && /^\s*["“「]?(?:\.{3}|…)/u.test(segment.text)
    if (adjacent && (resolved.timingMode === "continuous" || connected)) {
      previous.shots.push(segment.shot); previous.text += ` ${segment.text}`; previous.endSeconds = segment.endSeconds
    } else groups.push({ shots: [segment.shot], startSeconds: segment.startSeconds, endSeconds: segment.endSeconds, text: segment.text, language: segment.language })
  }
  const speechGroups = groups.map(group => ({ ...group, ...estimate({ text: group.text, language: group.language,
    durationSeconds: group.endSeconds - group.startSeconds, ...resolved }) }))
  const windows = []
  for (const group of [...groups].sort((a, b) => a.startSeconds - b.startSeconds)) {
    const previous = windows.at(-1)
    if (previous && group.startSeconds <= previous.end) previous.end = Math.max(previous.end, group.endSeconds)
    else windows.push({ start: group.startSeconds, end: group.endSeconds })
  }
  const availableSeconds = Math.round(windows.reduce((sum, window) => sum + window.end - window.start, 0) * 10) / 10
  const overall = estimate({ text: spoken.map(s => s.text).join(" "), language, durationSeconds, availableSeconds, ...resolved })
  const checked = spoken.map(s => ({ ...s, ...estimate({ text: s.text, language: s.language, durationSeconds: s.endSeconds - s.startSeconds, ...resolved }),
    speechGroupIndex: speechGroups.findIndex(group => group.shots.includes(s.shot)) }))
  const statuses = [overall.status, ...speechGroups.map(s => s.status)]
  const status = statuses.includes("shorten") ? "shorten" : statuses.includes("borderline") ? "borderline" : "fits"
  const issues = speechGroups.filter(s => s.status !== "fits").map(s => `镜头 ${s.shots.join("–")}：粗估 ${s.minSeconds}–${s.maxSeconds} 秒，说话窗口 ${s.durationSeconds} 秒`)
  return { ...overall, status, script: true, segments: checked, speechGroups,
    summary: `${overall.summary} 已按 ${speechGroups.length} 个说话段核对，明确连句共用连续窗口，剪辑切镜不必另起一句。${issues.length ? ` 时间分配建议：${issues.join("；")}。保留卖点、痛点、钩子和购买引导；不要仅为通过粗估反复删词。` : " 未将画面说明计入口播。"}` }
}
