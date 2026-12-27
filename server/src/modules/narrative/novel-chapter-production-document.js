const invalid = path => { throw Object.assign(new TypeError("章节制作卡不符合文档契约。"), { code: "NOVEL_RESULT_INVALID", path }) }
const text = (max, name = false) => (value, path) => {
  if (typeof value !== "string" || !value.trim() || name && value !== value.trim()) invalid(path)
  let size = 0
  for (const char of value) { const n = char.codePointAt(0); if (++size > max || n >= 0xd800 && n <= 0xdfff || n === 127 || n < 32 && (name || ![9, 10, 13].includes(n))) invalid(path) }
  return value
}
const object = fields => (value, path) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== Object.keys(fields).length) invalid(path)
  return Object.fromEntries(Object.entries(fields).map(([key, read]) => {
    const d = Object.getOwnPropertyDescriptor(value, key)
    if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(`${path}.${key}`)
    return [key, read(d.value, `${path}.${key}`)]
  }))
}
const array = (read, max, min = 1) => (value, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < min || value.length > max || Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  return Array.from({ length: value.length }, (_, i) => {
    const d = Object.getOwnPropertyDescriptor(value, String(i)); if (!d?.enumerable || !Object.hasOwn(d, "value")) invalid(path)
    return read(d.value, `${path}[${i}]`)
  })
}
const names = array(text(200, true), 50)
const reader = object({ chapter_goal: text(10000), opening_entry: text(10000), characters: names,
  scenes: array(object({ location: text(200, true), characters: names, purpose: text(5000), visual_task: text(5000) }), 20),
  event_chain: array(object({ phase: text(80, true), event: text(5000), cause: text(5000), effect: text(5000) }), 50),
  key_dialogues: array(object({ speaker: text(200, true), intent: text(5000), subtext: text(5000), counter: text(5000) }), 50, 0),
  protagonist_decision: object({ decision: text(5000), purpose: text(5000), cost: text(5000) }), payoff_or_reversal: text(10000),
  ending_state_change: text(10000), ending_hook: text(10000), hard_constraints: array(text(2000), 50) })
const bullets = values => values.map(value => `- ${value}`).join("\n")
const markdown = v => ["# 章节制作卡", "## 本章核心目标", v.chapter_goal, "## 开篇入口", v.opening_entry, "## 出场角色", bullets(v.characters),
  "## 场景安排", ...v.scenes.map((s, i) => `### 场景 ${i + 1} · ${s.location}\n\n出场角色：${s.characters.join("、")}\n\n场景作用：${s.purpose}\n\n画面任务：${s.visual_task}`),
  "## 事件因果链", ...v.event_chain.map((e, i) => `### ${i + 1} · ${e.phase}\n\n事件：${e.event}\n\n原因：${e.cause}\n\n结果：${e.effect}`),
  "## 关键对白", ...(v.key_dialogues.length ? v.key_dialogues.map(d => `### ${d.speaker}\n\n意图：${d.intent}\n\n潜台词：${d.subtext}\n\n对方回应：${d.counter}`) : ["本章无指定关键对白。"]),
  "## 主角主动选择", `选择：${v.protagonist_decision.decision}\n\n目的：${v.protagonist_decision.purpose}\n\n代价：${v.protagonist_decision.cost}`,
  "## 正反馈与反转", v.payoff_or_reversal, "## 章末状态变化", v.ending_state_change, "## 下一章钩子", v.ending_hook, "## 不可违反的事实", bullets(v.hard_constraints)].join("\n\n")
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
export const readNovelChapterProduction = value => {
  const result = reader(value, "production"), allowed = new Set(result.characters)
  if (allowed.size !== result.characters.length) invalid("production.characters")
  result.scenes.forEach((scene, i) => { if (new Set(scene.characters).size !== scene.characters.length || scene.characters.some(name => !allowed.has(name))) invalid(`production.scenes[${i}].characters`) })
  result.key_dialogues.forEach((dialogue, i) => { if (!allowed.has(dialogue.speaker)) invalid(`production.key_dialogues[${i}].speaker`) })
  text(200000)(markdown(result), "markdown")
  return freeze(result)
}
export const renderNovelChapterProduction = value => markdown(readNovelChapterProduction(value))
