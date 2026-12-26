import assert from "node:assert/strict"
import test from "node:test"

import { compileStoryboardSubjectImagePrompt, imageWorkflowInstructionV1 } from
  "../src/modules/storyboards/storyboard-subject-image-prompt-compiler.js"
import { subjectReferenceBoardInstruction } from "../src/shared/subject-reference-board.js"

test("Subject image prompt compiler applies one public shortcut and style preset server-side", () => {
  const compiled = compileStoryboardSubjectImagePrompt({
    prompt: "角色沈砚，黑色风衣，腰挂旧铜铃。",
    shortcutId: "multi-view-subject",
    storyboardStyleId: "auto",
    stylePresetId: "cinematic"
  })

  assert.match(compiled, /multi-view subject reference sheet/iu)
  assert.match(compiled, /cinematic/iu)
  assert.match(compiled, /角色沈砚，黑色风衣，腰挂旧铜铃。/u)
  assert.equal(compiled.length <= 5_000, true)
})

test("multi-view shortcut uses the same type-aware reference-board layout for characters, scenes and props", () => {
  const layout = imageWorkflowInstructionV1({ shortcutId: "multi-view-subject", storyboardStyleId: "auto" })
  assert.equal(layout, subjectReferenceBoardInstruction)
  for (const prompt of ["角色阿岚，深蓝工作服，胸前有铜扣。", "场景旧钟楼，东门与西侧楼梯位置固定。", "道具铜钥匙，圆孔柄与断齿形状不变。"]) {
    const compiled = compileStoryboardSubjectImagePrompt({ prompt, shortcutId: "multi-view-subject" })
    assert.match(compiled, /角色布局：.*主肖像/u)
    assert.match(compiled, /场景布局：.*主场景全貌/u)
    assert.match(compiled, /道具布局：.*完整静物主视图/u)
    assert.match(compiled, /简短视角标签/u)
    assert.match(compiled, /2–4条来源已确认的短事实/u)
    assert.match(compiled, /没有来源就省略/u)
    assert.match(compiled, /不因多视角而默认照片写实、固定焦段或一律正交投影/u)
    assert.equal(compiled.split("综合主体设定板（multi-view subject reference sheet）").length - 1, 1)
    assert.ok(compiled.endsWith(`User subject prompt:\n${prompt}`))
  }
})

test("selected art direction and exact multiline user facts survive the reference-board wrapper", () => {
  const prompt = "@图片1 只锁定角色身份，保持2D国风画法。\n允许文字：阿岚、正面、背面。\n不添加年龄或身高。"
  const compiled = compileStoryboardSubjectImagePrompt({ prompt, shortcutId: "multi-view-subject", stylePresetId: "chinese-cel" })
  assert.match(compiled, /Use chinese cel as the authoritative visual treatment/u)
  assert.ok(compiled.endsWith(`User subject prompt:\n${prompt}`))
  assert.equal(compileStoryboardSubjectImagePrompt({ prompt }), prompt)
})

test("reference-board composition enforces the complete prompt limit without truncating user input", () => {
  const shortcutId = "multi-view-subject"
  const overhead = compileStoryboardSubjectImagePrompt({ prompt: "甲", shortcutId }).length - 1
  const prompt = "甲".repeat(5_000 - overhead)
  const compiled = compileStoryboardSubjectImagePrompt({ prompt, shortcutId })
  assert.equal(compiled.length, 5_000)
  assert.ok(compiled.endsWith(prompt))
  assert.throws(() => compileStoryboardSubjectImagePrompt({ prompt: `${prompt}乙`, shortcutId }), /compiled prompt is too long/u)
  assert.equal(compileStoryboardSubjectImagePrompt({ prompt: "甲".repeat(5_000) }).length, 5_000)
  assert.throws(() => compileStoryboardSubjectImagePrompt({ prompt: "甲".repeat(5_001) }), /prompt is invalid/u)
})
