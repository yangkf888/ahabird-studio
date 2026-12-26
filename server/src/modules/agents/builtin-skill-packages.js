import { readFileSync, readdirSync, lstatSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { readSkillPackage } from "./skill-package.js"
import { validateSkillPackagePath } from "./skill-package-path.js"

// The directory contains a single, fully resolved package per Skill.
// Per-skill revisions remain stable for existing project and library references.
export const PACKAGED_SKILL_VERSION = "studio-library-v1"
export const GENERAL_REMAKE_PACKAGED_SKILL_VERSION = "builtin-agent-v28"
export const packageRoot = fileURLToPath(new URL("./skill-packages/", import.meta.url))
const freeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
const contentTypes = {
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".json": "application/json",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".txt": "text/plain",
  ".js": "text/javascript",
  ".py": "text/x-python",
}
const readFiles = (directory, prefix = "", budget = { entries: 0, files: 0, bytes: 0 }) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = prefix + entry.name,
      full = path.join(directory, entry.name)
    validateSkillPackagePath(name)
    if (++budget.entries > 1000) throw new TypeError("Builtin skill package directory exceeds its entry budget")
    const stat = lstatSync(full)
    if (stat.isSymbolicLink()) throw new TypeError("Builtin skill packages cannot contain symbolic links")
    if (entry.isDirectory()) return readFiles(full, `${name}/`, budget)
    if (!entry.isFile()) throw new TypeError("Builtin skill package entry must be a regular file")
    budget.bytes += stat.size
    if (++budget.files > 50 || budget.bytes > 1024 * 1024)
      throw new TypeError("Builtin skill package exceeds its file budget")
    const bytes = readFileSync(full),
      contentType = contentTypes[path.extname(entry.name).toLowerCase()] ?? "application/octet-stream"
    let content = null
    if (contentType !== "application/octet-stream") {
      try {
        const decoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
        if (!decoded.includes("\u0000")) content = decoded
      } catch {
        /* Preserve non-text bytes rather than replacing them during decoding. */
      }
    }
    return [
      {
        path: name,
        encoding: content === null ? "base64" : "utf8",
        content: content ?? bytes.toString("base64"),
        contentType,
      },
    ]
  })
export const readBuiltinSkillPackageDirectory = (directory, packageName) => {
  if (lstatSync(directory).isSymbolicLink())
    throw new TypeError("Builtin skill package directory cannot be a symbolic link")
  const compiled = readSkillPackage({ schemaVersion: 1, entrypoint: "SKILL.md", files: readFiles(directory) })
  if (compiled.metadata.name !== packageName) throw new TypeError("Builtin package name differs from its directory")
  return compiled
}
let cached
export function loadBuiltinSkillPackages() {
  if (cached) return cached
  const manifest = path.join(packageRoot, "registry.json")
  if (!lstatSync(packageRoot).isDirectory() || !lstatSync(manifest).isFile())
    throw new TypeError("Builtin Skill registry must use regular files without symbolic links")
  const registry = JSON.parse(readFileSync(manifest, "utf8"))
  if (!Array.isArray(registry) || registry.length === 0) throw new TypeError("Builtin Skill registry is empty")
  const names = new Set(),
    ids = new Set()
  const entries = registry.map((entry) => {
    const { packageName, revision, binding } = entry
    if (
      typeof packageName !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(packageName) ||
      packageName.length > 64 ||
      names.has(packageName) ||
      !binding?.id ||
      ids.has(binding.id) ||
      !binding.definitionKey ||
      typeof revision !== "string" ||
      !/^builtin-agent-v[1-9][0-9]*$/.test(revision)
    )
      throw new TypeError("Invalid builtin Skill binding")
    names.add(packageName)
    ids.add(binding.id)
    const compiled = readBuiltinSkillPackageDirectory(path.join(packageRoot, packageName), packageName)
    return { ...entry, compiled }
  })
  for (const { binding, combination } of entries) {
    if (!combination) continue
    const { when, supportingSkillIds } = combination
    if (
      typeof when !== "string" ||
      !when.trim() ||
      when.length > 240 ||
      !Array.isArray(supportingSkillIds) ||
      !supportingSkillIds.length ||
      supportingSkillIds.length > 3 ||
      new Set([binding.id, ...supportingSkillIds]).size !== supportingSkillIds.length + 1 ||
      supportingSkillIds.some((id) => !ids.has(id))
    )
      throw new TypeError("Invalid builtin Skill combination")
  }
  cached = freeze(entries)
  return cached
}
