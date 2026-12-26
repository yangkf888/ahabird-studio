import assert from "node:assert/strict"
import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { loadProfessionalSkillPackages, PROFESSIONAL_SKILL_PACKAGE_ROOT } from "../src/modules/structured-generation/professional-skill-packages.js"
import { createBuiltinInstructionProfileRegistry } from "../src/modules/structured-generation/instruction-profile-registry.js"
import { narrativeGenerationProfileRequest } from "../src/modules/narrative/narrative-generation-contract.js"
import { narrativeScriptProfile, narrativeScriptProductionProfile } from "../src/modules/narrative/narrative-script-method.js"
import { narrativeSubjectProfile } from "../src/modules/narrative/narrative-subject-method.js"
import { narrativeShotProfile } from "../src/modules/narrative/narrative-shot-method.js"

export const verifyProfessionalSkillPackages = () => {
  // An explicit root bypasses the runtime cache so verification checks current disk bytes.
  const packages = loadProfessionalSkillPackages(PROFESSIONAL_SKILL_PACKAGE_ROOT)
  const registry = createBuiltinInstructionProfileRegistry()
  const current = [
    ...["novel_bible", "novel_outline_macro", "novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft",
      "novel_chapter_review", "novel_chapter_revision", "novel_chapter_memory"].map(kind => narrativeGenerationProfileRequest(kind)),
    ...["novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft", "novel_chapter_review", "novel_chapter_revision"]
      .map(kind => narrativeGenerationProfileRequest(kind, 2)), narrativeGenerationProfileRequest("novel_outline_batch", 3), narrativeGenerationProfileRequest("novel_outline_batch", 4),
    ...[narrativeScriptProfile, narrativeScriptProductionProfile, narrativeSubjectProfile, narrativeShotProfile]
  ]
  const identity = profile => `${profile.profileKey}@${profile.revision}`
  const historicalPackages = [
    narrativeGenerationProfileRequest("novel_chapter_memory", 1, "builtin-novel-chapter-memory-v2"),
    narrativeGenerationProfileRequest("novel_chapter_memory", 1, "builtin-novel-chapter-memory-v3"),
    narrativeGenerationProfileRequest("novel_chapter_draft", 1, "builtin-novel-chapter-prose-v1.4"),
    narrativeGenerationProfileRequest("novel_chapter_draft", 2, "builtin-novel-chapter-prose-v6")
  ]
  const historicalIdentities = [...historicalPackages.map(identity),
    "narrative.storyboard-script@builtin-narrative-script-v1.7.1", "narrative.storyboard-script@builtin-narrative-script-v1.8.1",
    "narrative.storyboard-subject@builtin-narrative-subject-v1.9.1", "narrative.storyboard-shot@builtin-narrative-shot-v1.11.1",
    "narrative.storyboard-script@builtin-narrative-script-v1.7.0",
    "narrative.storyboard-script@builtin-narrative-script-v1.8.0", "narrative.storyboard-shot@builtin-narrative-shot-v1.9.1",
    "narrative.storyboard-shot@builtin-narrative-shot-v1.10.1", "narrative.storyboard-subject@builtin-narrative-subject-v1.9.0"]
  assert.deepEqual(packages.map(entry => identity(entry.profile)).sort(), [...current.map(identity), ...historicalIdentities].sort(),
    "Current and preserved historical profile contracts must have their exact packages")
  const identities = packages.map(entry => {
    const { profile, binding, compiled, source, executionSnapshot } = entry
    for (const inputKind of profile.inputKinds) for (const locale of profile.locales) {
      const resolved = registry.resolve({ profileKey: profile.profileKey, revision: profile.revision,
        ownerKind: profile.ownerKind, inputKind, inputSchemaVersion: profile.inputSchemaVersion,
        resultKind: profile.resultKind, resultSchemaVersion: profile.resultSchemaVersion, locale })
      assert.equal(resolved.instruction, profile.instruction, `Compiled instruction differs: ${identity(profile)}`)
      assert.equal(resolved.contentDigest, binding.contentDigest, `Profile digest differs: ${identity(profile)}`)
      assert.deepEqual(resolved.executionSnapshot, executionSnapshot, `Task snapshot differs: ${identity(profile)}`)
    }
    return { packageName: binding.packageName, packageVersion: binding.packageVersion, packageDigest: compiled.digest,
      ...executionSnapshot, fileCount: compiled.manifest.length,
      totalBytes: compiled.manifest.reduce((sum, file) => sum + file.bytes, 0),
      instructionBytes: source.instructionBytes, requiredResourceCount: binding.requiredResources.length }
  })
  return { compilationRevision: "professional-skill-compiler-v1", packageCount: packages.length,
    currentProfileCount: current.length, fileCount: identities.reduce((sum, item) => sum + item.fileCount, 0),
    totalBytes: identities.reduce((sum, item) => sum + item.totalBytes, 0), packages: identities }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(`${JSON.stringify(verifyProfessionalSkillPackages())}\n`) }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1 }
}
