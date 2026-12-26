import { fileURLToPath } from "node:url"
import { realpathSync } from "node:fs"
import { loadNarrativeRuntimeSkillPackages, NARRATIVE_RUNTIME_SKILL_ROOT, compilePackagedNarrativeInstruction } from "../src/modules/structured-generation/narrative-runtime-skill-packages.js"

export const verifyNarrativeRuntimeSkillPackages = () => {
  const entries = loadNarrativeRuntimeSkillPackages(NARRATIVE_RUNTIME_SKILL_ROOT)
  const options = {
    script: { scriptGenre: "general", extractionMode: "scene" },
    subject: { subjectTemplateId: "balanced_canon", stylePresetId: "custom", subjectDensity: "auto", subjectRerunMode: "fill_missing" },
    shot: { shotTemplateId: "seedance_standard", stylePresetId: "custom", pacing: "compact", shotDurationSeconds: 30, targetShotCount: 500, outputRatio: "16:9" }
  }
  return { compilerRevision: "narrative-runtime-skill-compiler-v1", packageCount: entries.length, packages: entries.map(entry => {
    const instruction = compilePackagedNarrativeInstruction(entry.stage, options[entry.stage], entry.revision, { entries })
    return { ...entry.provenance, stage: entry.stage, fileCount: entry.resources.length + 1,
      instructionBytes: instruction === null ? null : Buffer.byteLength(instruction, "utf8") }
  }) }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(`${JSON.stringify(verifyNarrativeRuntimeSkillPackages())}\n`) }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1 }
}
