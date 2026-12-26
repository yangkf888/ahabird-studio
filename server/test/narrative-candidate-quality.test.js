import { materializeNarrativeRepairPatch } from "../src/modules/narrative/narrative-candidate-repair-patch.js"
import { materializeNarrativeShotSequence } from "../src/modules/narrative/narrative-shot-sequence.js"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"
import { createNarrativeCandidateDraft, readNarrativeCandidateDraft, compileNarrativeRepairInstruction,
  enforceNarrativeRepairScope, readNarrativeRepair } from "../src/modules/narrative/narrative-candidate-quality.js"
import { materializeNarrativeShotMarkdown } from "../src/modules/narrative/narrative-shot-markdown.js"
import { readNarrativeCandidateDraft as readSharedDraft, readNarrativeRepair as readSharedRepair } from "../src/shared/narrative-candidate-draft.js"

const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]

test("subject relationship drafts retain concrete line diagnostics and individual issue paths", () => {
  const task = { type: "storyboard-subject-extraction-plan", input: { schemaVersion: 2, kind: "storyboard_subject_extraction",
    source: { existingSubjects: [{ name: "庭院" }] } } }
  const subjectMarkdown = "# 主体提示词包\n\n## 主体关系线索\n" +
    "- 阿岚 -> 持有 -> 长剑：证据“右手持剑”。\n" +
    "- 阿岚 -> 持有 -> 长剑：证据“未闭合\n" +
    "- 阿岚 -> 位于 -> 未登记的地方：证据：正文只出现庭院。\n\n## 主体卡\n" +
    "### 主体 01｜阿岚\n- 名称：阿岚\n### 主体 02｜长剑\n- 名称：长剑"
  const draft = createNarrativeCandidateDraft({ task, result: { subjectMarkdown }, validationError: {
    path: "subjectMarkdown.relationships.syntax" } })
  assert.deepEqual(draft.issues.map(item => item.path), ["subjectMarkdown.relationships[1].syntax", "subjectMarkdown.relationships[2].identity"])
  assert.match(draft.issues[0].message, /第 5 行/u)
  assert.match(draft.issues[0].message, /unclosed|闭合/u)
  assert.match(draft.issues[1].message, /第 6 行.*未登记的地方/u)
  assert.deepEqual(readSharedDraft(draft), draft)
})

