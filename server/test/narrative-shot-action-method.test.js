import assert from "node:assert/strict"
import test from "node:test"
import { compileNarrativeShotInstruction } from "../src/modules/narrative/narrative-shot-method.js"
import { getShotTemplateProfile, shotTemplateValues } from "../src/modules/narrative/narrative-shot-template-registry.js"

const options = { shotTemplateId: "action_motion", stylePresetId: "guofeng_3d_anime",
  pacing: "compact", shotDurationSeconds: 6, targetShotCount: 10, outputRatio: "16:9" }

test("action generation receives source-bound attack, defense and weapon-phase continuity", () => {
  const instruction = compileNarrativeShotInstruction(options)
  assert.match(instruction, /攻方动作 → 守方应对 → 接触\/受力或有效闪避 → 战术结果 → 下一动作窗口/u)
  assert.match(instruction, /来源没有反击、破防或战损时不强加/u)
  assert.match(instruction, /伸出\/相抵\/抽离\/脱手状态、接触位置、持械手和重心必须原样成为下一镜入口/u)
  assert.match(instruction, /不提前补收枪回腰、站回原位、放松或停手/u)
  assert.match(instruction, /不能禁止剧情所需的抽离、脱手、落地或位移/u)
  assert.match(instruction, /动作已解除接触后，不再要求武器始终相抵/u)
  assert.match(instruction, /位置改变只完成一次/u)
  assert.match(instruction, /改变观察侧时明确切点或可见越轴路径/u)
  assert.match(instruction, /可并行的动作明确同时发生/u)
  assert.ok(instruction.length < 32000)
})

test("combat-specific direction stays in the action template without changing other template choices", () => {
  const action = getShotTemplateProfile("action_motion").instruction
  assert.doesNotMatch(action, /沈岳|陆峥|封玉台|青玉镇印/u)
  for (const shotTemplateId of shotTemplateValues.filter(id => id !== "action_motion")) {
    const instruction = compileNarrativeShotInstruction({ ...options, shotTemplateId })
    assert.doesNotMatch(instruction, /攻方动作 → 守方应对 → 接触\/受力或有效闪避 → 战术结果 → 下一动作窗口/u)
    assert.doesNotMatch(getShotTemplateProfile(shotTemplateId).instruction, /跨镜武器阶段交接/u)
  }
})
