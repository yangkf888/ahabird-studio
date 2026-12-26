export type ImageStylePresetId =
  | "cinematic"
  | "documentary"
  | "fashion-editorial"
  | "analog-film"
  | "commercial"
  | "anime"
  | "guofeng"
  | "storybook"
  | "watercolor"
  | "oil-painting"
  | "ink-wash"
  | "colored-pencil"
  | "flat-vector"
  | "three-d-animation"
  | "clay"
  | "pixel-art"
  | "cyberpunk"
  | "surreal"
  | "retro-poster"
  | "isometric"
  | "hong-kong-wuxia"
  | "poetic-wuxia"
  | "realistic-wuxia"
  | "xianxia-animation"
  | "chinese-3d"
  | "urban-anime"
  | "chinese-cel"
  | "gongbi"
  | "dunhuang"
  | "blue-green-shanshui"
  | "folk-horror"
  | "wasteland-anime"
  | "healing-animation"
  | "ink-wuxia-comic"
  | "oriental-fantasy-game"
  | "short-drama-realism"
  | "costume-drama"
  | "live-action-xianxia"
  | "western-cinematic"
  | "ancient-romance-anime"
  | "urban-chase-anime"
  | "hard-sci-fi"
  | "chibi-3d";

export type ImageStylePresetCategory =
  | "photography"
  | "illustration"
  | "render"
  | "trending"
  | "oriental"
  | "narrative";

export type ImageStylePresetAtlasId = "general" | "east-asia" | "narrative";

export type ImageStylePreset = {
  id: ImageStylePresetId;
  category: ImageStylePresetCategory;
  label: string;
  description: string;
  atlas: ImageStylePresetAtlasId;
  atlasIndex: number;
};

export const IMAGE_STYLE_PRESET_ATLASES = {
  general: {
    url: "/style-presets/image-style-atlas-v2.jpg",
    columns: 5,
    rows: 4,
    width: 1500,
    height: 1200
  },
  "east-asia": {
    url: "/style-presets/image-style-atlas-east-asia-v2.jpg",
    columns: 5,
    rows: 3,
    width: 1500,
    height: 900
  },
  narrative: {
    url: "/style-presets/image-style-atlas-narrative-v1.jpg",
    columns: 4,
    rows: 2,
    width: 1774,
    height: 887
  }
} as const satisfies Record<
  ImageStylePresetAtlasId,
  { url: string; columns: number; rows: number; width: number; height: number }
>;

