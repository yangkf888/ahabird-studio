// Ported without runtime dependency from Narrative Forge script recipe 1.5.0 / template registry 1.3.0.
// The instruction profile digest tracks this template version.
const scriptTemplateRegistryVersion = "1.3.0";
const scriptTemplateSourceAssets = [
  {
    path: "分场与剧本提取流程",
    usage: "当前一提主骨架：输出结构、字段契约、场次制作稿逻辑"
  },
  {
    path: "剧本提取",
    usage: "开局钩子、爽点、反差、短视频节奏"
  },
  {
    path: "小说改编剧本",
    usage: "小说转剧本 SOP、动作替代心理、删减低价值描写"
  },
  {
    path: "剧本场景与对白",
    usage: "场景结构、对白、动作连贯、环境锁定"
  },
  {
    path: "剧本角色设定",
    usage: "短视频剧本改编、内容筛选、心理视觉化、短句对白"
  },
  {
    path: "剧本格式转换",
    usage: "场景拆分、动作分级、OS/VO/音效/卡点规范"
  }
];
const scriptGenreValues = [
  "general",
  "female_romance",
  "abuse_romance",
  "rebirth_revenge",
  "palace_intrigue",
  "historical_romance",
  "ancient_brainhole",
  "modern_romance",
  "sweet_romance",
  "marriage_first_love_later",
  "hidden_identity",
  "cute_baby",
  "contemporary_slice",
  "contemporary_brainhole",
  "period_drama",
  "male_power_fantasy",
  "urban_power",
  "urban_brainhole",
  "urban_life",
  "urban_cultivation",
  "urban_farming",
  "appraisal_treasure",
  "son_in_law",
  "miracle_doctor",
  "war_god",
  "xianxia",
  "fantasy_adventure",
  "traditional_xuanhuan",
  "xuanhuan_brainhole",
  "fantasy_romance",
  "historical_brainhole",
  "ancient_history",
  "mystery_suspense",
  "supernatural_suspense",
  "horror_thriller",
  "family_drama",
  "medical_arts",
  "farming_life",
  "quick_transmigration",
  "sci_fi",
  "gaming_esports",
  "game_anime",
  "danmei",
  "girls_love",
  "fan_fiction",
  "other"
];
const defaultScriptGenre = "general";
const scriptGenreLabels = {
  general: "通用",
  female_romance: "女频言情",
  abuse_romance: "虐恋情深",
  rebirth_revenge: "重生复仇",
  palace_intrigue: "宫斗宅斗",
  historical_romance: "古言权谋",
  ancient_brainhole: "古言脑洞",
  modern_romance: "现言甜宠",
  sweet_romance: "甜宠",
  marriage_first_love_later: "先婚后爱",
  hidden_identity: "马甲",
  cute_baby: "萌宝",
  contemporary_slice: "现言日常",
  contemporary_brainhole: "现言脑洞",
  period_drama: "年代",
  male_power_fantasy: "男频爽文",
  urban_power: "都市异能",
  urban_brainhole: "都市脑洞",
  urban_life: "都市生活",
  urban_cultivation: "都市修真",
  urban_farming: "都市种田",
  appraisal_treasure: "鉴宝",
  son_in_law: "赘婿",
  miracle_doctor: "神医",
  war_god: "战神",
  xianxia: "仙侠修真",
  fantasy_adventure: "玄幻冒险",
  traditional_xuanhuan: "传统玄幻",
  xuanhuan_brainhole: "玄幻脑洞",
  fantasy_romance: "玄幻言情",
  historical_brainhole: "历史脑洞",
  ancient_history: "历史古代",
  mystery_suspense: "悬疑推理",
  supernatural_suspense: "悬疑灵异",
  horror_thriller: "惊悚怪谈",
  family_drama: "家庭伦理",
  medical_arts: "医术",
  farming_life: "种田",
  quick_transmigration: "快穿",
  sci_fi: "科幻末世",
  gaming_esports: "游戏电竞",
  game_anime: "游戏动漫",
  danmei: "双男主",
  girls_love: "双女主",
  fan_fiction: "衍生同人",
  other: "其他"
};
function coerceScriptGenre(value) {
  return scriptGenreValues.includes(value) ? value : defaultScriptGenre;
}
const scriptInstructionModules = [
  {
    id: "source-boundary",
    title: "原文边界与制作稿定位",
    sourcePaths: [
      "分场与剧本提取流程",
      "剧本格式转换"
    ],
    body: `模块：原文边界与制作稿定位
- 只基于输入章节改写，不凭空新增主线、关系、结局、核心设定。
- 保留原文事件顺序、因果链、信息揭示顺序、情绪递进和章节钩子。
- 输出必须是可继续二提/三提的 Markdown 制作稿，不是小说续写、营销梗概、读后感或纯配音文案。
- 允许压缩、合并和改写表达方式，但有效剧情、关键情绪转折、关键台词语义和主体出场不能丢。`
  },
  {
    id: "visualization-filter",
    title: "内容筛选与心理视觉化",
    sourcePaths: [
      "小说改编剧本",
      "剧本角色设定"
    ],
    body: `模块：内容筛选与心理视觉化
- 短视频剧本不照搬小说全文。删除或压缩流水账、重复寒暄、无意义环境铺垫、复杂说明和与主线无关的支线。
- 必须保留核心剧情、人物冲突、爽点钩子、关系变化、线索揭示和能推动后续分镜的视觉信息。
- 心理描写必须转成可拍表达：表情、动作、视线、停顿、声音、道具状态、环境反应或短 OS。
- 先感知再行动：人物通常应先“看见/听见/察觉/触碰”，再“反应/说话/决定/行动”。
- 禁止只写“他很愤怒、她很害怕、气氛紧张”。要写成“拳头攥紧、后退半步、瞳孔骤缩、茶盏停在半空、雨声压住沉默”等可视化节拍。`
  },
  {
    id: "scene-discipline",
    title: "场次结构与爽点拆分",
    sourcePaths: [
      "小说改编剧本",
      "剧本场景与对白"
    ],
    body: `模块：场次结构与爽点拆分
- 每个重要场次都要写清：戏剧目标、场景状态、出场主体、画面推进、关键对白/旁白、分镜提醒。
- 分镜提醒只写定性重点：连续性状态、视觉对比、主体/道具变化、出口钩子；不得写任何数字化镜头数量，不得列镜头清单。
- 一个场次只承载一个核心事件或一个清晰戏剧任务；地点、时间、人物组合或戏剧任务变化时应拆场。
- 爽点、反转、觉醒、打脸、怪异揭示、关键选择、强冲突尽量单独成场，不要和铺垫挤在同一场里糊掉。
- 场次内容要方便分镜师继续拆镜：进入状态 -> 触发 -> 对抗/试探 -> 反应 -> 结果/出口压力。
- 场景状态要包含时间、地点、天气/光线、空间关系、噪声或危险状态，不能只写“某地”，也不能写“同上、原地、前一场”等依赖上一场的省略表达。
- 出场主体必须写稳定主体名。多个主体用顿号或逗号分隔；括注中不要使用斜杠，避免把“气息/声音”这类表现方式误当成新主体。`
  },
  {
    id: "dialogue-vo-os",
    title: "对白、旁白与 OS",
    sourcePaths: [
      "剧本提取",
      "剧本场景与对白",
      "剧本格式转换"
    ],
    body: `模块：对白、旁白与 OS
- 关键对白必须明确说话人。对白尽量短句化，保留语义和情绪，不让长台词拖慢节奏。
- 台词必须服务冲突、信息揭示、关系变化或人物选择；寒暄、重复说明和同立场废话要压缩。
- 旁白 VO 是节奏工具，不是大段解释。只在开场、转场、压缩时间跨度、补足必要世界观或结尾卡点时使用。
- 内心 OS 根据剧情需要出现，不是每场必填。OS 后必须配套可见画面或动作承接，避免纯心理独白悬空。
- 对话外尽量使用准确人物名，避免“他/她/你”造成后续主体绑定混乱；身份混淆本身是悬念时除外。`
  },
  {
    id: "continuity-lock",
    title: "动作连贯与环境锁定",
    sourcePaths: [
      "剧本场景与对白",
      "分场与剧本提取流程"
    ],
    body: `模块：动作连贯与环境锁定
- 动作连贯原则：上一节拍角色的最终姿态、位置、持物、伤势、湿身/血迹等状态，应成为下一节拍的初始条件，除非原文明确变化。
- 环境锁定原则：同一场内时间、天气、光线、空间布局和关键道具位置必须稳定，只有原文出现时间流逝或场景跳转时才改变。
- 重要道具要记录状态变化：出现、被拿起、破损、发光、遗失、转交、隐藏、触发。
- 场次出口要保留压力：悬念、威胁、承诺、误会、线索、关系变化或下一步行动，让三提能继承节奏。`
  }
];
const globalScriptInstruction = [
  `你正在执行 Narrative Forge 一提：小说章节 -> 漫剧章节剧本确认稿。`,
  ...scriptInstructionModules.map((module) => module.body),
  `全局输出禁令：
- 不输出 JSON，不输出代码块，全部用户可见内容使用简体中文。
- 不使用旧项目的 RECORD 分隔符、三角符号、卡点专用格式；要转写成当前 Markdown 制作稿结构。
- 不把三提的画幅、运镜、Seedance/Vidu 模型专用词、角色三视图负面词塞进一提。
- 一提不得预估镜头数量；镜数、单镜时长、画幅和运镜属于三提决策。`
].join("\n\n");
const openingHookInstruction = `通用开局爽点/钩子策略：
- 如果本章是第一章或明显承担开局功能，优先在开头 3-5 行提炼出可视化强钩子；严禁机械照抄原文第一句。
- 可从八类开局钩子中选择最契合的一类：经典反转、极致反差、结局先行、猎奇悬疑、夸张反常、荒诞现实、人性抉择、身份错位。
- 如果原文开头慢热，可在不改变因果的前提下把本章最强冲突前置成章节钩子，再回到原事件顺序。
- 开局钩子要落到可拍画面：危险、羞辱、背叛、重生觉醒、身份错位、秘密暴露、异常事件、高压选择或当众反转。
- 画面推进要体现“感知 -> 触发 -> 反应 -> 决定/台词 -> 后果/钩子”，避免只写“气氛紧张”“剧情推进”。
- 每个高价值爽点都要有铺垫和兑现：压迫/异常出现 -> 主角或关键人物判断 -> 行动或底牌释放 -> 旁观者/对手/环境反应。`;
const extractionModeInstructions = {
  scene: `提炼方式：场次优先。
- 以地点、时间、人物组合或戏剧任务变化作为场次边界。
- 每个场次都要有进入状态、核心冲突、出口压力。
- 适合空间变化清楚、需要后续稳定拆分主体和分镜的章节。`,
  rhythm: `提炼方式：节奏优先。
- 以钩子、压迫、反转、停顿、爆点和余韵作为节拍边界。
- 对追逐、打斗、惊悚、爽点、连续反转章节，优先保留节奏推进。
- 每个节拍都要写清触发和情绪转折，避免场面堆砌。`,
  relationship: `提炼方式：关系优先。
- 以角色关系变化、权力位置变化、误会升级、试探和情感选择作为段落边界。
- 对对白密集、感情拉扯、权谋博弈、家庭伦理章节，优先写清谁压迫谁、谁误解谁、谁做出选择。
- 关键对白必须明确说话人和潜台词指向。`
};
const scriptGenreGroupLabels = {
  general: "通用漫剧",
  female_emotion: "女频情感",
  modern_emotion: "现言都市情感",
  ancient_power: "古代权谋情感",
  male_power: "男频爽点",
  urban: "都市能力/现实爽点",
  fantasy: "玄幻仙侠",
  suspense: "悬疑惊悚",
  family_life: "生活伦理",
  speculative: "科幻脑洞",
  fan_ip: "游戏动漫/同人"
};
const groupInstructions = {
  general: `底层指令组：通用漫剧。
- 以清晰事件链、人物目标、场景任务和可视化锚点为优先。
- 不额外强化某一类型套路，只保证章节能进入主体管理和分镜生产。`,
  female_emotion: `底层指令组：女频情感。
- 优先提炼情感拉扯、暧昧误会、身份差、承诺/背叛、保护与试探。
- 场次目标要写出主角处境压力、情绪选择和关系变化。
- 不把感情戏写成抽象心理，要转成眼神、距离、触碰、沉默、称呼变化、物件细节和对白潜台词。`,
  modern_emotion: `底层指令组：现言都市情感。
- 优先提炼都市关系、职业身份、家庭/职场压力、误会解除、亲密互动和公开维护。
- 情绪节拍要落到动作：递伞、挡酒、换称呼、聊天记录、礼物、办公室/医院/酒局等空间细节。
- 保持节奏可看、情绪可演，不能只写甜或虐而丢失冲突来源。`,
  ancient_power: `底层指令组：古代权谋情感。
- 优先提炼身份秩序、家族/朝堂/后宅/江湖势力、礼法压迫、盟约代价和话术博弈。
- 对话要保留称呼、身份高低、旁观者和话里藏刀的关系张力。
- 场景状态要写清座次、屏风、侍从、信物、茶盏、账册、婚约、诏令等权力道具。`,
  male_power: `底层指令组：男频爽点。
- 优先提炼低位受辱、能力显露、资源争夺、强敌压迫、反杀打脸和升级收益。
- 爽点必须有铺垫和兑现：压迫者动作 -> 主角隐忍/判断 -> 能力或底牌释放 -> 旁观者反应。
- 避免只写“主角很强”，要写成可拍的动作、结果和场面变化。`,
  urban: `底层指令组：都市能力/现实爽点。
- 优先提炼现实身份压力、都市空间、人情局、资源局、规则漏洞、能力触发和人群反应。
- 场景要有现实质感：医院、公司、街巷、酒局、直播间、警局、拍卖会、工地、村镇等。
- 能力、医术、鉴宝、战力或商业判断必须改变局势，不能只做概念展示。`,
  fantasy: `底层指令组：玄幻仙侠。
- 优先提炼境界差、宗门/家族/势力秩序、法器灵根、血脉体质、秘境探索、怪物威胁和宝物争夺。
- 动作链要体现术法可视化、空间层级、身体代价和战斗结果。
- 不滥写玄虚词，所有威压、灵力、阵法都要落到光、声、风、物件破裂、身体反应。`,
  suspense: `底层指令组：悬疑惊悚。
- 优先提炼异常现象、线索链、证词矛盾、嫌疑人关系、误导信息、禁忌规则和阶段性揭示。
- 每个场次要保留“发现什么、谁隐瞒、线索指向哪里、危险如何升级”。
- 不能提前泄露原文尚未揭开的真相；保持信息揭示顺序。`,
  family_life: `底层指令组：生活伦理。
- 优先提炼亲属/邻里/村镇/家族权力关系、道德绑架、财产婚姻孩子冲突、旧账翻出和公开撕裂。
- 对话要保留称呼、指责、沉默、旁观者反应和家庭/乡土空间压迫感。
- 冲突要写清每个人的利益位置，避免只写吵架或流水账。`,
  speculative: `底层指令组：科幻脑洞。
- 优先提炼科技规则、灾变状态、资源稀缺、组织秩序、系统异常、穿越机制和生存选择。
- 场景状态要写清设备、警报、屏幕信息、城市损毁、隔离区、基地或异世界规则。
- 设定必须服务角色行动和危机，不堆概念。`,
  fan_ip: `底层指令组：游戏动漫/同人。
- 优先提炼原设规则、角色关系、名场面变体、竞技目标、操作反转、队友配合和观众反应。
- 动作要写成可视化操作与结果：技能释放、视角切换、血量变化、战术骗招、团战节奏。
- 同人/衍生要保持关系和设定一致性，避免随意改写核心人设。`
};
const genreCraftPacks = {
  general: {
    hookPriorities: ["最大冲突前置", "人物目标明确", "章节出口保留悬念"],
    sceneHandles: ["主线任务", "场景进入状态", "触发事件", "结果/出口压力"],
    relationHandles: ["谁想要什么", "谁阻止谁", "冲突如何改变下一步行动"],
    subjectAnchors: ["主角", "核心对手", "关键地点", "触发道具"],
    avoid: ["无类型时乱套爽文套路", "只写故事梗概", "忽略后续主体绑定"]
  },
  female_emotion: {
    hookPriorities: ["关系错位", "误会证据", "背叛/保护反差", "情绪破防瞬间"],
    sceneHandles: ["相遇/重逢", "试探", "误会升级", "亲密动作被打断", "公开维护或公开伤害"],
    relationHandles: ["称呼变化", "距离变化", "谁先心软", "谁隐瞒真相", "谁被迫选择"],
    subjectAnchors: ["男女/双主角外显状态", "信物/聊天记录/婚约/旧伤", "私密空间与公开空间反差"],
    avoid: ["只写内心痛苦", "把拉扯写成流水对白", "提前和解导致张力消失"]
  },
  modern_emotion: {
    hookPriorities: ["都市身份反差", "公开场合维护或羞辱", "契约关系破裂/升温", "亲密误会"],
    sceneHandles: ["办公室/酒局/医院/家门口", "递伞挡酒等保护动作", "消息记录/礼物/监控证据", "同居空间压迫"],
    relationHandles: ["职业身份", "家庭压力", "恋爱边界", "谁先越界", "谁在众人面前表态"],
    subjectAnchors: ["都市空间", "手机/文件/戒指/合同", "服装身份差", "旁观人群"],
    avoid: ["只堆甜宠互动", "忽略现实压力来源", "让误会没有证据支撑"]
  },
  ancient_power: {
    hookPriorities: ["身份位阶压迫", "婚约/诏令/家法威胁", "话里藏刀", "弱位反制"],
    sceneHandles: ["座次与礼法", "屏风/茶盏/账册/信物", "请安/审问/宴席/议事", "私下交易与公开处置"],
    relationHandles: ["位分称呼", "主仆/嫡庶/君臣/师徒", "盟约代价", "谁借规矩压人"],
    subjectAnchors: ["府邸/宫殿/书房/宴席", "令牌/婚书/账册/药盏", "侍从与旁观者"],
    avoid: ["现代语气破坏古代秩序", "权谋只写成吵架", "忽略礼法动作"]
  },
  male_power: {
    hookPriorities: ["低位受辱", "强敌压迫", "隐藏底牌", "当众反杀打脸"],
    sceneHandles: ["压迫者出手", "主角观察判断", "能力/身份/资源释放", "旁观者集体反应"],
    relationHandles: ["谁看不起主角", "谁被主角保护", "谁见证翻盘", "压迫关系如何倒置"],
    subjectAnchors: ["主角低位状态", "压迫者", "战斗/测试/竞价空间", "证明能力的道具或结果"],
    avoid: ["主角无铺垫就赢", "只写很强不写结果", "缺少旁观者反应"]
  },
  urban: {
    hookPriorities: ["现实困境", "规则漏洞", "专业判断翻盘", "能力触发现实局势变化"],
    sceneHandles: ["医院/公司/酒局/拍卖会/警局/街巷", "证据展示", "人情局压迫", "当场验证"],
    relationHandles: ["客户/亲属/上级/对手/权威", "谁质疑专业性", "谁掌握资源", "谁被结果打脸"],
    subjectAnchors: ["现实空间", "诊断书/合同/藏品/令牌/直播屏", "围观者与权威人物"],
    avoid: ["能力展示脱离现实场景", "专业翻盘没有证据链", "都市空间空泛"]
  },
  fantasy: {
    hookPriorities: ["境界压制", "异象爆发", "血脉/灵根/法器觉醒", "秘境危机或宝物争夺"],
    sceneHandles: ["测试/擂台/宗门大殿/秘境入口", "术法显形", "身体代价", "空间破坏", "长老/同门反应"],
    relationHandles: ["宗门位阶", "师徒/家族/同门", "强弱秩序", "谁夺机缘谁护道"],
    subjectAnchors: ["宗门/秘境/妖兽/法器", "灵力光效落点", "衣袍/印记/伤势", "境界差异"],
    avoid: ["堆玄虚名词", "战斗没有物理结果", "境界体系前后不一致"]
  },
  suspense: {
    hookPriorities: ["异常现象", "禁忌规则", "线索矛盾", "未知危险逼近"],
    sceneHandles: ["发现线索", "证词冲突", "封闭空间", "声音/影子/痕迹", "阶段性揭示"],
    relationHandles: ["谁隐瞒", "谁说谎", "谁误导", "谁先意识到异常", "谁被规则惩罚"],
    subjectAnchors: ["案发地点/禁忌空间", "证物/照片/录音/血迹/符号", "嫌疑人与目击者"],
    avoid: ["提前泄露真相", "只写恐怖氛围没有线索", "线索不服务下一步行动"]
  },
  family_life: {
    hookPriorities: ["公开羞辱", "资源分配不公", "道德绑架", "旧账翻出"],
    sceneHandles: ["饭桌/院门/村口/病房/单位", "亲戚围观", "财产/孩子/婚姻冲突", "当众表态"],
    relationHandles: ["长幼辈分", "谁占便宜", "谁被牺牲", "谁沉默旁观", "谁打破家族规则"],
    subjectAnchors: ["家庭空间", "票据/房本/彩礼/粮食/药费", "邻里亲属群像"],
    avoid: ["只写吵架", "利益位置不清", "年代/乡土道具缺失"]
  },
  speculative: {
    hookPriorities: ["规则异常", "倒计时任务", "灾变/穿越触发", "系统惩罚或奖励"],
    sceneHandles: ["规则公布", "第一次验证", "资源稀缺", "基地/隔离区/异世界入口", "任务失败代价"],
    relationHandles: ["任务目标", "系统/组织/队友", "谁知道规则", "谁利用规则压迫别人"],
    subjectAnchors: ["屏幕/警报/系统面板", "基地/废墟/实验室", "任务道具/时间限制"],
    avoid: ["设定堆砌不落行动", "规则没有代价", "科技/系统描述和剧情脱节"]
  },
  fan_ip: {
    hookPriorities: ["名场面变体", "机制反转", "竞技压迫", "角色关系再触发"],
    sceneHandles: ["赛场/副本/关卡/战斗房间", "技能释放与冷却", "团队配合", "观众/解说反应"],
    relationHandles: ["队友分工", "对手压制", "原设关系", "谁误判操作", "谁完成关键配合"],
    subjectAnchors: ["角色标志动作", "技能特效结果", "血量/比分/关卡目标", "观众席或弹幕"],
    avoid: ["乱改核心人设", "技能只有名字没有效果", "同人关系失真"]
  }
};
const genreInstructionProfiles = {
  general: { group: "general", focus: "保持通用结构稳定，优先服务后续主体和分镜生产。", signatureBeats: ["最大冲突前置", "主线任务清楚", "出口钩子可延续"] },
  female_romance: { group: "female_emotion", focus: "强化情感拉扯、身份差、误会递进和关系选择。", signatureBeats: ["情感拉扯", "误会证据", "关系选择"] },
  abuse_romance: { group: "female_emotion", focus: "强化虐恋情深的伤害来源、误解证据、隐忍动作、破防瞬间和情绪反噬。", signatureBeats: ["误解伤害", "隐忍动作", "破防反噬"] },
  rebirth_revenge: { group: "female_emotion", focus: "强化重生节点、前世记忆触发、仇敌名单、反制布局和爽点兑现。", signatureBeats: ["重生节点", "前世证据", "反制布局"] },
  palace_intrigue: { group: "ancient_power", focus: "强化位分礼法、后宅/宫廷秩序、暗线证据、明面话术和私下交易。", signatureBeats: ["位分礼法", "后宅秩序", "暗线证据"] },
  historical_romance: { group: "ancient_power", focus: "强化身份隐藏、朝堂/江湖势力、婚约盟约、权力试探和情义代价。", signatureBeats: ["身份隐藏", "盟约代价", "权力试探"] },
  ancient_brainhole: { group: "ancient_power", focus: "强化古代设定反差、奇特规则、身份错位和脑洞机制对人物命运的推动。", signatureBeats: ["设定反差", "奇特规则", "身份错位"] },
  modern_romance: { group: "modern_emotion", focus: "强化现言关系、职业身份、误会解除、亲密互动和保护欲。", signatureBeats: ["职业身份", "亲密互动", "公开维护"] },
  sweet_romance: { group: "modern_emotion", focus: "强化高甜互动、双向奔赴、公开维护、暧昧升级和轻冲突快兑现。", signatureBeats: ["高甜互动", "暧昧升级", "双向奔赴"] },
  marriage_first_love_later: { group: "modern_emotion", focus: "强化契约/婚姻前提、陌生到亲密的关系转折、同居/家庭场景和迟来的心动。", signatureBeats: ["契约婚姻", "同居压力", "迟来心动"] },
  hidden_identity: { group: "modern_emotion", focus: "强化马甲身份、掉马伏笔、身份反差、试探对话和公开揭露爽点。", signatureBeats: ["马甲身份", "掉马伏笔", "公开揭露"] },
  cute_baby: { group: "modern_emotion", focus: "强化萌宝作为关系催化剂、亲子互动、误会牵线和家庭情感修复。", signatureBeats: ["亲子牵线", "萌宝助攻", "家庭修复"] },
  contemporary_slice: { group: "modern_emotion", focus: "强化生活细节、职场/家庭日常、关系微变化和情绪治愈节拍。", signatureBeats: ["生活细节", "微情绪变化", "治愈节拍"] },
  contemporary_brainhole: { group: "modern_emotion", focus: "强化现代设定脑洞、身份错位、系统/规则异常与情感关系的结合。", signatureBeats: ["现代脑洞", "规则异常", "关系错位"] },
  period_drama: { group: "family_life", focus: "强化年代质感、集体单位、家庭资源分配、时代规则和朴素生活道具。", signatureBeats: ["年代质感", "单位/集体规则", "家庭资源分配"] },
  male_power_fantasy: { group: "male_power", focus: "强化受辱反杀、升级收益、强者压迫、底牌释放和旁观者反应。", signatureBeats: ["受辱反杀", "底牌释放", "旁观者反应"] },
  urban_power: { group: "urban", focus: "强化都市异能触发、规则代价、感官效果和对现实局势的改变。", signatureBeats: ["异能触发", "规则代价", "现实局势翻转"] },
  urban_brainhole: { group: "urban", focus: "强化都市脑洞规则、系统/反常识设定、身份反差和爽点连锁。", signatureBeats: ["都市脑洞规则", "反常识设定", "爽点连锁"] },
  urban_life: { group: "urban", focus: "强化现实生活困境、职场/家庭/街巷空间、人情往来和小人物目标。", signatureBeats: ["现实困境", "小人物目标", "人情局"] },
  urban_cultivation: { group: "urban", focus: "强化修真规则落入都市后的反差、境界压制、隐世高手和现实场景碰撞。", signatureBeats: ["都市修真反差", "境界压制", "现实场景碰撞"] },
  urban_farming: { group: "urban", focus: "强化都市与田园/经营结合、资源开发、种植收益和生活流爽点。", signatureBeats: ["资源开发", "种植收益", "经营兑现"] },
  appraisal_treasure: { group: "urban", focus: "强化鉴宝线索、真假判断、竞价压迫、专业细节和当场翻盘。", signatureBeats: ["鉴宝线索", "竞价压迫", "当场翻盘"] },
  son_in_law: { group: "urban", focus: "强化赘婿低位、家族羞辱、隐藏身份/能力、公开打脸和关系翻转。", signatureBeats: ["赘婿低位", "家族羞辱", "公开打脸"] },
  miracle_doctor: { group: "urban", focus: "强化病症危机、诊断证据、医术展示、救治过程和权威反应。", signatureBeats: ["病症危机", "诊断证据", "救治翻盘"] },
  war_god: { group: "urban", focus: "强化战神身份回归、旧部/敌人、压迫反杀、保护家人和身份揭露。", signatureBeats: ["身份回归", "旧部/敌人", "强势保护"] },
  xianxia: { group: "fantasy", focus: "强化宗门秩序、修炼境界、法器灵根、因果誓约和试炼危机。", signatureBeats: ["宗门秩序", "法器灵根", "试炼危机"] },
  fantasy_adventure: { group: "fantasy", focus: "强化世界规则、秘境探索、怪物威胁、宝物争夺和小队关系。", signatureBeats: ["秘境探索", "怪物威胁", "宝物争夺"] },
  traditional_xuanhuan: { group: "fantasy", focus: "强化传统玄幻的境界体系、家族宗门、天赋压制、秘宝传承和升级路径。", signatureBeats: ["境界体系", "天赋压制", "秘宝传承"] },
  xuanhuan_brainhole: { group: "fantasy", focus: "强化玄幻脑洞规则、异常天赋、反套路设定和规则兑现。", signatureBeats: ["脑洞规则", "异常天赋", "反套路兑现"] },
  fantasy_romance: { group: "fantasy", focus: "强化玄幻规则下的情感羁绊、身份差、命契/血脉/师徒关系和牺牲选择。", signatureBeats: ["命契血脉", "身份差", "牺牲选择"] },
  historical_brainhole: { group: "speculative", focus: "强化历史脑洞、制度反差、穿越视角、权力规则和现实知识改变局势。", signatureBeats: ["制度反差", "穿越视角", "知识改变局势"] },
  ancient_history: { group: "ancient_power", focus: "强化历史古代秩序、战乱/朝堂/家国压力、人物选择和时代质感。", signatureBeats: ["战乱朝堂", "家国压力", "时代选择"] },
  mystery_suspense: { group: "suspense", focus: "强化异常现象、线索链、嫌疑关系、误导信息和阶段性揭示。", signatureBeats: ["线索链", "嫌疑关系", "阶段性揭示"] },
  supernatural_suspense: { group: "suspense", focus: "强化灵异规则、禁忌触发、无法解释的目击、现实线索与超自然压迫并行。", signatureBeats: ["灵异规则", "禁忌触发", "无法解释的目击"] },
  horror_thriller: { group: "suspense", focus: "强化封闭空间、声音/影子、倒计时、禁忌规则和逃离压力。", signatureBeats: ["封闭空间", "倒计时", "逃离压力"] },
  family_drama: { group: "family_life", focus: "强化亲属权力、道德绑架、财产婚姻孩子冲突和公开撕裂。", signatureBeats: ["亲属权力", "道德绑架", "公开撕裂"] },
  medical_arts: { group: "urban", focus: "强化医术判断、病灶线索、救治动作、药方/针灸/手术细节和医患反应。", signatureBeats: ["医术判断", "病灶线索", "医患反应"] },
  farming_life: { group: "family_life", focus: "强化种田经营、家族邻里、土地资源、季节劳作和生活流收益。", signatureBeats: ["种田经营", "土地资源", "季节劳作"] },
  quick_transmigration: { group: "speculative", focus: "强化快穿任务、世界规则、宿主身份、目标对象、任务倒计时和情感/爽点兑现。", signatureBeats: ["快穿任务", "宿主身份", "倒计时兑现"] },
  sci_fi: { group: "speculative", focus: "强化科技规则、灾变状态、组织秩序、实验/系统异常和生存选择。", signatureBeats: ["科技规则", "灾变状态", "生存选择"] },
  gaming_esports: { group: "fan_ip", focus: "强化竞技目标、操作反转、队友配合、观众解说和胜负压力。", signatureBeats: ["竞技目标", "操作反转", "队友配合"] },
  game_anime: { group: "fan_ip", focus: "强化游戏/动漫规则、技能机制、角色羁绊、关卡目标和视觉化动作。", signatureBeats: ["技能机制", "关卡目标", "视觉化动作"] },
  danmei: { group: "female_emotion", focus: "强化双男主关系张力、身份立场、克制互动、并肩选择和情感潜台词。", signatureBeats: ["双男主张力", "克制互动", "并肩选择"] },
  girls_love: { group: "female_emotion", focus: "强化双女主关系张力、互相试探、保护与靠近、身份压力和细腻互动。", signatureBeats: ["双女主张力", "互相试探", "保护靠近"] },
  fan_fiction: { group: "fan_ip", focus: "强化衍生同人的原设锚点、名场面关系、角色一致性和新事件的合理嵌入。", signatureBeats: ["原设锚点", "名场面变体", "角色一致性"] },
  other: { group: "general", focus: "无法明确归类时保持通用提炼，避免套错类型套路。", signatureBeats: ["保持通用结构", "避免套错套路", "主体可识别"] }
};
function getScriptGenreTemplateProfile(value) {
  const scriptGenre = coerceScriptGenre(value);
  const profile = genreInstructionProfiles[scriptGenre] ?? genreInstructionProfiles.general;
  return {
    scriptGenre,
    label: scriptGenreLabels[scriptGenre],
    group: profile.group,
    groupLabel: scriptGenreGroupLabels[profile.group],
    focus: profile.focus,
    signatureBeats: profile.signatureBeats
  };
}
function listScriptGenreTemplateProfiles() {
  return scriptGenreValues.map((scriptGenre) => getScriptGenreTemplateProfile(scriptGenre));
}
function formatInstructionList(items) {
  return items.map((item) => `- ${item}`).join("\n");
}
function buildGenreInstruction(scriptGenre) {
  const profile = getScriptGenreTemplateProfile(scriptGenre);
  const craft = genreCraftPacks[profile.group];
  return `题材模板：${profile.label}
${groupInstructions[profile.group]}

题材制作抓手：
开局/爽点优先级：
${formatInstructionList(craft.hookPriorities)}
场次抓手：
${formatInstructionList(craft.sceneHandles)}
人物关系/对白抓手：
${formatInstructionList(craft.relationHandles)}
主体视觉抓手：
${formatInstructionList(craft.subjectAnchors)}
禁忌/误区：
${formatInstructionList(craft.avoid)}

细分类重点：
- ${profile.focus}
细分类 signature beats：
${formatInstructionList(profile.signatureBeats)}`;
}
function buildScriptTemplatePack(params) {
  const profile = getScriptGenreTemplateProfile(params.scriptGenre);
  const scriptGenre = profile.scriptGenre;
  const extractionInstruction = extractionModeInstructions[params.extractionMode] ?? extractionModeInstructions.scene;
  const genreInstruction = buildGenreInstruction(scriptGenre);
  return {
    scriptTemplateVersion: scriptTemplateRegistryVersion,
    scriptTemplateProfileSummary: `题材=${profile.label}；指令组=${profile.groupLabel}；提炼方式=${params.extractionMode}`,
    scriptTemplateSourceAssets: scriptTemplateSourceAssets.map((asset) => `- ${asset.path}：${asset.usage}`).join("\n"),
    scriptGenre,
    scriptGenreLabel: profile.label,
    scriptGenreGroup: profile.group,
    scriptGenreGroupLabel: profile.groupLabel,
    scriptGenreSignatureBeats: profile.signatureBeats.join("、"),
    globalScriptInstruction,
    genreInstruction,
    extractionModeInstruction: extractionInstruction,
    openingHookInstruction,
    scriptTemplateSummary: `一提模板：${scriptGenreLabels[scriptGenre]} / ${params.extractionMode}`
  };
}
export {
  buildScriptTemplatePack,
  coerceScriptGenre,
  defaultScriptGenre,
  getScriptGenreTemplateProfile,
  globalScriptInstruction,
  listScriptGenreTemplateProfiles,
  openingHookInstruction,
  scriptGenreGroupLabels,
  scriptGenreLabels,
  scriptGenreValues,
  scriptInstructionModules,
  scriptTemplateRegistryVersion,
  scriptTemplateSourceAssets
};
