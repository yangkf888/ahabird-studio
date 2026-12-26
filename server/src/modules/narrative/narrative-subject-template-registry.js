// Ported without runtime dependency from Narrative Forge subject template registry 1.6.1.
// The instruction profile digest tracks this template version.
const subjectTemplateValues = [
  "balanced_canon",
  "character_sheet",
  "scene_environment",
  "prop_still_life",
  "continuity_merge"
];
const subjectStylePresetValues = [
  "custom",
  "live_action_pro",
  "period_costume_pro",
  "xianxia_live_pro",
  "western_realistic_pro",
  "guofeng_2d_anime",
  "guofeng_3d_anime",
  "anime_guyan",
  "anime_apocalypse",
  "urban_3d_chase",
  "sci_fi_realistic",
  "q_style_3d"
];
const subjectDensityValues = ["auto", "compact", "full"];
const subjectRerunModeValues = ["fill_missing", "full_regenerate"];
const subjectTemplateProfiles = {
  balanced_canon: {
    id: "balanced_canon",
    label: "正典全栈",
    description: "角色、场景、道具一起入库",
    sourceAssets: [
      "主体提取流程",
      "角色、场景与道具提取（一）",
      "角色、场景与道具提取（二）"
    ],
    instruction: [
      "按主体正典库思路输出角色、场景、道具三类主体，优先服务三提绑定和跨章复用。",
      "每个主体保留事实描述、可复用生成提示词、标签、证据和关联场次。",
      "角色、场景、道具均交付综合主体设定板：大幅主视觉、适合该类型的辅助视图、局部细节和简要信息；同一板只呈现同一主体，分区有主次，不机械等分四视图。",
      "一提可视化锚点必须逐条覆盖；雷劫、法则印记、异象、能量核心这类玄幻视觉锚点，能独立复用时应拆成场景或道具主体。",
      "输出前执行场景层级去重：同一物理空间默认合并；只有远景外观、近景平台、内部空间、外围空间会被三提独立绑定时才拆分，并在名称中写清层级。",
      "自动模式下补足反复服务三提的人群反应主体，例如围观修士群像、族人群像；至高者们、域外诡异等承担窥视、威胁、压迫、议论或后续冲突钩子的不可见群体，也要提取为抽象势力群像主体。",
      "不要为了数量制造主体；同一空间、同一道具、同一角色形态要去重合并，并在生成说明里写明合并去向。"
    ].join("\n")
  },
  character_sheet: {
    id: "character_sheet",
    label: "角色设定",
    description: "主肖像、多角度、身份细节与简要信息",
    sourceAssets: [
      "角色、场景与道具提取（一）",
      "角色生成",
      "角色拆分",
      "角色设计拆分",
      "人物三视图"
    ],
    instruction: [
      "优先提取推动主线、情感线、冲突线的人物主体，纯工具人不提取。",
      "角色名称保持纯净，不写括号；多形态仅在视觉形态独立时拆为幼年、少年、兽形、灵体、觉醒后的名称。",
      "角色生成提示词按综合角色设定板组织：左侧大幅面部或半身主肖像，中部正面、背面、侧面全身视图，右侧或底部2–4个服饰、配饰、材质细节和独立简要信息栏；主视觉大于辅助图，保留完整头发和全身，同一脸型、发型、服装、配饰、身形比例在各区一致。底色干净且服从统一画风，表情克制、站姿稳定。",
      "允许正典名称、简短视角/细节标签和来源已确认的短事实，须在提示词中列明文字与位置；未知年龄、身高、能力或经历省略，信息栏不挡脸、不遮服装结构。",
      "角色视觉事实按六段式组织：年龄感/性别、发型发饰、眼神/瞳色、主衣色彩材质、内衬/配饰、可绘制气质；没有明确年龄时写年龄感，不编造精确年龄。",
      "标签要包含可服务三提的视觉锚点、表演锚点、构图锚点、关系锚点；不要只写高冷、漂亮、强大、修士这类空标签。",
      "重要角色至少锁定脸型/眉眼、发型、服装主色与材质、身形轮廓/站姿、表演气质、关系定位中的 4 类锚点，避免只写泛化身份。",
      "多个角色要避免撞脸、撞衫、撞色、撞轮廓；事实不足时只补布局、背景、色彩差异、稳定性和禁止项，不凭空新增年龄、服装、伤痕、武器或关系。",
      "群像角色写成群像资产参考，强调统一题材服饰、集体姿态和站位层次，不生成新的命名人物。",
      "不可见势力群像写成抽象群像资产参考或远方神念可视化参考，强调星光扭曲、远方窥视、压迫性轮廓、非具象目光或半透明气息层；不露具体真身，不生成可辨识新角色。"
    ].join("\n")
  },
  scene_environment: {
    id: "scene_environment",
    label: "空场景",
    description: "无人主场景、多角度空间、建筑材质细节",
    sourceAssets: [
      "角色、场景与道具提取（二）",
      "角色生成",
      "场景描述",
      "场景多视图"
    ],
    instruction: [
      "优先提取承载关键事件、可反复复用的空间主体，并合并同一空间的细碎变体。",
      "场景生成提示词交付一张综合场景设定板：左侧或上方大幅无人主场景，右侧2–3个同一空间的补充角度或局部空间视图，另列2–4个建筑、材质、固定元素细节和简要信息。按空间结构、核心元素、材质质感、光影特征、色彩主调、构图组织，门窗、通道、地标、尺度与主光方向跨区一致。",
      "辅助视图只展示已确认空间的部分，不新增隐藏房间或互相矛盾的地点；可列场景名称、简短方位/细节标签和已确认短事实，不编造面积、建筑年代或坐标。",
      "同一物理空间只在层级用途明确时拆分：远景外观、近景平台、内部空间、外围空间。拆分后名称必须稳定，例如“帝关长城（远景外观）”“帝关之巅平台（近景站位）”。",
      "大型天象、雷海、星河裂隙、红日异象、法则瀑布等可复用环境视觉，应作为场景主体或并入相关核心场景并在生成说明里说明。",
      "场景提示词里不要出现命名角色、路人、人影、剪影、人体部位、人群或人物动作。",
      "不要用脚印、衣物、餐具、刚坐过的痕迹等暗示有人活动；确认稿明确写出的雷光、碎星、废墟、破损、战斗痕迹可以保留，否则保持场景纯净可复用。",
      "场景名称要简洁稳定，便于三提反复绑定。"
    ].join("\n")
  },
  prop_still_life: {
    id: "prop_still_life",
    label: "道具静物",
    description: "主视图、多角度、结构材质细节与简要信息",
    sourceAssets: [
      "角色、场景与道具提取（二）",
      "道具提取",
      "道具描述",
      "道具示例"
    ],
    instruction: [
      "优先提取触发剧情转折、在人物之间流转、被争夺，或有象征意义/高视觉辨识度的关键道具。",
      "道具生成提示词交付一张综合道具设定板：一幅占主导的完整静物主视图、2–3个有辨识价值的辅助角度、2–4个结构/纹饰/磨损/材质细节及独立简要信息栏。按类别/尺寸感、材质/质感、色彩、核心细节、已确认状态、版面组织写清，各视图保持同一物件的比例、零件数量、接缝、颜色和材质，不凭空拆解、透视内部或增加机关。",
      "天心印记、法则印记、符阵核心、灵核、雷劫核心等非传统实物也可以作为道具主体，写成悬浮能量符号或静物化视觉资产。",
      "能量纹路、法则印记、灵纹、符阵的本体保持抽象几何光纹、非文字纹理和不可读能量线条，不把板外说明文字画成物件本体刻字；外围仍可排正典名称、简短视角/细节标签和已确认短事实。",
      "道具默认干净背景、陈列台或中性托底；不要出现手、手持者、佩戴者、附着身体、动作瞬间或完整场景。",
      "角色穿戴细节已经能归入角色卡时，不要再单独拆成道具卡。",
      "提示词明确列出准许上板的短标签与简要信息；未知尺寸、材质、归属、能力省略，不编造数值。不要长篇说明、整段用户提示词、URL、水印或额外 logo，信息栏不能遮住结构细节。"
    ].join("\n")
  },
  continuity_merge: {
    id: "continuity_merge",
    label: "连续合并",
    description: "跨章复用、去重、冲突提示",
    sourceAssets: [
      "主体提取流程",
      "角色、场景与道具提取（一）"
    ],
    instruction: [
      "优先检查项目已有主体，已存在主体不要重复输出。",
      "如果确认稿出现同一主体的新外观、状态或身份差异，只在生成说明中写潜在冲突提醒，不要创建别名卡。",
      "主体名称、类型和核心身份事实必须稳定；能合并就合并，不能确定时保守输出证据和关联场次。",
      "同一空间跨章复用时优先沿用已有场景名称；若本章需要拆出远景外观、近景平台、内部空间或外围空间，必须说明拆分原因和绑定用途。",
      "视觉锚点如果已存在于项目正典，应并入冲突提醒或生成说明；如果是新出现的可复用天象、印记、道具或场景，必须补成主体卡。",
      "反复出现的人群反应主体可作为群像角色并入正典；一次性的不可见气息和纯 VO 不并入，但承担窥视、威胁、压迫、议论或后续冲突钩子的不可见群体必须作为抽象势力群像并入。",
      "提示词要锁定跨章复用的稳定身份、空间、材质和道具状态，减少一次性动作和单镜情绪。",
      "特别适合连载项目的第二章及以后章节。"
    ].join("\n")
  }
};
const subjectStyleProfiles = {
  custom: {
    id: "custom",
    label: "自定义",
    description: "不锁死画风，保留后续适配空间",
    instruction: [
      "不强行套用固定风格，按确认稿和用户已有风格描述保持中性、可复用、可继续适配。",
      "生成提示词仍要写清角色、场景、道具的稳定视觉事实、材质、光线和禁止项。",
      "可从风格词库中少量选择画面质感、材质、光照、氛围和色彩词，但每张卡控制在 2-4 个具体词，避免堆砌和风格漂移。",
      "如果确认稿没有明确画风，不要主动改成真人、动漫、3D 或水墨；只补足主体生成所需的通用清晰度和一致性要求。",
      "后续三提可继续沿用或细化风格，但二提不能改变主体身份和事实描述。"
    ].join("\n")
  },
  live_action_pro: {
    id: "live_action_pro",
    label: "真人写实Pro",
    description: "真人短剧与照片级真实质感",
    instruction: [
      "真人写实 Pro 是风格预设名，不要求逐字写进每张主体提示词；只有角色/群像主体可写真人写实或照片级真实人物。",
      "场景、天象、建筑和空间主体不要写“真人”，应写成照片级真实场景、电影置景、真实环境光影和短剧影视级质感。",
      "道具、能量印记和静物主体不要写“真人”，应写成真实静物摄影、产品级设定图、写实材质和清晰接触面。",
      "风格质感可使用自然光、柔光漫射、伦布朗光、真实皮肤微纹理、真实布料纤维、低噪点高清画面等词，保持照片级可信度。",
      "角色写成真实人物主体设定图，不是插画、不是动漫、不是 3D 卡通；五官、发型、服装、配饰在各视图和细节图里必须一致。",
      "场景写成照片级真实场景或电影置景，强调真实材质、可进入的空间结构和自然光影，不是概念插画。",
      "道具写成真实静物摄影或产品级设定图，材质、磨损、尺度和接触面清楚；避免二次元、Q 版、赛璐璐、夸张漫画线条。"
    ].join("\n")
  },
  period_costume_pro: {
    id: "period_costume_pro",
    label: "真人古装Pro",
    description: "中国古装剧影视级质感",
    instruction: [
      "真人古装 Pro 是风格预设名，不要求逐字写进每张主体提示词；只有角色/群像主体可写真人古装、真实肤质和自然妆发。",
      "场景主体不要写“真人古装场景”，应写成中国古装剧影视置景、真实古代建筑、真实空间光影和可进入的布景结构。",
      "道具主体不要写“真人古装道具”，应写成古装影视道具静物、产品级设定图、真实玉石/金属/木器/布料材质。",
      "风格质感可使用绢布柔面、云锦简绣、玉石温润、金属旧痕、窗光柔照、烛火暖光、轮廓光等词，服务古装真实材质。",
      "角色保持真人比例和克制表演感，服装、发髻、簪钗、玉石、金属、绣纹等只依据原文事实和通用古装质感补足，不擅自改身份。",
      "场景写成真实古代建筑或影视置景，突出木构、石材、帷幔、烛火、庭院、宫殿、书房等可复用空间锚点。",
      "道具强调玉石温润、金属旧痕、布料垂坠、木器纹理等真实材质；禁止现代元素、动漫化、塑料感美颜和卡通变形。"
    ].join("\n")
  },
  xianxia_live_pro: {
    id: "xianxia_live_pro",
    label: "真人仙侠Pro",
    description: "真人仙侠、宗门与灵气质感",
    instruction: [
      "真人仙侠 Pro 是风格预设名，不要求逐字写进每张主体提示词；只有角色/群像主体可写真人仙侠、真实人物比例和写实妆发。",
      "场景、天象、宗门建筑、雷劫、法则瀑布不要写“真人”，应写成写实仙侠电影置景、照片级真实环境、电影级幻想光效和真实空间层次。",
      "道具、灵器、法则印记、符阵核心不要写“真人”，应写成写实仙侠静物、产品级灵器设定图、悬浮能量符号和真实材质微光。",
      "风格质感可使用体积光、侧逆光、冷暖法术微光、玉石温润、金属旧痕、轻雾层次、低噪点清晰画面等词，但光效不能遮挡主体事实。",
      "角色保持真实人物比例和身份稳定，仙袍、道冠、佩饰、剑器、灵纹只在原文支持或题材必要时保守补足。",
      "场景强调宗门殿宇、山门云海、洞府、灵泉、石阶、符阵等空间锚点，光效要服务空间层次而不是遮挡主体。",
      "道具可写玉石、金属、灵器、符纸、剑鞘的材质与微光状态；避免 2D 轮廓线、赛璐璐色块、低多边形粗糙质感和现代元素。"
    ].join("\n")
  },
  western_realistic_pro: {
    id: "western_realistic_pro",
    label: "欧美写实Pro",
    description: "欧美影视级写实与自然光",
    instruction: [
      "欧美写实 Pro 是风格预设名，不要求逐字写进每张主体提示词；只有角色/群像主体可写欧美影视级写实人物、真实皮肤纹理和真实服装剪裁。",
      "场景主体应写成欧美影视级真实场景、电影置景、自然环境光和真实空间材质，不写“真人场景”。",
      "道具主体应写成真实静物、电影道具设定图、产品级材质展示，不写“真人道具”。",
      "风格质感可使用自然环境光、柔光漫射、伦布朗光、真实皮肤微纹理、织物纹理、低饱和电影色调和低噪点质感。",
      "角色应保持真实人物比例、自然表情和写实妆发；只有原文需要时才加入东方古装、仙侠或动漫化元素。",
      "场景优先写真实城市、室内、街区、荒野、机构空间等可复用结构，材质和照明偏自然、克制、电影化。",
      "道具写成真实静物或电影道具设定图；避免二次元、Q 版、国风水墨、赛璐璐、过度磨皮和塑料感。"
    ].join("\n")
  },
  guofeng_2d_anime: {
    id: "guofeng_2d_anime",
    label: "2D国风动漫",
    description: "清晰描边、赛璐璐与国风美术",
    instruction: [
      "生成提示词使用 2D 国风动漫：清晰描边轮廓线、赛璐璐或薄涂着色、国风淡染、水墨环境意境和国产动画质感。",
      "风格质感可使用宣纸晕染、绢布柔面、清晰线稿、薄涂渐变、邻近色搭配、柔光漫射、低噪点纯净画面等词，保持二维美术统一。",
      "角色写成 2D 动漫角色设定图，五官、发型、服装、配饰、身形比例在各视图和细节图中保持一致，不写真人照片质感。",
      "场景写成可复用 2D 国风背景美术，保留前中后景、建筑层次、材质轮廓、光雾和留白。",
      "道具保持清晰轮廓、关键纹理和独立静物形态；禁止 3D 写实光照、照片级皮肤、真实摄影和现代元素漂移。"
    ].join("\n")
  },
  guofeng_3d_anime: {
    id: "guofeng_3d_anime",
    label: "3D国风动漫",
    description: "国风3D建模、材质与体积光",
    instruction: [
      "生成提示词使用 3D 国风动漫：高质量国风 3D 建模、立体空间、柔和渐变光影、边缘光、体积光和细腻材质。",
      "风格质感可使用凝脂白玉肌理、云锦简绣、青瓷简釉、丝绸柔光、金属微反光、体积光、轮廓光、粒子微光和低噪点渲染。",
      "角色保持 3D 国漫比例和精致立体面部，皮肤柔和光泽，发丝、丝绸、玉石、金属、刺绣等材质分明。",
      "场景强调国风建筑或自然空间的纵深、景深、粒子微光、光晕和空间层次，避免平面化光影。",
      "道具写成立体 3D 资产设定，材质反光和结构清楚；禁止真人实拍、2D 轮廓线、赛璐璐色块、低多边形粗糙质感。"
    ].join("\n")
  },
  anime_guyan: {
    id: "anime_guyan",
    label: "动漫古言",
    description: "古风言情、柔光与细腻线稿",
    instruction: [
      "生成提示词使用动漫古言：古风言情向 2D 动漫质感，细腻线稿、柔和色彩、含蓄情绪和轻盈国风服饰。",
      "风格质感可使用细腻线稿、柔光漫射、低饱和邻近色、绢布柔面、浅雾留白、烛光暖调和干净画面。",
      "角色重点锁定脸型、眼神、发髻、汉服层次、簪钗、耳饰和色彩锚点，表情克制，不写真人照片质感。",
      "场景写成古风言情背景美术，偏庭院、书房、宫殿、雨夜、烛光、帷幔、花影等可复用空间氛围。",
      "道具强调古言视觉价值，如玉佩、簪子、书信、灯盏、香囊的轮廓、材质和象征意义；禁止现代元素、真人实拍和 3D 写实漂移。"
    ].join("\n")
  },
  anime_apocalypse: {
    id: "anime_apocalypse",
    label: "动漫末世",
    description: "废土生存、冷调压迫与动画质感",
    instruction: [
      "生成提示词使用动漫末世：2D 或三渲二动画质感下的废土末世、破败城市、冷调压迫、尘土、锈蚀和生存装备。",
      "风格质感可使用锈蚀金属、裂纹混凝土、低明度冷色调、灰尘雾层、硬边轮廓、压迫留白和可控颗粒感，避免噪点污染主体。",
      "角色保持动画设定图逻辑，服装磨损、防护装备、伤痕、武器只在原文支持时加入，避免凭空改变身份。",
      "场景写成空的末世环境设定图，强调废墟层次、破损材质、低饱和冷光、尘雾和危险留白，不靠人物动作解释场景。",
      "道具写清旧化、锈蚀、裂纹、能量残留或求生功能；禁止温馨校园、古装仙侠、照片级真人和过度可爱化。"
    ].join("\n")
  },
  urban_3d_chase: {
    id: "urban_3d_chase",
    label: "都市3D追逃",
    description: "都市夜色、霓虹与追逃张力",
    instruction: [
      "生成提示词使用都市 3D 追逃：现代都市 3D 写实 CG、霓虹、湿冷街面、玻璃金属材质、压迫感和追逃张力。",
      "风格质感可使用霓虹反射、湿润柏油、玻璃金属、侧逆光、低明度冷暖对比、城市雾气和清晰低噪点渲染。",
      "角色仍写成稳定主体设定图，不写正在奔跑或打斗的单镜动作；可保留服装、伤痕、装备和紧张气质锚点。",
      "场景写成可复用的空都市空间，如巷道、天台、地下车库、商场后场、雨夜街口，强调动线、遮挡物、光源和材质。",
      "道具强调手机、车辆钥匙、证件、武器、追踪器等都市材质和功能；避免古装、仙侠、Q 版、2D 漫符和照片级真人皮肤漂移。"
    ].join("\n")
  },
  sci_fi_realistic: {
    id: "sci_fi_realistic",
    label: "科幻写实",
    description: "硬核科幻、机械与真实材质",
    instruction: [
      "生成提示词使用科幻写实：硬核科幻、真实物理渲染、金属、玻璃、复合材料、全局光照和精密机械结构。",
      "风格质感可使用钛合金、碳纤维、磨砂玻璃、冷蓝科幻色调、硬质边缘光、全局光照、精密机械纹理和低噪点真实渲染。",
      "角色保持写实或近未来比例，服装、义体、护甲、设备只在原文或题材强相关时补足，不能改成新物种或新身份。",
      "场景写成真实可进入的科幻空间，如实验室、舰舱、城市控制室、避难站、机械走廊，强调结构逻辑、材质和光源。",
      "道具写清机械关节、能量核心、磨损边缘、冷光状态和尺度；禁止可读 UI 文字、logo、字幕、魔法仙侠、Q 版和纯装饰光污染。"
    ].join("\n")
  },
  q_style_3d: {
    id: "q_style_3d",
    label: "3D Q版",
    description: "三维萌系、圆润比例与玩具感",
    instruction: [
      "生成提示词使用 3D Q 版：三维萌系卡通、圆润比例、2-3 头身、柔和材质、玩具感或软胶质感。",
      "风格质感可使用软胶材质、玩具漆面、圆润高光、柔和环境光、中高明度色彩和干净低噪点画面。",
      "角色可以 Q 版化，但身份锚点必须稳定：发型、服装配色、配饰、标志物和表情气质要能对应原角色。",
      "场景写成简化但可复用的 3D Q 版空间，材质干净、体块明确、光影柔和，避免复杂噪点吞掉主体。",
      "道具保持夸张但可识别的轮廓和材质；禁止真实比例、阴暗写实、照片级皮肤、沉重恐怖质感和风格漂移。"
    ].join("\n")
  }
};
const subjectDensityProfiles = {
  auto: {
    id: "auto",
    label: "自动主体",
    description: "按剧本自动决定主体数量",
    instruction: [
      "按确认稿复杂度自动决定主体数量。",
      "通常覆盖本章关键角色、核心场景、关键道具，以及一提可视化锚点里可独立复用的天象、印记、能量异象；不要机械平均，也不要遗漏三提需要绑定的主体。",
      "如果确认稿中围观者、族人、士兵、群众等群体承担反复反应、空间压迫或集体动作，输出为角色群像卡，便于三提稳定绑定。",
      "如果确认稿中至高者们、域外诡异、神念群体等不可见势力承担窥视、威胁、压迫、议论或后续冲突钩子，也输出为抽象势力群像角色卡，便于三提绑定叙事压力源。",
      "同一场景的远景外观和近景平台只有会被三提独立绑定时才拆分；否则合并为一个核心场景主体。"
    ].join("\n")
  },
  compact: {
    id: "compact",
    label: "精简主体",
    description: "只保留三提最需要绑定的主体",
    instruction: [
      "只保留最影响剧情推进、主体连续性和分镜绑定的核心主体。",
      "弱功能角色、一次性场景、纯装饰物可以不提取；优先主角、核心对手、关键场景和触发道具。"
    ].join("\n")
  },
  full: {
    id: "full",
    label: "全量主体",
    description: "尽量提齐可复用主体",
    instruction: [
      "尽量提取本章所有可复用的主要角色、重要场景和关键道具。",
      "全量模式要特别覆盖所有可复用视觉锚点、群像主体、不可见势力群像、天象异象、法则印记和关键空间状态。",
      "全量不等于重复拆分；同一物理空间必须先做层级判断，再决定合并或拆分。",
      "仍要遵守去重、源文安全和主体筛选规则；不要把纯背景装饰或一次性动作拆成主体。"
    ].join("\n")
  }
};
const subjectRerunModeProfiles = {
  fill_missing: {
    id: "fill_missing",
    label: "补齐缺失",
    description: "沿用项目正典，只补新主体",
    instruction: [
      "本次按补齐模式执行：项目已有主体用于去重，已存在的主体不要重复输出。",
      "只输出本章新出现、三提需要反复绑定且项目正典里尚不存在的角色、场景、道具。",
      "如果确认稿出现已有主体的新情绪状态、渡劫状态、损毁状态或风格差异，不另起同名卡；在生成说明中写清应补充到哪张已有正典卡。",
      "如果判断没有可补齐的新主体，也必须输出完整 Markdown 结构：生成说明、主体关系线索、主体卡三段都要保留；在主体卡区块写“无新增主体：项目正典已覆盖本章需要绑定的主体”，不要输出空文档。",
      "适合只想补漏、继续连载、保留已编辑/冻结主体正典的情况。"
    ].join("\n")
  },
  full_regenerate: {
    id: "full_regenerate",
    label: "全部重提",
    description: "重新产出完整二提主体卡",
    instruction: [
      "本次按全部重提模式执行：基于一提确认稿重新输出完整主体卡，不因为项目已有同名主体而跳过。",
      "项目已有主体只作为冲突感知和命名参考，不作为跳过清单；仍要保持同一主体稳定命名，不制造别名。",
      "完整重提仍必须遵守去重规则：同一空间、同一角色形态、同一道具不要重复拆卡，场景层级必须命名清楚。",
      "生成说明里必须写明这是完整重提，并提示并入项目正典时已有同名主体不会被静默覆盖，可能进入冲突确认。",
      "适合用户选错风格、模板或主体数量后，需要拿到一整套新版主体卡的情况。"
    ].join("\n")
  }
};
function includesValue(values, value) {
  return typeof value === "string" && values.includes(value);
}
const legacySubjectStyleAliases = {
  live_action: "live_action_pro",
  comic: "guofeng_2d_anime",
  ink: "guofeng_2d_anime"
};
function coerceSubjectTemplateId(value) {
  return includesValue(subjectTemplateValues, value) ? value : "balanced_canon";
}
function coerceSubjectStylePreset(value) {
  if (includesValue(subjectStylePresetValues, value)) return value;
  if (typeof value === "string" && legacySubjectStyleAliases[value]) return legacySubjectStyleAliases[value];
  return "custom";
}
function coerceSubjectDensity(value) {
  return includesValue(subjectDensityValues, value) ? value : "auto";
}
function coerceSubjectRerunMode(value) {
  return includesValue(subjectRerunModeValues, value) ? value : "fill_missing";
}
function getSubjectTemplateProfile(value) {
  return subjectTemplateProfiles[coerceSubjectTemplateId(value)];
}
function listSubjectTemplateProfiles() {
  return subjectTemplateValues.map((id) => subjectTemplateProfiles[id]);
}
function getSubjectStyleProfile(value) {
  return subjectStyleProfiles[coerceSubjectStylePreset(value)];
}
function listSubjectStyleProfiles() {
  return subjectStylePresetValues.map((id) => subjectStyleProfiles[id]);
}
function getSubjectDensityProfile(value) {
  return subjectDensityProfiles[coerceSubjectDensity(value)];
}
function listSubjectDensityProfiles() {
  return subjectDensityValues.map((id) => subjectDensityProfiles[id]);
}
function getSubjectRerunModeProfile(value) {
  return subjectRerunModeProfiles[coerceSubjectRerunMode(value)];
}
function listSubjectRerunModeProfiles() {
  return subjectRerunModeValues.map((id) => subjectRerunModeProfiles[id]);
}
export {
  coerceSubjectDensity,
  coerceSubjectRerunMode,
  coerceSubjectStylePreset,
  coerceSubjectTemplateId,
  getSubjectDensityProfile,
  getSubjectRerunModeProfile,
  getSubjectStyleProfile,
  getSubjectTemplateProfile,
  listSubjectDensityProfiles,
  listSubjectRerunModeProfiles,
  listSubjectStyleProfiles,
  listSubjectTemplateProfiles,
  subjectDensityValues,
  subjectRerunModeValues,
  subjectStylePresetValues,
  subjectTemplateValues
};