export const IMAGE_STYLE_PRESETS: readonly ImageStylePreset[] = [
  { id: "cinematic", category: "photography", label: "电影感", description: "电影级光影、景深与叙事构图", atlas: "general", atlasIndex: 0 },
  { id: "documentary", category: "photography", label: "纪实摄影", description: "自然光、真实质感与生活抓拍", atlas: "general", atlasIndex: 1 },
  { id: "fashion-editorial", category: "photography", label: "时尚大片", description: "杂志编辑感、造型与高级布光", atlas: "general", atlasIndex: 2 },
  { id: "analog-film", category: "photography", label: "胶片摄影", description: "35mm 颗粒、柔和反差与复古色彩", atlas: "general", atlasIndex: 3 },
  { id: "commercial", category: "photography", label: "商业广告", description: "精致棚拍、清晰卖点与品牌质感", atlas: "general", atlasIndex: 4 },
  { id: "anime", category: "illustration", label: "日系动漫", description: "清晰线稿、赛璐璐上色与动画氛围", atlas: "general", atlasIndex: 5 },
  { id: "guofeng", category: "illustration", label: "国风插画", description: "东方审美、传统纹样与诗意色彩", atlas: "general", atlasIndex: 6 },
  { id: "storybook", category: "illustration", label: "绘本插画", description: "温暖叙事、手绘纹理与童话氛围", atlas: "general", atlasIndex: 7 },
  { id: "watercolor", category: "illustration", label: "水彩", description: "透明叠色、纸张纹理与自然晕染", atlas: "general", atlasIndex: 8 },
  { id: "oil-painting", category: "illustration", label: "古典油画", description: "厚涂笔触、古典用光与画布质感", atlas: "general", atlasIndex: 9 },
  { id: "ink-wash", category: "render", label: "水墨", description: "留白、墨色层次与东方写意", atlas: "general", atlasIndex: 10 },
  { id: "colored-pencil", category: "render", label: "彩铅手绘", description: "细腻排线、纸面颗粒与柔和色彩", atlas: "general", atlasIndex: 11 },
  { id: "flat-vector", category: "render", label: "扁平矢量", description: "简洁几何、纯净色块与图形设计", atlas: "general", atlasIndex: 12 },
  { id: "three-d-animation", category: "render", label: "3D 动画", description: "精致角色、柔和材质与动画电影质感", atlas: "general", atlasIndex: 13 },
  { id: "clay", category: "render", label: "黏土定格", description: "手工塑形、微缩场景与定格动画质感", atlas: "general", atlasIndex: 14 },
  { id: "pixel-art", category: "trending", label: "像素艺术", description: "复古像素、有限色板与游戏美术", atlas: "general", atlasIndex: 15 },
  { id: "cyberpunk", category: "trending", label: "赛博朋克", description: "霓虹夜景、未来城市与高反差光影", atlas: "general", atlasIndex: 16 },
  { id: "surreal", category: "trending", label: "梦境超现实", description: "梦幻空间、诗意隐喻与超现实组合", atlas: "general", atlasIndex: 17 },
  { id: "retro-poster", category: "trending", label: "复古海报", description: "怀旧印刷、醒目构图与年代配色", atlas: "general", atlasIndex: 18 },
  { id: "isometric", category: "trending", label: "等距插画", description: "等距视角、精密空间与微缩世界", atlas: "general", atlasIndex: 19 },
  { id: "hong-kong-wuxia", category: "oriental", label: "港风武侠电影", description: "复古港片布光、凌厉动作与胶片质感", atlas: "east-asia", atlasIndex: 0 },
  { id: "poetic-wuxia", category: "oriental", label: "东方侠影", description: "写意留白、流动衣袂与诗性武侠构图", atlas: "east-asia", atlasIndex: 1 },
  { id: "realistic-wuxia", category: "oriental", label: "真人武侠", description: "真实武术动作、古建场景与电影质感", atlas: "east-asia", atlasIndex: 2 },
  { id: "xianxia-animation", category: "oriental", label: "国漫修仙", description: "仙境云海、灵气特效与东方幻想动画", atlas: "east-asia", atlasIndex: 3 },
  { id: "chinese-3d", category: "oriental", label: "国漫 3D", description: "国风建模、精致材质与体积光", atlas: "east-asia", atlasIndex: 4 },
  { id: "urban-anime", category: "oriental", label: "都市国漫", description: "现代城市、清爽线稿与国漫人物设计", atlas: "east-asia", atlasIndex: 5 },
  { id: "chinese-cel", category: "oriental", label: "2D 国风动画", description: "传统纹样、赛璐璐上色与东方色彩", atlas: "east-asia", atlasIndex: 6 },
  { id: "gongbi", category: "oriental", label: "古典工笔", description: "工整细线、层层设色与古典画意", atlas: "east-asia", atlasIndex: 7 },
  { id: "dunhuang", category: "oriental", label: "敦煌壁画", description: "矿物色、飞天纹样与壁画肌理", atlas: "east-asia", atlasIndex: 8 },
  { id: "blue-green-shanshui", category: "oriental", label: "青绿山水", description: "石青石绿、层峦构图与古典山水气韵", atlas: "east-asia", atlasIndex: 9 },
  { id: "folk-horror", category: "oriental", label: "乡野惊悚", description: "民俗空间、克制阴影与不安氛围", atlas: "east-asia", atlasIndex: 10 },
  { id: "wasteland-anime", category: "oriental", label: "废土动画", description: "荒废城市、生存装备与冷峻动画质感", atlas: "east-asia", atlasIndex: 11 },
  { id: "healing-animation", category: "oriental", label: "治愈手绘动画", description: "柔和自然光、手绘背景与温暖日常", atlas: "east-asia", atlasIndex: 12 },
  { id: "ink-wuxia-comic", category: "oriental", label: "水墨武侠漫画", description: "飞白笔触、强烈动势与黑白红对比", atlas: "east-asia", atlasIndex: 13 },
  { id: "oriental-fantasy-game", category: "oriental", label: "东方幻想概念", description: "宏大场景、华丽服饰与游戏概念设计", atlas: "east-asia", atlasIndex: 14 },
  { id: "short-drama-realism", category: "narrative", label: "真人短剧", description: "自然肤质、实景布光与短剧成片感", atlas: "narrative", atlasIndex: 0 },
  { id: "costume-drama", category: "narrative", label: "古装影视", description: "考究服化道、自然肤质与影视级古建", atlas: "narrative", atlasIndex: 1 },
  { id: "live-action-xianxia", category: "narrative", label: "真人仙侠", description: "真人质感、克制仙气与东方奇幻场景", atlas: "narrative", atlasIndex: 2 },
  { id: "western-cinematic", category: "narrative", label: "欧美电影写实", description: "自然光、电影宽容度与高级剧集质感", atlas: "narrative", atlasIndex: 3 },
  { id: "ancient-romance-anime", category: "narrative", label: "古言动画", description: "古风言情、柔光氛围与细腻线稿", atlas: "narrative", atlasIndex: 4 },
  { id: "urban-chase-anime", category: "narrative", label: "都市追逃", description: "城市夜色、雨夜霓虹与动态追逐张力", atlas: "narrative", atlasIndex: 5 },
  { id: "hard-sci-fi", category: "narrative", label: "硬科幻写实", description: "可信机械、真实材质与宏大电影尺度", atlas: "narrative", atlasIndex: 6 },
  { id: "chibi-3d", category: "narrative", label: "3D Q 版", description: "圆润比例、玩具质感与可爱 3D 角色", atlas: "narrative", atlasIndex: 7 }
];

