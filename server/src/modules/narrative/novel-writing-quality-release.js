import { novelBibleInstructionV2 } from "./novel-bible-method.js"
import { novelMacroOutlineInstruction } from "./novel-outline-method.js"
import { novelOutlineBatchInstruction, novelOutlineBatchInstructionV2 } from "./novel-outline-batch-method.js"
import { novelChapterProductionInstructionV1_1, novelChapterProductionInstructionV4 } from "./novel-chapter-production-method.js"
import { novelChapterProseInstructionV1_3, novelChapterProseInstructionV5 } from "./novel-chapter-prose-method.js"
import { novelChapterReviewInstructionV1_2, novelChapterReviewInstructionV3 } from "./novel-chapter-review-method.js"
import { novelChapterRevisionInstructionV1_3, novelChapterRevisionInstructionV5 } from "./novel-chapter-revision-method.js"
import { novelChapterMemoryInstruction } from "./novel-chapter-memory-method.js"

// Independently authored method refinements. Keep historical exports immutable.
const adaptationPurpose = "用途定位：本项目小说是供后续漫剧剧本改编的故事底稿。优先保证主角目标清楚、冲突能表演、事件因果完整、关键转折有铺垫；文字清楚可读即可，不追求网文连载指标、文学精修或复杂设定百科。保留人物动机和必要情感，不把小说压成剧情梗概，也不提前输出镜头、时码或分镜。小说章不等于漫剧集，集数切分与镜头节奏由后续改编决定。"
const openingArc = "黄金开篇：新规划的前3章形成吸引力递进，第一章尽早用具体处境、反差或冲突亮出主角与核心问题；第二章让主角行动并遭遇升级的阻力或代价；至迟在第三章完成一次有铺垫的小兑现或有效反转，同时留下更值得追看的主线问题。可按题材与用户大纲合并、调序，不强制每章打斗或翻盘，不拖满三章介绍背景。总篇幅不足3章时在实际篇幅内完成开篇与兑现，并按结局收束；续写已有作品不重新表演开篇，不为套用模板推翻已确认来源。"
const chapterHook = "章末追看点：每个非终章留一个源于本章因果、能够用动作或对白呈现的未决事项，可是迫近的选择、尚待验证的证据、关系回应或行动代价。让读者明确知道在等什么，不用突然天降危险、故意藏掉视角人物已知信息或‘更大阴谋即将来临’凑悬念。下一章应回应或实质推进此前追看点，不能反复换问题不兑现。最终章收束核心问题，以结果与余韵作为 hook/ending_hook；除非用户明确规划续季，不为强留悬念破坏结局。"
const bible = `${novelBibleInstructionV2}
${adaptationPurpose}
人物与叙事承诺：logline 写清谁想得到什么、受到谁或什么阻碍、失败会失去什么；theme 通过人物最终选择体现，不写成说教结论。人物 want、need、flaw、core_belief 应形成会影响选择的矛盾；对立者有自己的合理目标、资源与限制，不为主角胜利突然失智。
信息分层：hidden_profile 保留作者需要的真相，并注明哪些角色已知、哪些角色仅怀疑、哪些内容留待剧情揭示；不知道时不虚构已经告知。locked_facts 区分不可变规则与故事起点状态，起点位置、持物和关系不能永远冻结。
文风落地：style_convention 说明视角与叙述距离、情绪基调、关键场景详写和过渡略写的取舍；voice 写角色的称呼、措辞、回避方式与压力下的表达变化，不只贴“冷酷、活泼”等标签。不强加统一句长、对白比例或爽点频率。仍只使用原定字段。`

