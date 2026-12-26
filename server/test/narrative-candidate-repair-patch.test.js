import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

import { compileNarrativeRepairPatchInstruction, compileNarrativeRepairPatchContext, materializeNarrativeRepairPatch } from
  "../src/modules/narrative/narrative-candidate-repair-patch.js"
import { NARRATIVE_SUBJECT_RELATIONSHIP_FORMAT } from "../src/modules/narrative/narrative-subject-relationship.js"

const SOURCE_ID = "11111111-1111-4111-8111-111111111111"
const firstCard = "### 镜头 01｜出剑\r\n- 提示词：保持青衣，音效待补。"
const secondCard = "### 镜头 02｜收剑\r\n- 提示词：收剑入鞘。  \r\n- 未命中：此处两个空格也要保留。"
const relationships = "## 分镜关系线索\r\n- 镜头 01｜阿岚 -> 位于 -> 庭院：证据待补"
const original = `# 庭院交锋\r\n\r\n## 生产说明\r\n- 不改本节。\r\n\r\n${relationships}\r\n\r\n## 分镜卡\r\n\r\n${firstCard}\r\n\r\n\n${secondCard}`
const repair = (paths = ["shotMarkdown.groups[0].timeSlices[0].fields"], markdown = original, stage = "shots") => ({
  version: 1, sourceTaskId: SOURCE_ID, rootTaskId: SOURCE_ID, attempt: 1,
  draft: { version: 1, stage, markdown,
    issues: paths.map(path => ({ code: "FIELD_INVALID", path, message: "仅修正指定部分。" })),
    digest: createHash("sha256").update(markdown).digest("hex") }
})
const taskFor = value => ({ type: value.draft.stage === "shots" ? "storyboard-shot-extraction-plan" : "storyboard-subject-extraction-plan",
  input: { schemaVersion: 2, kind: value.draft.stage === "shots" ? "storyboard_shot_extraction" : "storyboard_subject_extraction",
    repair: value } })
const apply = (result, value = repair()) => materializeNarrativeRepairPatch({ task: taskFor(value), result })
const reject = operation => assert.throws(operation, { code: "NARRATIVE_REPAIR_SCOPE_VIOLATION" })

test("local patch instructions replace the full-output protocol and identify only permitted zero-based cards", () => {
  const value = compileNarrativeRepairPatchInstruction(repair())
  assert.match(value, /取代前文整篇 Markdown/u)
  assert.match(value, /零基.*允许值为 \[0\]/u)
  assert.match(value, /不返回 shotMarkdown/u)
  assert.match(value, /relationshipsMarkdown 可省略/u)
  const relationOnly = compileNarrativeRepairPatchInstruction(repair(["shotMarkdown.relationships[0].identity"]))
  assert.match(relationOnly, /replacements 必须为空数组/u)
  assert.match(relationOnly, /必须返回 relationshipsMarkdown/u)
})

test("global errors retain the whole-document protocol and cannot submit a patch", () => {
  for (const path of ["shotMarkdown.count", "shotMarkdown.document", "shotMarkdown.envelope",
    "shotMarkdown.sections", "shotMarkdown.title", "shotMarkdown.groups", "shotMarkdown"]) {
    const value = repair([path])
    assert.equal(compileNarrativeRepairPatchInstruction(value), null)
    reject(() => apply({ replacements: [{ index: 0, markdown: firstCard }] }, value))
  }
  assert.equal(compileNarrativeRepairPatchInstruction(repair(["shotMarkdown.count", "shotMarkdown.groups[0].fields"])), null)
  assert.equal(compileNarrativeRepairPatchInstruction(null), null)
})

test("replacing one card preserves all unmodified bytes, CRLF and separating whitespace", () => {
  const replacement = firstCard.replace("音效待补", "音效：剑锋破空声")
  const value = repair(), before = structuredClone(value)
  const result = apply({ replacements: [{ index: 0, markdown: `\n${replacement}\n\n` }] }, value)
  assert.deepEqual(result, { shotMarkdown: original.replace(firstCard, replacement) })
  assert.ok(result.shotMarkdown.endsWith(secondCard))
  assert.ok(result.shotMarkdown.includes(`\r\n\r\n\n${secondCard}`))
  assert.deepEqual(value, before)
})

test("multiple allowed cards can arrive out of order without reordering the document", () => {
  const value = repair(["shotMarkdown.groups[0].fields", "result.shotMarkdown.groups[1].references"])
  const first = firstCard.replace("音效待补", "音效已补"), second = secondCard.replace("收剑入鞘", "@阿岚收剑入鞘")
  assert.equal(apply({ replacements: [{ index: 1, markdown: second }, { index: 0, markdown: first }] }, value).shotMarkdown,
    original.replace(firstCard, first).replace(secondCard, second))
})

