import { skillSubcategory } from "./skill-library/taxonomy.js"
import { imageWorkflowInstructionV1 } from "../storyboards/storyboard-subject-image-prompt-compiler.js"
import { createHash } from "node:crypto"
import { createInstructionProfileRegistry } from "../structured-generation/instruction-profile-registry.js"
import { readSkillPackage } from "./skill-package.js"
import { GENERAL_REMAKE_PACKAGED_SKILL_VERSION, loadBuiltinSkillPackages } from "./builtin-skill-packages.js"

export const AGENT_SKILL_BUILTIN_VERSION = "builtin-agent-v3"
export const agentSkillRecipes = Object.freeze({
  prompt_rewrite: { definitionKey: "agent.creative_rewrite.prompt", owner: "creative_rewrite", inputKind: "prompt_rewrite", profileKey: "creative_rewrite.variants", sceneKey: "agent.text", maxImages: 30, delivery: "flexible" },
  custom_agent: { definitionKey: "agent.creative_rewrite.tuning", owner: "creative_rewrite", inputKind: "custom_agent", profileKey: "creative_rewrite.tuning", sceneKey: "agent.text", maxImages: 30, delivery: "flexible" },
  creative_strategy: { definitionKey: "agent.creative_strategy.analysis", owner: "creative_strategy", inputKind: "brief", profileKey: "creative_strategy.analysis", sceneKey: "agent.text", maxImages: 30, delivery: "video" },
  task_variant: { definitionKey: "agent.creative_rewrite.task_variant", owner: "creative_rewrite", inputKind: "task_variant", profileKey: "creative_rewrite.variants", sceneKey: "agent.text", maxImages: 0, delivery: "flexible" },
  viral_remake: { definitionKey: "agent.viral_remake.generic", owner: "viral_remake", inputKind: "viral_remake",
    profileKey: "viral_remake.analysis", sceneKey: "agent.video", maxImages: 30, delivery: "video", executionStrategy: "media_delivery" },
  ...Object.fromEntries(["ugc", "ad", "comic"].map(type => [`viral_remake_${type}`, { definitionKey: `agent.viral_remake.${type}`, owner: "viral_remake",
    inputKind: "viral_remake", profileKey: "viral_remake.analysis", sceneKey: "agent.video", maxImages: 30, delivery: "video", executionStrategy: "media_delivery" }]))
})
// The persisted custom_agent mode is part of this Skill's immutable storage identity.
export const agentSkillRecipeFor = (spec, revision, mode = spec.mode) => {
  if (spec.id === "skill_9a846e9ae725" && mode === "custom_agent" && spec.delivery === "video" && spec.categoryId === "remake" &&
    (revision === GENERAL_REMAKE_PACKAGED_SKILL_VERSION || /^(?:managed|draft)-/u.test(revision))) return agentSkillRecipes.viral_remake
  return agentSkillRecipes[mode]
}
const categories = new Set(["prompt", "commerce", "remix", "remake", "ads", "image", "video", "drama", "quality", "general", "creative"])
const editable = ["title", "description", "categoryId", "tags", "icon", "hint", "details", "examples", "delivery", "maxReferenceImages", "requiresImages", "sortOrder", "instruction"]
const plain = value => value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
const exact = (value, fields) => plain(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
const invalid = () => Object.assign(new Error("Skill 配置不符合当前执行契约。"), { code: "VALIDATION_ERROR" })
const frozen = value => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen)
    Object.freeze(value)
  }
  return value
}
const string = (value, maximum) => {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || Array.from(value).length > maximum || Array.from(value).some(character => {
    const point = character.codePointAt(0)
    return (point < 32 && ![9, 10, 13].includes(point)) || point === 127
  })) throw invalid()
  return value
}
const strings = (value, min, max, length) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw invalid()
  return Array.from(value, item => string(item, length))
}
const canonical = value => Array.isArray(value) ? value.map(canonical) : plain(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
export const agentSkillContentHash = value => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex")
export const readAgentSkillId = id => {
  if (typeof id !== "string" || !/^[a-z][a-z0-9_]{0,63}$/u.test(id)) throw invalid()
  return id
}
export const agentSkillVersion = revisionId => `managed-${revisionId}`
export const agentSkillDraft = spec => Object.fromEntries([...editable.filter(field => !spec.skillPackage || field !== "instruction"),
  ...(Object.hasOwn(spec, "skillPackage") ? ["skillPackage"] : []), ...(Object.hasOwn(spec, "subcategoryId") ? ["subcategoryId"] : []),
  ...(Object.hasOwn(spec, "imageWorkflow") ? ["imageWorkflow"] : [])].map(field => [field, structuredClone(spec[field])]))

export const createAgentSkillProfileRegistry = (spec, revision) => {
  const recipe = agentSkillRecipeFor(spec, revision)
  if (!recipe) throw invalid()
  const profileKey = `agent.skill.${spec.id}`
  const layout = spec.imageWorkflow ? `\nImage workflow v1: ${imageWorkflowInstructionV1(spec.imageWorkflow)} Include these layout constraints in the final copy-ready prompt; the handoff keeps the matching shortcut selected.` : ""
  const source = { profileKey, revision, status: "active", ownerKind: recipe.owner, inputKinds: [recipe.inputKind], inputSchemaVersion: 1,
    resultKind: recipe.owner, resultSchemaVersion: 1, locales: ["zh-CN"], compilerRevision: "instruction-compiler-v1", instruction: spec.instruction + layout }
  if (spec.skillPackage) {
    // Package text is already validated independently. Platform binding, never
    // frontmatter, selects the owner/schema; retain legacy profile policy below.
    const contentDigest = agentSkillContentHash(source)
    const profile = frozen({ ...source, contentDigest, executionSnapshot: { profileKey, revision, contentDigest, compilerRevision: source.compilerRevision } })
    const expected = { profileKey, revision, ownerKind: recipe.owner, inputKind: recipe.inputKind, inputSchemaVersion: 1,
      resultKind: recipe.owner, resultSchemaVersion: 1, locale: "zh-CN" }
    return Object.freeze({ resolve: input => {
      if (!exact(input, Object.keys(expected)) || Object.entries(expected).some(([key, value]) => input[key] !== value)) {
        throw Object.assign(new Error("Skill instruction profile is incompatible"), { code: "INSTRUCTION_PROFILE_INCOMPATIBLE" })
      }
      return profile
    } })
  }
  return createInstructionProfileRegistry({ profiles: [source] })
}
export const createAgentSkillProfile = (spec, revision) => {
  const recipe = agentSkillRecipeFor(spec, revision)
  return createAgentSkillProfileRegistry(spec, revision).resolve({ profileKey: `agent.skill.${spec.id}`, revision, ownerKind: recipe.owner, inputKind: recipe.inputKind, inputSchemaVersion: 1,
    resultKind: recipe.owner, resultSchemaVersion: 1, locale: "zh-CN" })
}

export const readAgentSkillDraft = ({ id, mode, definitionKey, draft }) => {
  readAgentSkillId(id)
  const packaged = Object.hasOwn(draft ?? {}, "skillPackage")
  if (!Object.hasOwn(agentSkillRecipes, mode) || !exact(draft, [...editable.filter(field => !packaged || field !== "instruction" || Object.hasOwn(draft, "instruction")),
    ...(packaged ? ["skillPackage"] : []), ...(Object.hasOwn(draft ?? {}, "subcategoryId") ? ["subcategoryId"] : []),
    ...(Object.hasOwn(draft ?? {}, "imageWorkflow") ? ["imageWorkflow"] : [])]) || !categories.has(draft.categoryId) ||
    (draft.subcategoryId !== undefined && !skillSubcategory(draft.categoryId, draft.subcategoryId)) ||
    (definitionKey !== `agent.skill.${id}` && (id !== mode || definitionKey !== agentSkillRecipes[mode].definitionKey)) ||
    !["rewrite", "tuning", "commerce", "variant"].includes(draft.icon) || !["document", "image", "video", "flexible"].includes(draft.delivery) ||
    !Number.isSafeInteger(draft.maxReferenceImages) || draft.maxReferenceImages < 0 || draft.maxReferenceImages > agentSkillRecipes[mode].maxImages ||
    typeof draft.requiresImages !== "boolean" || (draft.requiresImages && draft.maxReferenceImages === 0) ||
    !Number.isSafeInteger(draft.sortOrder) || draft.sortOrder < 0 || draft.sortOrder > 10000 ||
    !exact(draft.details, ["purpose", "inputs", "outputs"]) || !Array.isArray(draft.examples) || draft.examples.length < 1 || draft.examples.length > 6 ||
    (mode !== "custom_agent" && draft.delivery !== agentSkillRecipes[mode].delivery && !(mode === "creative_strategy" && draft.delivery === "document"))) throw invalid()
  if (draft.imageWorkflow != null) {
    if (mode !== "custom_agent" || draft.delivery !== "image" || !exact(draft.imageWorkflow, ["version", "shortcutId", "storyboardStyleId"]) || draft.imageWorkflow.version !== 1) throw invalid()
    try { imageWorkflowInstructionV1(draft.imageWorkflow) } catch { throw invalid() }
  }
  const examples = Array.from(draft.examples, example => {
    if (!exact(example, ["id", "title", "message"])) throw invalid()
    return { id: string(example.id, 80), title: string(example.title, 100), message: string(example.message, 4000) }
  })
  if (new Set(examples.map(example => example.id)).size !== examples.length) throw invalid()
  const compiled = packaged ? readSkillPackage(draft.skillPackage) : null
  if (compiled && Object.hasOwn(draft, "instruction") && draft.instruction !== compiled.instruction) throw invalid()
  const spec = { id, mode, definitionKey, ...draft, title: string(draft.title, 100), description: string(draft.description, 1000), hint: string(draft.hint, 500),
    tags: strings(draft.tags, 0, 16, 64), details: { purpose: string(draft.details.purpose, 2000), inputs: strings(draft.details.inputs, 1, 12, 500),
      outputs: strings(draft.details.outputs, 1, 12, 500) }, examples,
    ...(compiled ? { skillPackage: compiled.source, skillPackageMetadata: { name: compiled.metadata.name, description: compiled.metadata.description } } : {}),
    instruction: compiled ? compiled.instruction : string(draft.instruction, 32000) }
  try { createAgentSkillProfile(spec, AGENT_SKILL_BUILTIN_VERSION) } catch { throw invalid() }
  return frozen(spec)
}

const packagedSkillSpec = ({ binding, compiled }) =>
  readAgentSkillDraft({ ...binding, draft: agentSkillDraft({ ...binding, skillPackage: compiled.source }) })
const packages = loadBuiltinSkillPackages()
export const currentAgentSkillSpecs = Object.freeze(packages.map(packagedSkillSpec))
const revisions = new Map(packages.map(entry => [entry.binding.id,entry.revision]))
export const currentBuiltinAgentSkillIds = Object.freeze(new Set(currentAgentSkillSpecs.filter(spec => spec.id !== "task_variant").map(spec => spec.id)))
export const builtinAgentSkillVersionFor = spec => revisions.get(spec.id) ?? AGENT_SKILL_BUILTIN_VERSION

export const publicAgentSkill = (spec, revision, enabled = true, featured = false) => {
  const metadata = Object.fromEntries(["id", "definitionKey", ...editable.filter(field => field !== "instruction"),
    ...(Object.hasOwn(spec, "subcategoryId") ? ["subcategoryId"] : []), ...(Object.hasOwn(spec, "imageWorkflow") ? ["imageWorkflow"] : [])].map(field => [field, spec[field]]))
  return frozen({ ...structuredClone(metadata), revision, enabled, featured, execution: { kind: "builtin", mode: spec.mode } })
}
