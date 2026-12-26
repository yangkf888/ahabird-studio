import { lstatSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readBuiltinSkillPackageDirectory } from "../agents/builtin-skill-packages.js"
import { readSkillPackageResource } from "../agents/skill-package.js"
import { MAX_COMIC_SHOT_SECONDS } from "../../shared/comic-shot-duration.js"
import { resolveCombatSceneMethods } from "../narrative/combat-scene-routing.js"

export const NARRATIVE_RUNTIME_SKILL_ROOT = fileURLToPath(new URL("./narrative-runtime-skill-packages/", import.meta.url))
export const directorRevisions = Object.freeze({
  script: "builtin-narrative-script-v1.7.2", plannedScript: "builtin-narrative-script-v1.8.2",
  subject: "builtin-narrative-subject-v1.10.0", shot: "builtin-narrative-shot-v1.12.1"
})
const identities = { script: directorRevisions.script, subject: directorRevisions.subject, shot: directorRevisions.shot }
const additionalBindings = new Set([`script:${directorRevisions.plannedScript}`, "script:builtin-narrative-script-v1.7.1",
  "subject:builtin-narrative-subject-v1.9.1", "shot:builtin-narrative-shot-v1.11.1",
  "script:builtin-narrative-script-v1.7.0", "script:builtin-narrative-script-v1.8.0",
  "script:builtin-narrative-script-v1.8.1", "subject:builtin-narrative-subject-v1.9.0", "shot:builtin-narrative-shot-v1.9.1", "shot:builtin-narrative-shot-v1.10.1"])
const slots = { script: ["script_selection", "genre", "extraction_mode"], subject: ["subject_template", "style", "density", "rerun_mode"],
  shot: ["shot_system", "shot_selection", "shot_duration", "shot_template", "style", "combat_specialists"] }
const resources = { script: ["references/variants.json"], subject: ["references/user-template.md", "references/variants.json"],
  shot: ["references/combat.json", "references/user-template.md", "references/variants.json"] }