test("many invalid relationships retain the whole rejected manuscript within the draft report limit", () => {
  const task = { type: "storyboard-subject-extraction-plan", input: { schemaVersion: 2, kind: "storyboard_subject_extraction", source: { existingSubjects: [] } } }
  const subjectMarkdown = "# 主体提示词包\n\n## 主体关系线索\n" + Array.from({ length: 6001 }, () =>
    "- 阿岚 -> 持有 -> 未登记物：证据：确认稿中的物件。").join("\n") + "\n\n## 主体卡\n### 主体 01｜阿岚\n- 名称：阿岚"
  const draft = createNarrativeCandidateDraft({ task, result: { subjectMarkdown }, validationError: { path: "subjectMarkdown.relationships.identity" } })
  assert.equal(draft.issues.length, 6000)
  assert.equal(draft.markdown, subjectMarkdown)
  assert.deepEqual(readSharedDraft(draft), draft)
})
const subjects = [{ id: ids[0], name: "阿岚", type: "character" }, { id: ids[1], name: "旧庭院", type: "scene" }]
const taskFor = (count = 2, names = subjects) => ({ type: "storyboard-shot-extraction-plan", input: {
  kind: "storyboard_shot_extraction", schemaVersion: 2, targetShotCount: count, shotDurationMilliseconds: 6000,
  source: { subjects: names, outputRatio: "16:9" }
} })
const directions = (actor = "阿岚", scene = "旧庭院") => `景别：中景
运镜：缓推
镜头角度：平视
前景：无
画面内容：@${actor}站在@${scene}中
人物动作：右手收紧
表情/情绪：眉心轻皱
光线光影：西侧窗光
台词/OS：无
音效：环境风声
下一镜衔接：保持右手与站位`
const group = (index, { duration = 6, actor = "阿岚", scene = "旧庭院", style = "3D国风，青灰布料与一致光向" } = {}) => `### 镜头 ${String(index).padStart(2, "0")}｜守候${index}
- 画幅：16:9
- 场次：场次01
- 地点：庭院门边
- 时长：${duration} 秒
- 运镜：缓推
- 旁白/对白：无
- 出场主体：${actor}、${scene}
- 绑定主体：${actor}、${scene}
- 画面描述：守住院门。
- 生成提示词：
  画面风格：${style}

${(duration < 5 ? [[0, duration]] : [[0, 3], [3, duration]]).map(([start, end]) => `  ${start}.0s-${end}.0s：\n${directions(actor, scene).split("\n").map(line => `  ${line}`).join("\n")}`).join("\n\n")}
- 负面约束：避免穿模。
- 连续性提醒：保持右手持物状态。`
const markdown = (count = 2, options = {}) => `# 分镜提示词包｜守院

## 生产说明
- 连续性注意：保持站位。

## 分镜关系线索
- 镜头 01｜${options.actor ?? "阿岚"} -> 位于 -> ${options.scene ?? "旧庭院"}：证据“守住院门”

## 分镜卡

${Array.from({ length: count }, (_, index) => group(index + 1, options)).join("\n\n")}`
const materialize = (task, value) => ({ kind: "storyboard_shot_extraction", schemaVersion: 2,
  document: materializeNarrativeShotMarkdown({ markdown: value, canonicalSubjects: task.input.source.subjects,
    outputRatio: task.input.source.outputRatio, targetShotCount: task.input.targetShotCount }) })
const draftFor = (task, value, validationError) => createNarrativeCandidateDraft({ task, result: { shotMarkdown: value },
  ...(validationError ? { validationError } : { materialized: materialize(task, value) }) })
const repairFor = draft => ({ version: 1, sourceTaskId: ids[0], rootTaskId: ids[1], attempt: 1, draft })
const scopeTask = (task, draft) => ({ ...task, input: { ...task.input, repair: repairFor(draft) } })
const rejectsScope = operation => assert.throws(operation, { code: "NARRATIVE_REPAIR_SCOPE_VIOLATION" })

test("valid schema2 shots return no repair draft and unsupported task schemas are ignored", () => {
  const task = taskFor(), source = markdown()
  assert.equal(draftFor(task, source), null)
  assert.equal(createNarrativeCandidateDraft({ task: { ...task, input: { ...task.input, schemaVersion: 1 } },
    result: { shotMarkdown: source }, validationError: new Error("invalid") }), null)
  assert.equal(createNarrativeCandidateDraft({ task, result: { shotMarkdown: "x".repeat(1_000_001) }, validationError: new Error("invalid") }), null)
  assert.equal(createNarrativeCandidateDraft({ task, result: { shotMarkdown: "bad\u0000value" }, validationError: new Error("invalid") }), null)
})

test("a nine-shot response for a ten-shot task is retained with a count diagnosis rather than accepted", () => {
  const task = taskFor(10), value = markdown(9)
  let validationError
  try { materialize(task, value) } catch (error) { validationError = error }
  assert.equal(validationError.path, "shotMarkdown.count")
  const draft = draftFor(task, value, validationError)
  assert.equal(draft.stage, "shots")
  assert.equal(draft.markdown, value)
  assert.equal(draft.issues[0].code, "SHOT_COUNT_MISMATCH")
  assert.match(draft.issues[0].message, /9.*10/u)
  assert.equal(draft.digest, createHash("sha256").update(value).digest("hex"))
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scopeTask(task, draft), result: { shotMarkdown: markdown(10) } }))
})

