import { createHash } from "node:crypto"
import { readInstructionProfileExecutionSnapshot } from "../structured-generation/instruction-profile-execution-snapshot.js"
import { readNovelMemorySnapshot } from "./novel-chapter-memory-ledger.js"
import { novelMemoryContextRevision, readFrozenNovelMemorySource, renderNovelMemoryCarryover } from "./novel-chapter-memory-method.js"
import { readNovelChapterContinuity } from "./novel-chapter-continuity.js"
import { readNovelRollingSourcePredecessors } from "./novel-rolling-source-contract.js"
import { readNovelChapterReplan } from "./novel-chapter-replan.js"

const invalid = path => { throw Object.assign(new TypeError("小说生成输入不符合冻结契约。"), { code: "NOVEL_VALIDATION_ERROR", path }) }
const exact = (value, fields, path) => {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype || Reflect.ownKeys(value).length !== fields.length ||
    !fields.every(key => { const descriptor = Object.getOwnPropertyDescriptor(value, key); return descriptor?.enumerable && Object.hasOwn(descriptor, "value") })) invalid(path)
  return value
}
const uuid = (value, path) => {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)) invalid(path)
  return value
}
const number = (value, max, path, min = 0) => { if (!Number.isSafeInteger(value) || value < min || value > max) invalid(path); return value }
const text = (value, max, path, empty = false) => {
  if (typeof value !== "string" || !empty && !value.trim()) invalid(path)
  let count = 0
  for (const character of value) { const point = character.codePointAt(0); if (++count > max || point >= 0xd800 && point <= 0xdfff || point === 127 || point < 32 && ![9,10,13].includes(point)) invalid(path) }
  return value
}
const array = (value, max, path, read) => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > max || Reflect.ownKeys(value).length !== value.length + 1) invalid(path)
  const result = []
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) invalid(path)
    result.push(read(descriptor.value, `${path}[${index}]`))
  }
  return result
}
const coverageKeys = ["sourceCharacters", "includedCharacters", "complete", "ranges"]
const readRangeCoverage = (value, max, path) => {
  exact(value, coverageKeys, path)
  const sourceCharacters = number(value.sourceCharacters, max, path), includedCharacters = number(value.includedCharacters, sourceCharacters, path)
  if (typeof value.complete !== "boolean" || value.complete !== (sourceCharacters === includedCharacters)) invalid(path)
  let end = 0, sum = 0
  const ranges = array(value.ranges, 2, `${path}.ranges`, (range, field) => {
    exact(range, ["start", "end"], field)
    const start = number(range.start, sourceCharacters, field), next = number(range.end, sourceCharacters, field)
    if (start < end || next <= start) invalid(field)
    sum += next - start; end = next
    return { start, end: next }
  })
  if (sum !== includedCharacters) invalid(path)
  return { sourceCharacters, includedCharacters, complete: value.complete, ranges }
}
const readContext = input => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const userText = text(input.userText, 300000, "context.userText")
  const compressionLog = array(input.compressionLog, 1000, "context.compressionLog", (item, path) => text(item, 2000, path))
  const raw = exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "previousBible", "sourceChapters"], "context.coverage")
  if (raw.unit !== "unicode_codepoints" || raw.rangeEnd !== "exclusive" || raw.intakeBudgetCharacters !== 8000) invalid("context.coverage")
  const premise = readRangeCoverage(raw.premise, 20000, "coverage.premise"), lockedCanon = readRangeCoverage(raw.lockedCanon, 5000, "coverage.lockedCanon"),
    userOutline = readRangeCoverage(raw.userOutline, 100000, "coverage.userOutline"), previousBible = readRangeCoverage(raw.previousBible, 300000, "coverage.previousBible")
  if (!premise.complete || !lockedCanon.complete || !previousBible.complete) invalid("context.coverage")
  const sources = exact(raw.sourceChapters, ["budgetCharacters", "contextCharacters", "totalChapters", "selectedChapterIndices", "omittedChapterIndices", "chapters"], "coverage.sourceChapters")
  if (sources.budgetCharacters !== 12000) invalid("coverage.sourceChapters.budgetCharacters")
  const indices = (value, path) => {
    const result = array(value, 200, path, (index, field) => number(index, 200, field, 1))
    if (result.some((value, index) => index > 0 && value <= result[index - 1])) invalid(path)
    return result
  }
  const selected = indices(sources.selectedChapterIndices, "coverage.selectedChapterIndices"), omitted = indices(sources.omittedChapterIndices, "coverage.omittedChapterIndices")
  const chapters = array(sources.chapters, 200, "coverage.chapters", (chapter, path) => {
    exact(chapter, ["chapterIndex", "title", "selected", ...coverageKeys], path)
    const chapterIndex = number(chapter.chapterIndex, 200, path, 1)
    const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, chapter[key]])), 500000, path)
    if (typeof chapter.selected !== "boolean" || chapter.selected !== selected.includes(chapterIndex) || chapter.selected === omitted.includes(chapterIndex) || !chapter.selected && range.includedCharacters !== 0) invalid(path)
    return { chapterIndex, title: text(chapter.title, 100, path), selected: chapter.selected, ...range }
  })
  if (number(sources.totalChapters, 200, "coverage.totalChapters") !== chapters.length || selected.length + omitted.length !== chapters.length ||
    chapters.some((chapter, index) => index > 0 && chapter.chapterIndex <= chapters[index - 1].chapterIndex)) invalid("coverage.sourceChapters")
  return { userText, compressionLog, coverage: { unit: raw.unit, rangeEnd: raw.rangeEnd, intakeBudgetCharacters: 8000,
    intakeCharacters: number(raw.intakeCharacters, 8000, "coverage.intakeCharacters"), premise, lockedCanon, userOutline, previousBible,
    sourceChapters: { budgetCharacters: 12000, contextCharacters: number(sources.contextCharacters, 12000, "coverage.contextCharacters"), totalChapters: chapters.length,
      selectedChapterIndices: selected, omittedChapterIndices: omitted, chapters } } }
}
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = context => createHash("sha256").update(JSON.stringify(canonical(context)), "utf8").digest("hex")
const freeze = value => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value) } return value }

