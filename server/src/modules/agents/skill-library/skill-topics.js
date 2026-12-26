import families from "./discovery-families.js"

// A topic is a way to find a method, never an executable ID. Keep existing
// multi-file families together unless the output belongs to another task.
const family = title => families.find(item => item.title === title).members
const topic = (title, description, sections) => ({ title, description,
  sections: Object.entries(sections).map(([name, members]) => ({ title: name, members })) })

export const skillTopics = [
  topic("漫剧创作", "从故事或现成剧本出发，按本集进度选择改编、角色、对白、分镜或连载检查。", {
    "综合编导": ["short_drama_full_pipeline", "script_to_film_pipeline"],
    "故事与剧本": [...family("剧本写作"), "drama_outline", ...family("短剧钩子与反转")],
    "小说改编": [...family("小说改编剧本"), "drama_novel_first_person_voiceover"],
    "角色与主体": ["drama_subject_reference_board", "drama_script_subject_extraction", "drama_character", "character_concept_design",
      "drama_character_form_variants", "drama_relationship_evidence", ...family("主体视觉正典卡"), "skill_544c1962d5b3"],
    "对白与表演": ["drama_dialogue", ...family("对白镜头与表演"), "drama_dialogue_localization"],
    "分镜与出图": ["drama_script_to_shot_prompts", "image_storyboard_comic", "drama_video_prompt_compiler",
      "drama_comic_panel_interpolation", "skill_cb0db5e2cfb0"],
    "打斗导演": family("打斗导演"),
    "题材与画风": [...family("漫剧题材画面导演"), "skill_450618387e7a", "skill_e2d8e7393a5b", "skill_7b5274379faa"],
    "连载与返修": [...family("跨集状态与交接"), ...family("冲突与连续性审阅"), "drama_cliffhanger_quality_gate"]
  }),
  topic("电商带货", "选择达人实拍、开箱、服装穿搭、剧情带货或产品演示，也可以单做选品和卖点。", {
    "UGC 与开箱": ["ads_ugc", "ads_unboxing", "fashion_tryon_video", "ads_creator", "ads_testimonial",
      "image_ugc_camera_reference", "image_storyboard_ugc", "skill_aff2fb68cdd2"],
    "剧情带货": ["short_drama_commerce", "alien_duo_director", ...family("喜剧带货广告")],
    "产品演示": family("产品演示与对比"),
    "策划与选品": ["creative_strategy", "commerce_selection", "commerce_audience"],
    "卖点与文案": ["commerce_benefits", "commerce_proof", "commerce_comparison", "commerce_detail_copy", "ads_localization"],
    "开场与镜头": [...family("商品广告开场"), "commerce_ad_shotlist"]
  }),
  topic("商品图与详情页", "制作商品主图、详情页、白底图和场景图，按品类选择布光与拍摄方式。", {
    "主图与详情": ["image_hero", "ecommerce_main_images", "ecommerce_detail_images", "image_white_grid", "image_lifestyle",
      ...family("商品信息排版图"), "skill_3a7e2f25b347", "skill_64a255f65b42"],
    "材质与结构": [...family("商品材质与灯光"), ...family("产品拆解与概念设计板")],
    "美食与饮品": [...family("美食与饮品摄影"), "skill_9ad76ff2b633", "skill_1427f1899744"],
    "服饰与美妆": [...family("服装模特商拍"), "image_lip_shade_matrix"],
    "珠宝与饰品": [...family("饰品与珠宝设计"), "skill_184aeb8598a2_image", "skill_d9e0bb614a04"],
    "创意陈列": ["skill_6113e332cedf", "skill_fb83cfb9e981", "skill_29da043e6234", "skill_46c89753a0ae"]
  }),
  topic("视频复刻", "根据参考片选择带货、广告、剧情或创意视频复刻，也可只拆解结构和运镜。", {
    "通用与拆解": ["skill_9a846e9ae725", ...family("参考片结构分析")],
    "带货与演示": ["viral_remake_ugc", "remake_product_prompt", "remake_ugc_pov_use", "remake_ugc_unboxing",
      "remake_ugc_spoken_review", "ugc_beat_sync_remake", "remake_product_demo_video", "remake_before_after_proof"],
    "广告与品牌": ["viral_remake_ad", "remake_ad_clean_plate_prompt", "remake_fashion_lookbook", "remake_product_orbit"],
    "漫剧与剧情": ["viral_remake_comic", "remake_dialogue_reaction", "remake_comedy_punchline", "remake_drama_mechanism_transfer",
      "remake_horror_escalation", "remake_identity_reveal"],
    "创意片型": ["remake_vlog_pov_video", "remake_street_interview", "remake_podcast_exchange", "remake_dance_performance_video",
      "remake_time_freeze_event"],
    "局部迁移": [...family("参考片表现迁移"), "skill_2143df692a9c"]
  }),
  topic("广告短片", "围绕品牌或产品拍广告，选择快剪、TVC、发布会、大屏或行业专用拍法。", {
    "品牌与宣传片": [...family("产品广告导演"), "ads_brand_story", "skill_40a2b8f2075c", "image_storyboard_ad"],
    "快剪与信息流": [...family("商品快剪广告"), "ads_native", "skill_978ef9e3a750", "skill_bc0250c4aaca"],
    "科技与发布会": [...family("大屏商品广告"), "skill_6911286928ce", "skill_f501999e9516", "skill_f3c13d2034cd", "skill_7a39de0957d4"],
    "美食与饮品": [...family("饮品微距广告"), "skill_dc42f823f748", "skill_1187384e2d74"],
    "时尚与香氛": ["creative_fashion_lookbook", "commerce_fragrance_mood", "skill_8cc46ca7a465", "skill_184aeb8598a2_video"]
  }),
  topic("口播与生活短片", "制作讲解、采访、播客、旅行记录、生活 Vlog 或宠物剧情。", {
    "口播与讲解": ["format_talking_head", "format_narration_led_demo", ...family("信息讲解文稿")],
    "采访与对谈": family("采访与对谈短片"),
    "旅行与日常": [...family("纪实生活短片"), "skill_faa8523d051f", "creative_food_asmr", "skill_b3d4da93ce9c", "skill_2d6e2436837c"],
    "宠物故事": [...family("宠物剧情短片"), "skill_b06d94c782ec"]
  }),
  topic("剧情与特效短片", "按片型安排叙事、动作、动画和特效，从预告片到奇幻大场面。", {
    "电影与叙事": ["movie_trailer_director", "creative_twist_comedy", "creative_horror_suspense", "skill_ac50b593b323",
      "skill_84a066069c48", "skill_dd0271d463d6", "skill_460539d7d857", "skill_59a32ceab7a0", "skill_f30219a80f7a", "skill_145097a26de2_video"],
    "动画与游戏": [...family("动画片画风"), "creative_gameplay_mission", "skill_f145fd70a0d5", "skill_3579b9d8cf62"],
    "追逐与动作": [...family("追逐与逃生短片"), "creative_extreme_sport", "skill_1bf998e5e864"],
    "奇幻与科幻": [...family("奇观场面导演"), "skill_fdfbe0112489", "skill_1b9306cb65f1", "skill_71a84731fc56"],
    "变装与创意玩法": [...family("人物变装与变身视频"), "skill_566bd24c78c2", "skill_15dd1f239b9f", "skill_0d70dbe008b6",
      "skill_be2ecafd262c", "skill_d667ecb73bec_video", "skill_c27d4ea38b42"]
  }),
  topic("分镜与运镜", "从镜头表和故事板到机位、跟拍、长镜头、转场与时间特效。", {
    "分镜与故事板": ["image_storyboard_general", "image_storyboard_sheet", "general_storyboard_to_video", ...family("镜头表与时间轴"),
      "skill_f49b195b38fc", "skill_0cf32b830e39", "skill_5117105f7126", "skill_f7789018e1dc"],
    "运镜与机位": ["video_camera", "video_reference_view_graph", "skill_18c4f6252d4e", "skill_73c36427e08e", "skill_49a58af32327"],
    "跟拍与穿越": family("动作摄影与跟拍"),
    "环绕与变焦": family("变焦与环绕运镜"),
    "长镜头": family("长镜头设计"),
    "转场与分屏": [...family("镜头转场"), "skill_62cb4bd60cdf"],
    "特效运镜": [...family("时间特效摄影"), ...family("奇幻效果运镜")]
  }),
  topic("视频提示词与动效", "编写视频提示词，让静态画面动起来，或设计演示、拼贴和补充镜头。", {
    "视频提示词": ["video_text", "skill_a2e204de3360", "skill_49a406886f27", "skill_9304c4476307", "skill_3ccee6d50101", "general_video_treatment"],
    "图片动态化": [...family("视频画面动态化"), "video_atmosphere", "creative_process_transformation"],
    "演示与图形动效": ["video_screen_demonstration", "creative_ui_motion", "video_motion_graphics", "video_graphic_composition",
      "creative_interactive_wallpaper", "skill_b423b2c7d01f", "skill_ae06a349b973"],
    "剪辑与素材": [...family("连续动作辅助画面"), "skill_bbe9259d8e2b_video", "skill_50c6c3536e60", "skill_27cc4bb6e899"]
  }),
  topic("声音与音乐", "设计台词声音、字幕节奏、配乐和音乐视频。", {
    "配音与字幕": ["video_voice_casting", "video_sound_mix", ...family("节奏与字幕设计")],
    "音乐与 MV": [...family("音乐视频导演"), "creative_music_beat_sync", "skill_6f219bfdb35f"]
  }),
  topic("角色与场景", "绘制人物参考、角色造型、场景插画、玩偶和游戏素材。", {
    "人物与造型": ["image_character", ...family("角色参考图"), "image_action_pose_sheet", "skill_80837832a302", "skill_d8f5df3be52d",
      "skill_5fa4d1c99385", "skill_30ea8e84ff7c"],
    "卡通与玩偶": [...family("手办与玩偶设计"), "skill_a75a2834320b", "skill_01cd95cb1a8c"],
    "场景与插画": ["image_illustration", "image_story_moment", "image_architecture", "world_visual_design", "skill_07af48a3ff23",
      "skill_80968af3a8a1", "skill_157d1793eec4"],
    "城市与文化": [...family("城市文化与东方场景"), "skill_a9784336c120"],
    "摄影与电影感": ["image_commercial_photo", "image_street_candid_moment", "skill_e249aadd229f", "skill_b067447a092e"],
    "游戏素材": family("像素游戏资产")
  }),
  topic("海报与品牌设计", "设计品牌视觉、海报、图标、信息图、界面和社媒物料。", {
    "海报与活动": ["image_poster", ...family("品牌与活动海报").filter(id => id !== "image_poster"),
      "skill_04cbc3af38f4", "skill_687a30e5e8a2", "skill_d667ecb73bec_image"],
    "品牌与标志": [...family("品牌视觉与延展"), ...family("标志与图标"), "image_packaging", "image_signature_choice_board"],
    "字体设计": [...family("字体与字形海报"), "skill_a487ec8bd401", "skill_3cccd1639634"],
    "构图与版式": [...family("海报构图"), ...family("折叠产品创意海报"), "skill_0cd2146e8b42"],
    "信息图与科普": [...family("图解与信息排版"), "image_preschool_vocabulary_card", "image_nature_science_poster"],
    "界面与社媒": ["image_ui_mockup", ...family("手机界面与社媒截图")]
  }),
  topic("照片编辑", "调整参考图，修复与调色，制作风格统一的照片、拼贴和系列套图。", {
    "编辑与修复": ["image_edit", "skill_e26091bac419", ...family("配色与精修"), "skill_ca85c89c081d", "skill_85698d717bcb"],
    "套图与一致性": ["image_series", "skill_7bc112301ce3", "skill_17119ced1376", "skill_4db5394909b4", "skill_b503a16e7f30"],
    "人物与场景": ["skill_5e771d9fa72b", "skill_a37a507459fa", "skill_487af3aeb9a6", "skill_146471ce7b59", "skill_270169824d40",
      "skill_253addac5488", "skill_145097a26de2_image", "skill_c9f126f6000a"],
    "创意修图与拼贴": ["skill_9c966714c3c9", "skill_403e23913fe5", "skill_c85e996f421e", "skill_36447481740a",
      "skill_d78fba3f723e", ...family("贴纸与手账图片")],
    "古画写实化": ["skill_0c663b2301a7", "skill_c6be3d8981c4"]
  }),
  topic("风格转绘", "把照片转成手绘、版画、水墨、拼豆、手作或旅行纪念品。", {
    "手绘与涂鸦": [...family("照片手绘与涂鸦"), "skill_9aa7b0597245", "skill_ca2064532d48"],
    "版画与印刷": [...family("照片版画与印刷"), "skill_3e98c2a23b21"],
    "水墨与油画": family("水墨与厚涂转绘"),
    "剪纸与布艺": family("纸艺与布艺转绘"),
    "像素与拼豆": [...family("照片像素化"), ...family("拼豆创作")],
    "几何与微缩": [...family("几何图形转绘"), "skill_6a2469194f92", "skill_45f60baf79de"],
    "徽章与明信片": [...family("旅行纪念徽章"), ...family("城市与旅行明信片")]
  }),
  topic("提示词与创作辅助", "改写提示词、分析参考、翻译、检查创作结果，或使用其他文案工具。", {
    "改写与翻译": ["prompt_rewrite", "custom_agent", "quality_bilingual", "skill_134425c16f37"],
    "图片提示词": ["image_prompt", "image_ir", "image_style_direction", "skill_ffef9dbc3f4a", "skill_55ba9eb6de04", "skill_39387843a7c1"],
    "场景提示词": family("恐怖与灾难场景提示词"),
    "参考与交接": ["skill_763ce713f963", "quality_references", "quality_sequence"],
    "质量检查": ["quality_readiness", "image_result_review", "image_audit", "video_pacing"],
    "办公文案": ["skill_dada0d229977"]
  })
]

export const packagedRevisions = ["builtin-agent-v23", "builtin-agent-v24", "builtin-agent-v25", "builtin-agent-v26",
  "builtin-agent-v27", "builtin-agent-v28", "builtin-agent-v29", "builtin-agent-v30", "builtin-agent-v31", "builtin-agent-v32"]

const index = new Map(skillTopics.flatMap(group => group.sections.flatMap(section =>
  section.members.map(id => [id, { group, section }]))))
export const skillTopicFor = item => packagedRevisions.includes(item?.revision) ? index.get(item.id) : undefined