test("relationship-only patches leave every card and surrounding blank line untouched", () => {
  const value = repair(["shotMarkdown.relationships[0].identity"])
  const replacement = relationships.replace("证据待补", "证据“庭院出剑”")
  assert.deepEqual(apply({ replacements: [], relationshipsMarkdown: replacement }, value),
    { shotMarkdown: original.replace(relationships, replacement) })
  reject(() => apply({ replacements: [] }, value))
  reject(() => apply({ replacements: [{ index: 0, markdown: firstCard }], relationshipsMarkdown: replacement }, value))
})

test("a card correction can synchronize the existing relationship section", () => {
  const replacement = firstCard.replace("音效待补", "音效已补"), relation = relationships.replace("证据待补", "证据“剑锋响起”")
  assert.deepEqual(apply({ replacements: [{ index: 0, markdown: replacement }], relationshipsMarkdown: relation }),
    { shotMarkdown: original.replace(firstCard, replacement).replace(relationships, relation) })
})

test("subject card and relationship patching use the same strict contract", () => {
  const source = "# 主体提示词包\n\n## 主体关系线索\n- 阿岚 -> 持有 -> 长剑：修复证据\n\n## 主体卡\n\n" +
    "### 主体 01｜阿岚\n- 名称：阿岚\n- 描述：青衣\n\n### 主体 02｜长剑\n- 名称：长剑\n- 描述：银白直刃"
  const value = repair(["subjectMarkdown.subjects[0].fields"], source, "subjects")
  assert.match(compileNarrativeRepairPatchInstruction(value), /不返回 subjectMarkdown/u)
  assert.deepEqual(apply({ replacements: [{ index: 0, markdown: "### 主体 01｜阿岚\n- 名称：阿岚\n- 描述：青衣青年" }] }, value),
    { subjectMarkdown: source.replace("- 描述：青衣\n", "- 描述：青衣青年\n") })
  const relationRepair = repair(["subjectMarkdown.relationships.syntax"], source, "subjects")
  assert.equal(apply({ replacements: [], relationshipsMarkdown: "## 主体关系线索\n- 阿岚 -> 持有 -> 长剑：证据“右手持剑”" }, relationRepair)
    .subjectMarkdown, source.replace("## 主体关系线索\n- 阿岚 -> 持有 -> 长剑：修复证据", "## 主体关系线索\n- 阿岚 -> 持有 -> 长剑：证据“右手持剑”"))
})

test("relationship repair identifies the exact bad line instead of asking the model to guess from a section-wide syntax error", () => {
  const source = "# 主体提示词包\n\n## 生成说明\n- 保留本节。\n\n## 主体关系线索\n" +
    "- 阿岚 -> 持有 -> 长剑：证据“右手持剑”。\n" +
    "- 阿岚 -> 位于 -> 庭院：证据“走入庭院”“停在石阶”。\n" +
    "- 阿岚 -> 持有 -> 长剑：证据“未闭合\n\n## 主体卡\n\n" +
    "### 主体 01｜阿岚\n- 名称：阿岚\n- 描述：青衣\n\n### 主体 02｜长剑\n- 名称：长剑\n- 描述：直刃\n\n" +
    "### 主体 03｜庭院\n- 名称：庭院\n- 描述：石阶"
  const value = repair(["subjectMarkdown.relationships.syntax"], source, "subjects")
  const context = JSON.parse(compileNarrativeRepairPatchContext(value))
  assert.equal(context.relationshipDiagnostics.length, 1)
  assert.deepEqual(Object.fromEntries(["index", "documentLine", "sectionLine", "path", "markdown"].map(key =>
    [key, context.relationshipDiagnostics[0][key]])), { index: 2, documentLine: 9, sectionLine: 4,
    path: "subjectMarkdown.relationships[2].syntax", markdown: "- 阿岚 -> 持有 -> 长剑：证据“未闭合" })
  assert.match(context.relationshipDiagnostics[0].message, /闭合|引号|unclosed.*delimiter/u)
  assert.ok(context.allowedSections.relationshipsMarkdown.includes("证据“右手持剑”。"), "valid natural punctuation must remain in the unchanged source")
  assert.deepEqual(context.allowedSections.replacements, [])
})

test("repair instructions present the authoritative complete relationship example on its own line", () => {
  const source = "# 主体提示词包\n\n## 主体关系线索\n- 阿岚 -> 持有 -> 长剑：证据缺失\n\n## 主体卡\n" +
    "### 主体 01｜阿岚\n- 名称：阿岚\n### 主体 02｜长剑\n- 名称：长剑"
  const instruction = compileNarrativeRepairPatchInstruction(repair(["subjectMarkdown.relationships.syntax"], source, "subjects"))
  assert.ok(instruction.split("\n").includes(`- ${NARRATIVE_SUBJECT_RELATIONSHIP_FORMAT}`))
  assert.match(instruction, /relationshipDiagnostics/u)
  assert.doesNotMatch(instruction, /关系条目严格按单行格式书写：[^\n]+。证据/u)
})

