import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

import { readNarrativeShotPlan, readNarrativeShotPlanDurations, readNarrativeShotSequence } from "../src/shared/narrative-shot-sequence.js"
import { compileNarrativeShotSequenceInstruction, materializeNarrativeShotSequence,
  enforceNarrativeShotSequencePrefix, buildNarrativeShotSequenceFailureResult,
  renderNarrativeShotSequenceSummary } from "../src/modules/narrative/narrative-shot-sequence.js"
import { materializeNarrativeRepairPatch } from "../src/modules/narrative/narrative-candidate-repair-patch.js"

const PREVIOUS_ID = "11111111-1111-4111-8111-111111111111"
const plan = Array.from({ length: 3 }, (_, index) => ({ title: `动作${index + 1}`, sceneTitle: "庭院",
  visualTask: `第${index + 1}次攻防`, entryState: `状态${index}`, exitState: `状态${index + 1}` }))
const card = (index, body = `- 本镜内容：动作${index}`) => `### 镜头 ${String(index).padStart(2, "0")}｜动作${index}\n${body}`
const relation = index => `- 镜头 ${String(index).padStart(2, "0")}｜阿岚 -> 位于 -> 庭院：证据“动作${index}”`
const pack = (indices = [1], body, relationBody = indices.map(relation).join("\n")) =>
  `# 分镜提示词包｜守院\n\n## 生产说明\n- 原有计划说明。\n\n## 分镜关系线索\n${relationBody}\n\n## 分镜卡\n\n${indices.map(index => card(index, body)).join("\n\n")}`
const sequence = (index = 1, previousMarkdown = index > 1 ? pack(Array.from({ length: index - 1 }, (_, ordinal) => ordinal + 1)) : null) => ({
  version: 1, plan, index, previousTaskId: index > 1 ? PREVIOUS_ID : null, previousMarkdown
})
const taskFor = (index = 1, previous, overrides = {}) => ({ type: "storyboard-shot-extraction-plan",
  input: { kind: "storyboard_shot_extraction", schemaVersion: 2, targetShotCount: 3,
    shotDurationMilliseconds: 6000,
    sequence: sequence(index, previous), ...overrides } })
const apply = (task, markdown) => materializeNarrativeShotSequence({ task, result: { shotMarkdown: markdown } })
const rejectsOutput = fn => assert.throws(fn, { code: "NARRATIVE_SHOT_SEQUENCE_INVALID_OUTPUT" })
const rejectsPrefix = fn => assert.throws(fn, { code: "NARRATIVE_REPAIR_SCOPE_VIOLATION" })

test("sequence readers accept a real continuation UUID and freeze a copy of the fixed plan", () => {
  const value = sequence(2), checked = readNarrativeShotSequence(value)
  assert.deepEqual(checked, value)
  assert.notEqual(checked.plan, value.plan)
  assert.equal(Object.isFrozen(checked), true)
  assert.equal(Object.isFrozen(checked.plan), true)
  assert.equal(Object.isFrozen(checked.plan[0]), true)
  assert.equal(readNarrativeShotSequence(sequence()).previousTaskId, null)
})

test("per-shot planned durations are bounded by the chosen maximum and old plans retain their original duration", () => {
  const variable = plan.map((entry, index) => ({ ...entry, durationSeconds: [3, 8, 15][index] }))
  assert.deepEqual(readNarrativeShotPlanDurations(variable, 15000), [3000, 8000, 15000])
  assert.deepEqual(readNarrativeShotPlanDurations(plan, 15000), [15000, 15000, 15000])
  assert.equal(readNarrativeShotSequence({ ...sequence(), plan: variable }).plan[1].durationSeconds, 8)
  assert.throws(() => readNarrativeShotPlanDurations(variable, 12000), { code: "NARRATIVE_SHOT_SEQUENCE_INVALID", path: "sequence.plan[2].durationSeconds" })
  for (const durationSeconds of [0, 61, 4.5, "5", null]) {
    assert.throws(() => readNarrativeShotPlan([{ ...plan[0], durationSeconds }]), { code: "NARRATIVE_SHOT_SEQUENCE_INVALID" })
  }
})