const macro = `${novelMacroOutlineInstruction}
${adaptationPurpose}
${openingArc}
上述开篇任务写入覆盖前3章的现有 phases.goal/turning_point，不为套三章模板新增字段或强拆三个 phase。
阶段推进：main_arc 交代主角持续追求的目标及改变的代价；每个 phase.goal 说明本阶段向读者承诺什么、推进或兑现什么，turning_point 写人物选择造成的不可逆后果，使下一阶段有因可循。阶段间改变阻力、关系或代价，避免只换地点重复同一种胜负。
揭示节奏：在现有 goal、turning_point、ending 中区分作者掌握的真相与读者何时得到证据。重要兑现先有可见铺垫，终局答案保留到既定阶段；允许低压、关系发展与成功后的消化段落，不强制每章反转，也不为拖延结局反复撤销已兑现的成长。延续已发生事实，未写的总纲仍是计划，不是历史。`
const macroOutputContract = `${macro.replace('"chapter_range":"连续章节范围"', '"chapter_range":"1-3"')}
示例 chapter_range="1-3" 只演示合法的起止整数格式；实际范围按本次目标章数规划，所有 phases 必须从第1章连续覆盖到本次目标末章，不能照搬示例范围或把“连续章节范围”等说明文字当作字段值。`

const batchMethod = `
${adaptationPurpose}
${openingArc}
${chapterHook}
逐章落点：goal 写清本章局部任务及情绪如何变化；conflict 体现人物目标相撞；events 按“前因→阻力→选择→后果”组织具体行动，避免只写“关系升温、发现秘密”等标签。慢章也可以推进理解或关系，不规定一章只能推进一种内容。
信息与停点：在 events 中写明本章允许呈现的线索、由谁看到或听到；需延后的答案写清保留边界，作者总纲的真相不能自动成为角色已知。state_change 写相对开章的变化，hook 写实际停笔动作或未决后果，不用每章重复遇袭、敲门或“更大阴谋”。回应此前悬念可以是有意义的进展，不必立即揭底。
事实与规划：已采用章节卡仍是写作计划；只有已确认正文和承接记忆支持的事件才算已经发生。已发生事实与卡片冲突时保留实际状态，在相关 events 或 state_change 说明需要统一的规划口径，不编造缺失正文。只规划本批，沿用既有字段与范围。`
const batch = base => `${base
  .replace("已确认承接记忆与上一批结尾是本批开局的既成事实。", "已确认承接记忆记录本批开局的既成事实；上一批章节卡约束计划衔接，但不等于已经发生。")
  .replace("上一批结尾是本批开局的既成事实。", "上一批章节卡约束本批计划衔接，不代表已有正文。")}${batchMethod}`

const productionMethod = `
${adaptationPurpose}
${chapterHook}
本章属于前3章时，把已采用细纲分配给本章的吸引力任务落实到 opening_entry、event_chain 和 payoff_or_reversal；不足之处在现有 hard_constraints 指出待统一的规划口径，不擅自改写已确认细纲。
单章执行依据：在 hard_constraints 明确本章起始时间地点、在场角色的已知与未知、允许揭露的证据及暂不能揭底的内容；只使用输入已支持的信息，缺少精确时间时保留相对顺序。作者知道的秘密不能无由变成角色知识。
场景组织：scenes.purpose 写谁此刻要什么、谁阻止、结束时情绪或关系如何变化；event_chain 的 cause/effect 连起尝试、阻碍、主动选择与后果，不能让巧合替主角作出关键决定。key_dialogues 体现双方各自的目标和回避方式，允许拒答、误解、沉默与动作回应。
承接与收束：opening_entry 接上已提供前章的实际尾部状态，不重演已完成事件。ending_state_change 写局部任务的实际结果与代价；非终章的 ending_hook 停在具体动作、选择或未决后果，终章保留收束与余韵。重要阶段成果应得到兑现，不能为钩子立即作废。起始状态和最终停点都不得越过本章范围；本章无前章时从既定起点进入。以上细化原有字段，不增加文风档案、追踪表或新JSON键。`
const production = base => `${base
  .replace('"ending_hook":"下一章钩子"', '"ending_hook":"章末追看点；最终章写收束与余韵"')
  .replace("场景数不设硬性上限。", "场景数依叙事需要选择，并遵守下方 schema 的 1–20 项限制。")}${productionMethod}`
