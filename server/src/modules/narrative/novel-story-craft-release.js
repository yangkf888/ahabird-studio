import { novelWritingQualityProfiles } from "./novel-writing-quality-release.js"
import { storyEngineMethod, characterAgencyMethod } from "./story-craft-methods.js"

// Independent additions to the selected planning stages only. Keep every earlier
// profile intact for exact frozen Task replay; provenance is recorded in the
// 2026-10-30 short-drama skill intake document.
const scope = "适用边界：本轮故事方法只细化本次原创或明确获准补写的规划空白，服从用户要求、已确认来源与当前阶段范围。已确认来源中的被动情节、人物意图和既定事件结果不得为套方法改写；发现规划口径冲突时只在当前允许字段指出，不把候选或将来计划当作已经发生。仍沿用原有字段、输出格式与候选采用流程，不新增任务、调用或自动确认。"
const bibleMethod = `${scope}
${characterAgencyMethod}
设定落点：在 logline 写清具体处境与追求，在 world.core_rules 说明已有机制的适用边界、可见后果及人物仍可选择的空间；没有能力装置的作品不要额外添加。人物的惯常策略、有效筹码和盲区写入现有 public_profile、core_belief、flaw 或 relationships.tension；关系与情绪回报同样成立，不把人物小传扩成章节计划。`
const macroMethod = `${scope}
${storyEngineMethod}
总纲落点：core_conflict 与 main_arc 写清主要压力及持续推进的原因；phases.goal 和 turning_point 体现人物策略、对抗反应及阶段结果之间的因果承接，并在 ending 兑现核心问题的终止条件。沿用目标章数与已确认结局，不为证明续航擅自延长、改题或改成无限单元剧。`
const batchMethod = `${scope}
${storyEngineMethod}
章纲落点：只在本批 events、conflict 与 state_change 规划压力、人物应对、有效反制和局部结果；后章的计划承接前章拟产生的变化，但仍是计划。已发生部分以提供的确切正文和承接记忆为准。区分对手实际获知与作者掌握的信息，不给对手无来源的反制知识；局部问题可完整解决，非终章的 hook 承接实际未决后果，终章不为新债强开下一轮。`
const productionMethod = `${scope}
${characterAgencyMethod}
制作卡落点：在已采用章纲允许的范围内，用 event_chain 的 cause/effect 与 protagonist_decision 交代人物怎样利用已有条件、作何取舍及其后果；被救、失败或暂时隐忍时保留本章原定结果，不补造一次胜利。payoff_or_reversal 写具体回报对象与变化，scenes.visual_task 用本章已有动作、对白或可见结果承载，不为证明回报添人物、改设定或抢写后章。`

const extend = (previousRevision, revision, method) => {
  const previous = novelWritingQualityProfiles.find(profile => profile.revision === previousRevision)
  if (!previous) throw new TypeError(`Missing novel story craft base profile: ${previousRevision}`)
  return Object.freeze({ ...previous, revision, instruction: `${previous.instruction}\n${method}` })
}

export const novelStoryCraftProfiles = Object.freeze([
  extend("builtin-novel-bible-v3", "builtin-novel-bible-v4", bibleMethod),
  extend("builtin-novel-outline-macro-v4", "builtin-novel-outline-macro-v5", macroMethod),
  extend("builtin-novel-outline-batch-v1.1", "builtin-novel-outline-batch-v1.2", batchMethod),
  extend("builtin-novel-outline-batch-v3", "builtin-novel-outline-batch-v3.1", batchMethod),
  extend("builtin-novel-outline-batch-v4", "builtin-novel-outline-batch-v5", batchMethod),
  extend("builtin-novel-chapter-production-v1.3", "builtin-novel-chapter-production-v1.4", productionMethod),
  extend("builtin-novel-chapter-production-v6", "builtin-novel-chapter-production-v7", productionMethod)
])