export const narrativeGenerationProfileRequest = (operation, schemaVersion = 1, frozenRevision = null) => {
  if (schemaVersion === 4 && operation === "novel_outline_batch") {
    if (frozenRevision !== null && frozenRevision !== "builtin-novel-outline-batch-v6") invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-outline-batch", revision: "builtin-novel-outline-batch-v6", ownerKind: "narrative_generation",
      inputKind: operation, inputSchemaVersion: 4, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (schemaVersion === 3 && operation === "novel_outline_batch") {
    const revisions = ["builtin-novel-outline-batch-v4", "builtin-novel-outline-batch-v5"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-outline-batch", revision: frozenRevision ?? revisions.at(-1), ownerKind: "narrative_generation",
      inputKind: operation, inputSchemaVersion: 3, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (schemaVersion !== 1) {
    if (schemaVersion !== 2 || !["novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft", "novel_chapter_review", "novel_chapter_revision"].includes(operation)) invalid("schemaVersion")
    if (operation === "novel_chapter_draft") {
      const revisions = ["builtin-novel-chapter-prose-v2", "builtin-novel-chapter-prose-v3", "builtin-novel-chapter-prose-v4", "builtin-novel-chapter-prose-v5", "builtin-novel-chapter-prose-v6", "builtin-novel-chapter-prose-v7"]
      if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
      return { profileKey: "narrative.novel-chapter-prose", revision: frozenRevision ?? revisions.at(-1),
        ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 2,
        resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
    }
    if (operation === "novel_chapter_revision") {
      const revisions = ["builtin-novel-chapter-revision-v2", "builtin-novel-chapter-revision-v3", "builtin-novel-chapter-revision-v4", "builtin-novel-chapter-revision-v5", "builtin-novel-chapter-revision-v6"]
      if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
      return { profileKey: "narrative.novel-chapter-revision", revision: frozenRevision ?? revisions.at(-1),
        ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 2,
        resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
    }
    if (["novel_chapter_plan", "novel_chapter_review"].includes(operation)) {
      const stage = operation === "novel_chapter_plan" ? "production" : "review"
      const revisions = [`builtin-novel-chapter-${stage}-v2`, `builtin-novel-chapter-${stage}-v3`,
        ...(stage === "production" ? ["builtin-novel-chapter-production-v4", "builtin-novel-chapter-production-v5", "builtin-novel-chapter-production-v6", "builtin-novel-chapter-production-v7"] : ["builtin-novel-chapter-review-v4", "builtin-novel-chapter-review-v5"])]
      if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
      return { profileKey: `narrative.novel-chapter-${stage}`, revision: frozenRevision ?? revisions.at(-1), ownerKind: "narrative_generation",
        inputKind: operation, inputSchemaVersion: 2, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
    }
    const revisions = ["builtin-novel-outline-batch-v2", "builtin-novel-outline-batch-v3", "builtin-novel-outline-batch-v3.1"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-outline-batch", revision: frozenRevision ?? revisions.at(-1), ownerKind: "narrative_generation",
      inputKind: operation, inputSchemaVersion: 2, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (!["novel_bible", "novel_outline_macro", "novel_outline_batch", "novel_chapter_plan", "novel_chapter_draft", "novel_chapter_review", "novel_chapter_revision", "novel_chapter_memory"].includes(operation)) invalid("operation")
  if (operation === "novel_chapter_memory") {
    const revisions = ["builtin-novel-chapter-memory-v1", "builtin-novel-chapter-memory-v2", "builtin-novel-chapter-memory-v3", "builtin-novel-chapter-memory-v4"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-chapter-memory", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (operation === "novel_chapter_revision") {
    const revisions = ["builtin-novel-chapter-revision-v1", "builtin-novel-chapter-revision-v1.1", "builtin-novel-chapter-revision-v1.2", "builtin-novel-chapter-revision-v1.3", "builtin-novel-chapter-revision-v1.4"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-chapter-revision", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1,
      resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (operation === "novel_chapter_review") {
    const revisions = ["builtin-novel-chapter-review-v1", "builtin-novel-chapter-review-v1.1", "builtin-novel-chapter-review-v1.2", "builtin-novel-chapter-review-v1.3", "builtin-novel-chapter-review-v1.4"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-chapter-review", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (operation === "novel_chapter_draft") {
    const revisions = ["builtin-novel-chapter-prose-v1", "builtin-novel-chapter-prose-v1.1", "builtin-novel-chapter-prose-v1.2", "builtin-novel-chapter-prose-v1.3", "builtin-novel-chapter-prose-v1.4", "builtin-novel-chapter-prose-v1.5"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-chapter-prose", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1,
      resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (operation === "novel_chapter_plan") {
    const revisions = ["builtin-novel-chapter-production-v1", "builtin-novel-chapter-production-v1.1", "builtin-novel-chapter-production-v1.2", "builtin-novel-chapter-production-v1.3", "builtin-novel-chapter-production-v1.4"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-chapter-production", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  if (operation === "novel_outline_batch") {
    const revisions = ["builtin-novel-outline-batch-v1", "builtin-novel-outline-batch-v1.1", "builtin-novel-outline-batch-v1.2"]
    if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
    return { profileKey: "narrative.novel-outline-batch", revision: frozenRevision ?? revisions.at(-1),
      ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
  }
  const macro = operation === "novel_outline_macro"
  const revisions = macro ? ["builtin-novel-outline-macro-v1", "builtin-novel-outline-macro-v2", "builtin-novel-outline-macro-v3", "builtin-novel-outline-macro-v4", "builtin-novel-outline-macro-v5"]
    : ["builtin-novel-bible-v1", "builtin-novel-bible-v2", "builtin-novel-bible-v3", "builtin-novel-bible-v4"]
  if (frozenRevision !== null && !revisions.includes(frozenRevision)) invalid("instructionProfile.revision")
  return { profileKey: macro ? "narrative.novel-outline-macro" : "narrative.novel-bible", revision: frozenRevision ?? revisions.at(-1),
    ownerKind: "narrative_generation", inputKind: operation, inputSchemaVersion: 1, resultKind: "narrative_generation", resultSchemaVersion: 1, locale: "zh-CN" }
}
const readMacroContext = input => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const raw = exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "confirmedBible", "previousOutline", "sourceChapters"], "context.coverage")
  const { confirmedBible, previousOutline, ...rest } = raw
  const bible = readRangeCoverage(confirmedBible, 200000, "coverage.confirmedBible"), outline = readRangeCoverage(previousOutline, 200000, "coverage.previousOutline")
  if (!bible.complete || !bible.sourceCharacters || !outline.complete) invalid("context.coverage")
  const base = readContext({ ...input, coverage: { ...rest, previousBible: bible } })
  const coverage = { ...base.coverage }; delete coverage.previousBible
  return { ...base, coverage: { ...coverage, confirmedBible: bible, previousOutline: outline } }
}
const readMacroInput = value => {
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "inputRevisionId", "bibleConfirmationId", "previousOutlineConfirmationId", "targetChapters", "contextCompilerRevision", "contextDigest", "context", "instructionProfile"], "input")
  if (value.kind !== "narrative_generation" || value.schemaVersion !== 1 || value.contextCompilerRevision !== "novel-outline-macro-context-v1") invalid("input")
  const context = readMacroContext(value.context)
  if (value.contextDigest !== digest(context)) invalid("contextDigest")
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest(value.operation, value.schemaVersion, value.instructionProfile.revision)) } catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_outline_macro", documentId: uuid(value.documentId, "documentId"), inputRevisionId: uuid(value.inputRevisionId, "inputRevisionId"),
    bibleConfirmationId: uuid(value.bibleConfirmationId, "bibleConfirmationId"), previousOutlineConfirmationId: value.previousOutlineConfirmationId === null ? null : uuid(value.previousOutlineConfirmationId, "previousOutlineConfirmationId"),
    targetChapters: number(value.targetChapters, 200, "targetChapters", 1), contextCompilerRevision: "novel-outline-macro-context-v1", contextDigest: value.contextDigest, context, instructionProfile })
}
const readBatchContext = (input, continuity = null, sourceBacked = false) => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const raw = exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "confirmedBible", "confirmedOutline", "sourceChapters", "previousCards", "priorSourceChapters", "priorMemory", ...(sourceBacked ? ["sourceProsePredecessors"] : [])], "context.coverage")
  const { confirmedOutline, previousCards, priorSourceChapters, priorMemory, sourceProsePredecessors, ...rest } = raw
  const base = readMacroContext({ ...input, coverage: { ...rest, previousOutline: confirmedOutline } })
  if (!base.coverage.previousOutline.sourceCharacters) invalid("coverage.confirmedOutline")
  let priorCoverage
  if (continuity) priorCoverage = readContinuityCoverage(priorMemory, priorSourceChapters, continuity)
  else {
    exact(priorMemory, ["provided"], "coverage.priorMemory")
    if (priorMemory.provided !== false) invalid("coverage.priorMemory")
  }
  const seen = new Set(); let last = 0
  const cards = array(previousCards, 2, "coverage.previousCards", (card, path) => {
    exact(card, ["chapterIndex", "artifactId", "revisionId", "title", ...coverageKeys], path)
    const chapterIndex = number(card.chapterIndex, continuity ? 200 : 12, path, 1), artifactId = uuid(card.artifactId, path), revisionId = uuid(card.revisionId, path)
    if (chapterIndex <= last || seen.has(artifactId)) invalid(path)
    last = chapterIndex; seen.add(artifactId)
    const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, card[key]])), 200000, path)
    if (!range.complete || !range.sourceCharacters) invalid(path)
    return { chapterIndex, artifactId, revisionId, title: text(card.title, 200, path), ...range }
  })
  const coverage = { ...base.coverage }; delete coverage.previousOutline
  const sources = continuity ? priorCoverage.priorSourceChapters : array(priorSourceChapters, 2, "coverage.priorSourceChapters", (chapter, path) => {
    exact(chapter, ["chapterIndex", "title", ...coverageKeys], path)
    return { chapterIndex: number(chapter.chapterIndex, 200, path, 1), title: text(chapter.title, 100, path),
      ...readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, chapter[key]])), 500000, path) }
  })
  return { ...base, coverage: { ...coverage, confirmedOutline: base.coverage.previousOutline, previousCards: cards, priorSourceChapters: sources,
    priorMemory: continuity ? priorCoverage.priorMemory : { provided: false }, ...(sourceBacked ? { sourceProsePredecessors } : {}) } }
}
const readBatchInput = value => {
  const replanning = value.schemaVersion === 4
  const sourceBacked = value.schemaVersion === 3 || replanning && Object.hasOwn(value.context?.coverage ?? {}, "sourceProsePredecessors")
  const sequential = value.schemaVersion === 2 || value.schemaVersion === 3 || replanning && value.startChapter > 12
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "targetChapters", "mode", "requestedChapter", "startChapter", "endChapter", "contextCompilerRevision", "contextDigest", "context", "instructionProfile", ...(sequential ? ["continuity"] : []), ...(replanning ? ["replan"] : [])], "input")
  if (value.kind !== "narrative_generation" || ![1, 2, 3, 4].includes(value.schemaVersion) || value.contextCompilerRevision !== `novel-outline-batch-context-v${value.schemaVersion}`) invalid("input")
  if (replanning ? value.mode !== "replan" : sequential ? value.mode !== "rolling" : !["initial", "replan"].includes(value.mode)) invalid("input")
  const targetChapters = number(value.targetChapters, 200, "targetChapters", 1), upper = sequential || replanning ? targetChapters : Math.min(targetChapters, 12)
  const startChapter = number(value.startChapter, upper, "startChapter", sequential ? 13 : 1), endChapter = number(value.endChapter, upper, "endChapter", startChapter), requestedChapter = number(value.requestedChapter, upper, "requestedChapter", sequential ? 13 : 1)
  if (endChapter - startChapter >= 3) invalid("range")
  const replan = replanning ? readNovelChapterReplan(value.replan, startChapter, endChapter) : null
  if (replanning && (value.planRevisionId === null || requestedChapter !== startChapter)) invalid("replan")
  const continuity = sequential ? readNovelChapterContinuity(value.continuity, { chapterIndex: startChapter }) : null
  let context
  if (replanning) {
    const { replan: coverage, ...rest } = value.context?.coverage ?? {}
    exact(coverage, ["instruction", "baseCards"], "coverage.replan")
    if (coverage.instruction !== replan.instruction) invalid("coverage.replan")
    const baseCards = array(coverage.baseCards, 3, "coverage.replan.baseCards", (card, path) => {
      exact(card, ["chapterIndex", "sourceTaskId", "artifactId", "revisionId", "sourceReviewId", "title", ...coverageKeys], path)
      const identity = replan.baseCards.find(item => item.chapterIndex === card.chapterIndex)
      if (!identity || Object.keys(identity).some(key => identity[key] !== card[key])) invalid(path)
      const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, card[key]])), 200000, path)
      if (!range.complete || !range.sourceCharacters) invalid(path)
      return { ...identity, title: text(card.title, 200, path), ...range }
    })
    if (baseCards.length !== replan.baseCards.length || baseCards.some((card, index) => card.chapterIndex !== startChapter + index)) invalid("coverage.replan")
    context = readBatchContext({ ...value.context, coverage: rest }, continuity, sourceBacked)
    context.coverage.replan = { instruction: replan.instruction, baseCards }
  } else context = readBatchContext(value.context, continuity, sourceBacked)
  if (value.contextDigest !== digest(context) || context.coverage.previousCards.some(card => card.chapterIndex >= startChapter)) invalid("context")
  if (sequential) {
    if (requestedChapter !== startChapter) invalid("context")
    if (sourceBacked) context.coverage.sourceProsePredecessors = readNovelRollingSourcePredecessors(context.coverage.sourceProsePredecessors, { continuity, previousCards: context.coverage.previousCards, startChapter, inputRevisionId: value.inputRevisionId })
    else if (context.coverage.previousCards.length !== 2 || context.coverage.previousCards[0].chapterIndex !== startChapter - 2 || context.coverage.previousCards[1].chapterIndex !== startChapter - 1) invalid("context")
  } else {
    const priorSources = context.coverage.priorSourceChapters, expectedSources = context.coverage.sourceChapters.chapters.filter(chapter => chapter.chapterIndex < startChapter).slice(-2)
    if (priorSources.length !== expectedSources.length) invalid("coverage.priorSourceChapters")
    priorSources.forEach((chapter, index) => {
      const expected = expectedSources[index], total = expected.sourceCharacters, nearest = index === priorSources.length - 1, maximum = nearest ? 1920 : 720
      const ranges = total <= maximum ? [{ start: 0, end: total }] : nearest ? [{ start: 0, end: 320 }, { start: total - 1600, end: total }] : [{ start: total - 720, end: total }]
      if (chapter.chapterIndex !== expected.chapterIndex || chapter.title !== expected.title || chapter.sourceCharacters !== total || JSON.stringify(chapter.ranges) !== JSON.stringify(ranges)) invalid("coverage.priorSourceChapters")
    })
  }
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest(value.operation, value.schemaVersion, value.instructionProfile.revision)) } catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: value.schemaVersion, operation: "novel_outline_batch", documentId: uuid(value.documentId, "documentId"), inputRevisionId: uuid(value.inputRevisionId, "inputRevisionId"),
    bibleConfirmationId: uuid(value.bibleConfirmationId, "bibleConfirmationId"), outlineConfirmationId: uuid(value.outlineConfirmationId, "outlineConfirmationId"),
    planRevisionId: value.planRevisionId === null ? null : uuid(value.planRevisionId, "planRevisionId"), targetChapters, mode: value.mode, requestedChapter, startChapter, endChapter,
    ...(sequential ? { continuity } : {}), ...(replanning ? { replan } : {}), contextCompilerRevision: value.contextCompilerRevision, contextDigest: value.contextDigest, context, instructionProfile })
}
const readContinuityCoverage = (memory, prose, continuity) => {
  const source = continuity.previousMemory
  exact(memory, ["provided", "chapterIndex", "confirmationId", "ledgerRevisionId", "artifactId", "revisionId", "snapshotDigest", ...coverageKeys], "coverage.priorMemory")
  const memoryRange = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, memory[key]])), 500000, "coverage.priorMemory")
  if (memory.provided !== true || memory.chapterIndex !== source.chapterIndex || memory.confirmationId !== source.confirmationId || memory.ledgerRevisionId !== source.ledgerRevisionId ||
    memory.artifactId !== source.artifact.artifactId || memory.revisionId !== source.artifact.revisionId || memory.snapshotDigest !== source.snapshotDigest ||
    !memoryRange.complete || memoryRange.sourceCharacters !== Array.from(JSON.stringify(source.snapshot)).length) invalid("coverage.priorMemory")
  let index = 0
  const priorSourceChapters = array(prose, 2, "coverage.priorSourceChapters", item => {
    exact(item, ["chapterIndex", "proseConfirmationId", "artifactId", "revisionId", "title", "contentDigest", ...coverageKeys], "coverage.priorSourceChapters")
    const expected = continuity.priorProse[index]
    if (!expected || ["chapterIndex", "proseConfirmationId", "artifactId", "revisionId", "contentDigest"].some(key => item[key] !== expected[key])) invalid("coverage.priorSourceChapters")
    const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, item[key]])), 500000, "coverage.priorSourceChapters")
    const total = range.sourceCharacters, nearest = index === continuity.priorProse.length - 1, maximum = nearest ? 1920 : 720
    const ranges = total <= maximum ? [{ start: 0, end: total }] : nearest ? [{ start: 0, end: 320 }, { start: total - 1600, end: total }] : [{ start: total - 720, end: total }]
    if (total < 20 || JSON.stringify(range.ranges) !== JSON.stringify(ranges)) invalid("coverage.priorSourceChapters")
    index++
    return { ...expected, title: text(item.title, 200, "coverage.priorSourceChapters.title"), ...range }
  })
  if (priorSourceChapters.length !== continuity.priorProse.length) invalid("coverage.priorSourceChapters")
  return { priorSourceChapters, priorMemory: { provided: true, chapterIndex: source.chapterIndex, confirmationId: source.confirmationId,
    ledgerRevisionId: source.ledgerRevisionId, artifactId: source.artifact.artifactId, revisionId: source.artifact.revisionId, snapshotDigest: source.snapshotDigest, ...memoryRange } }
}
const readProductionContext = (input, continuity = null) => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const raw = exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "sourceChapters",
    "confirmedBible", "confirmedOutline", "chapterCard", "priorSourceChapters", "priorMemory"], "context.coverage")
  const { confirmedOutline, chapterCard, priorSourceChapters, priorMemory, ...rest } = raw
  const base = readMacroContext({ ...input, coverage: { ...rest, previousOutline: confirmedOutline } })
  if (!base.coverage.previousOutline.sourceCharacters) invalid("coverage.confirmedOutline")
  exact(chapterCard, ["artifactId", "revisionId", "title", ...coverageKeys], "coverage.chapterCard")
  const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, chapterCard[key]])), 200000, "coverage.chapterCard")
  if (!range.complete || !range.sourceCharacters) invalid("coverage.chapterCard")
  const card = { artifactId: uuid(chapterCard.artifactId, "coverage.chapterCard.artifactId"), revisionId: uuid(chapterCard.revisionId, "coverage.chapterCard.revisionId"),
    title: text(chapterCard.title, 200, "coverage.chapterCard.title"), ...range }
  let priorCoverage = { priorSourceChapters: [], priorMemory: { provided: false } }
  if (continuity) priorCoverage = readContinuityCoverage(priorMemory, priorSourceChapters, continuity)
  else {
    exact(priorMemory, ["provided"], "coverage.priorMemory")
    if (priorMemory.provided !== false) invalid("coverage.priorMemory")
    array(priorSourceChapters, 0, "coverage.priorSourceChapters", () => invalid("coverage.priorSourceChapters"))
  }
  const coverage = { ...base.coverage }; delete coverage.previousOutline
  return { ...base, coverage: { ...coverage, confirmedOutline: base.coverage.previousOutline, chapterCard: card, ...priorCoverage } }
}
const readProductionInput = value => {
  const sequential = value.schemaVersion === 2
  const guided = sequential && Object.hasOwn(value, "authorGuidance")
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "chapterIndex",
    "targetChapters", "targetWordsPerChapter", "sourceCard", "previousConfirmationId", "contextCompilerRevision", "contextDigest", "context", "instructionProfile", ...(sequential ? ["continuity"] : []), ...(guided ? ["authorGuidance"] : [])], "input")
  if (value.kind !== "narrative_generation" || ![1, 2].includes(value.schemaVersion) || value.contextCompilerRevision !== `novel-chapter-production-context-v${sequential ? 2 : 1}`) invalid("input")
  const targetChapters = number(value.targetChapters, 200, "targetChapters", 1), chapterIndex = number(value.chapterIndex, targetChapters, "chapterIndex", 1)
  const targetWordsPerChapter = number(value.targetWordsPerChapter, 20000, "targetWordsPerChapter", 200)
  const card = exact(value.sourceCard, ["sourceTaskId", "artifactId", "revisionId", "sourceReviewId"], "sourceCard")
  const sourceCard = { sourceTaskId: uuid(card.sourceTaskId, "sourceCard.sourceTaskId"), artifactId: uuid(card.artifactId, "sourceCard.artifactId"),
    revisionId: uuid(card.revisionId, "sourceCard.revisionId"), sourceReviewId: card.sourceReviewId === null ? null : uuid(card.sourceReviewId, "sourceCard.sourceReviewId") }
  const continuity = sequential ? readNovelChapterContinuity(value.continuity, { chapterIndex }) : null
  const context = readProductionContext(value.context, continuity)
  const authorGuidance = guided ? text(value.authorGuidance, 4000, "authorGuidance") : null
  if (guided && (authorGuidance !== authorGuidance.trim() || !context.userText.includes(`【本轮用户对制作卡的修订要求：仅规划未来，不覆盖已确认事实】\n${authorGuidance}`))) invalid("authorGuidance")
  if (value.contextDigest !== digest(context) || context.coverage.chapterCard.artifactId !== sourceCard.artifactId || context.coverage.chapterCard.revisionId !== sourceCard.revisionId) invalid("context")
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest(value.operation, value.schemaVersion, value.instructionProfile.revision)) } catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: value.schemaVersion, operation: "novel_chapter_plan", documentId: uuid(value.documentId, "documentId"), inputRevisionId: uuid(value.inputRevisionId, "inputRevisionId"),
    bibleConfirmationId: uuid(value.bibleConfirmationId, "bibleConfirmationId"), outlineConfirmationId: uuid(value.outlineConfirmationId, "outlineConfirmationId"), planRevisionId: uuid(value.planRevisionId, "planRevisionId"),
    chapterIndex, targetChapters, targetWordsPerChapter, sourceCard, previousConfirmationId: value.previousConfirmationId === null ? null : uuid(value.previousConfirmationId, "previousConfirmationId"),
    ...(sequential ? { continuity } : {}), ...(guided ? { authorGuidance } : {}), contextCompilerRevision: value.contextCompilerRevision, contextDigest: value.contextDigest, context, instructionProfile })
}
const readProseContext = (input, proseField = "existingProse", continuity = null) => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const raw = exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "sourceChapters",
    "confirmedBible", "confirmedOutline", "chapterCard", "priorSourceChapters", "priorMemory", "production", proseField], "context.coverage")
  const { production, [proseField]: existingProse, ...rest } = raw, base = readProductionContext({ ...input, coverage: rest }, continuity)
  exact(production, ["artifactId", "revisionId", "title", ...coverageKeys], "coverage.production")
  const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, production[key]])), 200000, "coverage.production")
  if (!range.complete || !range.sourceCharacters) invalid("coverage.production")
  const productionCoverage = { artifactId: uuid(production.artifactId, "coverage.production.artifactId"), revisionId: uuid(production.revisionId, "coverage.production.revisionId"),
    title: text(production.title, 200, "coverage.production.title"), ...range }
  let proseCoverage = null
  if (existingProse !== null) {
    exact(existingProse, ["artifactId", "revisionId", ...coverageKeys], `coverage.${proseField}`)
    const existingRange = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, existingProse[key]])), 500000, `coverage.${proseField}`)
    if (!existingRange.complete) invalid(`coverage.${proseField}`)
    proseCoverage = { artifactId: uuid(existingProse.artifactId, `coverage.${proseField}.artifactId`), revisionId: uuid(existingProse.revisionId, `coverage.${proseField}.revisionId`), ...existingRange }
  }
  if (proseField === "prose" && !proseCoverage?.sourceCharacters) invalid("coverage.prose")
  return { ...base, coverage: { ...base.coverage, production: productionCoverage, [proseField]: proseCoverage } }
}
const readRevisionReference = value => {
  exact(value, ["taskId", "artifactId", "revisionId", "mode"], "review")
  if (!["original", "edited_markdown"].includes(value.mode)) invalid("review.mode")
  return { taskId: uuid(value.taskId, "review.taskId"), artifactId: uuid(value.artifactId, "review.artifactId"), revisionId: uuid(value.revisionId, "review.revisionId"), mode: value.mode }
}
const readRevisionContext = (input, continuity = null) => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  exact(input.coverage, ["unit", "rangeEnd", "intakeBudgetCharacters", "intakeCharacters", "premise", "lockedCanon", "userOutline", "sourceChapters",
    "confirmedBible", "confirmedOutline", "chapterCard", "priorSourceChapters", "priorMemory", "production", "existingProse", "review"], "context.coverage")
  const { review, ...coverage } = input.coverage, base = readProseContext({ ...input, coverage }, "existingProse", continuity)
  exact(review, ["taskId", "artifactId", "revisionId", "mode", "title", ...coverageKeys], "coverage.review")
  const source = readRevisionReference(Object.fromEntries(["taskId", "artifactId", "revisionId", "mode"].map(key => [key, review[key]])))
  const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, review[key]])), 500000, "coverage.review")
  if (!range.complete || !range.sourceCharacters || !base.coverage.existingProse || base.coverage.existingProse.sourceCharacters < 20) invalid("coverage.review")
  return { ...base, coverage: { ...base.coverage, review: { ...source, title: text(review.title, 200, "coverage.review.title"), ...range } } }
}
const readChapterTextInput = (value, operation) => {
  const review = operation === "novel_chapter_review", revision = operation === "novel_chapter_revision", sequential = value.schemaVersion === 2
  const proseField = review ? "prose" : "existingProse", compiler = `novel-chapter-${revision ? "revision" : review ? "review" : "prose"}-context-v${sequential ? 2 : 1}`
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "sourceCard", "productionConfirmationId",
    "productionArtifact", "chapterIndex", "targetChapters", "targetWordsPerChapter", ...(review ? ["prose"] : ["baseProse", "previousConfirmationId"]), ...(revision ? ["review"] : []), "contextCompilerRevision", "contextDigest", "context", "instructionProfile", ...(sequential ? ["continuity"] : [])], "input")
  if (value.kind !== "narrative_generation" || ![1, 2].includes(value.schemaVersion) || value.operation !== operation || value.contextCompilerRevision !== compiler) invalid("input")
  const targetChapters = number(value.targetChapters, 200, "targetChapters", 1), chapterIndex = number(value.chapterIndex, targetChapters, "chapterIndex", 1)
  const targetWordsPerChapter = number(value.targetWordsPerChapter, 20000, "targetWordsPerChapter", 200)
  const card = exact(value.sourceCard, ["sourceTaskId", "artifactId", "revisionId", "sourceReviewId"], "sourceCard")
  const sourceCard = { sourceTaskId: uuid(card.sourceTaskId, "sourceCard.sourceTaskId"), artifactId: uuid(card.artifactId, "sourceCard.artifactId"), revisionId: uuid(card.revisionId, "sourceCard.revisionId"),
    sourceReviewId: card.sourceReviewId === null ? null : uuid(card.sourceReviewId, "sourceCard.sourceReviewId") }
  const ref = (item, path) => { exact(item, ["artifactId", "revisionId"], path); return { artifactId: uuid(item.artifactId, `${path}.artifactId`), revisionId: uuid(item.revisionId, `${path}.revisionId`) } }
  const productionArtifact = ref(value.productionArtifact, "productionArtifact"), baseProse = review ? ref(value.prose, "prose") : value.baseProse === null ? null : ref(value.baseProse, "baseProse")
  const continuity = sequential ? readNovelChapterContinuity(value.continuity, { chapterIndex }) : null
  const context = revision ? readRevisionContext(value.context, continuity) : readProseContext(value.context, proseField, continuity), reviewSource = revision ? readRevisionReference(value.review) : null
  if (revision && (!baseProse || !["taskId", "artifactId", "revisionId", "mode"].every(key => reviewSource[key] === context.coverage.review[key]) ||
    reviewSource.artifactId === baseProse.artifactId || reviewSource.revisionId === baseProse.revisionId)) invalid("review")
  if (value.contextDigest !== digest(context) || context.coverage.chapterCard.artifactId !== sourceCard.artifactId || context.coverage.chapterCard.revisionId !== sourceCard.revisionId ||
    context.coverage.production.artifactId !== productionArtifact.artifactId || context.coverage.production.revisionId !== productionArtifact.revisionId ||
    (baseProse === null) !== (context.coverage[proseField] === null) || baseProse && (baseProse.artifactId !== context.coverage[proseField].artifactId || baseProse.revisionId !== context.coverage[proseField].revisionId)) invalid("context")
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest(value.operation, value.schemaVersion, value.instructionProfile.revision)) } catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: value.schemaVersion, operation, documentId: uuid(value.documentId, "documentId"), inputRevisionId: uuid(value.inputRevisionId, "inputRevisionId"),
    bibleConfirmationId: uuid(value.bibleConfirmationId, "bibleConfirmationId"), outlineConfirmationId: uuid(value.outlineConfirmationId, "outlineConfirmationId"), planRevisionId: uuid(value.planRevisionId, "planRevisionId"),
    sourceCard, productionConfirmationId: uuid(value.productionConfirmationId, "productionConfirmationId"), productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter,
    ...(review ? { prose: baseProse } : { baseProse, previousConfirmationId: !revision && value.previousConfirmationId === null ? null : uuid(value.previousConfirmationId, "previousConfirmationId") }),
    ...(revision ? { review: reviewSource } : {}),
    ...(sequential ? { continuity } : {}), contextCompilerRevision: compiler, contextDigest: value.contextDigest, context, instructionProfile })
}
const readMemoryContext = (input, compilerRevision) => {
  exact(input, ["userText", "compressionLog", "coverage"], "context")
  const coverage = exact(input.coverage, ["unit", "rangeEnd", "prose", "previousMemory"], "context.coverage")
  if (coverage.unit !== "unicode_codepoints" || coverage.rangeEnd !== "exclusive") invalid("context.coverage")
  const p = exact(coverage.prose, ["artifactId", "revisionId", "title", ...coverageKeys], "coverage.prose")
  const proseRange = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, p[key]])), 500000, "coverage.prose")
  if (!proseRange.complete || proseRange.sourceCharacters < 20) invalid("coverage.prose")
  const prose = { artifactId: uuid(p.artifactId, "coverage.prose.artifactId"), revisionId: uuid(p.revisionId, "coverage.prose.revisionId"), title: text(p.title, 200, "coverage.prose.title"), ...proseRange }
  let previousMemory = null
  if (coverage.previousMemory !== null) {
    const compact = compilerRevision === "novel-chapter-memory-context-v3"
    const prior = exact(coverage.previousMemory, ["confirmationId", "ledgerRevisionId", "artifactId", "revisionId", "snapshotDigest", ...coverageKeys, ...(compact ? ["snapshotCharacters"] : [])], "coverage.previousMemory")
    const range = readRangeCoverage(Object.fromEntries(coverageKeys.map(key => [key, prior[key]])), 500000, "coverage.previousMemory")
    if (!range.complete || !range.sourceCharacters || typeof prior.snapshotDigest !== "string" || !/^[a-f0-9]{64}$/u.test(prior.snapshotDigest)) invalid("coverage.previousMemory")
    previousMemory = { confirmationId: uuid(prior.confirmationId, "coverage.previousMemory.confirmationId"), ledgerRevisionId: uuid(prior.ledgerRevisionId, "coverage.previousMemory.ledgerRevisionId"),
      artifactId: uuid(prior.artifactId, "coverage.previousMemory.artifactId"), revisionId: uuid(prior.revisionId, "coverage.previousMemory.revisionId"), snapshotDigest: prior.snapshotDigest, ...range,
      ...(compact ? { snapshotCharacters: number(prior.snapshotCharacters, 500000, "coverage.previousMemory.snapshotCharacters", 1) } : {}) }
  }
  return { userText: text(input.userText, 300000, "context.userText"), compressionLog: array(input.compressionLog, 0, "context.compressionLog", () => invalid("context.compressionLog")),
    coverage: { unit: coverage.unit, rangeEnd: coverage.rangeEnd, prose, previousMemory } }
}
const readMemoryInput = value => {
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "chapterIndex", "proseConfirmationId", "prose", "previousMemory", "contextCompilerRevision", "contextDigest", "context", "instructionProfile"], "input")
  const compilerRevision = novelMemoryContextRevision(value.instructionProfile?.revision)
  if (value.kind !== "narrative_generation" || value.schemaVersion !== 1 || value.operation !== "novel_chapter_memory" || value.contextCompilerRevision !== compilerRevision) invalid("input")
  const chapterIndex = number(value.chapterIndex, 200, "chapterIndex", 1)
  const ref = (item, path) => { exact(item, ["artifactId", "revisionId"], path); return { artifactId: uuid(item.artifactId, `${path}.artifactId`), revisionId: uuid(item.revisionId, `${path}.revisionId`) } }
  const prose = ref(value.prose, "prose"), context = readMemoryContext(value.context, compilerRevision)
  if (value.contextDigest !== digest(context) || prose.artifactId !== context.coverage.prose.artifactId || prose.revisionId !== context.coverage.prose.revisionId ||
    (chapterIndex === 1) !== (value.previousMemory === null) || (value.previousMemory === null) !== (context.coverage.previousMemory === null)) invalid("context")
  let previousMemory = null
  if (value.previousMemory !== null) {
    const raw = exact(value.previousMemory, ["confirmationId", "ledgerRevisionId", "artifact", "snapshot"], "previousMemory")
    let snapshot
    try { snapshot = readNovelMemorySnapshot(raw.snapshot) } catch { invalid("previousMemory.snapshot") }
    if (snapshot.ledger.as_of_chapter !== chapterIndex - 1) invalid("previousMemory.snapshot")
    previousMemory = { confirmationId: uuid(raw.confirmationId, "previousMemory.confirmationId"), ledgerRevisionId: uuid(raw.ledgerRevisionId, "previousMemory.ledgerRevisionId"), artifact: ref(raw.artifact, "previousMemory.artifact"), snapshot }
    const serialized = JSON.stringify(snapshot), prior = context.coverage.previousMemory
    if (previousMemory.confirmationId !== prior.confirmationId || previousMemory.ledgerRevisionId !== prior.ledgerRevisionId || previousMemory.artifact.artifactId !== prior.artifactId ||
      previousMemory.artifact.revisionId !== prior.revisionId || Array.from(serialized).length !== (prior.snapshotCharacters ?? prior.sourceCharacters) ||
      createHash("sha256").update(serialized, "utf8").digest("hex") !== prior.snapshotDigest || previousMemory.artifact.artifactId === prose.artifactId) invalid("previousMemory")
  }
  if (compilerRevision === "novel-chapter-memory-context-v3") {
    const carryover = renderNovelMemoryCarryover(previousMemory?.snapshot)
    if (previousMemory && Array.from(carryover).length !== context.coverage.previousMemory.sourceCharacters) invalid("coverage.previousMemory")
    readFrozenNovelMemorySource(value, carryover)
  }
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest(value.operation, value.schemaVersion, value.instructionProfile.revision)) } catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_memory", documentId: uuid(value.documentId, "documentId"), chapterIndex,
    proseConfirmationId: uuid(value.proseConfirmationId, "proseConfirmationId"), prose, previousMemory, contextCompilerRevision: compilerRevision, contextDigest: value.contextDigest, context, instructionProfile })
}
export const readNarrativeGenerationInput = value => {
  const operation = value && Object.getOwnPropertyDescriptor(value, "operation")?.value
  if (operation === "novel_chapter_memory") return readMemoryInput(value)
  if (["novel_chapter_review", "novel_chapter_draft", "novel_chapter_revision"].includes(operation)) return readChapterTextInput(value, operation)
  if (value && Object.getOwnPropertyDescriptor(value, "operation")?.value === "novel_chapter_plan") return readProductionInput(value)
  if (value && Object.getOwnPropertyDescriptor(value, "operation")?.value === "novel_outline_batch") return readBatchInput(value)
  if (value && Object.getOwnPropertyDescriptor(value, "operation")?.value === "novel_outline_macro") return readMacroInput(value)
  exact(value, ["kind", "schemaVersion", "operation", "documentId", "inputRevisionId", "previousBibleConfirmationId", "contextCompilerRevision", "contextDigest", "context", "instructionProfile"], "input")
  if (value.kind !== "narrative_generation" || value.schemaVersion !== 1 || value.operation !== "novel_bible" || value.contextCompilerRevision !== "novel-bible-context-v1") invalid("input")
  const context = readContext(value.context)
  if (value.contextDigest !== digest(context)) invalid("contextDigest")
  exact(value.instructionProfile, ["profileKey", "revision", "contentDigest", "compilerRevision"], "instructionProfile")
  let instructionProfile
  try { instructionProfile = readInstructionProfileExecutionSnapshot(value.instructionProfile,
    narrativeGenerationProfileRequest("novel_bible", 1, value.instructionProfile.revision)) }
  catch { invalid("instructionProfile") }
  return freeze({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_bible", documentId: uuid(value.documentId, "documentId"), inputRevisionId: uuid(value.inputRevisionId, "inputRevisionId"),
    previousBibleConfirmationId: value.previousBibleConfirmationId === null ? null : uuid(value.previousBibleConfirmationId, "previousBibleConfirmationId"),
    contextCompilerRevision: "novel-bible-context-v1", contextDigest: value.contextDigest, context, instructionProfile })
}
export const createNovelBibleTaskInput = ({ documentId, inputRevisionId, previousBibleConfirmationId = null, context, instructionProfile }) => {
  const normalized = readContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_bible", documentId, inputRevisionId, previousBibleConfirmationId,
    contextCompilerRevision: "novel-bible-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelMacroOutlineTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, previousOutlineConfirmationId = null, targetChapters, context, instructionProfile }) => {
  const normalized = readMacroContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_outline_macro", documentId, inputRevisionId, bibleConfirmationId, previousOutlineConfirmationId, targetChapters,
    contextCompilerRevision: "novel-outline-macro-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelOutlineBatchTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId = null, targetChapters, mode, requestedChapter, startChapter, endChapter, context, instructionProfile }) => {
  const normalized = readBatchContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_outline_batch", documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, targetChapters, mode, requestedChapter, startChapter, endChapter,
    contextCompilerRevision: "novel-outline-batch-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelOutlineBatchTaskInputV2 = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, targetChapters, mode, requestedChapter, startChapter, endChapter, continuity, context, instructionProfile }) => {
  const normalizedContinuity = readNovelChapterContinuity(continuity, { chapterIndex: startChapter }), normalized = readBatchContext(context, normalizedContinuity)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 2, operation: "novel_outline_batch", documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId,
    planRevisionId, targetChapters, mode, requestedChapter, startChapter, endChapter, continuity: normalizedContinuity, contextCompilerRevision: "novel-outline-batch-context-v2",
    contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelOutlineBatchTaskInputV3 = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, targetChapters, mode, requestedChapter, startChapter, endChapter, continuity, context, instructionProfile }) => {
  const normalizedContinuity = readNovelChapterContinuity(continuity, { chapterIndex: startChapter }), normalized = readBatchContext(context, normalizedContinuity, true)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 3, operation: "novel_outline_batch", documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId,
    planRevisionId, targetChapters, mode, requestedChapter, startChapter, endChapter, continuity: normalizedContinuity, contextCompilerRevision: "novel-outline-batch-context-v3",
    contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelOutlineReplanTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, targetChapters, requestedChapter, startChapter, endChapter, continuity, replan, context, instructionProfile }) =>
  readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 4, operation: "novel_outline_batch", documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId,
    planRevisionId, targetChapters, mode: "replan", requestedChapter, startChapter, endChapter, ...(continuity ? { continuity } : {}), replan,
    contextCompilerRevision: "novel-outline-batch-context-v4", contextDigest: digest(context), context, instructionProfile })
