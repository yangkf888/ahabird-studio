import { createHash } from "node:crypto"
import { lstatSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readBuiltinSkillPackageDirectory } from "../agents/builtin-skill-packages.js"
import { readSkillPackageResource } from "../agents/skill-package.js"
import { validateSkillPackagePath } from "../agents/skill-package-path.js"

export const PROFESSIONAL_SKILL_PACKAGE_ROOT = fileURLToPath(new URL("./professional-skill-packages/", import.meta.url))
const COMPILATION_REVISION = "professional-skill-compiler-v1"
const bindingFields = ["packageName", "packageVersion", "packageDigest", "profile", "contentDigest", "instructionSha256",
  "requiredResources", "maxInstructionBytes", "maxInstructionTokens"]
const profileFields = ["profileKey", "revision", "status", "ownerKind", "inputKinds", "inputSchemaVersion",
  "resultKind", "resultSchemaVersion", "locales", "compilerRevision"]
const hash = value => createHash("sha256").update(value, "utf8").digest("hex")
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value)
const exact = (value, fields) => value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field))
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const freeze = value => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
const fail = reason => { throw new TypeError(`Professional skill package ${reason}`) }
const validBudget = value => Number.isSafeInteger(value) && value > 0 && value <= 96000

// Only platform-owned bindings select contracts/resources. Standard frontmatter remains
// descriptive data, including unknown upstream keys; it never grants execution authority.
export const compileProfessionalSkillPackage = (compiled, binding) => {
  if (!exact(binding, bindingFields) || !exact(binding.profile, profileFields) ||
    typeof binding.packageName !== "string" || binding.packageName.length > 64 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(binding.packageName) ||
    ![binding.packageDigest, binding.contentDigest, binding.instructionSha256].every(digest) ||
    !Array.isArray(binding.requiredResources) || binding.requiredResources.length > 49 ||
    !validBudget(binding.maxInstructionBytes) || !validBudget(binding.maxInstructionTokens)) fail("binding is invalid")
  if (binding.packageVersion !== binding.profile.revision || compiled?.metadata.name !== binding.packageName) fail("identity differs from its binding")
  if (compiled.digest !== binding.packageDigest) fail("package digest differs from its immutable binding")
  const parts = [compiled.instruction], seen = new Set()
  for (const resource of binding.requiredResources) {
    if (!exact(resource, ["path", "sha256"]) || !digest(resource.sha256) || seen.has(resource.path) ||
      resource.path === "SKILL.md") fail("required resource binding is invalid")
    validateSkillPackagePath(resource.path)
    seen.add(resource.path)
    const file = compiled.manifest.find(item => item.path === resource.path)
    if (!file?.textReadable || file.sha256 !== resource.sha256) fail("required resource is missing, unreadable or has changed")
    const first = readSkillPackageResource(compiled, { path: resource.path, limit: 20000 })
    if (!first.content || first.content.totalCharacters > 32000) fail("required resource exceeds the size budget")
    const remainder = first.content.hasMore
      ? readSkillPackageResource(compiled, { path: resource.path, offset: first.content.end, limit: 20000 }).content.text : ""
    parts.push((first.content.text + remainder).trim())
  }
  const instruction = parts.join("\n\n")
  const bytes = Buffer.byteLength(instruction, "utf8")
  if (instruction.length > 32000 || bytes > binding.maxInstructionBytes) fail("instruction exceeds its size budget")
  // Match the host's conservative byte-level token accounting. This bounds the method
  // only; the existing request admission still budgets input, schemas and output.
  if (bytes > binding.maxInstructionTokens) fail("instruction exceeds its token budget")
  if (hash(instruction) !== binding.instructionSha256) fail("instruction digest differs from its immutable binding")
  const profile = { ...binding.profile, instruction }
  if (hash(JSON.stringify(canonical(profile))) !== binding.contentDigest) fail("profile digest differs from its immutable binding")
  const executionSnapshot = { profileKey: profile.profileKey, revision: profile.revision,
    contentDigest: binding.contentDigest, compilerRevision: profile.compilerRevision }
  return freeze({ binding: structuredClone(binding), compiled, profile, executionSnapshot,
    source: { packageName: binding.packageName, packageVersion: binding.packageVersion,
      packageDigest: compiled.digest, compilationRevision: COMPILATION_REVISION,
      instructionSha256: binding.instructionSha256, requiredResources: structuredClone(binding.requiredResources),
      instructionBytes: bytes, instructionTokenUpperBound: bytes, executionSnapshot } })
}

let cached
export const loadProfessionalSkillPackages = (directory) => {
  if (directory === undefined && cached) return cached
  const root = directory ?? PROFESSIONAL_SKILL_PACKAGE_ROOT
  const rootStat = lstatSync(root), registryFile = path.join(root, "registry.json")
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) fail("root must be a regular directory")
  const registryStat = lstatSync(registryFile)
  if (!registryStat.isFile() || registryStat.isSymbolicLink() || registryStat.size > 256000) fail("registry is invalid")
  const bindings = JSON.parse(readFileSync(registryFile, "utf8"))
  if (!Array.isArray(bindings) || bindings.length === 0 || bindings.length > 100) fail("registry is invalid")
  const names = new Set(), identities = new Set()
  const entries = bindings.map(binding => {
    if (!exact(binding, bindingFields) || typeof binding.packageName !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(binding.packageName)) fail("binding is invalid")
    const identity = `${binding.profile?.profileKey}\0${binding.profile?.revision}`
    if (names.has(binding.packageName) || identities.has(identity)) fail("binding identity is duplicated")
    names.add(binding.packageName); identities.add(identity)
    const compiled = readBuiltinSkillPackageDirectory(path.join(root, binding.packageName), binding.packageName)
    return compileProfessionalSkillPackage(compiled, binding)
  })
  const actual = readdirSync(root).sort(), expected = ["registry.json", ...names].sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) fail("release contains an unregistered entry")
  const result = freeze(entries)
  if (directory === undefined) cached = result
  return result
}

export const professionalSkillPackageBinding = (profileKey, revision) => loadProfessionalSkillPackages()
  .find(entry => entry.profile.profileKey === profileKey && entry.profile.revision === revision)