test("unrelated results and Tasks are passed through for their original materializer", () => {
  const result = { shotMarkdown: original }
  assert.equal(materializeNarrativeRepairPatch({ task: taskFor(repair()), result }), result)
  const noRepair = { replacements: [{ index: 0, markdown: firstCard }] }
  assert.equal(materializeNarrativeRepairPatch({ task: { input: {} }, result: noRepair }), noRepair)
})

test("patch envelopes, indices and item shapes cannot widen local scope", () => {
  for (const result of [
    { replacements: [{ index: 1, markdown: secondCard }] },
    { replacements: [{ index: -1, markdown: firstCard }] },
    { replacements: [{ index: "0", markdown: firstCard }] },
    { replacements: [{ index: 0, markdown: firstCard }, { index: 0, markdown: firstCard }] },
    { replacements: [{ index: 0, markdown: firstCard, extra: true }] },
    { replacements: [{ index: 0, markdown: firstCard }], shotMarkdown: original },
    { replacements: [{ index: 0, markdown: firstCard }], extra: true },
    { replacements: [] }, { relationshipsMarkdown: relationships },
    { replacements: [undefined] }, { replacements: new Array(1) }, { replacements: "invalid" }
  ]) reject(() => apply(result))
  const getter = { get replacements() { throw new Error("must not evaluate an accessor") } }
  reject(() => apply(getter))
})

test("a replacement cannot renumber, relevel, add cards or introduce global sections", () => {
  for (const block of [firstCard.replace("01", "02"), firstCard.replace("01", "1"), firstCard.replace("###", "##"),
    firstCard.replace("镜头", "主体"), `正文在标题前\n${firstCard}`, `${firstCard}\n${secondCard}`,
    `${firstCard}\n### 主体 99｜偷加角色`, `${firstCard}\n## 全局重写\n内容`, `${firstCard}\n# 改写标题`,
    `${firstCard}\n  ## 全局重写`, `${firstCard}\n  ### 镜头 99｜偷加镜头`, "", `${firstCard}\u0000`, "字".repeat(1_000_001)]) {
    reject(() => apply({ replacements: [{ index: 0, markdown: block }] }))
  }
})

test("relationship blocks cannot be inserted, renamed or carry another card/global section", () => {
  const value = repair(["shotMarkdown.relationships.syntax"])
  for (const replacement of [relationships.replace("分镜关系线索", "主体关系线索"),
    `${relationships}\n## 分镜卡\n${firstCard}`, `${relationships}\n${secondCard}`, "", `${relationships}\n# 全局标题`]) {
    reject(() => apply({ replacements: [], relationshipsMarkdown: replacement }, value))
  }
  const source = original.replace(`${relationships}\r\n\r\n`, "")
  const local = repair(["shotMarkdown.groups[0].fields"], source)
  assert.match(compileNarrativeRepairPatchInstruction(local), /必须省略 relationshipsMarkdown/u)
  reject(() => apply({ replacements: [{ index: 0, markdown: firstCard }], relationshipsMarkdown: relationships }, local))
  assert.throws(() => compileNarrativeRepairPatchInstruction(repair(["shotMarkdown.relationships.syntax"], source)),
    { code: "NARRATIVE_REPAIR_SCOPE_VIOLATION" })
  for (const ambiguous of [
    original.replace("## 分镜关系线索", "## 分镜关系线索｜补充"),
    original.replace("## 分镜卡", `${relationships}\n\n## 分镜卡`)
  ]) assert.throws(() => compileNarrativeRepairPatchInstruction(
    repair(["shotMarkdown.relationships.syntax"], ambiguous)), { code: "NARRATIVE_REPAIR_SCOPE_VIOLATION" })
})

test("unknown local indices, stage mismatches and malformed repair envelopes never accept patches", () => {
  assert.equal(compileNarrativeRepairPatchInstruction(repair(["shotMarkdown.groups[99].fields"])), null)
  reject(() => apply({ replacements: [{ index: 99, markdown: firstCard }] }, repair(["shotMarkdown.groups[99].fields"])))
  const task = taskFor(repair())
  reject(() => materializeNarrativeRepairPatch({ task: { ...task, type: "narrative-structured-plan" },
    result: { replacements: [{ index: 0, markdown: firstCard }] } }))
  reject(() => materializeNarrativeRepairPatch({ task: { ...task, input: { ...task.input, repair: { invalid: true } } },
    result: { replacements: [{ index: 0, markdown: firstCard }] } }))
})
