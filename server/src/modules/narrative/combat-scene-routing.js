import { COMBAT_SPECIALIST_METHODS } from "./combat-specialist-methods.js"
import { createHash } from "node:crypto"

export const combatSceneMethodIds = Object.freeze(COMBAT_SPECIALIST_METHODS.map(method => method.id))
const invalid = () => Object.assign(new TypeError("打斗专项必须从当前资料目录选择，不能重复或虚构。"), { code: "VALIDATION_ERROR" })
export const readCombatModules = value => {
  if (!Array.isArray(value) || value.length > combatSceneMethodIds.length || new Set(value).size !== value.length ||
    value.some(id => !combatSceneMethodIds.includes(id))) throw invalid()
  return [...value]
}

// Semantic selection by the Agent wins. This conservative fallback is for old
// tool calls and the one-pass shot compiler; it selects reference material,
// never permissions, story facts, model parameters or paid actions.
const combat = /打斗|对打|交锋|近战|搏击|格斗|对决|混战|群战|围攻|反击|反杀|格挡|拆招|挥剑|挥刀|刺向|砍向|拳击|打出.*拳|斗法|施法|御剑空战|空中(?:追击|交战)|时间倒流|时间回溯|时间回档|(?:剑阵|剑气|法相).{0,12}(?:展开|压制|释放|升起|击中|对撞)|\b(?:combat|fight(?:ing)?|melee|duel|punch(?:es|ing)?|parry|counterattack|time reversal)\b/iu
const patterns = {
  realistic: /写实|徒手|搏击|肉搏|拳|擒拿|摔跤|格斗|\b(?:grounded|realistic|boxing|wrestling|grappling)\b/iu,
  weapons: /刀剑|长剑|短剑|持剑|挥剑|剑锋|剑尖|剑刃|御剑|刀|枪|弓|棍|戟|斧|盾牌|举盾|铁盾|兵器|武器|\b(?:sword|spear|blade|dagger|bow|staff|weapon|shield)s?\b/iu,
  fantasy: /斗法|施法|剑阵|法相|法术|仙术|神通|结界|灵力|剑气|能量(?:刃|束|波)|雷(?:枪|刃|弧)|火刃|\b(?:magic|spell|sorcery|energy beam)\b/iu,
  multi_opponent: /群战|混战|围攻|以一敌|多人|联手|合击|\b(?:group combat|multiple opponents|outnumbered|team fight)\b/iu,
  aerial: /空战|空中(?:追击|交锋|战斗)|御剑|飞行(?:对决|追逐)|踏空|\b(?:aerial|airborne|midair|flying duel)\b/iu,
  comeback: /反击|反杀|翻盘|逆转|绝境|\b(?:comeback|counterattack|turn the tide)\b/iu,
  time_reversal: /时间(?:倒流|回溯|回档)|时光倒流|时空倒转|逆流复原|\b(?:time reversal|rewind time|time rewind)\b/iu
}
const excluded = {
  realistic: "写实|搏击|格斗", weapons: "武器|兵器|持械", fantasy: "法术|仙术|特效|魔法|神通|斗法",
  multi_opponent: "群战|多人战|围攻|混战", aerial: "空战|御剑|飞行|空中战斗",
  comeback: "反击|反杀|翻盘|逆转", time_reversal: "时间倒流|时间回溯|时间回档|时光倒流"
}
const prohibition = terms => new RegExp(`(?:^|[\\n，,。；;！？!?：:])\\s*(?:这次|本次|本轮|全片|整场|整体|全部|请|我)?(?:不要|禁止|不加|无需|无|不用|不使用|不需要|没有|取消|去掉|不安排|不得|不)(?:任何|新增|加入|出现|安排|使用|额外的)?(?:${terms})`, "u")
const clauses = text => text.split(/[，,。.!！?？;；\n]|但是|随后|然后|接着|突然|忽然/u).filter(part =>
  !/(?:不要|禁止|不得|无需|(?:无|不)(?:打斗|战斗|交锋|对抗)|不用|不使用|不加|不需要|没有|并未|不曾|取消|去掉|讨论|谈论|讲述|解释|讲解|介绍|提及|提到|记载|回忆|台词[：:])|\b(?:no|without|do not|don't|discuss|talk about)\b/iu.test(part)).join("。")
const defaults = { skill_49a58af32327: "comeback", skill_09b8ea0bca10: "time_reversal" }
const replacementScene = text => typeof text === "string" ? text.match(/(?:^(?:改成|改为|换成)|(?:上一版|全片|整场|整段|整体|整个场面)[^\n。！？]{0,80}?(?:改成|改为|换成))(.+)/u)?.[1] : undefined
const sceneBodies = text => text.split(/(?=(?:^|\n)\s*(?:#{1,6}\s*)?(?:场次|场景|scene)\s*[0-9一二三四五六七八九十]+)/gimu)
const globalConstraints = text => {
  if (typeof text !== "string") return ""
  const scriptStart = text.search(/(?:^|\n)\s*(?:#{1,6}\s*)?(?:场次|场景|scene)\s*[0-9一二三四五六七八九十]+/imu)
  const request = scriptStart >= 0 ? text.slice(0, scriptStart) : text
  // A subjectless prohibition is global only when it begins a request sentence.
  // Role dialogue, scene directions and trailing actor qualifications stay local.
  return request.split(/[。；;！？!?\n]/u).map(sentence => sentence.trim().replace(/^(?:修改|要求|约束)[：:]\s*/u, ""))
    .filter(sentence => /^(?:这次|本次|本轮|全片|整场|整体|全部|请|我)?(?:不要|禁止|不加|无需|无|不用|不使用|不需要|没有|取消|去掉|不安排|不得|不)/u.test(sentence)).join("\n")
}

export const resolveCombatSceneMethods = ({ text = "", constraintsText = "", skillId, moduleIds } = {}) => {
  const source = moduleIds === undefined ? "scene" : "selection"
  let selected
  if (moduleIds !== undefined) selected = new Set(readCombatModules(moduleIds))
  else {
    const body = typeof text === "string" ? text : ""
    const constraints = globalConstraints(constraintsText)
    const effective = replacementScene(constraintsText) ?? (prohibition("打斗|战斗|对抗|交锋").test(constraints) ? constraintsText : body)
    selected = new Set(sceneBodies(effective).flatMap(scene => {
      const positive = clauses(scene)
      return combat.test(positive) ? Object.entries(patterns).filter(([, pattern]) => pattern.test(positive)).map(([id]) => id) : []
    }))
    if (defaults[skillId]) selected.add(defaults[skillId])
    // A character's limitation in a mixed script is not a whole-film ban.
    // Only the caller's current request constraints may suppress inherited types.
    for (const [id, terms] of Object.entries(excluded)) if (prohibition(terms).test(constraints)) selected.delete(id)
  }
  const methods = COMBAT_SPECIALIST_METHODS.filter(method => selected.has(method.id))
  return { version: 1, source, moduleIds: methods.map(method => method.id), modules: methods.map(({ id, title }) => ({ id, title })),
    instruction: methods.length ? ["以下专项资料已实际加载。只对确认剧情中相应场面使用，资料不赋予角色新能力；混合场次逐镜选择，不把所有机制套到每镜。", ...methods.map(method => `【${method.title}】\n${method.instruction}`)].join("\n\n") : "" }
}

// Execution snapshots bind the implementation as well as the prose catalog.
export const combatSceneRoutingDigest = createHash("sha256").update(JSON.stringify({
  combat: combat.toString(), patterns: Object.fromEntries(Object.entries(patterns).map(([id, pattern]) => [id, pattern.toString()])),
  excluded, defaults, clauses: clauses.toString(), prohibition: prohibition.toString(), replacementScene: replacementScene.toString(),
  sceneBodies: sceneBodies.toString(), globalConstraints: globalConstraints.toString(), resolve: resolveCombatSceneMethods.toString()
})).digest("hex")