export const IMAGE_STYLE_PRESET_ENGLISH_LABELS: Record<ImageStylePresetId, string> = {
  cinematic: "Cinematic",
  documentary: "Documentary",
  "fashion-editorial": "Fashion editorial",
  "analog-film": "Analog film",
  commercial: "Commercial",
  anime: "Anime",
  guofeng: "Guofeng illustration",
  storybook: "Storybook",
  watercolor: "Watercolor",
  "oil-painting": "Oil painting",
  "ink-wash": "Ink wash",
  "colored-pencil": "Colored pencil",
  "flat-vector": "Flat vector",
  "three-d-animation": "3D animation",
  clay: "Clay stop-motion",
  "pixel-art": "Pixel art",
  cyberpunk: "Cyberpunk",
  surreal: "Dreamlike surrealism",
  "retro-poster": "Retro poster",
  isometric: "Isometric",
  "hong-kong-wuxia": "Hong Kong wuxia",
  "poetic-wuxia": "Poetic wuxia",
  "realistic-wuxia": "Live-action wuxia",
  "xianxia-animation": "Xianxia animation",
  "chinese-3d": "Chinese 3D animation",
  "urban-anime": "Urban Chinese animation",
  "chinese-cel": "2D Chinese animation",
  gongbi: "Gongbi painting",
  dunhuang: "Dunhuang mural",
  "blue-green-shanshui": "Blue-green shanshui",
  "folk-horror": "Folk horror",
  "wasteland-anime": "Wasteland animation",
  "healing-animation": "Healing hand-drawn animation",
  "ink-wuxia-comic": "Ink-brush wuxia comic",
  "oriental-fantasy-game": "Oriental fantasy concept",
  "short-drama-realism": "Live-action short drama",
  "costume-drama": "Costume drama",
  "live-action-xianxia": "Live-action xianxia",
  "western-cinematic": "Western cinematic realism",
  "ancient-romance-anime": "Ancient-romance animation",
  "urban-chase-anime": "Urban chase animation",
  "hard-sci-fi": "Hard sci-fi realism",
  "chibi-3d": "3D chibi"
};

const IMAGE_STYLE_PRESET_IDS = new Set(IMAGE_STYLE_PRESETS.map((preset) => preset.id));

export function normalizeImageStylePresetId(
  value: string | null | undefined
): ImageStylePresetId | null {
  const normalized = String(value || "").trim();
  return IMAGE_STYLE_PRESET_IDS.has(normalized as ImageStylePresetId)
    ? (normalized as ImageStylePresetId)
    : null;
}