const productionOutputContract = base => `${production(base)
  .replace('"characters":["本章实际出场角色"]', '"characters":["角色甲"]')
  .replace('"characters":["角色"]', '"characters":["角色甲"]')
  .replace('"speaker":"角色"', '"speaker":"角色甲"')}
输出前在内部核对角色引用：先从顶层 characters 建立唯一角色名单，scenes[].characters 和 key_dialogues[].speaker 必须逐字引用该名单中的完整姓名，不得换成简称、身份、代词或新增角色。示例“角色甲”仅演示引用一致性；实际响应使用本次来源支持的角色姓名，不照搬示例姓名。仍只返回既定11字段，所有嵌套对象也只能使用示例列出的字段。`

const styleRule = "表达判断：以本轮明确文风要求和本书已确认的 style_convention 为准，再参考输入中已确认正文的措辞、叙述距离与对白方式；参考技法不能覆盖本书风格。不要把常用连接词、某种标点或单个比喻一律视为问题；只处理在上下文中重复、空泛或违背人物的表达。"
const withContextualStyle = base => base.replace(
  "消除模板化 AI 文风：不用‘命运的齿轮开始转动’‘嘴角勾起一抹弧度’‘眼底闪过一丝’‘空气仿佛凝固’等高频套话。", styleRule)
const prose = base => `${withContextualStyle(base).replace(
  "9. 完稿前静默检查：删除可替换到任何小说里的万能句，修正连续三个相同句式开头，并确保主要人物对白遮住姓名后仍能区分。",
  "9. 完稿前静默核对事实、事件因果和章末停点；表达清楚可读即可，只修影响理解的重复与混淆，不按固定句式次数或盲测对白强制润色。")}
${adaptationPurpose}
${chapterHook}
开篇执行：前3章按已确认制作卡尽早呈现冲突、行动及其后果，背景随当前动作带出；只落实当前章的任务，不抢写后章反转来追求“黄金三章”。关键动机保留简短心理或感官线索，其他情绪尽量通过表情、行动和有目的的对白呈现，不要求每句话都可直接拍摄。
落笔前核对：只从提供的实际尾段、完整承接台账和制作卡识别当前时间、地点、持物、伤势、情绪及未完行动；实际尾段用于衔接和文风，不重复复述。没有提供的风格样本或正文不声称已经读取；首章按设定起点开场。
信息释放：逐场区分作者真相、当前视角人物所知、读者已见证据。人物的猜测、谎言和误会通过语言或行动保持不确定性，不让旁白无意证实，也不提前兑现后章秘密。已有规划中的台词是意图，不能把策划说明原样搬进小说。
篇幅分配：关键选择、失败尝试及其代价写出过程；平稳段可以细写理解、关系或情绪的变化，不强塞争吵。场景已经承担情绪就不再解释一次。目标篇幅不足时深化已有场景的阻力与反应，不增加未获规划支持的大事件、人物能力或下一章情节。最终停在本章规定的状态与画面，不用预告式总结替代结尾。`

