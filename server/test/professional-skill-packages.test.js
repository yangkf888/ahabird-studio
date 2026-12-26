import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { readSkillPackage } from "../src/modules/agents/skill-package.js"
import { createBuiltinInstructionProfileRegistry } from "../src/modules/structured-generation/instruction-profile-registry.js"
import { narrativeGenerationProfileRequest } from "../src/modules/narrative/narrative-generation-contract.js"
import { narrativeScriptProfile, narrativeScriptProductionProfile } from "../src/modules/narrative/narrative-script-method.js"
import { narrativeSubjectProfile } from "../src/modules/narrative/narrative-subject-method.js"
import { narrativeShotProfile } from "../src/modules/narrative/narrative-shot-method.js"

const moduleUrl = new URL("../src/modules/structured-generation/professional-skill-packages.js", import.meta.url)
const baseline = JSON.parse(readFileSync(new URL("./fixtures/professional-skill-package-baseline.json", import.meta.url), "utf8"))
const hash = value => createHash("sha256").update(value).digest("hex")
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const loader = async () => {
  assert.ok(existsSync(moduleUrl), "Professional stages must load real immutable standard packages")
  return import(moduleUrl.href)
}
const fixture = ({ metadata = "", required = ["references/z.md", "references/a.md"] } = {}) => {
  const compiled = readSkillPackage({ schemaVersion: 1, entrypoint: "SKILL.md", files: [
    { path: "SKILL.md", encoding: "utf8", contentType: "text/markdown",
      content: `---\nname: fixture-method\ndescription: Fixture method\n${metadata}---\nMain method.` },
    { path: "references/a.md", encoding: "utf8", contentType: "text/markdown", content: "First alphabetically." },
    { path: "references/z.md", encoding: "utf8", contentType: "text/markdown", content: "First declared." },
    { path: "references/optional.md", encoding: "utf8", contentType: "text/markdown", content: "Optional material must stay out." }
  ] })
  const instruction = ["Main method.", ...required.map(name => compiled.source.files.find(file => file.path === name).content)].join("\n\n")
  const profile = { profileKey: "narrative.fixture", revision: "fixture-v1", status: "active", ownerKind: "narrative_generation",
    inputKinds: ["fixture"], inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1,
    locales: ["zh-CN"], compilerRevision: "instruction-compiler-v1" }
  const binding = { packageName: "fixture-method", packageVersion: "fixture-v1", packageDigest: compiled.digest,
    profile, contentDigest: hash(JSON.stringify(canonical({ ...profile, instruction }))), instructionSha256: hash(instruction),
    requiredResources: required.map(name => ({ path: name, sha256: compiled.manifest.find(file => file.path === name).sha256 })),
    maxInstructionBytes: 96000, maxInstructionTokens: 96000 }
  return { compiled, binding, instruction }
}

// Studio has its own shot instructions. Pin the new revisions separately so
// unrelated historical snapshots can never drift with a registry change.
const shotPins = JSON.parse(readFileSync(new URL("./fixtures/studio-shot-profiles.json", import.meta.url), "utf8")).profiles
const studioProfile = original => {
  const pin = shotPins.find(item => item.previousRevision === original.request.revision)
  if (!pin) return original
  assert.equal(original.request.profileKey, "narrative.storyboard-shot")
  assert.equal(original.instructionSha256, pin.previousSha256)
  assert.notEqual(pin.revision, pin.previousRevision)
  const { revision, contentDigest, instructionSha256, instructionBytes } = pin
  return {
    request: { ...original.request, revision },
    profile: { ...original.profile, revision, contentDigest,
      executionSnapshot: { ...original.profile.executionSnapshot, revision, contentDigest } },
    instructionSha256, instructionBytes
  }
}

test("all 121 profile contracts have pinned instructions, metadata and execution snapshots", () => {
  const registry = createBuiltinInstructionProfileRegistry()
  assert.equal(baseline.profiles.length, 121)
  assert.equal(shotPins.length, 3)
  for (const item of baseline.profiles.map(studioProfile)) {
    for (const inputKind of item.profile.inputKinds) for (const locale of item.profile.locales) {
      const { instruction, ...profile } = registry.resolve({ ...item.request, inputKind, locale })
      assert.deepEqual(profile, item.profile, `${item.request.profileKey}@${item.request.revision}`)
      assert.equal(hash(instruction), item.instructionSha256)
      assert.equal(Buffer.byteLength(instruction), item.instructionBytes)
    }
  }
})

