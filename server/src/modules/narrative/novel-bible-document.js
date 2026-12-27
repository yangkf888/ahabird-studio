// NF novel.bible.v1 data contract. Counts suggested by the recipe remain prompting guidance.
const invalid = path => { throw Object.assign(new TypeError("故事圣经内容不符合文档契约。"), { code: "NOVEL_RESULT_INVALID", path }) }
const text = (maximum, { name = false } = {}) => (value, path) => {
  if (typeof value !== "string" || !value.trim() || name && value !== value.trim()) invalid(path)
  let count = 0
  for (const character of value) {
    const point = character.codePointAt(0)
    if (++count > maximum || point >= 0xd800 && point <= 0xdfff || point < 32 && (name || ![9, 10, 13].includes(point)) || point === 127) invalid(path)
  }
  return value
}
const array = (reader, maximum, minimum = 0) => (value, path) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < minimum || value.length > maximum ||
    Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  const result = []
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid(`${path}[${index}]`)
    result.push(reader(descriptor.value, `${path}[${index}]`))
  }
  return result
}
const object = schema => (value, path) => {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype ||
    Reflect.ownKeys(value).length !== Object.keys(schema).length) invalid(path)
  const result = {}
  for (const [key, read] of Object.entries(schema)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid(`${path}.${key}`)
    result[key] = read(descriptor.value, `${path}.${key}`)
  }
  return result
}
const name = text(200, { name: true })
const readDocument = object({
  logline: text(3000), theme: text(3000),
  originality_design: object({ distinctive_core: text(5000), trope_rebuilds: array(text(3000), 50),
    identity_anchors: array(text(2000), 100), similarity_red_flags: array(text(2000), 100) }),
  style_convention: object({ point_of_view: text(2000), tone: text(2000), pacing: text(3000), dialogue: text(3000),
    visual_language: text(5000), avoid: array(text(2000), 100) }),
  world: object({ era_and_scope: text(5000), core_rules: array(text(3000), 100), social_pressure: text(5000), visual_motifs: array(text(2000), 100) }),
  characters: array(object({ name, role: text(200), appearance_anchor: text(2000), public_profile: text(3000), hidden_profile: text(3000),
    core_belief: text(2000), want: text(2000), need: text(2000), flaw: text(2000), voice: text(2000),
    relationships: array(object({ target: name, relation: text(1000), tension: text(2000) }), 50) }), 50, 1),
  locations: array(object({ name, type: text(200), visual_anchor: text(3000), story_function: text(3000), related_characters: array(name, 50) }), 50, 1),
  locked_facts: array(text(3000), 200)
})
const deepFreeze = value => {
  if (value && typeof value === "object") { Object.values(value).forEach(deepFreeze); Object.freeze(value) }
  return value
}
const validateReferences = document => {
  const characters = new Set()
  document.characters.forEach((character, index) => {
    if (characters.has(character.name)) invalid(`bible.characters[${index}].name`)
    characters.add(character.name)
  })
  const locations = new Set()
  document.locations.forEach((location, index) => {
    if (locations.has(location.name)) invalid(`bible.locations[${index}].name`)
    locations.add(location.name)
    location.related_characters.forEach((target, targetIndex) => {
      if (!characters.has(target)) invalid(`bible.locations[${index}].related_characters[${targetIndex}]`)
    })
  })
  document.characters.forEach((character, index) => character.relationships.forEach((relation, relationIndex) => {
    if (!characters.has(relation.target)) invalid(`bible.characters[${index}].relationships[${relationIndex}].target`)
  }))
}
const renderDocument = document => {
  const parts = []; let count = 0
  const append = value => {
    for (let offset = 0; offset < value.length; offset += value.codePointAt(offset) > 0xffff ? 2 : 1) {
      if (++count > 200000) invalid("bible.renderedMarkdown")
    }
    parts.push(value)
  }
  const line = (value = "") => append(`${value}\n`)
  const paragraph = (label, value) => { line(`**${label}**`); line(value); line() }
  const list = (label, values) => {
    line(`**${label}**`)
    if (!values.length) line("（未列出）")
    for (const value of values) line(`- ${value}`)
    line()
  }
  line("# 故事圣经"); line()
  paragraph("故事承诺", document.logline); paragraph("主题与情感落点", document.theme)
  line("## 原创设计"); line()
  paragraph("独特因果机制", document.originality_design.distinctive_core)
  list("类型梗的重构", document.originality_design.trope_rebuilds)
  list("故事识别锚点", document.originality_design.identity_anchors)
  list("相似性风险与避让", document.originality_design.similarity_red_flags)
  line("## 叙事与文风"); line()
  for (const [key, label] of [["point_of_view", "叙事视角"], ["tone", "整体基调"], ["pacing", "节奏规则"],
    ["dialogue", "对白规则"], ["visual_language", "画面、感官与意象"]]) paragraph(label, document.style_convention[key])
  list("禁用写法", document.style_convention.avoid)
  line("## 世界设定"); line()
  paragraph("时代与故事范围", document.world.era_and_scope)
  list("不可违反的世界规则", document.world.core_rules)
  paragraph("现实与社会压力", document.world.social_pressure)
  list("可复用的视觉意象", document.world.visual_motifs)
  line("## 人物"); line()
  for (const [index, character] of document.characters.entries()) {
    line(`### ${index + 1}. ${character.name}`); line()
    for (const [key, label] of [["role", "身份定位"], ["appearance_anchor", "外观锚点"], ["public_profile", "公开身份与行为"],
      ["hidden_profile", "隐藏动机与秘密"], ["core_belief", "核心信念"], ["want", "表层目标"], ["need", "深层需要"],
      ["flaw", "人物弱点"], ["voice", "说话习惯与潜台词"]]) paragraph(label, character[key])
    line("**人物关系**")
    if (!character.relationships.length) line("（未列出）")
    for (const relation of character.relationships) { line(`- ${relation.target}：${relation.relation}`); line(`  关系张力：${relation.tension}`) }
    line()
  }
  line("## 核心地点"); line()
  for (const [index, location] of document.locations.entries()) {
    line(`### ${index + 1}. ${location.name}`); line()
    paragraph("地点类型", location.type); paragraph("稳定视觉特征", location.visual_anchor); paragraph("故事功能", location.story_function)
    list("关联人物", location.related_characters)
  }
  line("## 锁定事实"); line()
  for (const fact of document.locked_facts) line(`- ${fact}`)
  if (!document.locked_facts.length) line("（未列出）")
  return parts.join("")
}

export const readNovelBibleDocument = value => {
  const document = readDocument(value, "bible")
  validateReferences(document)
  renderDocument(document)
  return deepFreeze(document)
}
export const renderNovelBibleMarkdown = value => renderDocument(readNovelBibleDocument(value))
