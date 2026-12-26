import assert from "node:assert/strict"
import test from "node:test"
import { parseScriptDocument, validateScriptDocument, parseSubjectDocument, validateSubjectDocument,
  parseShotDocument, validateShotDocument } from "../src/modules/narrative/narrative-artifact-document.js"

const script = `# 剧本确认稿｜雨夜修钟
## 一句话摘要
修钟师在雨夜找回失落的钟摆。
## 可视化锚点
- 修钟师阿岚
- 铜钟摆
## 剧本正文
### 场次 01｜钟楼门口
- 戏剧目标：找回钟摆
- 场景状态：雨夜钟楼门口
- 出场主体：阿岚、钟楼
- 道具：铜钟摆
- 画面推进：
  1. 阿岚发现水洼中的反光
  2. 她拾起铜钟摆
- 对白：终于找到你了。`

test("script Markdown retains source prose and scene production facts in parsed blocks", () => {
  const result = parseScriptDocument(script)
  assert.deepEqual(validateScriptDocument(script), [])
  assert.equal(result.legacy.script_markdown, script)
  assert.equal(result.legacy.summary_zh, "修钟师在雨夜找回失落的钟摆。")
  assert.deepEqual(result.legacy.visual_anchors_zh, ["修钟师阿岚", "铜钟摆"])
  assert.deepEqual(result.legacy.scene_outline_zh[0], { scene_title: "场次 01｜钟楼门口", dramatic_goal: "找回钟摆",
    location_hint: "雨夜钟楼门口", character_focus: ["阿岚", "钟楼"], prop_focus: ["铜钟摆"] })
  assert.ok(result.blocks.some(block => block.type === "scene" && block.body.includes("拾起铜钟摆")))
  assert.ok(validateScriptDocument(script.replace("- 画面推进：", "- 过程：")).some(issue => issue.includes("缺少画面推进")))
})

const subject = `# 主体正典库｜雨夜修钟
## 生成说明
- 保留修钟师工作服的补丁位置。
## 主体关系
- 阿岚 -> 持有 -> 铜钟摆
## 主体卡
### 主体 01｜角色｜阿岚
- 类型：角色
- 名称：阿岚
- 描述：年轻修钟师。
  左袖有方形补丁。
- 生成提示词：四视图角色设定，灰色工作服；
  保留左袖补丁，无文字。
- 标签：修钟师、灰色工作服
- 来源：她拾起铜钟摆。
- 关联场次：钟楼门口`

test("subject Markdown preserves multiline reusable prompts and source parser relationship semantics", () => {
  const result = parseSubjectDocument(subject)
  assert.deepEqual(validateSubjectDocument(subject), [])
  const card = result.legacy.subject_cards_zh[0]
  assert.equal(card.name_zh, "阿岚")
  assert.equal(card.subject_type, "角色")
  assert.match(card.description_zh, /年轻修钟师。\n.*左袖有方形补丁。/u)
  assert.match(card.prompt_zh, /四视图角色设定.*\n.*保留左袖补丁/u)
  assert.deepEqual(card.tags_zh, ["修钟师", "灰色工作服"])
  assert.equal(card.source_evidence_zh, "她拾起铜钟摆。")
  assert.deepEqual(card.related_scene_titles_zh, ["钟楼门口"])
  assert.equal(result.blocks[0].type, "subject")
  // NF adds subject relationships in its pipeline, not in this pure parser.
  assert.equal(result.legacy.relationship_triples_zh, undefined)
  assert.ok(validateSubjectDocument(subject.replace("- 名称：阿岚", "")).some(issue => issue.includes("缺少名称")))
  const empty = "# 主体库\n## 主体卡\n无新增主体"
  assert.deepEqual(validateSubjectDocument(empty, { allowEmptySubjectCards: true }), [])
  assert.ok(validateSubjectDocument(empty).includes("缺少主体条目"))
})

