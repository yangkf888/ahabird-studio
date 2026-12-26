const invalid = () => Object.assign(new Error("Skill 包路径必须是包内相对文件路径。"), {
  code: "VALIDATION_ERROR", reason: "INVALID_SKILL_PACKAGE_PATH"
})

const relativePath = value => {
  if (typeof value !== "string" || !value || value.length > 512 || !value.isWellFormed() ||
    value.includes("\\") || Array.from(value).some(character => character.codePointAt(0) < 32 || character.codePointAt(0) === 127) || value.startsWith("/") ||
    /^[a-z][a-z0-9+.-]*:/iu.test(value)) throw invalid()
  const parts = value.split("/")
  if (parts.length > 16) throw invalid()
  return parts
}

// Package entries are already canonical. Only references may contain ./ or ../.
export const validateSkillPackagePath = path => {
  const parts = relativePath(path)
  if (parts.some(part => !part || part.startsWith("."))) throw invalid()
  return path
}

export const resolveSkillPackagePath = ({ fromPath = "SKILL.md", path } = {}) => {
  validateSkillPackagePath(fromPath)
  const parts = relativePath(path)
  const resolved = fromPath.split("/").slice(0, -1)
  for (const part of parts) {
    if (part === ".") continue
    if (part === "..") {
      if (!resolved.length) throw invalid()
      resolved.pop()
    } else {
      if (!part || part.startsWith(".")) throw invalid()
      resolved.push(part)
    }
  }
  if ([".", ".."].includes(parts.at(-1))) throw invalid()
  return validateSkillPackagePath(resolved.join("/"))
}