const exact = (value, keys) => value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const fail = reason => { throw new TypeError(`Narrative runtime skill package ${reason}`) }
const freeze = value => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
const resourceText = (compiled, file) => {
  const parts = []; let offset = 0, more = true
  while (more) {
    const result = readSkillPackageResource(compiled, { path: file, offset, limit: 20000 }).content
    if (!result || result.end <= offset || result.totalCharacters > 1024 * 1024) fail("resource is incomplete")
    parts.push(result.text); offset = result.end; more = result.hasMore
  }
  return parts.join("")
}
let cached
export const loadNarrativeRuntimeSkillPackages = directory => {
  if (directory === undefined && cached) return cached
  const root = directory ?? NARRATIVE_RUNTIME_SKILL_ROOT, manifest = path.join(root, "registry.json")
  const stat = lstatSync(root), manifestStat = lstatSync(manifest)
  if (!stat.isDirectory() || stat.isSymbolicLink() || !manifestStat.isFile() || manifestStat.isSymbolicLink() || manifestStat.size > 32000) fail("registry is invalid")
  const entries = JSON.parse(readFileSync(manifest, "utf8"))
  if (!Array.isArray(entries) || entries.length !== Object.keys(identities).length + additionalBindings.size) fail("registry must contain current methods and pinned historical methods")
  const bindings = new Set(), names = new Set()
  const result = entries.map(binding => {
    const identity = `${binding?.stage}:${binding?.revision}`
    if (!exact(binding, ["stage", "revision", "packageName", "packageDigest", "slots", "resources", "maxInstructionBytes"]) ||
      !Object.hasOwn(identities, binding.stage) ||
      (binding.revision !== identities[binding.stage] && !additionalBindings.has(identity)) || bindings.has(identity) ||
      typeof binding.packageName !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(binding.packageName) || binding.packageName.length > 64 || names.has(binding.packageName) ||
      !/^[a-f0-9]{64}$/u.test(binding.packageDigest) || JSON.stringify(binding.slots) !== JSON.stringify(slots[binding.stage]) || binding.maxInstructionBytes !== 96000 ||
      !Array.isArray(binding.resources) || JSON.stringify(binding.resources.map(file => file.path)) !== JSON.stringify(resources[binding.stage])) fail("binding is invalid")
    bindings.add(identity); names.add(binding.packageName)
    const compiled = readBuiltinSkillPackageDirectory(path.join(root, binding.packageName), binding.packageName)
    if (compiled.digest !== binding.packageDigest) fail("digest differs from its immutable binding")
    const actualSlots = [...compiled.instruction.matchAll(/\{\{method:([a-z_]+)\}\}/gu)].map(match => match[1])
    if (JSON.stringify(actualSlots) !== JSON.stringify(binding.slots)) fail("named template slots differ from the contract")
    const files = {}
    for (const file of binding.resources) {
      if (!exact(file, ["path", "sha256"]) || !/^[a-f0-9]{64}$/u.test(file.sha256) ||
        !compiled.manifest.some(item => item.path === file.path && item.textReadable && item.sha256 === file.sha256)) fail("required resource is missing or changed")
      files[file.path] = resourceText(compiled, file.path)
    }
    return { ...binding, instruction: compiled.instruction, variants: JSON.parse(files["references/variants.json"]),
      userTemplate: files["references/user-template.md"] ?? null,
      combat: files["references/combat.json"] ? JSON.parse(files["references/combat.json"]) : null,
      provenance: { compilerRevision: "narrative-runtime-skill-compiler-v1", packageName: binding.packageName,
        packageDigest: compiled.digest, profileRevision: binding.revision, resources: structuredClone(binding.resources) } }
  })
  if (Object.entries(identities).some(([stage, revision]) => !bindings.has(`${stage}:${revision}`))) fail("current method binding is missing")
  if (JSON.stringify(readdirSync(root).sort()) !== JSON.stringify(["registry.json", ...names].sort())) fail("release contains an unregistered entry")
  freeze(result)
  if (directory === undefined) cached = result
  return result
}
const packageFor = (stage, revision, entries) => {
  // v1.9 shot was archived before the package compiler shipped. Replay it through its original path.
  if (stage === "shot" && revision === "builtin-narrative-shot-v1.9.1") return null
  if (identities[stage] !== revision && !additionalBindings.has(`${stage}:${revision}`)) return null
  return (entries ?? loadNarrativeRuntimeSkillPackages()).find(item => item.stage === stage && item.revision === revision) ?? fail("current binding is missing")
}
const choose = (values, key) => typeof key === "string" && Object.hasOwn(values, key) ? values[key] : fail("option is invalid")
const selectedSubject = (entry, input) => ({ template: choose(entry.variants.templates, input?.subjectTemplateId),
  style: choose(entry.variants.styles, input?.stylePresetId), density: choose(entry.variants.densities, input?.subjectDensity),
  rerun: choose(entry.variants.rerunModes, input?.subjectRerunMode) })