test("a sequenced duration repair names the planned shot length rather than treating the cap as exact", () => {
  const base = taskFor(), task = { ...base, input: { ...base.input,
    sequence: { plan: [3, 5].map((durationSeconds, index) => ({ title: `镜头${index + 1}`,
      sceneTitle: "庭院", visualTask: "守住院门", entryState: "院门外", exitState: "院门内", durationSeconds })) } } }
  const draft = createNarrativeCandidateDraft({ task, result: { shotMarkdown: markdown() },
    validationError: { path: "shotMarkdown.groups[0].duration" } })
  assert.equal(draft.issues[0].code, "SHOT_DURATION_MISMATCH")
  assert.match(draft.issues[0].message, /3 秒（单镜上限 6 秒）/u)
})

test("quality checks locate missing style, director fields and exact requested duration", () => {
  const task = taskFor(), value = markdown().replace("画面风格：3D国风，青灰布料与一致光向", "画面风格：同上")
    .replace("  音效：环境风声\n", "")
  const draft = draftFor(task, value)
  assert.deepEqual(draft.issues.map(item => [item.code, item.path]), [
    ["SHOT_STYLE_PREFIX_MISSING", "shotMarkdown.groups[0].stylePrefix"],
    ["SHOT_DIRECTOR_FIELDS_MISSING", "shotMarkdown.groups[0].timeSlices[0].fields"]
  ])
  const shorter = draftFor(taskFor(1), markdown(1, { duration: 3 }))
  assert.equal(shorter.issues[0].code, "SHOT_DURATION_MISMATCH")
  assert.equal(shorter.issues[0].path, "shotMarkdown.groups[0].duration")
  const duplicate = draftFor(task, markdown().replace("  音效：环境风声", "  音效：环境风声\n  音效：完全静音"))
  assert.equal(duplicate.issues[0].code, "SHOT_DIRECTOR_FIELDS_DUPLICATE")
  assert.equal(duplicate.issues[0].path, "shotMarkdown.groups[0].timeSlices[0].fields")
})

test("reference checks compare explicit canonical mentions and bindings without guessing scene actions", () => {
  const task = taskFor(1)
  const unbound = markdown(1).replace("- 绑定主体：阿岚、旧庭院", "- 绑定主体：阿岚")
  assert.equal(draftFor(task, unbound).issues[0].code, "SHOT_REFERENCE_UNBOUND")
  const noMention = markdown(1).replaceAll("@旧庭院", "旧庭院")
  assert.equal(draftFor(task, noMention).issues[0].code, "SHOT_BOUND_SUBJECT_UNREFERENCED")
  const unknown = markdown(1).replace("@阿岚站在", "@陌生人 @阿岚站在")
  assert.equal(draftFor(task, unknown).issues[0].code, "SHOT_REFERENCE_UNBOUND")
  const namedSubjects = [{ ...subjects[0], name: "阿岚 青衣" }, subjects[1]]
  assert.equal(draftFor(taskFor(1, namedSubjects), markdown(1, { actor: "阿岚 青衣" })), null)
  const english = [{ ...subjects[0], name: "Ann" }, subjects[1]]
  const value = markdown(1, { actor: "Ann" }).replaceAll("@Ann站在", "@Anna站在")
  assert.ok(draftFor(taskFor(1, english), value).issues.some(item => item.code === "SHOT_REFERENCE_UNBOUND"))
})

test("materializer failures remain actionable while their private messages never become diagnostic text", () => {
  const task = taskFor(), value = markdown().replace("3.0s-6.0s：", "3.0s-5.0s：")
  let validationError
  try { materialize(task, value) } catch (error) { validationError = error }
  const draft = draftFor(task, value, validationError)
  assert.equal(draft.issues[0].code, "SHOT_TIMELINE_COVERAGE")
  assert.equal(draft.issues[0].path, "shotMarkdown.groups[0].timeline.coverage")
  const malformed = draftFor(task, markdown(), { path: "PRIVATE_NAME\nSECRET", message: "PRIVATE_CONTENT" })
  assert.equal(malformed.issues[0].path, "shotMarkdown.document")
  assert.doesNotMatch(JSON.stringify(malformed.issues), /PRIVATE|SECRET/u)
})

