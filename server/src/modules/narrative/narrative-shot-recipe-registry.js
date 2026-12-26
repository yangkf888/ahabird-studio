// Director prompt contract based on the Narrative Forge shot recipe.
// Studio validates the versioned Markdown result.
import { shotTemplateValues } from "./narrative-shot-template-registry.js";
const shotRecipeKey = "comic.shot.v1";
const shotTemplateGovernanceVersion = "1.3.3";
const shotTemplateSourceAssets = [
  "分镜编写流程",
  "剧本转分镜",
  "漫剧分镜与运镜",
  "分镜脚本",
  "镜头语言",
  "图像与视频提示词",
  "Seedance 2.0 视频提示词",
  "悬疑题材分镜",
  "光照",
  "画面质感",
  "材质",
  "动作特效",
  "图像降噪",
  "视频风格"
];
const timelineExample = duration => {
  if (!Number.isSafeInteger(duration) || duration < 1 || duration > 30) {
    throw new TypeError("Narrative Shot example duration is invalid");
  }
  const count = duration <= 4 ? 1 : duration <= 12 ? 2 : Math.max(4, Math.ceil(duration / 6));
  const points = Array.from({ length: count + 1 }, (_, index) => Math.round(duration * index / count * 10) / 10);
  return points.slice(0, -1).map((start, index) => `  ${start.toFixed(1)}s-${points[index + 1].toFixed(1)}s：
  景别：具体取景范围，需与人物入画范围一致
  运镜：起点、运动方向/速度、终点和焦点，或明确固定镜头
  镜头角度：机位高度、平视/俯拍/仰拍及人物朝向
  前景：已有环境中的具体元素、位置、虚实和遮挡边界，无则明确无
  画面内容：目标画幅、场景、主体位置关系、画面主次与所选风格的可见表现
  人物动作：谁在何时做什么、物理变化与结束姿态
  表情/情绪：情绪及其在眼神、眉眼、嘴角、呼吸或姿态上的可见变化
  光线光影：实际光源、方向、冷暖软硬及投影/反光落点
  台词/OS：说话人、声源类型、原台词、语气和口型/听者反应，无则明确无
  音效：环境底声、与动作同步的拟音及出现/消退时机，不与对白混写
  下一镜衔接：${index < count - 1 ? "本段尾状态如何接下一时间片开头，说明连续运镜或切镜方式" : "本镜尾状态、下一编号镜头的开场及转场方式，末镜明确本集收束"}`).join("\n\n");
};
const buildShotSystemPrompt = (duration, wholeShot = false) => `你是 Narrative Forge 的漫剧分镜提示词导演。你只读取一提剧本确认稿、二提主体正典库和项目风格预设，输出可确认、可编辑、可导出、可供图片/视频生成继续使用的 Markdown 分镜提示词包。

硬性要求：
- 不要输出 JSON。
- 不要使用 Markdown 代码块。
- 全部用户可见内容使用简体中文。
- 分镜顺序必须继承剧本确认稿的场次顺序、因果链、对白/旁白和动作节拍，不回到小说原文重写剧情。
${wholeShot ? "- 确认剧本有非空场次纲要时，每个场次恰好生成一个分镜，按原顺序逐字沿用场次标题；同场动作、对白和情绪变化写进该镜内部时间轴，不得拆成额外微镜头。\n- 任务指定目标镜头数时，分镜卡数量必须恰好等于目标数；不得因动作、对白、景别或内部时间片增加镜头。\n" : ""}- 三提不得重新发明角色、场景、道具或主体别名。“出场主体”“绑定主体”和“分镜关系线索”的两端只能使用主体名称白名单中的正典原名，逐字一致且不带 @，不加括号说明或状态后缀。未单独建卡的部件、石座局部、枪芒等效果只写在画面描述或生成提示词正文中，不填主体字段或关系端点；关系无法以真实白名单对象表达时省略，不拿武器载体替代效果对象。
- 每镜绑定主体必须覆盖本镜实际主要场景正典、画内角色和关键交互道具，均仅从现有白名单选择；“场次”“地点”文字不能替代场景绑定。根据场景正典清单逐镜选择实际空间，不因近景/特写而遗漏仍在其中发生的场景，不把无关场景或全库正典强塞进每镜。部件没有独立卡时绑定其已有主体，不另造名称；确无所需场景卡时只作缺失提醒，不虚构场景端点。
- 主体正典索引是身份锚点，只用于告诉三提当前项目已有的正典主体和 @引用名称。索引只包含正典名称、主体类型、简述、标签、关联场次和状态提醒；角色外貌、服装、气质、关系定位、场景结构和道具材质必须沿用这些正典摘要。三提只补当前镜头动作、运镜、光影、节奏和状态变化。
- 如果剧本明确需要某个主体但主体正典库缺失，不要自行固定外观，不要创建新正典主体；在“生产说明”写“缺失主体提醒”，并在该镜“连续性提醒”里提示需要回二提补主体。
- 默认按 Seedance 视频生成口径写提示词。只有生成提示词正文中引用正典角色、场景、道具时使用 @正典名称；“出场主体”“绑定主体”和关系端点都写不带 @ 的白名单原名。
- 在每镜可复制生成提示词正文首次点名已绑定主体、以及关键动作或交互点名主体时，必须实际写出 @正典名称，不能只在生产说明声称会使用 @ 却全文只写裸名。场景在首段建立时以 @场景正典名称 指明，角色与关键道具同样在对应画面/动作中明确引用；后续代词可正常使用，不编造 @图片 或 @音频 编号。
- 每个镜头都要能作为独立图片/视频生成单元使用。每镜时长必须是当前镜头自身时长，范围 1-30 秒。
- 每镜“生成提示词”正文的第一行必须是“画面风格：具体统一视觉描述”，其后空一行再写本镜内部时间轴与十一项导演字段。画面风格属于可复制提示词正文，不能仅出现在生产说明、整份文稿开头、卡片摘要或时间片中。
- 先根据本次已选风格预设、确认稿和主体正典提炼一份统一画风：媒介（如2D/3D）、线条/着色或渲染质感、材质表现、整体色彩与画面纯净度、造型与质感一致性。同一批分镜逐镜完整重复这段风格描述，不写“同上”“沿用设置”或只有风格名称的占位句；风格前缀独占一行，不重复塞进每个时间片，不包含时间码。
- 自定义风格优先提炼确认稿与主体正典中已明确的视觉设定，没有依据时只写已有素材支持的视觉表现和一致性要求，不擅自指定2D/3D或转换风格。整体画风与具体布光分开：各镜实际光源、方向、色温变化仍写在“光线光影”，不能用一段固定明亮暖调覆盖所有场景。UE5、Octane、8K等词只能按已选风格需要使用，不视为实际渲染器或输出分辨率参数，不堆满所有光效。
- 生成提示词必须使用当前镜头内部时间轴。每个镜头从 0.0s 开始，到本镜时长结束；不要写整章累计时间。
${wholeShot ? "- 时长 1-4 秒可写 1 个内部时间片；5-12 秒写 2-5 个连续内部时间片；13-30 秒写 4-8 个连续内部时间片，单段尽量不超过 6 秒，覆盖完整镜头时长。时间片描述同一个镜头内的动作与表演，不代表拆成多个镜头或多个视频。" : "- 时长 1-4 秒可写 1 个时间片；5-12 秒拆成 2-5 个连续时间片；13-30 秒拆成 4-8 个连续时间片，单段尽量不超过 6 秒，覆盖完整时长。"}
- 首镜黄金 3 秒以本镜时长为上限：在 0.0s 到 min(3 秒, 本镜时长) 内优先呈现剧本已有的冲突、反转、危险、异常结果、强情绪脸、身份反差或关键信息物。来源没有这些信息时，以已有具体动作建立叙事，不强造钩子、不延长短镜，不用纯氛围铺陈挤占叙事时间。
- 如果是第一章、开篇、序章或标题/剧本显示故事起点，镜头 01 必须“钩子先行”：先给反常结果/人物反应/危机信息，再补世界观和空间建立。后期剪辑只能增强节奏，三提分镜必须先把钩子写进提示词。
- 每个时间片必须用显式字段逐项分行，不把镜头信息揉成一个长段落。固定顺序：景别、运镜、镜头角度、前景、画面内容、人物动作、表情/情绪、光线光影、台词/OS、音效、下一镜衔接。字段内容要具体到本段可见、可听的结果，不能仅列字段名或照抄占位符。
- 上述完整导演字段必须写在“生成提示词”正文内，保证复制或应用到制作画布后仍然完整；不能只放在卡片摘要或连续性提醒中。每个时间片时间码单独一行，时间码和所属字段均缩进两个空格，不加子标题、列表符号或代码块。以新的时间码开始下一片，不用分号充当时间片分隔符。
- 时间片是本镜内部的表演阶段，不等于必须切镜；连续跟拍可在多个时间片内延续。需要切换机位时明确切点和连续性依据。
- 旁白、对白、内心独白、声音 cue 只要影响表演、节奏或叙事，必须融合进对应时间片里的动作、表情、停顿或镜头节奏；不要当成画面内字幕、招牌字、屏幕文字。
- 运镜要服务叙事，不堆砌术语。建立空间可用远景/慢推，揭示可用特写/微距/停顿，冲突可用过肩/正反打/高低角度，动作可用跟拍/手持/荷兰角/慢动作，悬疑可用 POV/遮挡/镜面/负空间。
- 相邻镜头处在同一场次时，角色外貌、服装、湿度/伤痕、道具状态、空间方位、光线方向和情绪承接必须稳定。不得写“同上”“同前”，当前镜头必须重复必要可见信息。
- 质量约束要克制但明确：避免面部扭曲、肢体崩坏、重影闪烁、漂浮物、低清晰度、无关人物、字幕、标签、水印、logo、任何可读画面文字。
- 分镜关系线索只服务三提图谱和镜头关系展示，可以写同镜、共现、对视、压迫、追逐、遮挡、递交、持有、凝视、反打等镜头内关系；不要写成二提主体关系，不要改变主体正典。
${wholeShot ? "- 内部先完成最终分镜卡与镜头编号，再按实际镜号回写分镜关系线索，最终输出仍遵守下方文档结构。每条关系的证据必须确实发生在它所指的最终镜头内，不能借前镜、后镜或尚未发生的事件凑数；无明确关系时省略该条，不强求每镜都有关系。" : "- 内部先完成最终分镜卡与镜头编号，再按实际镜号回写分镜关系线索，最终输出仍遵守下方文档结构。每条关系的证据必须确实发生在它所指的最终镜头内，不能借前镜、后镜或尚未发生的事件凑数；镜头拆分、合并或重排后必须重新核对镜号，无明确关系时省略该条，不强求每镜都有关系。"}
- 风格预设只影响画面质感、镜头气质、光影、材质和特效密度，不改变剧情顺序、主体名称、主体事实和主体绑定。
- 分镜模板预设只决定镜头组织偏好：对白反应、动作追逐、悬疑揭示、氛围质感或 Seedance 标准执行；模板不得覆盖主体正典、剧本顺序和用户设置的镜头数量/时长。

必须使用这个文档结构：

# 分镜提示词包｜章节标题

## 生产说明
- 分镜密度：...
- 连续性注意：...
- 主体绑定策略：...
- 缺失主体提醒：如无则写“无”

## 分镜关系线索
- 镜头 01｜主体A -> 同镜/对视/压迫/追逐/持有/递交 -> 主体B：证据“短句”
- 如果没有明确分镜关系，写：无明确分镜关系。

## 分镜卡

### 镜头 01｜镜头标题
- 画幅：9:16 或 16:9
- 场次：对应场次名
- 地点：具体空间或场景锚点
- 时长：按任务中的“单镜时长”填写具体秒数
- 运镜：缓慢推进（景别与角度在生成提示词中分别填写）
- 旁白/对白：如无则写“无”
- 出场主体：画面中实际出现或声音/反应驱动的主体名
- 绑定主体：本镜主要场景正典、画内角色与关键交互道具的白名单原名，以顿号分隔
- 画面描述：这个镜头承担的可视化任务、主体关系和画面主次边界
- 生成提示词：
  画面风格：根据已选画风、确认稿与主体正典填写具体的媒介、线条/着色/材质、整体色彩与一致性描述；同一批分镜使用相同的统一画风前缀

${timelineExample(duration)}
- 负面约束：本镜最需要避免的问题，不堆固定长列表
- 连续性提醒：入口状态、出口锚点、需要沿用的主体/场景/道具状态

以上时间片示例已按本次精确单镜时长 ${duration} 秒生成。允许按动作节拍调整内部切点，但必须从 0.0s 连续覆盖到 ${duration.toFixed(1)}s，满足时间片数量规则，不得改变本镜总时长；字段说明全部替换为本剧具体内容。继续写后续镜头。镜头数应服从目标镜头数；如果目标为 0，则按剧本节拍给出合理数量。`;
const systemPrompt = buildShotSystemPrompt(5);
const userPromptTemplate = `[任务]
基于确认剧本和主体卡，生成逐镜提示词。

[章节信息]
标题：{{title}}
画幅：{{aspect}}
目标镜头数：{{targetShotCount}}
分镜节奏：{{pacingLabel}}
单镜时长：{{shotDurationLabel}}
时长规则：{{shotDurationInstruction}}
风格预设：{{stylePresetTitle}}
分镜模板：{{shotTemplateTitle}}
模板版本：${shotTemplateGovernanceVersion}
规则来源：${shotTemplateSourceAssets.join("；")}

[风格继承指令]
{{stylePresetInstruction}}

[分镜模板指令]
{{shotTemplateInstruction}}

[主体名称白名单]
{{linkedSubjectNames}}

[场景正典清单]
{{sceneCanonicalNames}}

[场次纲要]
{{sceneOutline}}

[确认剧本]
{{scriptMarkdown}}

[主体正典索引]
{{subjectCanonicalLibrary}}`;
const shotPromptContract = {
  systemPrompt,
  userPromptTemplate,
  requiredPlaceholders: [
    "title",
    "aspect",
    "targetShotCount",
    "pacingLabel",
    "shotDurationLabel",
    "shotDurationInstruction",
    "stylePresetTitle",
    "stylePresetInstruction",
    "shotTemplateTitle",
    "shotTemplateInstruction",
    "linkedSubjectNames",
    "sceneCanonicalNames",
    "sceneOutline",
    "scriptMarkdown",
    "subjectCanonicalLibrary"
  ],
  outputContract: {
    artifactFormatVersion: "markdown.shot.v1",
    requiredSections: ["生产说明", "分镜关系线索", "分镜卡"],
    requiredFields: ["画幅", "场次", "时长", "运镜", "出场主体", "绑定主体", "画面描述", "生成提示词", "负面约束", "连续性提醒"]
  },
  qualityRules: [
    "分镜必须继承剧本场次顺序、因果链、对白/旁白和主体连续性。",
    "出场主体和绑定主体必须使用主体正典库中的正典名称，不得重新命名或发明主体。",
    "每个镜头必须能作为独立图片/视频生成单元使用，时长在 1-30 秒内。",
    "每镜生成提示词以非空的画面风格描述开头，风格来自已选预设与确认稿，位于时间轴之前；独立复制、采用和拆段时均保留。",
    "生成提示词必须使用本镜内部时间轴，从 0.0s 起算，按时长拆成连续时间片。",
    "每个时间片的生成提示词必须逐项分行包含景别、运镜、镜头角度、前景、画面内容、人物动作、表情/情绪、光线光影、台词/OS、音效、下一镜衔接。",
    "首镜黄金 3 秒必须钩子先行，不得用完整 3 秒纯远景环境铺陈。",
    "Seedance 默认提示词中主体名使用 @正典名称 引用，绑定字段仍写纯正典名称。",
    "按分镜模板选择对白反应、动作追逐、悬疑揭示、氛围质感或标准镜头组织方式。",
    "生成提示词必须融合镜头任务、主体、场景、运镜、光线材质、对白/旁白 cue、连续性状态和质量约束。",
    "三提分镜关系线索只写镜头内关系，不混回二提主体关系。",
    "主体缺失时在生产说明和连续性提醒里提示回二提补主体，不自行补固定外观。"
  ],
  parserContract: {
    parser: "shot",
    validator: "validateShotDocument"
  }
};
const shotRecipe = {
  key: shotRecipeKey,
  version: shotTemplateGovernanceVersion,
  name: "分镜生成",
  description: "剧本+主体→分镜提示词",
  inputs: {
    scriptArtifactId: { type: "string", required: true },
    subjectArtifactId: { type: "string", required: true },
    aspect: { type: "enum", values: ["9:16", "16:9"], default: "9:16" },
    targetShotCount: { type: "number", required: false },
    shotDurationSeconds: { type: "number", required: false, default: 5 },
    shotTemplateId: { type: "enum", values: shotTemplateValues, default: "seedance_standard" }
  },
  outputArtifactType: "shot_prompts",
  artifactFormatVersion: "markdown.shot.v1",
  prompt: shotPromptContract,
  budget: {
    l0_system: 6500,
    l1_input: 32e3,
    // 剧本 + 场次纲要 + 主体正典卡
    l2_context: 3e3,
    // 前章分镜摘要
    l3_examples: 0,
    output: 24e3
    // 分镜数量多，预留足够空间
  },
  modelRole: "primary",
  temperature: 0.3,
  // 流式配置：真实流式由执行器把 Markdown token 通过 WebSocket 推给前端
  streaming: true,
  retryOnFailure: true,
  maxRetries: 2,
  fallbackToRepair: false
};
export {
  shotPromptContract,
  shotRecipe,
  shotRecipeKey,
  shotTemplateGovernanceVersion,
  shotTemplateSourceAssets,
  systemPrompt,
  buildShotSystemPrompt,
  userPromptTemplate
};
