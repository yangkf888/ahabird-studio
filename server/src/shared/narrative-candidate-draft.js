import { createHash } from "node:crypto"

const MAX_MARKDOWN = 1_000_000
const MAX_ISSUES = 6_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const PATH = /^(?:scriptMarkdown|shotMarkdown|subjectMarkdown|result\.(?:scriptMarkdown|shotMarkdown|subjectMarkdown))(?:\.[A-Za-z][A-Za-z0-9_]*(?:\[\d+\])?)*$/u
const plain = value => Boolean(value && Object.getPrototypeOf(value) === Object.prototype)
const exact = (value, keys) => plain(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key)
  return descriptor?.enumerable && Object.hasOwn(descriptor, "value")
})
const hash = value => createHash("sha256").update(value, "utf8").digest("hex")
const safeText = (value, maximum) => typeof value === "string" && value.trim().length > 0 &&
  Array.from(value).length <= maximum && !Array.from(value).some(character => {
    const point = character.codePointAt(0)
    return point <= 31 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xd800 && point <= 0xdfff
  })
const invalid = path => Object.assign(new TypeError("漫剧待修候选不符合契约。"), {
  code: "NARRATIVE_CANDIDATE_DRAFT_INVALID", path
})
const fieldFor = stage => stage === "script" ? "scriptMarkdown" : stage === "shots" ? "shotMarkdown" : "subjectMarkdown"

export const readNarrativeCandidateDraft = value => {
  if (!exact(value, ["version", "stage", "markdown", "issues", "digest"]) || value.version !== 1 ||
    !["script", "subjects", "shots"].includes(value.stage) || !safeText(value.markdown, value.stage === "script" ? 500_000 : MAX_MARKDOWN) ||
    value.markdown !== value.markdown.trim() || typeof value.digest !== "string" || !/^[0-9a-f]{64}$/u.test(value.digest) || hash(value.markdown) !== value.digest ||
    !Array.isArray(value.issues) || value.issues.length < 1 || value.issues.length > MAX_ISSUES) throw invalid("draft")
  const prefix = fieldFor(value.stage)
  const issues = Array.from(value.issues, entry => {
    if (!exact(entry, ["code", "path", "message"]) || typeof entry.code !== "string" || !/^[A-Z][A-Z0-9_]{1,79}$/u.test(entry.code) ||
      typeof entry.path !== "string" || entry.path.length > 200 || !PATH.test(entry.path) ||
      !(entry.path.startsWith(prefix) || entry.path.startsWith(`result.${prefix}`)) ||
      !safeText(entry.message, 2000)) throw invalid("draft.issues")
    return Object.freeze({ ...entry })
  })
  return Object.freeze({ ...value, issues: Object.freeze(issues) })
}

export const readNarrativeRepair = repair => {
  if (!exact(repair, ["version", "sourceTaskId", "rootTaskId", "attempt", "draft"]) || repair.version !== 1 ||
    !UUID.test(repair.sourceTaskId) || !UUID.test(repair.rootTaskId) || ![1, 2].includes(repair.attempt)) throw invalid("repair")
  return { ...repair, draft: readNarrativeCandidateDraft(repair.draft) }
}