test("repair bindings validate source identities and the two-attempt ceiling before prompt compilation", () => {
  const draft = draftFor(taskFor(), markdown(), { path: "shotMarkdown.count" })
  assert.deepEqual(readNarrativeRepair(repairFor(draft)), repairFor(draft))
  for (const patch of [{ version: 2 }, { sourceTaskId: "bad" }, { rootTaskId: "bad" }, { attempt: 0 }, { attempt: 3 }, { extra: true }]) {
    assert.throws(() => readNarrativeRepair({ ...repairFor(draft), ...patch }), { code: "NARRATIVE_CANDIDATE_DRAFT_INVALID" })
  }
  assert.equal(enforceNarrativeRepairScope({ task: taskFor(), result: { shotMarkdown: markdown() } }), undefined)
})

test("persisted drafts require exact shape, nonempty issues and an intact Markdown digest", () => {
  const draft = draftFor(taskFor(), markdown(), { path: "shotMarkdown.count" })
  assert.deepEqual(readNarrativeCandidateDraft(JSON.parse(JSON.stringify(draft))), draft)
  assert.equal(readNarrativeCandidateDraft, readSharedDraft)
  assert.equal(readNarrativeRepair, readSharedRepair)
  assert.deepEqual(readSharedRepair(repairFor(draft)), repairFor(draft))
  for (const patch of [{ markdown: `${draft.markdown}changed` }, { issues: [] }, { extra: true },
    { issues: [{ ...draft.issues[0], path: "subjectMarkdown.count" }] }, { digest: "0".repeat(64) }]) {
    assert.throws(() => readNarrativeCandidateDraft({ ...draft, ...patch }), { code: "NARRATIVE_CANDIDATE_DRAFT_INVALID" })
  }
})

test("local shot repair changes only its diagnosed block and synchronized relationships", () => {
  const task = taskFor(), original = markdown().replace("  音效：环境风声\n", "")
  const draft = draftFor(task, original), repaired = markdown(), scoped = scopeTask(task, draft)
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scoped, result: { shotMarkdown: repaired } }))
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scoped,
    result: { shotMarkdown: repaired.replace("证据“守住院门”", "证据“院门前站定”") } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scoped, result: { shotMarkdown: repaired.replace("守候2", "OTHER_SHOT_CHANGED") } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scoped, result: { shotMarkdown: repaired.replace("- 连续性注意：保持站位。", "- 连续性注意：重写全片。") } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scoped, result: { shotMarkdown: markdown(3) } }))
  const titleDraft = draftFor(task, markdown(), { path: "shotMarkdown.groups[0].title" })
  rejectsScope(() => enforceNarrativeRepairScope({ task: scopeTask(task, titleDraft), result: { shotMarkdown: markdown().replace("守候2", "CHANGED") } }))
})

test("a relationship-only repair cannot edit any shot content and format repairs may restructure", () => {
  const task = taskFor(), original = markdown()
  const draft = draftFor(task, original, { path: "shotMarkdown.relationships[0].identity" })
  const scoped = scopeTask(task, draft)
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scoped,
    result: { shotMarkdown: original.replace("-> 位于 ->", "-> 驻守 ->") } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scoped, result: { shotMarkdown: original.replace("右手收紧", "左手松开") } }))
  const global = draftFor(task, original, { path: "result.shotMarkdown.envelope" })
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scopeTask(task, global), result: { shotMarkdown: markdown(3) } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scopeTask(task, global), result: { shotMarkdown: original, extra: true } }))
})

