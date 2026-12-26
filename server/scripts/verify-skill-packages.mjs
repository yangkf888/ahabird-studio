import assert from "node:assert/strict"
import { lstatSync, readdirSync, realpathSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  loadBuiltinSkillPackages,
  PACKAGED_SKILL_VERSION,
  packageRoot,
} from "../src/modules/agents/builtin-skill-packages.js"
import { currentAgentSkillSpecs, builtinAgentSkillVersionFor } from "../src/modules/agents/agent-skill-spec.js"

const requireRegularTree = (location) => {
  const stat = lstatSync(location)
  assert.ok(!stat.isSymbolicLink(), `Skill package artifact cannot contain a symbolic link: ${location}`)
  if (stat.isDirectory()) for (const entry of readdirSync(location)) requireRegularTree(path.join(location, entry))
  else assert.ok(stat.isFile(), `Skill package artifact must contain regular files: ${location}`)
}

export const verifyBuiltinSkillPackages = () => {
  requireRegularTree(packageRoot)
  const packages = loadBuiltinSkillPackages()
  const expected = ["registry.json", ...packages.map((item) => item.packageName)].sort()
  assert.deepEqual(
    readdirSync(packageRoot).sort(),
    expected,
    "Unregistered package entry or missing Skill directory",
  )
  assert.equal(packages.length, 492, "Expected 491 public Skills and the task variant")
  assert.equal(currentAgentSkillSpecs.length, packages.length, "Current Skill and package counts differ")
  const specs = new Map(currentAgentSkillSpecs.map((spec) => [spec.id, spec]))
  assert.equal(specs.size, packages.length, "Current Skill identities must be unique")
  const identities = packages.map(({ binding, packageName, compiled, revision }) => {
    const spec = specs.get(binding.id)
    assert.ok(spec, `Current Skill missing for ${binding.id}`)
    assert.equal(builtinAgentSkillVersionFor(spec), revision)
    assert.equal(compiled.metadata.name, packageName, `Package name differs from directory: ${binding.id}`)
    assert.equal(compiled.source.entrypoint, "SKILL.md", `Missing root main file: ${binding.id}`)
    assert.equal(compiled.manifest.filter((file) => file.path === "SKILL.md").length, 1)
    for (const [field, value] of Object.entries(binding))
      assert.deepEqual(spec[field], value, `Skill binding differs: ${binding.id}.${field}`)
    assert.equal(spec.instruction, compiled.instruction, `Main body differs: ${binding.id}`)
    assert.deepEqual(spec.skillPackage, compiled.source, `Package source differs: ${binding.id}`)
    assert.deepEqual(spec.skillPackageMetadata, {
      name: compiled.metadata.name,
      description: compiled.metadata.description,
    })
    return {
      skillId: binding.id,
      packageName,
      packageDigest: compiled.digest,
      fileCount: compiled.manifest.length,
      totalBytes: compiled.manifest.reduce((total, file) => total + file.bytes, 0),
    }
  })
  return {
    revision: PACKAGED_SKILL_VERSION,
    packageCount: packages.length,
    skillCount: specs.size,
    fileCount: identities.reduce((total, item) => total + item.fileCount, 0),
    totalBytes: identities.reduce((total, item) => total + item.totalBytes, 0),
    packages: identities,
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(`${JSON.stringify(verifyBuiltinSkillPackages())}\n`)
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