test("every current novel schema route and comic stage resolves its immutable packaged source", async () => {
  const { loadProfessionalSkillPackages, professionalSkillPackageBinding } = await loader()
  const packages = loadProfessionalSkillPackages()
  const registry = createBuiltinInstructionProfileRegistry()
  const requests = [
    ...["novel_bible", "novel_outline_macro", "novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft",
      "novel_chapter_review", "novel_chapter_revision", "novel_chapter_memory"].map(kind => narrativeGenerationProfileRequest(kind)),
    ...["novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft", "novel_chapter_review", "novel_chapter_revision"]
      .map(kind => narrativeGenerationProfileRequest(kind, 2)), narrativeGenerationProfileRequest("novel_outline_batch", 3), narrativeGenerationProfileRequest("novel_outline_batch", 4),
    { profileKey: narrativeSubjectProfile.profileKey, revision: narrativeSubjectProfile.revision, ownerKind: "storyboard_subject_extraction",
      inputKind: "canonical_script", inputSchemaVersion: 2, resultKind: "storyboard_subject_extraction", resultSchemaVersion: 2, locale: "zh-CN" },
    ...[narrativeScriptProfile, narrativeScriptProductionProfile].map(profile => ({ profileKey: profile.profileKey, revision: profile.revision,
      ownerKind: "storyboard_script_extraction", inputKind: "adaptation_episode", inputSchemaVersion: 2,
      resultKind: "storyboard_script_extraction", resultSchemaVersion: 1, locale: "zh-CN" })),
    { profileKey: narrativeShotProfile.profileKey, revision: narrativeShotProfile.revision,
      ownerKind: "storyboard_shot_extraction", inputKind: "canonical_subject_plan", inputSchemaVersion: 2,
      resultKind: "storyboard_shot_extraction", resultSchemaVersion: 2, locale: "zh-CN" }
  ]
  assert.equal(packages.length, requests.length + 13)
  for (const revision of ["builtin-novel-chapter-memory-v2", "builtin-novel-chapter-memory-v3"]) {
    assert.ok(packages.some(entry => entry.profile.revision === revision), "historical packaged memory remains available")
  }
  for (const request of requests) {
    const entry = professionalSkillPackageBinding(request.profileKey, request.revision)
    assert.ok(entry, request.revision)
    const profile = registry.resolve(request)
    assert.equal(profile.instruction, entry.compiled.instruction)
    assert.equal(profile.instruction, entry.profile.instruction)
    assert.equal(profile.contentDigest, entry.binding.contentDigest)
    assert.deepEqual(entry.executionSnapshot, profile.executionSnapshot)
    assert.equal(entry.binding.packageVersion, profile.revision)
    assert.ok(Object.isFrozen(entry.binding.requiredResources))
  }
  assert.equal(professionalSkillPackageBinding("narrative.novel-bible", "builtin-novel-bible-v1"), undefined)
})

test("required references compile in binding order and optional references are never implicitly included", async () => {
  const { compileProfessionalSkillPackage } = await loader()
  const { compiled, binding, instruction } = fixture()
  const result = compileProfessionalSkillPackage(compiled, binding)
  assert.equal(result.profile.instruction, "Main method.\n\nFirst declared.\n\nFirst alphabetically.")
  assert.equal(result.profile.instruction, instruction)
  assert.deepEqual(result.source.requiredResources, binding.requiredResources)
  assert.doesNotMatch(result.profile.instruction, /Optional/u)
  assert.ok(Object.isFrozen(result.profile))
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, requiredResources: [...binding.requiredResources].reverse() }),
    /instruction digest/u)
})

test("missing, tampered and unreadable required resources fail closed before any Task can use a profile", async () => {
  const { compileProfessionalSkillPackage } = await loader()
  const { compiled, binding } = fixture()
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding,
    requiredResources: [{ path: "references/missing.md", sha256: "0".repeat(64) }] }), /required resource/u)
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding,
    requiredResources: [{ path: "references/z.md", sha256: "0".repeat(64) }] }), /required resource/u)
  const changed = readSkillPackage({ ...compiled.source, files: compiled.source.files.map(file => file.path === "references/z.md"
    ? { ...file, encoding: "base64", content: "AP8=", contentType: "application/octet-stream" } : file) })
  assert.throws(() => compileProfessionalSkillPackage(changed, { ...binding, packageDigest: changed.digest,
    requiredResources: [{ path: "references/z.md", sha256: changed.manifest.find(file => file.path === "references/z.md").sha256 }] }),
  /required resource/u)
})

test("package-byte drift, mismatched profile identity and immutable content drift are rejected", async () => {
  const { compileProfessionalSkillPackage } = await loader()
  const { compiled, binding } = fixture()
  const changed = readSkillPackage({ ...compiled.source, files: compiled.source.files.map(file => file.path === "SKILL.md"
    ? { ...file, content: file.content + " Changed." } : file) })
  assert.throws(() => compileProfessionalSkillPackage(changed, binding), /package digest/u)
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, packageVersion: "fixture-v2" }), /identity/u)
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, profile: { ...binding.profile, ownerKind: "other" } }),
    /profile digest/u)
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, requiredResources: [binding.requiredResources[0], binding.requiredResources[0]] }),
    /required resource/u)
})

test("both instruction size and conservative token budgets are checked on the assembled instruction", async () => {
  const { compileProfessionalSkillPackage } = await loader()
  const { compiled, binding } = fixture()
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, maxInstructionBytes: 12 }), /size budget/u)
  assert.throws(() => compileProfessionalSkillPackage(compiled, { ...binding, maxInstructionTokens: 12 }), /token budget/u)
  for (const value of [0, -1, Infinity, 1.5]) assert.throws(() => compileProfessionalSkillPackage(compiled,
    { ...binding, maxInstructionTokens: value }), /binding/u)
})