const subjectMarkdown = `# 主体正典库｜守院

## 生成说明
- 使用两张主体卡。

## 复用主体
（无）

## 主体关系线索
- 阿岚 -> 位于 -> 旧庭院：证据“守住院门”

## 主体卡
### 主体 01｜角色｜阿岚
- 类型：角色
- 名称：阿岚
- 描述：青衣角色。
- 标签：主角
- 证据：原稿角色。
- 关联场次：场次01

### 主体 02｜场景｜旧庭院
- 类型：场景
- 名称：旧庭院
- 描述：旧院门。
- 生成提示词：场景综合设定板。
- 标签：核心空间
- 证据：原稿地点。
- 关联场次：场次01`

test("subject prompt failures identify the specific card and protect other cards during repair", () => {
  const task = { type: "storyboard-subject-extraction-plan", input: { schemaVersion: 2, kind: "storyboard_subject_extraction" } }
  const draft = createNarrativeCandidateDraft({ task, result: { subjectMarkdown }, validationError: { path: "subjectMarkdown.cards.prompt" } })
  assert.equal(draft.stage, "subjects")
  assert.equal(draft.issues[0].path, "subjectMarkdown.subjects[0].fields")
  const fixed = subjectMarkdown.replace("- 描述：青衣角色。", "- 描述：青衣角色。\n- 生成提示词：角色综合设定板。")
  assert.doesNotThrow(() => enforceNarrativeRepairScope({ task: scopeTask(task, draft), result: { subjectMarkdown: fixed } }))
  rejectsScope(() => enforceNarrativeRepairScope({ task: scopeTask(task, draft), result: { subjectMarkdown: fixed.replace("旧院门。", "全新场景。") } }))
  const request = compileNarrativeRepairInstruction({ repair: repairFor(draft) })
  assert.match(request, /第 1 个主体卡块/u)
  assert.match(request, /"subjectMarkdown":"完整修复后Markdown"/u)
  assert.ok(request.includes(JSON.stringify(subjectMarkdown).slice(1, -1)))
  assert.throws(() => compileNarrativeRepairInstruction({ repair: { ...repairFor(draft), attempt: 3 } }), { code: "NARRATIVE_CANDIDATE_DRAFT_INVALID" })
  assert.throws(() => enforceNarrativeRepairScope({ task: scopeTask(taskFor(), draft), result: { shotMarkdown: markdown() } }), { code: "NARRATIVE_CANDIDATE_DRAFT_INVALID" })
})

test("a sequenced shot binds a canonical character explicitly referenced in a window silhouette", () => {
  const actor = { id: "33333333-3333-4333-8333-333333333333", name: "万红炉", type: "character" }
  const base = taskFor(1, [...subjects, actor])
  const plan = [{ title: "守候", sceneTitle: "庭院", visualTask: "守住院门", entryState: "站立", exitState: "转身" }]
  const task = { ...base, input: { ...base.input, sequence: { version: 1, plan, index: 1, previousTaskId: null, previousMarkdown: null } } }
  const mini = markdown(1).replace("画面内容：", "画面内容：窗纸上映出@万红炉切肉的剪影。")
  const value = materializeNarrativeShotSequence({ task, result: { shotMarkdown: mini } }).shotMarkdown
  assert.equal(value, mini.replace("- 绑定主体：阿岚、旧庭院", "- 绑定主体：阿岚、旧庭院、万红炉"))
  assert.equal(draftFor(task, value), null)
  const draft = draftFor(task, mini)
  const repaired = materializeNarrativeRepairPatch({ task: scopeTask(task, draft),
    result: { replacements: [{ index: 0, markdown: mini.slice(mini.indexOf("### 镜头")) }] } })
  assert.equal(repaired.shotMarkdown, value)
  assert.deepEqual(materialize(task, value).document.groups[0].linkedSubjectIds, [...ids, actor.id])
  const unknown = mini.replace("@万红炉", "@陌生人")
  const rejected = materializeNarrativeShotSequence({ task, result: { shotMarkdown: unknown } }).shotMarkdown
  assert.equal(draftFor(task, rejected).issues[0].code, "SHOT_REFERENCE_UNBOUND")
})
