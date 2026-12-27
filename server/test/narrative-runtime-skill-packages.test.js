import test from "node:test"
import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { NARRATIVE_RUNTIME_SKILL_ROOT, loadNarrativeRuntimeSkillPackages, compilePackagedNarrativeInstruction as instruction,
  compilePackagedNarrativeUserMessage as user } from "../src/modules/structured-generation/narrative-runtime-skill-packages.js"
import { compileNarrativeScriptInstruction, narrativeScriptGenres } from "../src/modules/narrative/narrative-script-method.js"
import { compileNarrativeSubjectInstruction, compileNarrativeSubjectUserMessage, narrativeSubjectOptions } from "../src/modules/narrative/narrative-subject-method.js"
import { compileNarrativeShotInstruction, compileNarrativeShotUserMessage, narrativeShotOptions } from "../src/modules/narrative/narrative-shot-method.js"

const shotPins = JSON.parse(readFileSync(new URL("./fixtures/studio-shot-profiles.json", import.meta.url), "utf8")).runtime
const revisions = { script: "builtin-narrative-script-v1.7.1", subject: "builtin-narrative-subject-v1.9.1", shot: "builtin-narrative-shot-v1.11.1" }
const shotBase = { shotTemplateId: "seedance_standard", stylePresetId: "custom", pacing: "compact", shotDurationSeconds: 5, targetShotCount: 0, outputRatio: "9:16" }
const subjectBase = { subjectTemplateId: "balanced_canon", stylePresetId: "custom", subjectDensity: "auto", subjectRerunMode: "fill_missing" }
const sources = { title: "雨夜航图", scriptMarkdown: "\n 青禾握着铜铃推门，与夜航员核对航图。\n\n", visualAnchors: ["青禾握着铜铃"], existingSubjects: [],
  subjects: [{ id: "11111111-1111-4111-8111-111111111111", type: "character", name: "青禾", description: "核对航图的调查者。", tags: [], contextScenes: [] }], sceneOutline: [], subjectRelationships: [] }

test("published runtime package bytes remain pinned independently of editable legacy builders and registry digests", () => {
  const baseline = JSON.parse(readFileSync(new URL("./fixtures/narrative-runtime-package-baseline.json", import.meta.url), "utf8"))
  const packages = loadNarrativeRuntimeSkillPackages()
  const expected = baseline.packages.map(original => {
    if (original.stage !== "shot") return original
    assert.equal(original.revision, "builtin-narrative-shot-v1.9.0")
    return { stage: "shot", ...shotPins.find(pin => pin.revision === "builtin-narrative-shot-v1.9.1") }
  })
  assert.deepEqual(packages.filter(item => item.stage === "shot").map(({ revision, packageDigest, packageName }) =>
    ({ revision, packageDigest, packageName })), shotPins)
  for (const original of expected) {
    const current = packages.find(item => item.stage === original.stage && item.revision === original.revision)
    assert.ok(current, `Historical runtime package missing: ${original.stage}@${original.revision}`)
    assert.equal(current.packageName, original.packageName)
    assert.equal(current.packageDigest, original.packageDigest, "A method change needs a new revision")
  }
  assert.equal(packages.find(item => item.stage === "shot" && item.revision === revisions.shot)?.packageName,
    "narrative-shot-runtime-1-11-1")
})

test("all script genres and modes and every subject option combination preserve exact original instruction and user-message bytes", () => {
  for (const scriptGenre of narrativeScriptGenres) for (const extractionMode of ["scene", "rhythm", "relationship"]) {
    const input = { scriptGenre, extractionMode }
    assert.equal(instruction("script", input, revisions.script), compileNarrativeScriptInstruction(input, revisions.script))
  }
  let count = 0
  for (const subjectTemplateId of narrativeSubjectOptions.templates) for (const stylePresetId of narrativeSubjectOptions.styles)
    for (const subjectDensity of narrativeSubjectOptions.densities) for (const subjectRerunMode of narrativeSubjectOptions.rerunModes) {
      const input = { subjectTemplateId, stylePresetId, subjectDensity, subjectRerunMode }
      assert.equal(instruction("subject", input, revisions.subject), compileNarrativeSubjectInstruction(input, revisions.subject))
      assert.equal(user("subject", { ...input, ...sources }, revisions.subject), compileNarrativeSubjectUserMessage({ ...input, ...sources }, revisions.subject))
      count++
    }
  assert.ok(count > 100)
})

