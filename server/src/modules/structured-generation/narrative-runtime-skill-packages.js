import { compileNarrativeSubjectUserMessage } from "../narrative/narrative-subject-method.js"
import { compileNarrativeShotUserMessage } from "../narrative/narrative-shot-method.js"
import { narrativeUserResources } from "./narrative-runtime-methods.js"

export { NARRATIVE_RUNTIME_SKILL_ROOT, loadNarrativeRuntimeSkillPackages, compilePackagedNarrativeInstruction } from "./narrative-runtime-methods.js"

export const compilePackagedNarrativeUserMessage = (stage, input, revision, { entries } = {}) => {
  const method = narrativeUserResources(stage, input, revision, entries)
  if (!method) return null
  return stage === "subject" ? compileNarrativeSubjectUserMessage(input, revision, method) : compileNarrativeShotUserMessage(input, revision, method)
}
