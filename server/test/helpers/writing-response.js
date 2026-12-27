// Structured text returned by the loopback provider. No external assets.
export const sampleStory = "雾散之前，阿澄把最后一盏灯放到了船头。"
const bible = {
  logline: "守塔人重新点亮灯塔。",
  theme: "信任",
  originality_design: {
    distinctive_core: "借光",
    trope_rebuilds: [],
    identity_anchors: ["潮钟"],
    similarity_red_flags: [],
  },
  style_convention: {
    point_of_view: "第三人称",
    tone: "温暖",
    pacing: "紧凑",
    dialogue: "短句",
    visual_language: "暖光",
    avoid: [],
  },
  world: {
    era_and_scope: "海港",
    core_rules: ["每人一盏灯"],
    social_pressure: "雾季封港",
    visual_motifs: ["潮钟"],
  },
  characters: [
    {
      name: "阿澄",
      role: "守塔人",
      appearance_anchor: "黄外衣",
      public_profile: "修灯",
      hidden_profile: "怕水",
      core_belief: "守约",
      want: "点灯",
      need: "伙伴",
      flaw: "固执",
      voice: "短句",
      relationships: [],
    },
  ],
  locations: [
    {
      name: "码头",
      type: "外景",
      visual_anchor: "白塔",
      story_function: "接船",
      related_characters: ["阿澄"],
    },
  ],
  locked_facts: ["船灯只剩一盏"],
}
const production = {
  chapter_goal: "去迎接夜航船",
  opening_entry: "潮钟敲响",
  characters: ["阿澄"],
  scenes: [{ location: "码头", characters: ["阿澄"], purpose: "接船", visual_task: "举灯" }],
  event_chain: [{ phase: "开头", event: "点灯", cause: "有雾", effect: "看见船" }],
  key_dialogues: [],
  protagonist_decision: { decision: "下水", purpose: "接船", cost: "弄湿衣裳" },
  payoff_or_reversal: "船上也有光",
  ending_state_change: "船靠岸",
  ending_hook: "一张旧船票",
  hard_constraints: ["只有一盏灯"],
}
export const review = (issues = []) => ({
  passed: issues.length === 0,
  summary: "复核灯塔场景",
  issues,
  adaptation_readiness: { score: 88, strengths: ["动作清楚"], risks: [] },
})
export const script =
  "# 港口来信\n\n### 场次 01｜白塔\n潮钟敲响。阿澄举灯。\n\n### 场次 02｜码头\n小船缓缓靠岸。"
export const shot = (i) => ({
  shotMarkdown:
    "# 分镜提示词包｜港口来信\n\n## 生产说明\n- 每镜 30 秒。\n\n## 分镜关系线索\n- 无明确关系\n\n## 分镜卡\n\n### 镜头 " +
    String(i).padStart(2, "0") +
    "｜港口 " +
    i +
    "\n- 本镜内容：" +
    (i === 1 ? "举灯" : "小船靠岸") +
    "\n- 绑定主体：阿澄、码头\n- 生成提示词：晨雾中逐渐亮起船灯",
})
export const storyReply = (payload) => {
  const first = payload.messages.at(-1).content
  const prompt = typeof first === "string" ? first : first[0].text
  const stage = prompt.split("\n")[0].split("本次只完成").at(-1)
  const chapter = Number(/第 (\d+) 章/u.exec(stage)?.[1] ?? 1)
  const total = Number(/全书目标 (\d+) 章/u.exec(prompt)?.[1] ?? 1)
  if (stage === "小说设定") return JSON.stringify(bible)
  if (stage === "全书大纲")
    return JSON.stringify({
      main_arc: "归港",
      core_conflict: "雾中寻船",
      ending: "全员上岸",
      phases: [{ title: "点灯", chapter_range: "1-" + total, goal: "带船进港", turning_point: "灯芯将尽" }],
    })
  if (stage.endsWith("分章细纲"))
    return JSON.stringify({
      chapter_cards: [
        {
          chapter_index: chapter,
          title: "归港",
          goal: "点灯",
          conflict: "雾大",
          events: ["雾起", "下水", "点灯"],
          characters: ["阿澄"],
          locations: ["码头"],
          state_change: "灯亮",
          hook: "旧船票",
        },
      ],
    })
  if (stage.endsWith("制作卡")) return JSON.stringify(production)
  if (stage.endsWith("章节正文") || stage.endsWith("修订稿"))
    return JSON.stringify({ text: sampleStory + "\n\n" + "她等到了那封信。".repeat(26) })
  if (stage.endsWith("章节记忆"))
    return JSON.stringify({
      version: 2,
      brief_zh: "灯已点亮",
      brief_evidence: [{ quote: sampleStory }],
      character_state_updates: [],
      relationship_state_updates: [],
      prop_state_updates: [],
      threads_opened: [],
      threads_resolved: [],
      handoff_zh: ["确认来信"],
      suggestions_zh: [],
    })
  if (stage.endsWith("审稿") || stage.endsWith("修订核验")) return JSON.stringify(review())
  if (stage.endsWith("一提剧本")) return JSON.stringify({ scriptMarkdown: script })
  if (stage.endsWith("二提主体"))
    return JSON.stringify({
      subjectMarkdown:
        "# 主体清单\n\n## 生成说明\n\n- 海港\n\n## 主体卡\n\n### 主体 01｜角色｜阿澄\n- 类型：角色\n- 名称：阿澄\n- 描述：黄外衣\n- 生成提示词：雨中守塔人\n\n### 主体 02｜场景｜码头\n- 类型：场景\n- 名称：码头\n- 描述：潮钟\n- 生成提示词：起雾的码头",
    })
  if (stage.endsWith("三提分镜"))
    return JSON.stringify(shot(Number(/本次仅生成第 (\d+) 镜/u.exec(payload.messages[0].content)?.[1] ?? 1)))
  if (stage.endsWith("承接记忆"))
    return JSON.stringify({
      version: 2,
      brief: "阿澄接到了小船",
      characters: [],
      relationships: [],
      scenes: [],
      props: [],
      openedThreads: [],
      resolvedThreads: [],
      handoff: [{ value: "小船靠岸", evidence: [{ quote: "小船缓缓靠岸。" }] }],
      suggestions: [],
    })
}