test("plan and sequence shape, ranges and previous-result ownership are strict", () => {
  for (const value of [[], new Array(1), Array.from({ length: 501 }, () => plan[0]),
    [{ ...plan[0], extra: true }], [{ ...plan[0], title: "字".repeat(201) }],
    [{ ...plan[0], sceneTitle: "庭院\n### 镜头 99" }], [{ ...plan[0], visualTask: "字".repeat(2001) }]]) {
    assert.throws(() => readNarrativeShotPlan(value), { code: "NARRATIVE_SHOT_SEQUENCE_INVALID" })
  }
  for (const patch of [{ index: 0 }, { index: 4 }, { index: 1.5 }, { version: 2 }, { extra: true },
    { previousTaskId: PREVIOUS_ID }, { previousMarkdown: pack() }]) {
    assert.throws(() => readNarrativeShotSequence({ ...sequence(), ...patch }), { code: "NARRATIVE_SHOT_SEQUENCE_INVALID" })
  }
  for (const patch of [{ previousTaskId: null }, { previousTaskId: "bad-id" }, { previousMarkdown: null },
    { previousMarkdown: " x " }, { previousMarkdown: "字".repeat(1_000_001) }]) {
    assert.throws(() => readNarrativeShotSequence({ ...sequence(2), ...patch }), { code: "NARRATIVE_SHOT_SEQUENCE_INVALID" })
  }
  assert.equal(readNarrativeShotPlan(Array.from({ length: 500 }, () => plan[0])).length, 500)
})

