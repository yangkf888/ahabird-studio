import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

import {
  createBuiltinInstructionProfileRegistry,
  createInstructionProfileRegistry
} from "../src/modules/structured-generation/instruction-profile-registry.js"

const canonicalize = (value) => Array.isArray(value)
  ? value.map(canonicalize)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]))
    : value
const digest = (value) => createHash("sha256")
  .update(JSON.stringify(canonicalize(value)), "utf8").digest("hex")

test("builtin Instruction Profiles resolve exact compatible execution snapshots", () => {
  const registry = createBuiltinInstructionProfileRegistry()
  const cases = [
    { profileKey: "creative_strategy.analysis", ownerKind: "creative_strategy",
      inputKind: "brief", resultKind: "creative_strategy", locale: "en" },
    { profileKey: "creative_rewrite.variants", ownerKind: "creative_rewrite",
      inputKind: "task_variant", resultKind: "creative_rewrite", locale: "zh-CN" },
    { profileKey: "creative_rewrite.tuning", ownerKind: "creative_rewrite",
      inputKind: "custom_agent", resultKind: "creative_rewrite", locale: "zh-CN" },
    { profileKey: "viral_remake.analysis", ownerKind: "viral_remake",
      inputKind: "viral_remake", resultKind: "viral_remake", locale: "zh-CN" }
  ]
  for (const input of cases) {
    const profile = registry.resolve({ ...input, revision: "builtin-v1",
      inputSchemaVersion: 1, resultSchemaVersion: 1 })
    const { contentDigest, executionSnapshot, ...canonicalProfile } = profile
    assert.equal(contentDigest, digest(canonicalProfile))
    assert.match(contentDigest, /^[0-9a-f]{64}$/u)
    assert.equal(profile.compilerRevision, "instruction-compiler-v1")
    assert.ok(Object.isFrozen(profile))
    assert.ok(Object.isFrozen(profile.inputKinds))
    assert.ok(Object.isFrozen(profile.locales))
    assert.ok(Object.isFrozen(executionSnapshot))
    assert.deepEqual(executionSnapshot, { profileKey: profile.profileKey, revision: "builtin-v1",
      contentDigest, compilerRevision: "instruction-compiler-v1" })
    assert.doesNotMatch(profile.instruction, /provider|credential|pricing/iu)
  }
})

test("Narrative Script resolves the exact Forge recipe and V2 compiler snapshot", () => {
  const profile = createBuiltinInstructionProfileRegistry().resolve({ profileKey: "narrative.storyboard-script",
    revision: "builtin-narrative-script-v1.5.0", ownerKind: "storyboard_script_extraction",
    inputKind: "adaptation_episode", inputSchemaVersion: 2, resultKind: "storyboard_script_extraction",
    resultSchemaVersion: 1, locale: "zh-CN" })
  assert.match(profile.instruction, /原文边界与制作稿定位/u)
  assert.equal(profile.executionSnapshot.revision, "builtin-narrative-script-v1.5.0")
  assert.match(profile.contentDigest, /^[a-f0-9]{64}$/u)
})

const profile = (changed = {}) => ({
  profileKey: "fixture.default",
  revision: "fixture-v1",
  status: "active",
  ownerKind: "fixture_owner",
  inputKinds: ["first", "second"],
  inputSchemaVersion: 1,
  resultKind: "fixture_result",
  resultSchemaVersion: 1,
  locales: ["zh-CN", "en"],
  compilerRevision: "instruction-compiler-v1",
  instruction: "Return only the exact fixture result.",
  ...changed
})
const request = Object.freeze({ profileKey: "fixture.default", revision: "fixture-v1",
  ownerKind: "fixture_owner", inputKind: "first", inputSchemaVersion: 1,
  resultKind: "fixture_result", resultSchemaVersion: 1, locale: "zh-CN" })

test("Instruction Profile Registry rejects non-exact, sparse, duplicated, and unsafe profiles", () => {
  const sparse = []; sparse.length = 1
  assert.throws(() => createInstructionProfileRegistry({ profiles: sparse }), /dense/u)
  assert.throws(() => createInstructionProfileRegistry({ profiles: [{ ...profile(), extra: true }] }), /invalid/u)
  assert.throws(() => createInstructionProfileRegistry({ profiles: [Object.assign(Object.create(null), profile())] }),
    /invalid/u)
  const sparseInputs = []; sparseInputs.length = 1
  assert.throws(() => createInstructionProfileRegistry({ profiles: [profile({ inputKinds: sparseInputs })] }),
    /inputKinds/u)
  assert.throws(() => createInstructionProfileRegistry({ profiles: [profile(), profile()] }), /duplicated/u)
  for (const word of ["provider", "credential", "pricing"]) {
    assert.throws(() => createInstructionProfileRegistry({ profiles: [profile({
      instruction: `Never expose ${word} facts.`
    })] }), /instruction/u)
  }
})

test("Instruction Profile Registry resolves only active exact compatibility facts", () => {
  const registry = createInstructionProfileRegistry({ profiles: [profile(), profile({
    profileKey: "fixture.disabled", revision: "fixture-v2", status: "inactive"
  })] })
  assert.equal(registry.resolve(request).profileKey, "fixture.default")
  assert.throws(() => registry.resolve({ ...request, profileKey: "fixture.disabled", revision: "fixture-v2" }),
    (error) => error?.code === "INSTRUCTION_PROFILE_UNAVAILABLE")
  for (const changed of [
    { ownerKind: "other_owner" }, { inputKind: "other_input" },
    { inputSchemaVersion: 2 }, { resultKind: "other_result" },
    { resultSchemaVersion: 2 }, { locale: "fr" }
  ]) assert.throws(() => registry.resolve({ ...request, ...changed }),
    (error) => error?.code === "INSTRUCTION_PROFILE_INCOMPATIBLE")
  assert.throws(() => registry.resolve({ ...request, extra: true }), /resolve input/u)
})

test("Instruction Profile content digest is canonical across input object key order", () => {
  const original = profile()
  const reordered = Object.fromEntries(Object.entries(original).reverse())
  const first = createInstructionProfileRegistry({ profiles: [original] }).resolve(request)
  const second = createInstructionProfileRegistry({ profiles: [reordered] }).resolve(request)
  assert.equal(first.contentDigest, second.contentDigest)
  assert.throws(() => { first.inputKinds.push("third") }, TypeError)
  assert.throws(() => { first.instruction = "changed" }, TypeError)
})