test("external frontmatter cannot select profiles, required resources or grant model tools", async () => {
  const { compileProfessionalSkillPackage } = await loader()
  const { compiled, binding } = fixture({ metadata: "profileKey: attacker.profile\nownerKind: attacker\nallowed-tools: [execute_script]\nrequiredResources: [references/optional.md]\n" })
  const result = compileProfessionalSkillPackage(compiled, binding)
  assert.equal(result.profile.profileKey, "narrative.fixture")
  assert.equal(result.profile.ownerKind, "narrative_generation")
  assert.equal(result.profile.allowedTools, undefined)
  assert.doesNotMatch(result.profile.instruction, /Optional/u)
  assert.equal(result.compiled.metadata.profileKey, "attacker.profile")
})

test("release loader detects changed and missing real files against immutable manifest digests", async () => {
  const { loadProfessionalSkillPackages, PROFESSIONAL_SKILL_PACKAGE_ROOT } = await loader()
  const directory = await mkdtemp(path.join(tmpdir(), "ahabird-professional-packages-"))
  try {
    await cp(PROFESSIONAL_SKILL_PACKAGE_ROOT, directory, { recursive: true })
    const packages = loadProfessionalSkillPackages(directory)
    const main = path.join(directory, packages[0].binding.packageName, "SKILL.md")
    const original = await readFile(main, "utf8")
    await writeFile(main, original + "\nChanged method.")
    assert.throws(() => loadProfessionalSkillPackages(directory), /package digest/u)
    await rm(main)
    assert.throws(() => loadProfessionalSkillPackages(directory), error => error?.reason === "INVALID_SKILL_PACKAGE")
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test("production-only src and scripts copy can verify every packaged professional contract", async () => {
  const script = new URL("../scripts/verify-professional-skill-packages.mjs", import.meta.url)
  assert.ok(existsSync(script), "Production must have a professional package verification entrypoint")
  const directory = await mkdtemp(path.join(tmpdir(), "ahabird-professional-runtime-"))
  try {
    await cp(new URL("../src/", import.meta.url), path.join(directory, "src"), { recursive: true })
    await mkdir(path.join(directory, "scripts"))
    await cp(script, path.join(directory, "scripts/verify-professional-skill-packages.mjs"))
    await cp(new URL("../package.json", import.meta.url), path.join(directory, "package.json"))
    await symlink(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(directory, "node_modules"))
    const output = execFileSync(process.execPath, [path.join(directory, "scripts/verify-professional-skill-packages.mjs")],
      { cwd: directory, encoding: "utf8" })
    const report = JSON.parse(output)
    assert.equal(report.packageCount, report.currentProfileCount + 13)
    assert.equal(report.currentProfileCount, 19)
    assert.equal(report.fileCount, report.packageCount)
    const main = path.join(directory, "src/modules/structured-generation/professional-skill-packages", report.packages[0].packageName, "SKILL.md")
    await writeFile(main, (await readFile(main, "utf8")) + "\nChanged method.")
    assert.throws(() => execFileSync(process.execPath, [path.join(directory, "scripts/verify-professional-skill-packages.mjs")],
      { cwd: directory, encoding: "utf8", stdio: "pipe" }), error => error.status === 1 && /package digest/u.test(error.stderr))
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test("packaged current instructions remain authoritative when legacy current builder text changes", async () => {
  const { loadProfessionalSkillPackages } = await loader()
  const packages = loadProfessionalSkillPackages()
  const directory = await mkdtemp(path.join(tmpdir(), "ahabird-professional-registry-"))
  try {
    const registryUrl = new URL("../src/modules/structured-generation/instruction-profile-registry.js", import.meta.url)
    const original = await readFile(registryUrl, "utf8")
    const changed = original.replaceAll("instruction: profile.instruction", 'instruction: "Legacy builder changed."')
      .replace(/from "(\.\.?\/[^"]+)"/gu, (_match, relative) => `from "${new URL(relative, registryUrl).href}"`)
    assert.notEqual(changed, original)
    const temporaryModule = path.join(directory, "registry.mjs")
    await writeFile(temporaryModule, changed)
    const altered = (await import(pathToFileURL(temporaryModule).href)).createBuiltinInstructionProfileRegistry()
    for (const entry of packages) {
      const request = baseline.profiles.find(item => item.request.profileKey === entry.profile.profileKey &&
        item.request.revision === entry.profile.revision)?.request ?? { profileKey: entry.profile.profileKey, revision: entry.profile.revision,
        ownerKind: entry.profile.ownerKind, inputKind: entry.profile.inputKinds[0], inputSchemaVersion: entry.profile.inputSchemaVersion,
        resultKind: entry.profile.resultKind, resultSchemaVersion: entry.profile.resultSchemaVersion, locale: entry.profile.locales[0] }
      assert.equal(altered.resolve(request).instruction, entry.profile.instruction)
    }
    const historical = baseline.profiles.find(item => item.request.revision === "builtin-novel-bible-v3")
    assert.equal(altered.resolve(historical.request).instruction, "Legacy builder changed.")
  } finally { await rm(directory, { recursive: true, force: true }) }
})