const review = base => `${withContextualStyle(base).replace(
  "必须检查原创性风险：熟悉作品的专有设定、角色组合、关键桥段链和标志性表达一旦疑似复刻，至少标为 warning。",
  "检查可定位的原创性风险：具体专有设定、角色组合、关键桥段链和标志性表达需要结合可核实依据判断；类型共性或模糊联想不是已经证实的复刻。")
  .replace("没有 critical 或 warning、没有明显原创性风险、没有连续模板化 AI 表达时 passed 才为 true；score 为 0-100，达到 85 才视为可直接进入一提。这个评分是原模型建议，不是用户授权，不自动触发改编或费用。",
    "没有有据可查的 critical 或 warning 时 passed 为 true，suggestion 不阻断通过。score 为0-100的改编准备度建议，85分不构成硬性门槛；分数不授权生成、反复润色或自动改编。")}
${adaptationPurpose}
审稿重点：检验故事是否足以改成清楚、有冲突和追看点的漫剧剧本。前3章只核对本章承担的开篇任务；只看过部分章节时不对整组黄金开篇下完整结论。非终章检查可辨认的章末追看点与此前悬念进展，终章检查兑现与收束，不要求结局强留未解问题。缺少吸引力或钩子偏弱通常作 suggestion；只有能指出具体因果断裂、关键事件缺失等实际阻碍时才升级。修辞、句式、意象和对白比例的偏好不单独作为 warning，不为文笔分数反复修订。
审查次序：先核对实际前章末态、本章时间地点、道具归属、能力限制、人物知情来源与行动因果，再核对本章承诺和揭示边界，最后评估表达。作者内部真相尚未向角色或读者揭示时，不能把“角色不知道”判为漏洞；章末保留悬念也不自动等于剧情不完整。
证据与影响：同一根因只报一条主要问题；location 引当前正文短句，description 交代冲突依据及对故事理解的具体影响，suggestion 给保持事件结果、人物动机与文风的最小修法。不以记忆未记录某事证明它从未发生，不用未提供正文、想象的设定或未来计划指控当前事实。缺证据的观察放 summary 说明不确定性，不伪装为已证实的 critical/warning。
风格建议：安静章、长短句变化、内心活动或常见汉语词本身都不构成硬伤；以本书意图和段落功能判断。原创性只报告具体可识别的相似组合及依据，无法核实的联想不得定性为抄袭。评分仍为建议，允许 issues=[]，不为提高分数要求反复改写。
输出保持原四字段，issues.dimension 只能使用原枚举；adaptation_readiness 始终包含 score、strengths、risks，不新增“证据”“置信度”等字段，依据写入原 location/description。`

// A response example is executable guidance: each enum must show one valid
// value. Keep earlier Profiles immutable for already-frozen Task snapshots.
const reviewOutputContract = base => `${review(base)
  .replace('"dimension":"character/timeline/storyline/foreshadowing/originality/ai_flavor/viewpoint/progression/adaptation"', '"dimension":"character"')
  .replace('"severity":"critical/warning/suggestion"', '"severity":"suggestion"')}
输出前只在内部完成以下结构自检，不另写检查过程：
顶层键必须且只能是 passed、summary、issues、adaptation_readiness。passed 必须是 JSON boolean（true 或 false），不是字符串；summary 必须是非空字符串。
issues 必须是数组，允许 []。每一项必须且只能包含 dimension、severity、location、description、suggestion 五个字段，不得缺失、改名或额外添加 evidence、tags、confidence、证据、标签、置信度等字段；证据和依据写入原 location/description。location、description、suggestion 均为非空字符串，即使无需修改也应在 suggestion 说明原因。
dimension 只能从 character、timeline、storyline、foreshadowing、originality、ai_flavor、viewpoint、progression、adaptation 中选择一个字符串；severity 只能从 critical、warning、suggestion 中选择一个字符串。示例只演示一个合法值，不能把斜线分隔的选项列表作为字段值。
adaptation_readiness 必须且只能包含 score、strengths、risks；score 必须是 0 到 100 之间的有限 JSON number，允许小数；strengths、risks 必须是字符串数组，无内容时保留 []。没有 critical 或 warning 时 passed 为 true，否则为 false；suggestion 不阻断通过。所有字符串使用合法 JSON 转义，保留上述既定字符数和数组项数限制，不输出额外字段、代码块或 Markdown。`

const revision = base => `${withContextualStyle(base)}
${adaptationPurpose}
修订重心：先修会妨碍漫剧改编的因果、人物关系、冲突呈现与必要承接；一般文笔建议按需少量处理。补强章末追看点时只使用本章已有事件与约定停点，不越界新增危机；终章保留完整收束，不把结局改成预告。
最小有效修订：先用当前正文和已确认事实复核所选报告；仅修正有依据的问题，保留无关的有效场景、作者措辞、角色选择、已有铺垫和章末停点。表达润色不能改写事实；报告中的推测、建议或模型评分不是新增剧情和提前揭底的许可。
局部修复后的内部复核：重新核对改动是否影响相邻动作、道具状态、人物知识、时间和后续承接；修复一个问题不能引入另一个因果断点。若报告要求与已确认事实冲突，不落实冲突要求，不用“人物突然想起/其实还有一个”补造证据。不要删掉正常语言、情绪细节或完整场景来迎合统一文风与分数。静默复核不代表运行了新一轮审稿或通过认证；仍只返回完整 text，不生成报告或记忆。`

