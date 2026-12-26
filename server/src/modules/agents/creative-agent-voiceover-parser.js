const dialogueLine = /^\s*(?:对白|台词|Dialogue|口播|旁白|Voiceover|Narration)\s*(?:[（(]([^）)]+)[）)])?\s*[:：]\s*(.*)$/iu
export const creativeVoiceoverDialogueMarker = /(?:对白|台词|Dialogue|口播|旁白|Voiceover|Narration)\s*(?:[（(][^）)]+[）)])?\s*[:：]/iu
const seconds = time => { const [minutes, secs] = time.split(":").map(Number); return minutes * 60 + secs }
const timedShot = /(?:镜头|Shot)\s*(\d+).*?(\d{1,2}:\d{2}(?:\.\d+)?)\s*[-–—]\s*(\d{1,2}:\d{2}(?:\.\d+)?)/iu
const timedShotHeading = new RegExp(`^\\s*(?:#{1,6}\\s+)?${timedShot.source}`, timedShot.flags)
const shotRange = match => match && ({ shot: Number(match[1]), startSeconds: seconds(match[2]), endSeconds: seconds(match[3]) })
export const readCreativeShotHeading = line => shotRange(timedShotHeading.exec(line))
const followingDialogue = (line, match) => dialogueLine.exec(line.slice(match.index + match[0].length).replace(/^\s*[）)]?\s*(?:与\s*)?/u, ""))

// A production field is a typed part of the manuscript, not merely any short
// label followed by a colon: “爸爸：...” and “Dad: ...” may be unparsed speech.
// Field families also cover compound labels such as 景别／相机 and 画面终点.
// Keep this contract shared with the dialogue scanner and targeted editor.
const productionFields = new Set([
  "画面", "画面提示词", "画面起点", "画面终点", "画面内容", "画面说明", "画面要求", "场景", "场景设置", "场景描述",
  "动作", "动作设计", "动作说明", "运镜", "拍摄", "拍摄要求", "摄影", "视觉", "景别", "机位", "相机", "构图", "灯光", "光线",
  "负面", "负面约束", "备注", "字幕", "表演", "语气", "停顿", "时长", "时间", "时间段", "交接", "衔接", "信息作用", "叙事功能", "镜头作用",
  "performance", "tone", "visual", "visual description", "camera", "camera direction", "framing", "filming", "cinematography",
  "action", "action description", "scene", "scene description", "negative", "negative constraints", "duration", "timing", "continuity", "handoff", "purpose"
])
const audioFields = new Set(["音频", "音频方向", "音效", "音乐", "声音", "声音处理", "声音设计", "声音方向",
  "audio", "audio direction", "sound", "sound design", "sound effects", "sfx", "music"])
const productionField = /^\s*([^:：\n]{1,60})[:：]\s*(.*)$/u
const explicitSilence = /(?:^|[;；,，。.])\s*(?:无对白|无口播|no\s+dialogue|no\s+speech)\s*(?=$|[;；,，。.])/iu
export const creativeVoiceoverProductionField = line => {
  const match = productionField.exec(line)
  if (!match) return null
  const labels = match[1].trim().toLowerCase().split(/\s*[/／、&＆+＋]\s*/u)
  if (!labels.every(label => productionFields.has(label) || audioFields.has(label))) return null
  return { label: match[1], value: match[2], silent: labels.some(label => audioFields.has(label)) && explicitSilence.test(match[2]) }
}
export const creativeVoiceoverUnparsedField = line => /^\s*[^:：\n]{1,40}[:：]/u.test(line)

// Called after the existing Markdown label normalization. Both timing and
// targeted editing must agree on the same shot and spoken text boundaries.
export const parseCreativeVoiceoverLine = line => {
  const match = timedShot.exec(line)
  const shot = shotRange(match)
  let dialogue = dialogueLine.exec(line)
  let ambiguous = false
  // Accept only a standalone heading followed immediately by a dialogue label.
  // A table cell or intervening visual prose remains an unparsed marker, so it
  // cannot silently disappear from the complete-script check.
  if (!dialogue && match && /^\s*(?:#{1,6}\s+)?$/u.test(line.slice(0, match.index))) {
    dialogue = followingDialogue(line, match)
    ambiguous = Boolean(dialogue && (creativeVoiceoverDialogueMarker.test(match[0]) || /(?:^|[^\\])(?:\\\\)*\|/u.test(line)))
  }
  // A second timed shot plus dialogue label belongs to another source span,
  // never to the first editable spoken line. A spoken mention of "Shot 2"
  // alone (even with a time range) does not establish that structure.
  if (dialogue && [...dialogue[2].matchAll(new RegExp(timedShot.source, "giu"))].some(next => followingDialogue(dialogue[2], next))) ambiguous = true
  return { shot, dialogue, ambiguous }
}
