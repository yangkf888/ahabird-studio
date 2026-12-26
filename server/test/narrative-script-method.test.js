import assert from "node:assert/strict"
import test from "node:test"

import { compileNarrativeScriptInstruction, narrativeScriptProfile, narrativeScriptGenres } from
  "../src/modules/narrative/narrative-script-method.js"
import { materializeNarrativeScriptMarkdown } from "../src/modules/narrative/narrative-script-markdown.js"

const markdown = `# 剧本确认稿｜雨夜归来

## 一句话摘要
- 阿言在雨夜回到废戏楼，发现旧门后有人等她。

## 生产主线
- 主线任务：阿言确认旧案未完。
- 情绪走向：戒备转为决断。

## 可视化锚点
- 雨幕
- 生锈门环
- 红伞

## 剧本正文

### 场次 01｜戏楼门口
- 戏剧目标：让阿言意识到旧案并未结束
- 场景状态：雨夜，戏楼门口积水反光
- 出场主体：阿言、旧门
- 场景/道具：红伞、门环
- 画面推进：
  1. 阿言推开旧门。
  2. 楼上传来脚步声。
  3. 她停在门口抬头。
- 对白：阿言：“谁在那里？”
- 分镜提醒：雨夜、红伞和旧门状态要连续。

### 场次 02｜二楼走廊
- 戏剧目标：让未知人物露出线索
- 场景状态：二楼长廊，油灯忽明忽暗
- 出场主体：阿言、黑衣人
- 场景/道具：油灯
- 画面推进：
  1. 黑衣人影从走廊尽头闪过。
  2. 阿言握紧红伞追上去。
- 对白：无
- 分镜提醒：承接阿言抬头后的动作。`

test("ports the complete Narrative Forge 1.5.0 method into one privileged V2 instruction", () => {
  const instruction = compileNarrativeScriptInstruction({ scriptGenre: "mystery_suspense", extractionMode: "relationship" })
  assert.equal(narrativeScriptProfile.recipeVersion, "1.5.0")
  assert.equal(narrativeScriptProfile.templateVersion, "1.3.0")
  assert.deepEqual(Object.keys(narrativeScriptProfile.sourceDigests), ["runtimePackage"])
  assert.ok(Object.values(narrativeScriptProfile.sourceDigests).every(value => /^[a-f0-9]{64}$/u.test(value)))
  for (const expected of ["原文边界与制作稿定位", "内容筛选与心理视觉化", "场次结构与爽点拆分", "对白、旁白与 OS",
    "动作连贯与环境锁定", "悬疑推理", "线索链", "提炼方式：关系优先", "人物要从对方那里得到什么",
    "一提不得预估镜头数量", '{"scriptMarkdown":"..."}']) assert.match(instruction, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"))
  assert.ok(instruction.length < 32_000)
})

test("every source genre remains explicit while invalid genre or mode cannot silently fall back", () => {
  assert.equal(narrativeScriptGenres.length, 46)
  for (const genre of narrativeScriptGenres) assert.match(
    compileNarrativeScriptInstruction({ scriptGenre: genre, extractionMode: "scene" }), /细分类重点/u)
  assert.throws(() => compileNarrativeScriptInstruction({ scriptGenre: "unknown", extractionMode: "scene" }), TypeError)
  assert.throws(() => compileNarrativeScriptInstruction({ scriptGenre: "general", extractionMode: "unknown" }), TypeError)
})

test("validates and deterministically projects one Markdown confirmation into the existing ScriptDocument", () => {
  const document = materializeNarrativeScriptMarkdown({ markdown, input: { extractionMode: "relationship",
    assistOptions: ["relationships", "preserve-narration"], outputRatio: "9:16" } })
  assert.equal(document.scriptTitle, "剧本确认稿｜雨夜归来")
  assert.equal(document.chapterSummary, "阿言在雨夜回到废戏楼，发现旧门后有人等她。")
  assert.equal(document.scriptContent, markdown)
  assert.deepEqual(document.visualAnchors, ["雨幕", "生锈门环", "红伞"])
  assert.deepEqual(document.sceneOutline[0], { sceneTitle: "场次 01｜戏楼门口",
    dramaticGoal: "让阿言意识到旧案并未结束", locationHint: "雨夜，戏楼门口积水反光",
    characterFocus: ["阿言", "旧门"], propFocus: ["红伞", "门环"], estimatedShots: null })
  assert.equal(document.suggestedShotCount, null)
  assert.equal(document.suggestedAspectRatio, "9:16")
  assert.deepEqual(document.suggestedSubjects, { characters: [], scenes: [], props: [] })
  assert.deepEqual(document.sourceSubjectBlueprints, { characters: [], scenes: [], props: [] })
})

test("rejects prose or incomplete Markdown instead of inventing compatibility facts", () => {
  for (const value of ["只有普通文字。", markdown.replace("- 画面推进：", "- 动作："), `${markdown}\u0000`]) {
    assert.throws(() => materializeNarrativeScriptMarkdown({ markdown: value, input: {
      extractionMode: "scene", assistOptions: [], outputRatio: "16:9" } }), TypeError)
  }
})