const selectedShot = (entry, input) => {
  if (!Number.isSafeInteger(input?.shotDurationSeconds) || input.shotDurationSeconds < 1 || input.shotDurationSeconds > (entry.revision === directorRevisions.shot ? MAX_COMIC_SHOT_SECONDS : 30) ||
    !Number.isSafeInteger(input?.targetShotCount) || input.targetShotCount < 0 || input.targetShotCount > 500 || !entry.variants.ratios.includes(input?.outputRatio)) fail("shot parameters are invalid")
  return { template: choose(entry.variants.templates, input.shotTemplateId), style: choose(entry.variants.styles, input.stylePresetId),
    pacing: { id: input.pacing, label: choose(entry.variants.pacingLabels, input.pacing) }, duration: input.shotDurationSeconds,
    target: input.targetShotCount, ratio: input.outputRatio }
}
const render = (entry, values) => {
  const text = entry.instruction.replace(/\{\{method:([a-z_]+)\}\}/gu, (_match, key) => {
    if (!Object.hasOwn(values, key) || typeof values[key] !== "string") fail("template slot is unavailable")
    return values[key]
  })
  if (/\{\{method:/u.test(text) || text.length > 32000 || Buffer.byteLength(text, "utf8") > entry.maxInstructionBytes) fail("compiled method exceeds its contract")
  return text
}

// Only numeric duration and a validated aspect ratio enter method text. The manuscript,
// subject library and dialogue never pass through this formatter.
const shotTiming = (entry, value) => {
  if (entry.revision !== directorRevisions.shot) return entry.variants.durations[value.duration]
  const fill = text => text.replaceAll("{seconds}", String(value.duration)).replaceAll("{ratio}", value.ratio)
  return { instruction: fill(entry.variants.timing), systemPrompt: fill(entry.variants.systemPrompt) }
}

export const compilePackagedNarrativeInstruction = (stage, input, revision, { combatSourceText = "", entries } = {}) => {
  const entry = packageFor(stage, revision, entries)
  if (!entry) return null
  if (stage === "script") return render(entry, { script_selection: choose(entry.variants.selections, `${input?.scriptGenre}:${input?.extractionMode}`),
    genre: choose(entry.variants.genres, input?.scriptGenre), extraction_mode: choose(entry.variants.modes, input?.extractionMode) })
  if (stage === "subject") {
    const value = selectedSubject(entry, input)
    return render(entry, { subject_template: `主体模板：${value.template.label}\n${value.template.instruction}`, style: `风格预设：${value.style.label}\n${value.style.instruction}`,
      density: `主体数量：${value.density.label}\n${value.density.instruction}`, rerun_mode: `重提方式：${value.rerun.label}\n${value.rerun.instruction}` })
  }
  const value = selectedShot(entry, input), duration = shotTiming(entry, value)
  // Keep combat routing semantics unchanged; the selected prose comes from the
  // package catalog. This migration does not reorganize combat specialist content.
  const ids = resolveCombatSceneMethods({ text: combatSourceText }).moduleIds
  const methods = ids.map(id => entry.combat.methods.find(method => method.id === id) ?? fail("combat reference is unavailable"))
  return render(entry, { shot_system: duration.systemPrompt,
    shot_selection: `目标画幅：${value.ratio}；目标镜头数：${value.target === 0 ? "自动" : value.target}；分镜节奏：${value.pacing.label}。`,
    shot_duration: `单镜时长：${value.duration} 秒。\n${duration.instruction}`,
    shot_template: `分镜模板：${value.template.label}\n${value.template.instruction}`, style: `风格预设：${value.style.label}\n${value.style.instruction}`,
    combat_specialists: methods.length ? [entry.combat.header, ...methods.map(method => `【${method.title}】\n${method.instruction}`)].join("\n\n") + "\n\n" : "" })
}
export const narrativeUserResources = (stage, input, revision, entries) => {
  const entry = packageFor(stage, revision, entries)
  if (!entry || stage === "script") return null
  const selected = stage === "subject" ? selectedSubject(entry, input) : selectedShot(entry, input)
  return { selected, userTemplate: entry.userTemplate,
    ...(stage === "shot" ? { durationInstruction: shotTiming(entry, selected).instruction } : {}) }
}

// The profile identifies the immutable package. Request-specific choices belong in the
// compiled request, never as a sample duration or genre in the static profile.
export const directorProfile = (stage, revision, compilerRevision, recipeVersion, templateVersion, provenance = {}) => {
  const entry = packageFor(stage, revision)
  const slotLabels = { script_selection: "按本次题材和提炼方式改编。", genre: "", extraction_mode: "",
    subject_template: "按本次主体模板、风格预设、密度与重提方式制卡。", style: "", density: "", rerun_mode: "",
    shot_system: "按本次画幅和单镜时长输出分镜卡。", shot_selection: "", shot_template: "",
    shot_duration: "每镜内部时码仍从 0.0s 开始，连续覆盖完整时长。", combat_specialists: "" }
  return Object.freeze({ profileKey: `narrative.storyboard-${stage}`, revision, compilerRevision,
    recipeVersion, templateVersion, sourceDigests: Object.freeze({ runtimePackage: entry.packageDigest, ...provenance.digests }),
    instruction: [render(entry, slotLabels).replace(/\n{3,}/gu, "\n\n"), provenance.description,
      `运行包摘要 SHA256 ${entry.packageDigest}`].filter(Boolean).join("\n\n") })
}