test("shot duration/template/style matrix, scalar boundaries and mixed combat routing remain byte-equivalent", () => {
  let index = 0
  for (const shotTemplateId of narrativeShotOptions.templates) for (const stylePresetId of narrativeShotOptions.styles) for (let shotDurationSeconds = 1; shotDurationSeconds <= 30; shotDurationSeconds++) {
    const input = { shotTemplateId, stylePresetId, shotDurationSeconds, targetShotCount: [0, 1, 500][index % 3],
      pacing: narrativeShotOptions.pacings[index % 2], outputRatio: narrativeShotOptions.ratios[index % 5] }
    assert.equal(instruction("shot", input, revisions.shot), compileNarrativeShotInstruction(input, revisions.shot))
    assert.equal(user("shot", { ...input, ...sources }, revisions.shot), compileNarrativeShotUserMessage({ ...input, ...sources }, revisions.shot))
    index++
  }
  assert.equal(index, 1800)
  for (let targetShotCount = 0; targetShotCount <= 500; targetShotCount++) {
    const input = { ...shotBase, targetShotCount }
    assert.equal(instruction("shot", input, revisions.shot), compileNarrativeShotInstruction(input, revisions.shot))
  }
  const scenes = ["两人徒手搏击。", "挥剑交锋。", "斗法释放法相。", "多人围攻。", "空中追击。", "反击翻盘。", "时间倒流。"]
  for (let mask = 0; mask < 128; mask++) {
    const combatSourceText = scenes.filter((_, index) => mask & 1 << index).join("\n")
    assert.equal(instruction("shot", shotBase, revisions.shot, { combatSourceText }), compileNarrativeShotInstruction(shotBase, revisions.shot, { combatSourceText }))
  }
})

test("current shot runtime instructions keep each outlined scene as one full-duration video shot", () => {
  const compiled = instruction("shot", { ...shotBase, shotDurationSeconds: 30 }, revisions.shot)
  assert.match(compiled, /确认剧本有非空场次纲要时，每个场次恰好生成一个分镜/u)
  assert.match(compiled, /本次每镜精确为 30 秒/u)
  assert.match(compiled, /不能拆段接续/u)
  assert.doesNotMatch(compiled, /按真实工具能力拆段接续|长镜头仍需后续片段计划/u)
})

test("current options remain strict while historical profiles use their untouched compiler", () => {
  for (const [stage, input] of [["script", { scriptGenre: "not-a-genre", extractionMode: "scene" }], ["subject", { ...subjectBase, subjectDensity: "invalid" }],
    ["shot", { ...shotBase, shotDurationSeconds: 31 }], ["shot", { ...shotBase, targetShotCount: 501 }], ["shot", { ...shotBase, outputRatio: "2:3" }]])
    assert.throws(() => instruction(stage, input, revisions[stage]), TypeError)
  assert.equal(instruction("script", {}, "builtin-narrative-script-v1.5.0"), null)
  assert.equal(user("subject", {}, "builtin-narrative-subject-v1.7.1"), null)
  assert.equal(instruction("shot", {}, "builtin-narrative-shot-v1.8.1"), null)
  assert.equal(instruction("shot", {}, "builtin-narrative-shot-v1.9.1"), null)
})

test("the immutable package loader rejects modified, missing, extra and symlink resources", t => {
  const root = mkdtempSync(path.join(tmpdir(), "ahabird-method-packages-")); t.after(() => rmSync(root, { recursive: true, force: true }))
  const copy = path.join(root, "packages")
  const restore = () => { rmSync(copy, { recursive: true, force: true }); cpSync(NARRATIVE_RUNTIME_SKILL_ROOT, copy, { recursive: true }) }
  restore(); assert.equal(loadNarrativeRuntimeSkillPackages(copy).length, 13)
  const file = path.join(copy, "narrative-script-runtime-1-7-0/references/variants.json")
  writeFileSync(file, readFileSync(file, "utf8") + " ")
  assert.throws(() => loadNarrativeRuntimeSkillPackages(copy), /digest/u)
  restore(); rmSync(file); assert.throws(() => loadNarrativeRuntimeSkillPackages(copy), /digest/u)
  restore(); writeFileSync(path.join(copy, "extra.txt"), "extra"); assert.throws(() => loadNarrativeRuntimeSkillPackages(copy), /unregistered/u)
  restore(); rmSync(file); symlinkSync(path.join(NARRATIVE_RUNTIME_SKILL_ROOT, "narrative-script-runtime-1-7-0/references/variants.json"), file)
  assert.throws(() => loadNarrativeRuntimeSkillPackages(copy), /symbolic/u)
  const entries = loadNarrativeRuntimeSkillPackages()
  assert.throws(() => { entries[0].variants.genres.general = "mutable" }, TypeError)
  assert.equal(entries[0].provenance.packageDigest, entries[0].packageDigest)
})

