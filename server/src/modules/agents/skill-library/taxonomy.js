// The catalogue hierarchy is product data. A category is navigation; a leaf Skill
// still owns exactly one task and one execution contract.
export const skillTaxonomy = Object.freeze([
  { id: "general", label: "通用", children: [
    ["general_prompt", "提示词与需求"], ["general_direction", "创意方案"], ["general_reference", "参考素材"], ["general_storyboard", "通用分镜"],
    ["general_state", "状态交接"], ["general_translation", "语言编译"], ["general_review", "交付检查"]] },
  { id: "commerce", label: "电商", children: [
    ["commerce_research", "受众与选品"], ["commerce_proof", "卖点与证据"], ["commerce_demo", "产品演示"],
    ["commerce_ugc", "UGC 与开箱"], ["commerce_ad", "广告短片"], ["commerce_copy", "商品文案"],
    ["commerce_localization", "市场本地化"], ["commerce_listing_images", "商品上架图"]] },
  { id: "drama", label: "漫剧与短剧", children: [
    ["drama_story", "故事与节拍"], ["drama_genre", "题材类型"], ["drama_adaptation", "小说改编"],
    ["drama_character", "角色与主体"], ["drama_dialogue", "对白表演"], ["drama_storyboard", "分镜与补间"],
    ["drama_continuity", "连续性"], ["drama_cliffhanger", "悬念收尾"]] },
  { id: "remake", label: "爆款复刻", children: [
    ["remake_analysis", "参考片拆解"], ["remake_ugc", "带货复刻"], ["remake_ad", "广告复刻"],
    ["remake_demo", "产品证明复刻"], ["remake_drama", "漫剧复刻"], ["remake_creative", "创意片型复刻"]] },
  { id: "creative", label: "创意片型", children: [
    ["creative_format", "内容片型"], ["creative_explainer", "讲解与榜单"], ["creative_interview", "采访与播客"],
    ["creative_narrative", "叙事与喜剧"], ["creative_realism", "写实与纪实"],
    ["creative_animation", "动画与风格"], ["creative_action", "动作与奇观"], ["creative_music", "音乐与节奏"]] },
  { id: "image", label: "图片创作", children: [
    ["image_product", "商品摄影"], ["image_storyboard", "故事板"], ["image_character", "人物设定"],
    ["image_design", "平面与品牌"], ["image_scene", "场景与插画"], ["image_edit", "改图与系列"],
    ["image_quality", "图片检查"]] },
  { id: "video", label: "视频制作", children: [
    ["video_prompt", "视频提示词"], ["video_motion", "动作与运镜"], ["video_storyboard", "镜头与转场"],
    ["video_audio", "声音与字幕"], ["video_craft", "制作技法"], ["video_quality", "节奏检查"]] },
  { id: "quality", label: "检查与交接", children: [
    ["quality_reference", "素材契约"], ["quality_state", "片段状态"], ["quality_translation", "提示词翻译"],
    ["quality_review", "作品审查"]] }
].map(group => Object.freeze({ ...group, children: Object.freeze(group.children.map(([id, label]) => Object.freeze({ id, label }))) })))

export const skillSubcategory = (categoryId, subcategoryId) =>
  skillTaxonomy.find(group => group.id === categoryId)?.children.find(child => child.id === subcategoryId) ?? null

export const skillCategory = categoryId => skillTaxonomy.find(group => group.id === categoryId) ?? null
