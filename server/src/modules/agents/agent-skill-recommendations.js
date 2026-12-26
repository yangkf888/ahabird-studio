import families from "./skill-library/discovery-families.js"
import { skillTopicFor, skillTopics } from "./skill-library/skill-topics.js"

const words = new Intl.Segmenter("zh-CN", { granularity: "word" })
const normalize = text => text.normalize("NFKC").toLowerCase()
const directFamilies = families.filter(family => family.directEntry && family.primary)
const indexes = new WeakMap()
const filler = new Set(["设计", "一个", "一张", "一条", "一段", "帮我", "给我", "想做", "生成", "制作", "创作", "需要", "用户", "使用"])

// Narrow templates can match generic words in their instructions. Keep them
// available by name, by topic and for the specific subject they describe.
const specialistTerms = new Map([
  ["skill_dada0d229977", /学业|求职|简历|办公|应届生/u],
  ["skill_0d70dbe008b6", /腹肌|腹部.*洞/u],
  ["skill_be2ecafd262c", /打扫.*(社媒|主页)|主页.*打扫/u],
  ["skill_15dd1f239b9f", /脑洞|头顶.*(打开|掀开)/u],
  ["skill_7b5274379faa", /小人国|微缩人物|迷你人/u],
  ["skill_d667ecb73bec_image", /牛来|niulai/u],
  ["skill_d667ecb73bec_video", /牛来|niulai/u]
])

// The control plane publishes immutable snapshots. Index only public fields,
// never user requests or package contents. A publication replaces the key.
export function skillSearchIndex(items) {
  if (indexes.has(items)) return indexes.get(items)
  const docs = [], byId = new Map(), topics = new Set()
  for (const item of items) {
    if (!item.enabled) continue
    const location = skillTopicFor(item)
    if (location) topics.add(location.group.title)
    byId.set(item.id, item)
    docs.push({ item, location, title: normalize(item.title ?? item.id), tags: normalize((item.tags ?? []).join(" ")),
      description: normalize(item.description?.slice(0, 160) ?? "") })
  }
  const index = { docs, byId, topics: skillTopics.filter(topic => topics.has(topic.title)).map(topic => topic.title) }
  if (Object.isFrozen(items) && items.every(Object.isFrozen)) indexes.set(items, index)
  return index
}

function searchTerms(query) {
  const terms = new Set()
  query = query.replace(/设计一|帮我|给我|做一个|写一个|拍一条|来一段/gu, " ")
  for (const word of words.segment(query)) {
    if (word.isWordLike && word.segment.length >= 2) terms.add(word.segment)
    if (terms.size >= 40) break
  }
  // Segmentation can split names such as 主图 and 复刻 into single characters.
  for (const phrase of query.match(/\p{Script=Han}{2,}/gu) ?? []) {
    for (let i = 0; i + 1 < phrase.length && terms.size < 100; i++) {
      for (let size = 2; size <= 4 && i + size <= phrase.length; size++) terms.add(phrase.slice(i, i + size))
    }
  }
  for (const term of filler) terms.delete(term)
  return terms
}

// Give broad briefs a general starting point alongside the specific matches.
// These are suggestions only. The model still chooses an enabled leaf, or
// asks about a missing deliverable. Never bind a topic to an execution mode.
function briefSuggestions(query, owner) {
  const suggestions = []
  const remake = /复刻|复拍|照着拍|仿拍|复制.*视频|参考片|原视频|迁移.*(?:运镜|动作|结构)/u.test(query)
  const selling = /带货|开箱|试穿|穿搭|种草|产品演示|商品演示|ugc/u.test(query)
  const drama = /漫剧|短剧|剧本|分镜|改编|对白|打戏|打斗/u.test(query) || owner === "comic"
  if (remake) {
    if (selling) suggestions.push("viral_remake_ugc")
    if (drama) suggestions.push("viral_remake_comic")
    if (/广告|品牌/u.test(query)) suggestions.push("viral_remake_ad")
    suggestions.push("skill_9a846e9ae725")
  }
  if (/白底.*宫格/u.test(query)) suggestions.push("image_white_grid")
  if (/详情页文案/u.test(query)) suggestions.push("commerce_detail_copy")
  if (/主图|上架图|商品首图/u.test(query)) {
    if (/上架|电商|详情|套图|一套/u.test(query)) suggestions.push("ecommerce_main_images")
    suggestions.push("image_hero")
  }
  if (/详情页|详情图|商品详情|详情分屏/u.test(query)) suggestions.push("ecommerce_detail_images")
  if (/海报/u.test(query)) suggestions.push("image_poster")
  if (!selling && /口播/u.test(query)) suggestions.push("format_talking_head")
  if (/外星人/u.test(query) && /带货|双人|地球人/u.test(query)) suggestions.push("alien_duo_director")
  if (selling) {
    if (/剧情带货|短剧带货|带货短剧|带货剧情/u.test(query)) {
      if (/(?:^|[^0-9.])15\s*(?:秒|s\b)|(?:^|[^一二三四五六七八九十百])十五秒/u.test(query)) suggestions.push("skill_ed46413040cf")
      else suggestions.push("short_drama_commerce")
    }
    if (/试穿|穿搭|服装|服饰/u.test(query)) suggestions.push("fashion_tryon_video")
    if (/开箱/u.test(query)) suggestions.push("ads_unboxing")
    if (/演示|展示功能/u.test(query)) suggestions.push("commerce_demo")
    if (/带货|种草|ugc/u.test(query)) suggestions.push("ads_ugc", "commerce_demo")
  }
  if (drama) {
    if (/分镜图|故事板图/u.test(query) && /漫剧|漫画|短剧/u.test(query)) suggestions.push("image_storyboard_comic")
    if (/主体设定图|角色设定图|人物设定图|三视图/u.test(query) && /漫剧|短剧/u.test(query)) suggestions.push("drama_subject_reference_board")
    if (/剧本.*分镜|逐镜.*提示词|分镜提示词/u.test(query)) suggestions.push("drama_script_to_shot_prompts")
    if (/提取.*主体|提炼.*主体|主体.*提取/u.test(query)) suggestions.push("drama_script_subject_extraction")
    if (/对白|台词/u.test(query)) suggestions.push("drama_dialogue")
    if (/大纲/u.test(query)) suggestions.push("drama_outline")
    if (/小说|原著/u.test(query)) suggestions.push(/可拍|分场/u.test(query) ? "drama_novel_to_shooting_script" : "drama_novel_to_short_script")
    if (/漫剧|短剧/u.test(query) || owner === "comic") suggestions.push("short_drama_full_pipeline", "script_to_film_pipeline")
  }
  if (owner === "commerce" || /电商|选品|卖点/u.test(query)) suggestions.push("creative_strategy")
  if (owner === "novel") suggestions.push("story_development")
  return { suggestions, remake, selling, drama }
}