test("the Studio script stage uses the current packaged method, not a compatibility builder", t => {
  const server = fileURLToPath(new URL("../", import.meta.url)), root = mkdtempSync(path.join(tmpdir(), "ahabird-provider-packages-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(path.join(server, "src"), path.join(root, "src"), { recursive: true })
  writeFileSync(path.join(root, "package.json"), '{"type":"module"}')
  symlinkSync(path.join(server, "node_modules"), path.join(root, "node_modules"), "dir")
  const script = `import {prepareStage} from './src/local/plans.js';
import {directorRevisions, compilePackagedNarrativeInstruction} from './src/modules/structured-generation/narrative-runtime-methods.js';
import assert from 'node:assert/strict';
const source = {id:'approved',chapter:1,stage:'source',adopted:true,title:'原文'};
const work = {
  stageInfo: () => ({p:{title:'航图',projectType:'comic'},label:'正式剧本'}),
  list: () => [source],
  writingData: () => null,
  revision: () => ({body:'青禾核对航图。'})
};
const stage = prepareStage(work, 'demo', {stage:'script',chapter:1,genre:'general',extractionMode:'scene'});
const expected = compilePackagedNarrativeInstruction('script',{scriptGenre:'general',extractionMode:'scene'},directorRevisions.script);
assert.ok(expected && stage.system.startsWith(expected));
assert.match(stage.prompt,/青禾核对航图/u);
assert.deepEqual(stage.sourceIds,['approved']);
const plan = {version:1,episodeCount:2,targetDurationSeconds:60,shotDurationSeconds:10,targetShotCount:6,plannedDurationSeconds:60};
const planned = prepareStage({...work,writingData:()=>({episode:{plan,ratio:'9:16'}})}, 'demo', {stage:'script',chapter:1});
const expectedPlanned = compilePackagedNarrativeInstruction('script',{scriptGenre:'general',extractionMode:'scene'},directorRevisions.plannedScript);
assert.ok(expectedPlanned && planned.system.startsWith(expectedPlanned));
assert.match(planned.prompt,/"targetShotCount":6/u);
process.stdout.write(stage.system);`
  const run = () => spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024 })
  const baseline = run(); assert.equal(baseline.status, 0, baseline.stderr)
  const legacy = path.join(root, "src/modules/narrative/narrative-script-method.js")
  writeFileSync(legacy, readFileSync(legacy, "utf8").replace("你是漫剧剧本提取器。", "LEGACY_CURRENT_METHOD_CHANGED。"))
  const migrated = run(); assert.equal(migrated.status, 0, migrated.stderr); assert.equal(migrated.stdout, baseline.stdout)
  rmSync(path.join(root, "src/modules/structured-generation/narrative-runtime-skill-packages/narrative-script-runtime-1-7-2/references/variants.json"))
  const missing = run(); assert.notEqual(missing.status, 0); assert.match(missing.stderr, /digest|resource|package/u)
})


test("v1.10 runtime bytes stay pinned while v1.11 removes mechanical short-slice quotas", () => {
 const packages = loadNarrativeRuntimeSkillPackages()
 const previous = packages.find(item => item.revision === "builtin-narrative-shot-v1.10.1")
 assert.equal(previous.packageDigest, shotPins.find(pin => pin.revision === previous.revision).packageDigest)
 const input = { ...shotBase, shotDurationSeconds: 30 }
 assert.equal(instruction("shot", input, previous.revision), compileNarrativeShotInstruction(input, previous.revision))
 assert.equal(user("shot", { ...input, ...sources }, previous.revision), compileNarrativeShotUserMessage({ ...input, ...sources }, previous.revision))
 assert.match(instruction("shot", input, previous.revision), /拆成4-8个连续内部时间片/u)
 assert.doesNotMatch(instruction("shot", input, revisions.shot), /拆成4-8个连续内部时间片/u)
})
