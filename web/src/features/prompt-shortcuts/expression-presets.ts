export type ExpressionPresetId =
  | "natural-smile"
  | "playful-wink"
  | "bright-laugh"
  | "fond-smile"
  | "wry-smile"
  | "sweet-shyness"
  | "innocent-delight"
  | "smug-delight"
  | "loving-gaze"
  | "mischievous-smirk"
  | "clenched-anger"
  | "pre-rage"
  | "angry-outburst"
  | "restrained-indignation"
  | "sulking"
  | "furrowed-brow"
  | "brooding"
  | "cold-glare"
  | "contempt"
  | "jealousy"
  | "nostalgic-sadness"
  | "numb-emptiness"
  | "silent-tears"
  | "single-tear"
  | "quiet-sobbing"
  | "despair-eyes-closed"
  | "breakdown-crying"
  | "tearful-sadness"
  | "holding-back-tears"
  | "aggrieved-pout";

export type ExpressionPresetLocale = "zh-CN";
export type ExpressionPresetCategory = "joy" | "anger" | "sadness";

export type ExpressionPreset = {
  id: ExpressionPresetId;
  category: ExpressionPresetCategory;
  label: Record<ExpressionPresetLocale, string>;
  description: Record<ExpressionPresetLocale, string>;
  token: Record<ExpressionPresetLocale, string>;
  previewUrl: string;
};

const preset = (
  id: ExpressionPresetId,
  category: ExpressionPresetCategory,
  zhLabel: string,
  zhDescription: string
): ExpressionPreset => ({
  id,
  category,
  label: { "zh-CN": zhLabel, },
  description: { "zh-CN": zhDescription, },
  token: {
    "zh-CN": `【表情：${zhLabel}】`,
  },
  previewUrl: `/expression-presets/${id}.webp`
});

export const EXPRESSION_PRESETS: readonly ExpressionPreset[] = [
  preset("natural-smile", "joy", "自然微笑", "温和、松弛的浅笑"),
  preset("playful-wink", "joy", "俏皮眨眼", "单眼轻闭，灵动调皮"),
  preset("bright-laugh", "joy", "灿烂大笑", "露齿开怀，毫无保留"),
  preset("fond-smile", "joy", "宠溺笑", "眼神柔软，温柔包容"),
  preset("wry-smile", "joy", "苦笑", "勉强上扬，疲惫无奈"),
  preset("sweet-shyness", "joy", "羞涩含甜", "低头躲闪，脸颊微红"),
  preset("innocent-delight", "joy", "纯粹无邪", "眼神清澈，毫无防备"),
  preset("smug-delight", "joy", "得意暗爽", "克制窃喜，略带得意"),
  preset("loving-gaze", "joy", "甜蜜对视", "专注凝视，亲密心动"),
  preset("mischievous-smirk", "joy", "坏笑戏谑", "单侧挑唇，玩味调侃"),
  preset("clenched-anger", "anger", "咬牙切齿", "牙关紧咬，怒火压迫"),
  preset("pre-rage", "anger", "暴怒前兆", "青筋绷紧，濒临爆发"),
  preset("angry-outburst", "anger", "爆发怒吼", "张口怒吼，情绪失控"),
  preset("restrained-indignation", "anger", "憋屈忍怒", "委屈压怒，强行忍耐"),
  preset("sulking", "anger", "生闷气", "拒绝对视，无声抗议"),
  preset("furrowed-brow", "anger", "眉头紧锁", "眉心聚拢，锐利忍耐"),
  preset("brooding", "anger", "阴沉低气压", "表情冻结，沉重压抑"),
  preset("cold-glare", "anger", "冷眼相逼", "目光冷硬，压迫警告"),
  preset("contempt", "anger", "轻蔑不屑", "抬高下巴，冷淡讽刺"),
  preset("jealousy", "anger", "妒忌扭曲", "不甘审视，酸涩紧绷"),
  preset("nostalgic-sadness", "sadness", "触景生情", "眼眶泛湿，温柔怀念"),
  preset("numb-emptiness", "sadness", "空洞麻木", "眼神失焦，疲惫抽离"),
  preset("silent-tears", "sadness", "默默流泪", "神情安静，无声落泪"),
  preset("single-tear", "sadness", "泪水滑落", "一滴泪落，脆弱克制"),
  preset("quiet-sobbing", "sadness", "低声啜泣", "掩嘴抽动，压低哭声"),
  preset("despair-eyes-closed", "sadness", "绝望闭眼", "紧闭双眼，疲惫放弃"),
  preset("breakdown-crying", "sadness", "崩溃大哭", "泪水喷涌，彻底崩溃"),
  preset("tearful-sadness", "sadness", "哀伤泛红", "眼眶泛红，细腻悲伤"),
  preset("holding-back-tears", "sadness", "隐忍不哭", "含泪紧绷，努力克制"),
  preset("aggrieved-pout", "sadness", "委屈撇嘴", "嘴角下撇，委屈闪躲")
];