export function recommendedSkills(index, { message, selectedId, includeIds, owner, topic }) {
  const { byId } = index
  const docs = topic ? index.docs.filter(doc => doc.location?.group.title === topic) : index.docs
  const request = normalize(message)
  // Omit explicit exclusions from ranking only. The original brief always
  // reaches the model, and selected IDs and named methods take precedence.
  const query = request.slice(0, 500).replace(/(?:非|不(?:要|用|做|想|需要)?)(?:带货|复刻|打斗|打戏|开箱|口播)/gu, " ")
  const ids = new Set(request.match(/[a-z][a-z0-9_]+/gu))
  const pinned = Array.from(includeIds ?? [], id => byId.get(id)).filter(Boolean)
  const named = docs.filter(doc => ids.has(doc.item.id) || request.includes(doc.title))
    .sort((a, b) => b.title.length - a.title.length).map(doc => doc.item)
  const directors = []
  for (const family of directFamilies) {
    if (![family.title, ...family.directEntry.aliases].some(term => query.includes(term))) continue
    const primary = byId.get(family.primary)
    if (["builtin-agent-v26", "builtin-agent-v31"].includes(primary?.revision) &&
      family.members.every(id => skillTopicFor(byId.get(id)))) directors.push(primary)
  }
  const { suggestions, remake, selling, drama } = briefSuggestions(query, owner)
  const excludeSales = !selling && /(?:非|不(?:要|用|做|想|需要)?)带货/u.test(request)
  if (excludeSales && /剧情/u.test(query)) suggestions.push("story_development")
  const starts = suggestions.map(id => byId.get(id)).filter(item => skillTopicFor(item))
  const scores = new Map()
  for (const term of searchTerms(query)) {
    const hits = docs.filter(doc => doc.title.includes(term) || doc.tags.includes(term) || doc.description.includes(term))
    if (!hits.length) continue
    const weight = term.length * Math.log2(1 + docs.length / hits.length)
    for (const hit of hits) scores.set(hit, (scores.get(hit) ?? 0) + weight *
      (hit.title.includes(term) ? 4 : hit.tags.includes(term) ? 2 : 1))
  }
  const ranked = []
  for (const [doc, score] of scores) {
    const group = doc.location?.group.title
    const specialist = doc.location && specialistTerms.get(doc.item.id)
    if (specialist && !specialist.test(query)) continue
    if (group === "视频复刻" && !remake && !topic) continue
    if (excludeSales && (group === "电商带货" || group === "广告短片")) continue
    if (owner === "novel" && doc.location?.section.title === "小说改编" && !drama) continue
    const related = group && (query.includes(group) || remake && group === "视频复刻" ||
      selling && group === "电商带货" || drama && group === "漫剧创作")
    ranked.push({ item: doc.item, score: score * (related ? 2 : 1) })
  }
  ranked.sort((a, b) => b.score - a.score)
  const matches = [...new Set([...directors, ...starts, ...ranked.map(hit => hit.item)])]
    .filter(item => !topic || skillTopicFor(item)?.group.title === topic).slice(0, 8)
  // Explicit choices precede recommendations. Required combination, previous
  // turn and video partners remain visible even if they scored no matches.
  return [...new Set([byId.get(selectedId), ...named, ...matches, ...pinned].filter(Boolean))]
}
