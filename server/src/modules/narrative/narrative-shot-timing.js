// The selected duration belongs to the complete narrative unit. Timing beats
// are authored from its story, not compiled as a quota of short camera shots.
export const NARRATIVE_SHOT_TIMING_REVISION = "builtin-narrative-shot-v1.11.1"
export const narrativeShotTimingInstruction = `整镜叙事与时间组织：
- 用户选择15秒/镜或30秒/镜，是要求一张分镜卡交付完整15秒或30秒的叙事段。先按完整时长设计本镜的叙事任务、信息推进、人物动作与对白、情绪变化及出口状态，再决定如何拍摄和剪辑；不得先套3个或6个独立5秒小镜头，再把它们拼成一张长镜头卡。
- 硬切、切回、正反打、特写插入与连续运镜均可按剧情合理使用；本规则不要求一镜到底，也不禁止镜内切换机位。每次构图或机位变化要服务新的叙事信息、说话与反应、动作因果或情绪重点，并承接人物、空间、声音与道具状态。
- 15–30秒不设固定的时间片数量，不要求每段不超过5秒或6秒。时间片只用于标记必要节拍，按实际动作、对白与反应选择时点和长短；不能为了凑片数按5秒均分，也不能把一次持续动作、同一轮对话或连续信息揭示机械截断。
- 优先在0.0s到整镜结束的一段导演稿中组织完整过程，将必要的动作、台词、剪辑与运镜时机写入对应字段；确有清楚的叙事转折时可用多个时间片。时间片始终覆盖完整时长，不重叠、不留空档；不能在每个时间片重复建立场景、重开动作、复述已发生的对白或再写一遍统一风格。
- 节奏服从已确认剧情与用户选择：文戏保留说话、听者反应与情绪递进，动作戏保留交锋密度与可见因果。不得用无意义停留、重复慢推、反复起手或生硬换景填满长时长；容量不足时报告具体冲突，不擅自删改锁定对白或改变单镜时长。`

export const narrativeShotDurationInstruction = duration => `本次每镜精确为 ${duration} 秒，不得改变单镜总时长；${duration >= 15
  ? "按完整叙事组织动作、对白、反应与运镜/剪辑，时间片数量和切点由剧情决定，不按5秒均分，也不设置单段6秒上限"
  : duration <= 4 ? "写1个内部时间片" : duration <= 12 ? "拆成2-5个连续内部时间片" : "拆成4-8个连续内部时间片，单段尽量不超过6秒"}，连续覆盖0.0s-${duration}.0s。`

// Adapt only code-owned instructions. The supplied script, canon and dialogue
// never pass through these replacements.
export const adaptNarrativeShotTiming = text => text
  .replaceAll("时长 1-4 秒可写 1 个内部时间片；5-12 秒写 2-5 个连续内部时间片；13-30 秒写 4-8 个连续内部时间片，单段尽量不超过 6 秒，覆盖完整镜头时长。", "时长1–4秒写1个内部时间片，5–12秒写2–5个连续时间片，13–14秒写4–8个连续时间片；15–30秒按完整叙事与实际节拍组织时间，不规定片数、不设单段6秒上限，覆盖完整镜头时长。")
  .replaceAll("满足时间片数量规则", "按剧情选择必要时间片")
  .replaceAll("原有十一项导演字段和外层时间片数量、单镜时长、镜数保持不变", "保留原有十一项导演字段、单镜时长与镜数；外层时间片按剧情节拍组织，不固定均分")

export const narrativeShotSystemPrompt = (text, duration) => {
  const adapted = adaptNarrativeShotTiming(text)
  if (duration < 15) return adapted
  const marker = "- 生成提示词：\n", markerIndex = adapted.indexOf(marker)
  if (markerIndex < 0) throw new TypeError("Narrative Shot timing template is missing")
  const start = markerIndex + marker.length, end = adapted.indexOf("\n- 负面约束：", start)
  if (end < start) throw new TypeError("Narrative Shot timing template is incomplete")
  const example = adapted.slice(start, end).split(/\n\n(?= {2}\d)/u).slice(0, 2).join("\n\n")
    .replace(/0\.0s-\d+\.\d+s：/u, `0.0s-${duration.toFixed(1)}s：`)
    .replace(/运镜：[^\n]*/u, "运镜：围绕本镜完整叙事任务设计运镜与剪辑，必要切点按剧情、动作或对白变化安排，写清构图与焦点如何承接")
    .replace(/人物动作：[^\n]*/u, "人物动作：按完整时长写清动作起点、因果推进与结束状态；必要节拍在本字段内标时，不机械按5秒重开一镜")
    .replace(/下一镜衔接：[^\n]*/u, "下一镜衔接：本镜最终可见状态如何接下一编号镜头；末镜明确本集收束")
  return adapted.slice(0, start) + example + adapted.slice(end)
}