const shot = `# 分镜提示词包｜雨夜修钟
## 生产说明
- 镜头继承钟楼雨夜光线。
## 分镜关系线索
- 镜头 01｜阿岚 -> 持有 -> 铜钟摆：证据“她把钟摆举到眼前”
## 分镜卡
### 镜头 01｜拾回钟摆
- 画幅：9:16
- 场次：钟楼门口
- 地点：钟楼石阶
- 时长：5 秒
- 运镜：特写、缓慢推进
- 旁白/对白：终于找到你了。
- 出场主体：阿岚、铜钟摆
- 绑定主体：阿岚、铜钟摆
- 画面描述：阿岚举起沾雨的铜钟摆。
- 生成提示词：0.0s-2.0s: @阿岚 蹲下拾起 @铜钟摆；
  2.0s-5.0s: 她把钟摆举到眼前，雨滴划过金属表面。
- 负面约束：无可读文字；避免手部畸变。
- 连续性提醒：保持左袖补丁与石阶积水位置。`

test("shot Markdown returns string time slices, names, relation clues and separate negative/continuity fields", () => {
  const result = parseShotDocument(shot)
  assert.deepEqual(validateShotDocument(shot), [])
  const card = result.legacy.shot_cards_zh[0]
  assert.equal(card.shot_number, 1)
  assert.equal(card.duration_seconds, 5)
  assert.deepEqual(card.linked_subjects_zh, ["阿岚", "铜钟摆"])
  assert.deepEqual(card.time_slices_zh, ["0.0s-2.0s: @阿岚 蹲下拾起 @铜钟摆", "2.0s-5.0s: 她把钟摆举到眼前，雨滴划过金属表面。"])
  assert.ok(card.time_slices_zh.every(slice => typeof slice === "string"))
  assert.deepEqual(parseShotDocument(shot.replace("@铜钟摆；\n", "@铜钟摆;\r\n")).legacy.shot_cards_zh[0].time_slices_zh, card.time_slices_zh)
  assert.equal(card.negative_prompt_zh, "无可读文字；避免手部畸变。")
  assert.equal(card.continuity_note_zh, "保持左袖补丁与石阶积水位置。")
  assert.equal(card.narration_zh, "终于找到你了。")
  assert.equal(card.scene_location_zh, "钟楼石阶")
  assert.equal(result.legacy.total_duration_seconds, 5)
  assert.deepEqual(result.legacy.shot_relations_zh, [{ shot_number: 1, source: "阿岚", relation: "持有", target: "铜钟摆", evidence: "她把钟摆举到眼前" }])
  assert.equal(result.blocks[0].type, "shot")
  assert.ok(validateShotDocument(shot.replace("- 连续性提醒：保持左袖补丁与石阶积水位置。", "")).some(issue => issue.includes("缺少连续性提醒")))
})

test("shot parser separates newline-only timecodes and keeps missing-field defaults", () => {
  const newlineOnly = parseShotDocument(shot.replace("@铜钟摆；\n", "@铜钟摆\n")).legacy.shot_cards_zh[0]
  assert.deepEqual(newlineOnly.time_slices_zh, ["0.0s-2.0s: @阿岚 蹲下拾起 @铜钟摆", "2.0s-5.0s: 她把钟摆举到眼前，雨滴划过金属表面。"])
  const missing = shot.replace("- 时长：5 秒\n", "").replace("- 运镜：特写、缓慢推进\n", "")
  const card = parseShotDocument(missing).legacy.shot_cards_zh[0]
  assert.equal(card.duration_seconds, 5)
  assert.deepEqual(card.camera_zh, ["中景"])
  assert.ok(validateShotDocument(missing).some(issue => issue.includes("缺少时长")))
  assert.ok(validateShotDocument(missing).some(issue => issue.includes("缺少运镜")))
  assert.ok(validateShotDocument("").includes("缺少一级标题"))
})