test("compile fixes one current global shot, full plan and adjacent entry/exit while omitting older actual cards", () => {
  const previous = pack([1, 2]).replace("动作1\n- 本镜内容：动作1", "动作1\n- 本镜内容：OLDER_ACTUAL_MUST_NOT_SEND")
    .replace("- 本镜内容：动作2", "- 本镜内容：LATEST_ACTUAL_STATE")
  const input = taskFor(3, previous).input
  const instruction = compileNarrativeShotSequenceInstruction(input)
  assert.match(instruction, /整集共 3 镜，本次仅生成第 3 镜/u)
  assert.match(instruction, /### 镜头 03/u)
  assert.match(instruction, /LATEST_ACTUAL_STATE/u)
  assert.doesNotMatch(instruction, /OLDER_ACTUAL_MUST_NOT_SEND/u)
  const data = JSON.parse(instruction.slice(instruction.lastIndexOf("：\n") + 2))
  assert.equal(data.plan.length, 3)
  assert.equal(data.current.entryState, "状态2")
  assert.equal(data.previousPlan.exitState, "状态2")
  assert.equal(data.nextPlan, null)
})

test("the previous actual card excerpt is bounded and clearly marked when only its tail fits", () => {
  const input = taskFor(2, pack([1], `- 本镜内容：${"字".repeat(13_000)}实际尾态`)).input
  const instruction = compileNarrativeShotSequenceInstruction(input)
  const data = JSON.parse(instruction.slice(instruction.lastIndexOf("：\n") + 2))
  assert.equal(data.previousActual.truncated, true)
  assert.equal(Array.from(data.previousActual.markdown).length, 12_000)
  assert.ok(data.previousActual.markdown.endsWith("实际尾态"))
  assert.equal(data.nextPlan.index, 3)
})

test("first-shot output stays a normal package and an automatic total uses the plan length", () => {
  assert.deepEqual(apply(taskFor(), pack()), { shotMarkdown: pack() })
  assert.doesNotThrow(() => compileNarrativeShotSequenceInstruction(taskFor(1, undefined, { targetShotCount: 0 }).input))
  assert.throws(() => compileNarrativeShotSequenceInstruction(taskFor(1, undefined, { targetShotCount: 2 }).input),
    { code: "NARRATIVE_SHOT_SEQUENCE_INVALID" })
})

test("continuation appends one current card and its relations without altering any previous card bytes", () => {
  const previous = pack().replace("- 本镜内容：动作1", "- 本镜内容：动作1  \n  细节原文。").replaceAll("\n", "\r\n")
  const result = apply(taskFor(2, previous), pack([2], "- 本镜内容：当前完整动作"))
  assert.ok(result.shotMarkdown.includes(previous.slice(previous.indexOf("### 镜头"))))
  assert.ok(result.shotMarkdown.endsWith(card(2, "- 本镜内容：当前完整动作")))
  assert.match(result.shotMarkdown, /镜头 01｜阿岚.*\r\n- 镜头 02｜阿岚/u)
  assert.equal((result.shotMarkdown.match(/^# 分镜提示词包/gmu) ?? []).length, 1)
  assert.equal((result.shotMarkdown.match(/^## 分镜卡/gmu) ?? []).length, 1)
})

test("the program owns numbering and remaps a single local card and matching local relationship", () => {
  const result = apply(taskFor(3), pack([1]))
  assert.ok(result.shotMarkdown.endsWith(card(1).replace("镜头 01", "镜头 03")))
  assert.equal((result.shotMarkdown.match(/^- 镜头 03｜/gmu) ?? []).length, 1)
  const arbitraryLocal = apply(taskFor(2), pack([9]))
  assert.match(arbitraryLocal.shotMarkdown, /### 镜头 02｜动作9/u)
  assert.match(arbitraryLocal.shotMarkdown, /- 镜头 02｜阿岚.*动作9/u)
})

test("multiple new cards, unrelated relationship numbers and global sections are rejected", () => {
  rejectsOutput(() => apply(taskFor(2), pack([1, 2])))
  rejectsOutput(() => apply(taskFor(3), pack([3], undefined, relation(2))))
  rejectsOutput(() => apply(taskFor(2), pack([2], undefined, "- 阿岚 -> 位于 -> 庭院：未标镜号")))
  rejectsOutput(() => apply(taskFor(2), `${pack([2])}\n\n## 新增全局区\n内容`))
  rejectsOutput(() => apply(taskFor(3, pack([1])), pack([3])))
  rejectsOutput(() => materializeNarrativeShotSequence({ task: taskFor(), result: { shotMarkdown: pack(), extra: true } }))
})

test("empty explicit relations do not invent cross-shot links", () => {
  const result = apply(taskFor(2), pack([2], undefined, "- 无明确关系"))
  assert.equal((result.shotMarkdown.match(/->/gu) ?? []).length, 2)
  assert.ok(result.shotMarkdown.endsWith(card(2)))
})

test("sequence merge rejects a cumulative document exceeding the retained Markdown budget", () => {
  rejectsOutput(() => apply(taskFor(2, pack([1], "字".repeat(998_000))), pack([2], "字".repeat(3000))))
})

test("repair and unrelated Tasks pass through without being merged again", () => {
  const result = { shotMarkdown: pack([1, 2]) }, task = taskFor(2, undefined, { repair: {} })
  assert.equal(materializeNarrativeShotSequence({ task, result }), result)
  assert.equal(compileNarrativeShotSequenceInstruction(task.input), null)
  assert.equal(materializeNarrativeShotSequence({ task: { type: "narrative-structured-plan", input: task.input }, result }), result)
  assert.equal(compileNarrativeShotSequenceInstruction({}), null)
})

test("repair prefix protection permits the current card and current relations, never previous successful facts", () => {
  const originalTask = taskFor(2), merged = apply(originalTask, pack([2]))
  const repairTask = { ...originalTask, input: { ...originalTask.input, repair: {} } }
  assert.doesNotThrow(() => enforceNarrativeShotSequencePrefix({ task: repairTask, result: merged }))
  assert.doesNotThrow(() => enforceNarrativeShotSequencePrefix({ task: repairTask,
    result: { shotMarkdown: merged.shotMarkdown.replace("- 本镜内容：动作2", "- 本镜内容：改正当前镜") } }))
  for (const markdown of [merged.shotMarkdown.replace("- 本镜内容：动作1", "- 本镜内容：擅改旧镜"),
    merged.shotMarkdown.replace("证据“动作1”", "证据“擅改旧关系”"),
    merged.shotMarkdown.replace("### 镜头 01", "### 镜头 09"),
    merged.shotMarkdown.replace("- 本镜内容：动作1", "- 本镜内容： 动作1")]) {
    rejectsPrefix(() => enforceNarrativeShotSequencePrefix({ task: repairTask, result: { shotMarkdown: markdown } }))
  }
})

test("failed single-shot visible output is safely retained in an unpublishable placeholder after the previous prefix", () => {
  const task = taskFor(2), raw = `${pack([1, 2])}\n### 镜头 99｜错误多卡\u2028### 镜头 98｜不能成为正文卡`
  const result = buildNarrativeShotSequenceFailureResult({ task, result: { shotMarkdown: raw } })
  assert.ok(result.shotMarkdown.startsWith(task.input.sequence.previousMarkdown + "\n\n"))
  assert.match(result.shotMarkdown, /### 镜头 02｜动作2\n- 本镜状态：本镜生成未通过，待修复/u)
  assert.equal((result.shotMarkdown.match(/^### 镜头/gmu) ?? []).length, 2)
  const line = result.shotMarkdown.split("\n").find(value => value.startsWith("- 上次未通过正文："))
  assert.equal(JSON.parse(line.slice("- 上次未通过正文：".length)), raw)
  assert.doesNotThrow(() => enforceNarrativeShotSequencePrefix({ task: { ...task, input: { ...task.input, repair: {} } }, result }))
})

test("a failed current placeholder can be replaced with one patch without rewriting prior cards", () => {
  const task = taskFor(2), failure = buildNarrativeShotSequenceFailureResult({ task, result: { shotMarkdown: "不完整的新镜头" } })
  const draft = { version: 1, stage: "shots", markdown: failure.shotMarkdown,
    issues: [{ code: "SHOT_FIELDS_INVALID", path: "shotMarkdown.groups[1].fields", message: "修复本镜占位卡。" }],
    digest: createHash("sha256").update(failure.shotMarkdown).digest("hex") }
  const repairTask = { ...task, input: { ...task.input, repair: { version: 1, sourceTaskId: PREVIOUS_ID,
    rootTaskId: PREVIOUS_ID, attempt: 1, draft } } }
  const result = materializeNarrativeRepairPatch({ task: repairTask, result: { replacements: [{ index: 1, markdown: card(2) }] } })
  assert.doesNotThrow(() => enforceNarrativeShotSequencePrefix({ task: repairTask, result }))
  assert.ok(result.shotMarkdown.startsWith(task.input.sequence.previousMarkdown))
  assert.ok(result.shotMarkdown.endsWith(card(2)))
})

test("failure retention never truncates or pretends an oversized draft is complete", () => {
  assert.equal(buildNarrativeShotSequenceFailureResult({ task: taskFor(), result: { shotMarkdown: "字".repeat(1_000_000) } }), null)
  assert.equal(buildNarrativeShotSequenceFailureResult({ task: { input: {} }, result: {} }), null)
  const first = buildNarrativeShotSequenceFailureResult({ task: taskFor(), result: { shotMarkdown: "截断文本" } })
  assert.match(first.shotMarkdown, /^# 分镜提示词包/u)
  assert.match(first.shotMarkdown, /## 分镜关系线索/u)
  assert.equal((first.shotMarkdown.match(/^### 镜头/gmu) ?? []).length, 1)
})

test("program-derived production counts replace stale mini-package claims while preserving cards and relationships", () => {
  const task = taskFor(3), result = apply(task, pack([3]))
  result.shotMarkdown = result.shotMarkdown.replace("- 原有计划说明。", "- 本次仅1镜，6秒。")
  const rendered = renderNarrativeShotSequenceSummary({ task, result })
  assert.match(rendered.shotMarkdown, /整集目标：3 镜/u)
  assert.match(rendered.shotMarkdown, /本稿镜头数：3 镜/u)
  assert.match(rendered.shotMarkdown, /单镜时长：6 秒/u)
  assert.doesNotMatch(rendered.shotMarkdown, /单镜时长上限/u)
  assert.match(rendered.shotMarkdown, /本稿累计时长：18 秒/u)
  assert.doesNotMatch(rendered.shotMarkdown, /本次仅1镜|已完成/u)
  assert.equal(rendered.shotMarkdown.slice(rendered.shotMarkdown.indexOf("## 分镜关系线索")),
    result.shotMarkdown.slice(result.shotMarkdown.indexOf("## 分镜关系线索")))
  assert.deepEqual(renderNarrativeShotSequenceSummary({ task, result: rendered }), rendered)
  const repairTask = { ...task, input: { ...task.input, repair: {} } }
  assert.doesNotThrow(() => enforceNarrativeShotSequencePrefix({ task: repairTask, result: rendered }))
  const unrelated = { shotMarkdown: "unrelated" }
  assert.equal(renderNarrativeShotSequenceSummary({ task: { input: {} }, result: unrelated }), unrelated)
})

test("production summary adds planned durations instead of multiplying by the maximum", () => {
  const variable = plan.map((entry, index) => ({ ...entry, durationSeconds: [3, 8, 15][index] }))
  const task = taskFor(3, undefined, { shotDurationMilliseconds: 15000, sequence: { ...sequence(3), plan: variable } })
  const rendered = renderNarrativeShotSequenceSummary({ task, result: { shotMarkdown: pack([1, 2, 3]) } })
  assert.match(rendered.shotMarkdown, /单镜时长上限：15 秒/u)
  assert.match(rendered.shotMarkdown, /本稿累计时长：26 秒/u)
})

test("a single-shot package accepts the explicit empty storyboard relationship marker", () => {
  const previous = pack([1])
  const result = apply(taskFor(2, previous), pack([2], undefined, "- 无明确分镜关系"))
  assert.equal(result.shotMarkdown, previous + "\n\n" + card(2))
  rejectsOutput(() => apply(taskFor(2, previous), pack([2], undefined, "- 无明确分镜关系，另有未列条目")))
})