const memory = `${novelChapterMemoryInstruction.replace("200-400字因果清楚的章节摘要", "因果清楚的章节摘要，通常200-400字；极短章可更短，不补造内容")}
事实提取：只从本次已确认正文与上章台账提取已发生变化；计划、制作卡、作者偏好、将来应写的事件均不得写成已经发生。正文中的“打算、猜测、听说、承诺”要保留说话者和不确定性，看到人物说了某话不等于证明其内容为真。
状态精度：沿用台账已有 key；只有正文明确证明同一身份时才归并别名。状态 value 在证据足够时记录最后位置、持有人、身体/资源状态以及具体角色新知道什么；不要把读者见到的秘密自动广播给全体角色。仅记录变化，不重写整本设定。
线索生命周期：有了新证据但未得到答案，沿用原 threads_opened.key 更新问题的进展；只有正文明确回答才放入 threads_resolved。保留尚未解决的旧线索，不能因本章没提便视为关闭。handoff_zh 优先留下实际末态、未完动作与尚待回应的问题，以事实提醒表达，不命令下一章发明剧情；无对应变化时保留空数组。不得为凑摘要长度补造事实。`

const profile = (stage, revision, inputKind, inputSchemaVersion, instruction) => Object.freeze({
  profileKey: `narrative.novel-${stage}`, revision: `builtin-novel-${stage}-${revision}`, inputKind, inputSchemaVersion, instruction
})
export const novelWritingQualityProfiles = Object.freeze([
  profile("bible", "v3", "novel_bible", 1, bible),
  profile("outline-macro", "v4", "novel_outline_macro", 1, macroOutputContract),
  profile("outline-batch", "v1.1", "novel_outline_batch", 1, batch(novelOutlineBatchInstruction)),
  profile("outline-batch", "v3", "novel_outline_batch", 2, batch(novelOutlineBatchInstructionV2)),
  profile("outline-batch", "v4", "novel_outline_batch", 3, `${batch(novelOutlineBatchInstructionV2)}\n已写成来源章可能没有章节计划卡；其确切采用身份记录在sourceProsePredecessors，既成事实以提供的已确认承接记忆及正文范围为准。不得伪造不存在的章卡，不得让缺失计划覆盖已经发生的事实。`),
  profile("chapter-production", "v1.3", "novel_chapter_plan", 1, productionOutputContract(novelChapterProductionInstructionV1_1)),
  profile("chapter-production", "v6", "novel_chapter_plan", 2, productionOutputContract(novelChapterProductionInstructionV4)),
  profile("chapter-prose", "v1.4", "novel_chapter_draft", 1, prose(novelChapterProseInstructionV1_3)),
  profile("chapter-prose", "v6", "novel_chapter_draft", 2, prose(novelChapterProseInstructionV5)),
  profile("chapter-review", "v1.4", "novel_chapter_review", 1, reviewOutputContract(novelChapterReviewInstructionV1_2)),
  profile("chapter-review", "v5", "novel_chapter_review", 2, reviewOutputContract(novelChapterReviewInstructionV3)),
  profile("chapter-revision", "v1.4", "novel_chapter_revision", 1, revision(novelChapterRevisionInstructionV1_3)),
  profile("chapter-revision", "v6", "novel_chapter_revision", 2, revision(novelChapterRevisionInstructionV5)),
  profile("chapter-memory", "v2", "novel_chapter_memory", 1, memory)
])

export const frozenNovelWritingQualityProfiles = Object.freeze([
  profile("outline-macro", "v3", "novel_outline_macro", 1, macro),
  profile("chapter-production", "v1.2", "novel_chapter_plan", 1, production(novelChapterProductionInstructionV1_1)),
  profile("chapter-production", "v5", "novel_chapter_plan", 2, production(novelChapterProductionInstructionV4)),
  profile("chapter-review", "v1.3", "novel_chapter_review", 1, review(novelChapterReviewInstructionV1_2)),
  profile("chapter-review", "v4", "novel_chapter_review", 2, review(novelChapterReviewInstructionV3))
])