export const createNovelChapterProductionTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, chapterIndex,
  targetChapters, targetWordsPerChapter, sourceCard, previousConfirmationId = null, context, instructionProfile }) => {
  const normalized = readProductionContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_plan", documentId, inputRevisionId, bibleConfirmationId,
    outlineConfirmationId, planRevisionId, chapterIndex, targetChapters, targetWordsPerChapter, sourceCard, previousConfirmationId,
    contextCompilerRevision: "novel-chapter-production-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelChapterProseTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId,
  productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, baseProse = null, previousConfirmationId = null, context, instructionProfile }) => {
  const normalized = readProseContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_draft", documentId, inputRevisionId, bibleConfirmationId,
    outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId, productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, baseProse, previousConfirmationId,
    contextCompilerRevision: "novel-chapter-prose-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelChapterReviewTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId,
  productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, prose, context, instructionProfile }) => {
  const normalized = readProseContext(context, "prose")
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_review", documentId, inputRevisionId, bibleConfirmationId,
    outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId, productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, prose,
    contextCompilerRevision: "novel-chapter-review-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelChapterRevisionTaskInput = ({ documentId, inputRevisionId, bibleConfirmationId, outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId,
  productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, baseProse, previousConfirmationId, review, context, instructionProfile }) => {
  const normalized = readRevisionContext(context)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_revision", documentId, inputRevisionId, bibleConfirmationId,
    outlineConfirmationId, planRevisionId, sourceCard, productionConfirmationId, productionArtifact, chapterIndex, targetChapters, targetWordsPerChapter, baseProse, previousConfirmationId, review,
    contextCompilerRevision: "novel-chapter-revision-context-v1", contextDigest: digest(normalized), context: normalized, instructionProfile })
}
export const createNovelChapterMemoryTaskInput = ({ documentId, chapterIndex, proseConfirmationId, prose, previousMemory = null, context, instructionProfile }) => {
  const contextCompilerRevision = novelMemoryContextRevision(instructionProfile.revision), normalized = readMemoryContext(context, contextCompilerRevision)
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 1, operation: "novel_chapter_memory", documentId, chapterIndex, proseConfirmationId, prose, previousMemory,
    contextCompilerRevision, contextDigest: digest(normalized), context: normalized, instructionProfile })
}
const createSequentialTaskInput = (input, operation) => {
  const continuity = readNovelChapterContinuity(input.continuity, { chapterIndex: input.chapterIndex }), production = operation === "novel_chapter_plan", review = operation === "novel_chapter_review", revision = operation === "novel_chapter_revision"
  const context = production ? readProductionContext(input.context, continuity) : revision ? readRevisionContext(input.context, continuity) : readProseContext(input.context, review ? "prose" : "existingProse", continuity)
  const fields = ["documentId", "inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "sourceCard", "chapterIndex", "targetChapters", "targetWordsPerChapter",
    ...(!production ? ["productionConfirmationId", "productionArtifact"] : []), ...(production ? ["previousConfirmationId"] : review ? ["prose"] : ["baseProse", "previousConfirmationId"]),
    ...(production && input.authorGuidance ? ["authorGuidance"] : []), ...(revision ? ["review"] : [])]
  const values = { baseProse: null, previousConfirmationId: null, ...input }
  return readNarrativeGenerationInput({ kind: "narrative_generation", schemaVersion: 2, operation, ...Object.fromEntries(fields.map(field => [field, values[field]])), continuity,
    contextCompilerRevision: `novel-chapter-${production ? "production" : revision ? "revision" : review ? "review" : "prose"}-context-v2`, contextDigest: digest(context), context, instructionProfile: input.instructionProfile })
}
export const createNovelChapterProductionTaskInputV2 = input => createSequentialTaskInput(input, "novel_chapter_plan")
export const createNovelChapterProseTaskInputV2 = input => createSequentialTaskInput(input, "novel_chapter_draft")
export const createNovelChapterReviewTaskInputV2 = input => createSequentialTaskInput(input, "novel_chapter_review")
export const createNovelChapterRevisionTaskInputV2 = input => createSequentialTaskInput(input, "novel_chapter_revision")
