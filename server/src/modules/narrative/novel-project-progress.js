import { needsIntermediateNovelMemory, readNovelRunGoal } from "./novel-run-goal.js"
import { readNovelReplanInstruction } from "./novel-chapter-replan.js"
import { novelReplanInstructionDigest } from "../../shared/novel-replan-impact.js"

const current = value => value?.sourceDisposition === "current"
const previous = state => state.previousChapter?.sources?.previousMemory?.confirmationId ?? null
const same = (generation, input, fields) => fields.every(key => (generation[key] ?? null) === (input[key] ?? null)) &&
  (generation.continuity?.previousMemory.confirmationId ?? generation.previousChapterMemoryConfirmationId ?? null) === (input.previousChapterMemoryConfirmationId ?? null)
const suggestion = (chapterIndex, stopAfter = "memory") => ({ version: 1, operation: "write", chapterRange: chapterIndex === null ? null :
  { startChapter: chapterIndex, endChapter: chapterIndex }, reviewPolicy: "none", stopAfter })
const error = message => Object.assign(new Error(message), { code: "NOVEL_VALIDATION_ERROR" })

// This projection never quotes, submits, publishes, confirms, or infers authority from chat history.
// Lightweight persisted facts select one chapter; its existing owner validates exact current sources.
// The Studio adapter supplies a project-scoped SQLite snapshot. Its reads are
// synchronous so the same projection can run inside a confirmation transaction.
export const createNovelProjectProgress = ({ store, owners }) => {
  const { projects, bibles, outlines, chapters, productions, prose, reviews, memories, replans, artifacts } = owners
  // Standalone reads suggest the next user action. An execution supplies its authorized
  // request time for a retry, or null to keep observing the interrupted Task.
  return Object.freeze({ read: ({ documentId, goal = null, qualityCycle = null, artifactRefs = [], replanInstruction, replanAdopted = false,
    retryFailedGeneration = () => false, allowIntermediateMemory = () => true, memoryRetry = {} }) => {
    const scope = { documentId }
    let effective = goal === null ? null : readNovelRunGoal(goal)
    const project = (projects.read(scope)).item
    const sources = { canvasStateVersion: project.canvasStateVersion, inputRevisionId: project.currentInput?.id ?? null,
      bibleConfirmationId: project.confirmedBible?.id ?? null, outlineConfirmationId: null, planRevisionId: null }
    let chapterIndex = effective?.chapterRange?.startChapter ?? null
    const result = (status, nextAction = null, blockers = []) => ({ item: { version: 1, documentId, goal, status, chapterIndex,
      nextAction, blockers, sources: { ...sources }, ...(goal === null && effective ? { suggestedGoal: effective } : {}) } })
    const blocked = (code, message) => result("blocked", null, [{ code, message }])
    const previousChapterBlocker = availability => {
      const prior = `第 ${chapterIndex - 1} 章`
      const required = { needs_prose: `补齐${prior}正文`, needs_prose_confirmation: `采用${prior}当前正文`, needs_memory: `采用${prior}的承接记忆`,
        needs_current_memory: `核对并采用与${prior}当前正文匹配的承接记忆` }[availability] ?? `核对${prior}的已采用正文与承接记忆`
      return blocked("NEEDS_PREVIOUS_CHAPTER", `继续第 ${chapterIndex} 章前，请先${required}。`)
    }
    const action = (kind, tool, input, message, extra = {}) => result(kind === "adopt" ? "awaiting_adoption" : kind === "observe" ? "waiting_task" : "ready",
      { kind, tool, input, message, ...extra })
    const complete = () => result("complete")
    const readState = (owner, index) => {
      const item = (owner.readProject({ ...scope, ...(index === undefined ? {} : { chapterIndex: index }) })).item
      sources.canvasStateVersion = Math.max(sources.canvasStateVersion, item.canvasStateVersion ?? 0)
      return item
    }
    const continuation = stage => Boolean(goal && (effective.stopAfter !== stage || effective.chapterRange && chapterIndex < effective.chapterRange.endChapter))
    const identities = (method, index, source) => {
      if (typeof store[method] !== "function") return []
      return (store[method]({ documentId, ...(index ? { chapterIndex: index } : {}),
        ...(source ? { source } : {}),
        artifactIds: [...new Set(artifactRefs.map(ref => ref.artifactId))].slice(0, 8) })).slice(0, 28)
    }
    const reuse = ({ tool, input, owner, method, source, matches, adopt, message }) => {
      for (const identity of identities(method, input.chapterIndex, source)) {
        const generation = (owner.read({ ...scope, taskId: identity.taskId })).item
        if (!current(generation) || !matches(generation)) continue
        if (generation.status === "failed" && retryFailedGeneration(generation)) continue
        if (generation.status === "succeeded" && generation.candidate) {
          const candidate = generation.candidate, artifactRefs = candidate.cards ? candidate.cards.map(card => card.artifact) : [candidate.artifact]
          return action("adopt", adopt.tool, adopt.input(generation), "已找到同一来源下保存的候选，请核对后确认采用。", { taskId: generation.taskId, artifactRefs })
        }
        return action("observe", "read_novel_generation", { taskId: generation.taskId }, "当前阶段已有任务，请先核对原任务及保存结果。", { taskId: generation.taskId })
      }
      return action("generate", tool, input, message)
    }
    if (!project.currentInput) return blocked("NEEDS_INPUT", "请先保存小说创作输入。")
    const target = project.currentInput.brief.targetChapters
    if (effective?.chapterRange?.endChapter > target) throw error("本轮章节范围超过当前小说目标章节数。")
    // Review operations may inspect existing prose even when foundation sources have changed;
    // the review owner reports that blocker and never grants foundation generation authority.
    if (!effective || effective.operation === "write") {
      if (!current(project.confirmedBible)) {
        if (!effective) effective = suggestion(null, "bible")
        const input = { inputRevisionId: project.currentInput.id, previousBibleConfirmationId: project.confirmedBible?.id ?? null }
        return reuse({ tool: "generate_novel_bible", input, owner: bibles, method: "listNovelGenerationIdentities",
          matches: generation => same(generation, input, ["inputRevisionId", "previousBibleConfirmationId"]), message: "生成与当前输入匹配的故事设定候选。",
          adopt: { tool: "confirm_novel_bible", input: g => ({ continueAfterConfirmation: continuation("bible"), expectedNovelStateVersion: project.novelStateVersion,
            expectedInputRevisionId: input.inputRevisionId, expectedPreviousConfirmationId: input.previousBibleConfirmationId,
            candidateTaskId: g.taskId, artifactRevisionId: g.candidate.artifact.revisionId }) } })
      }
      if (effective?.stopAfter === "bible") return complete()
      const outline = readState(outlines)
      sources.outlineConfirmationId = outline.confirmedOutline?.id ?? null
      if (!current(outline.confirmedOutline)) {
        if (!effective) effective = suggestion(null, "outline")
        const input = { inputRevisionId: project.currentInput.id, bibleConfirmationId: project.confirmedBible.id, previousOutlineConfirmationId: outline.confirmedOutline?.id ?? null }
        return reuse({ tool: "generate_novel_outline", input, owner: outlines, method: "listNovelOutlineGenerationIdentities",
          matches: generation => same(generation, input, ["inputRevisionId", "bibleConfirmationId", "previousOutlineConfirmationId"]), message: "生成与当前设定匹配的宏观总纲候选。",
          adopt: { tool: "confirm_novel_outline", input: g => ({ continueAfterConfirmation: continuation("outline"), expectedOutlineStateVersion: outline.outlineStateVersion,
            expectedInputRevisionId: input.inputRevisionId, expectedBibleConfirmationId: input.bibleConfirmationId,
            expectedPreviousConfirmationId: input.previousOutlineConfirmationId, candidateTaskId: g.taskId, artifactRevisionId: g.candidate.artifact.revisionId }) } })
      }
      if (effective?.stopAfter === "outline") return complete()
    } else {
      const outline = readState(outlines)
      sources.outlineConfirmationId = outline.confirmedOutline?.id ?? null
    }
    const planning = readState(chapters)
    sources.planRevisionId = planning.currentRevisionId
    const range = effective?.chapterRange ?? { startChapter: 1, endChapter: target }
    if (effective?.operation === "replan") {
      chapterIndex = range.startChapter
      if (replanAdopted) return complete()
      if (!current(project.confirmedBible)) return blocked("NEEDS_FOUNDATION", "重规划需要当前已确认的故事设定。")
      const impact = (replans.read({ ...scope, ...range })).item
      if (!impact.eligible) return result("blocked", null, impact.blockers)
      const input = { inputRevisionId: sources.inputRevisionId, bibleConfirmationId: sources.bibleConfirmationId, outlineConfirmationId: sources.outlineConfirmationId,
        planRevisionId: planning.currentRevisionId, mode: "replan", requestedChapter: range.startChapter, requestedEndChapter: range.endChapter,
        replanInstruction: readNovelReplanInstruction(replanInstruction), ...(range.startChapter > 12 ? { previousChapterMemoryConfirmationId: previous(impact) } : {}) }
      return reuse({ tool: "generate_novel_chapter_batch", input, owner: chapters, method: "listNovelChapterGenerationIdentities",
        matches: g => same(g, input, ["inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "mode", "requestedChapter"]) &&
          g.startChapter === range.startChapter && g.endChapter === range.endChapter && g.replan?.instructionDigest === novelReplanInstructionDigest(input.replanInstruction),
        message: `按本轮要求重规划第 ${range.startChapter}–${range.endChapter} 章，仅生成新的章卡候选。`, adopt: { tool: "confirm_novel_chapter_batch", input: g => ({
          continueAfterConfirmation: false, expectedPlanStateVersion: planning.planStateVersion, expectedPlanRevisionId: planning.currentRevisionId,
          expectedInputRevisionId: sources.inputRevisionId, expectedBibleConfirmationId: sources.bibleConfirmationId, expectedOutlineConfirmationId: sources.outlineConfirmationId,
          expectedReplanImpactDigest: impact.digest, candidateTaskId: g.taskId, cards: g.candidate.cards.map(card => ({ chapterIndex: card.chapterIndex, artifactId: card.artifact.artifactId, revisionId: card.artifact.revisionId })) }) } })
    }
    const facts = typeof store.readNovelProjectProgressFacts === "function"
      ? (store.readNovelProjectProgressFacts({ documentId, ...range })).chapters : []
    const cycle = index => qualityCycle?.chapters?.find(item => item.chapterIndex === index)
    let explicitReportReference = null
    if (effective?.operation === "review_revise" && !cycle(range.startChapter)?.revisionAttempted && artifactRefs.length) {
      const selections = []
      for (const ref of new Map(artifactRefs.map(ref => [`${ref.artifactId}:${ref.revisionId}`, ref])).values()) {
        const item = (artifacts.read({ ...scope, artifactId: ref.artifactId, revisionId: ref.revisionId })).item
        if (item.kind === "review") selections.push({ ref, item })
      }
      if (selections.length > 1) return blocked("SELECTED_REVIEW_AMBIGUOUS", "本轮选中了多份审稿版本，请明确选择一份当前报告后再修订。")
      if (selections.length) {
        const { ref, item } = selections[0]
        if (item.documentId !== documentId || item.currentRevisionId !== ref.revisionId) return blocked("SELECTED_REVIEW_CHANGED", "选中的审稿版本已经变化，请重新选择当前确切版本；本轮不会另行审稿。")
        explicitReportReference = ref
      }
    }
    const qualityDone = fact => {
      if (effective.reviewPolicy === "none") return true
      if (explicitReportReference) return false
      if (!fact.reviewTaskId || !fact.proseCurrent) return false
      if (effective.reviewPolicy === "report_only") return true
      const state = cycle(fact.chapterIndex)
      if (state?.revisionAttempted && !state.revisionAdopted) return false
      return fact.reviewEdited === false && fact.reviewHasIssues === false ||
        state?.revisionAdopted && (effective.stopAfter === "revision" || state.verificationTaskId === fact.reviewTaskId && ["completed", "succeeded"].includes(state.verificationStatus))
    }
    const done = fact => {
      if (!effective) return fact.memoryCurrent
      if (effective.stopAfter === "chapter_plan") {
        const card = planning.chapters.find(c => c.chapterIndex === fact.chapterIndex)
        return current(card) && !card.hasPendingEdit
      }
      if (effective.stopAfter === "production") return fact.productionCurrent
      if (effective.stopAfter === "prose") return fact.proseCurrent
      if (effective.stopAfter === "review") return Boolean(fact.reviewTaskId && fact.proseCurrent)
      if (effective.stopAfter === "memory") return fact.memoryCurrent && qualityDone(fact)
      const state = cycle(fact.chapterIndex)
      return state?.revisionAdopted && effective.stopAfter === "revision" || qualityDone(fact)
    }
    const selected = facts.find(fact => !done(fact))
    if (facts.length && !selected) { chapterIndex = range.endChapter; return complete() }
    chapterIndex = selected?.chapterIndex ?? range.startChapter
    if (!effective) effective = suggestion(chapterIndex)
    const prior = facts.find(fact => fact.chapterIndex === chapterIndex - 1)
    if (prior?.proseCurrent && !prior.memoryCurrent && needsIntermediateNovelMemory(effective, prior.chapterIndex)) {
      chapterIndex = prior.chapterIndex
      const handoff = nextMemory(true)
      if (handoff.item.status !== "complete") return handoff
      // Memory can be adopted between the range snapshot and its exact owner read.
      chapterIndex = selected.chapterIndex
      delete sources.memoryConfirmationId
    }
    const chapter = planning.chapters.find(item => item.chapterIndex === chapterIndex)
    const qualityOnly = effective.operation !== "write"
    if (!qualityOnly && (chapter?.hasPendingEdit || chapter?.planningStatus === "custom" && !current(chapter))) return blocked("CHAPTER_SOURCES_NEED_REVIEW", "章节细纲存在待确认编辑或变化的来源，请先核对。")
    if (!qualityOnly && (!chapter || chapter.planningStatus === "deferred" || !current(chapter)) && !chapter?.hasSourceContent) {
      const natural = planning.nextInitialRange ?? planning.nextRolling
      if (natural && natural.startChapter < effective.chapterRange.startChapter) return blocked("PREREQUISITE_OUTSIDE_GOAL", "所需前置细纲位于本轮授权范围之前，请先单独处理。")
      if (!natural || natural.startChapter !== chapterIndex) return blocked("NEEDS_CHAPTER_PLAN", "当前章节细纲的前置来源尚未就绪。")
      const endChapter = Math.min(natural.endChapter, effective.chapterRange.endChapter), rolling = natural === planning.nextRolling
      if (rolling && natural.previousChapter?.availability !== "ready") return previousChapterBlocker(natural.previousChapter?.availability)
      const input = { inputRevisionId: sources.inputRevisionId, bibleConfirmationId: sources.bibleConfirmationId, outlineConfirmationId: sources.outlineConfirmationId,
        planRevisionId: planning.currentRevisionId, mode: rolling ? "rolling" : "initial", requestedChapter: chapterIndex, requestedEndChapter: endChapter,
        ...(rolling ? { previousChapterMemoryConfirmationId: previous(natural) } : {}) }
      return reuse({ tool: "generate_novel_chapter_batch", input, owner: chapters, method: "listNovelChapterGenerationIdentities",
        matches: g => same(g, input, ["inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "mode", "requestedChapter"]) && g.startChapter === chapterIndex && g.endChapter === endChapter,
        message: `生成第 ${chapterIndex}–${endChapter} 章细纲候选。`, adopt: { tool: "confirm_novel_chapter_batch", input: g => ({
          continueAfterConfirmation: continuation("chapter_plan"), expectedPlanStateVersion: planning.planStateVersion, expectedPlanRevisionId: planning.currentRevisionId,
          expectedInputRevisionId: sources.inputRevisionId, expectedBibleConfirmationId: sources.bibleConfirmationId, expectedOutlineConfirmationId: sources.outlineConfirmationId,
          candidateTaskId: g.taskId, cards: g.candidate.cards.map(card => ({ chapterIndex: card.chapterIndex, artifactId: card.artifact.artifactId, revisionId: card.artifact.revisionId })) }) } })
    }
    if (effective.stopAfter === "chapter_plan") return complete()
    if (!qualityOnly) {
      const production = readState(productions, chapterIndex)
      sources.productionConfirmationId = production.confirmedProduction?.id ?? null
      if (production.availability === "needs_previous_chapter") return previousChapterBlocker(production.previousChapter?.availability)
      if (production.availability !== "ready") return blocked("NEEDS_PRODUCTION_SOURCES", "制作卡所需细纲、前章正文或记忆尚未就绪，请先核对来源。")
      if (!current(production.confirmedProduction)) {
        const input = { inputRevisionId: sources.inputRevisionId, bibleConfirmationId: sources.bibleConfirmationId, outlineConfirmationId: sources.outlineConfirmationId,
          planRevisionId: production.planRevisionId, chapterIndex, previousConfirmationId: production.confirmedProduction?.id ?? null,
          ...(chapterIndex > 1 ? { previousChapterMemoryConfirmationId: previous(production) } : {}) }
        return reuse({ tool: "generate_novel_chapter_production", input, owner: productions, method: "listNovelChapterProductionGenerationIdentities",
          matches: g => same(g, input, ["chapterIndex", "inputRevisionId", "bibleConfirmationId", "outlineConfirmationId", "planRevisionId", "previousConfirmationId"]),
          message: `生成第 ${chapterIndex} 章制作卡候选。`, adopt: { tool: "confirm_novel_chapter_production", input: g => ({
            continueAfterConfirmation: continuation("production"), chapterIndex, expectedProductionStateVersion: production.productionStateVersion,
            expectedPreviousConfirmationId: input.previousConfirmationId, expectedInputRevisionId: input.inputRevisionId, expectedBibleConfirmationId: input.bibleConfirmationId,
            expectedOutlineConfirmationId: input.outlineConfirmationId, expectedPlanRevisionId: input.planRevisionId, candidateTaskId: g.taskId, artifactRevisionId: g.candidate.artifact.revisionId }) } })
      }
      if (effective.stopAfter === "production") return complete()
      const state = readState(prose, chapterIndex)
      sources.proseConfirmationId = state.confirmedProse?.id ?? null; sources.proseRevisionId = state.currentArtifact?.revisionId ?? null
      if (state.hasPendingEdit) return blocked("PROSE_NEEDS_CONFIRMATION", "当前正文有未确认编辑，请先确认当前正文。")
      if (state.availability === "needs_previous_chapter") return previousChapterBlocker(state.previousChapter?.availability)
      if (state.availability !== "ready" || !current(state.production)) return blocked("NEEDS_PROSE_SOURCES", "当前正文的制作卡与前章来源尚未就绪。")
      if (!current(state.confirmedProse)) {
        const input = { chapterIndex, productionConfirmationId: state.production.confirmationId, baseCanonicalRevisionId: state.currentArtifact?.revisionId ?? null,
          previousConfirmationId: state.confirmedProse?.id ?? null, ...(chapterIndex > 1 ? { previousChapterMemoryConfirmationId: previous(state) } : {}) }
        return reuse({ tool: "generate_novel_chapter_prose", input, owner: prose, method: "listNovelChapterProseGenerationIdentities",
          source: input,
          matches: g => !g.revisionSource && same(g, input, ["chapterIndex", "productionConfirmationId", "previousConfirmationId"]) && (g.baseProse?.revisionId ?? null) === input.baseCanonicalRevisionId,
          message: `生成第 ${chapterIndex} 章正文候选。`, adopt: { tool: "confirm_novel_chapter_prose", input: g => ({
            continueAfterConfirmation: continuation("prose"), chapterIndex, expectedProseStateVersion: state.proseStateVersion,
            expectedPreviousConfirmationId: input.previousConfirmationId, expectedCanonicalRevisionId: input.baseCanonicalRevisionId,
            expectedProductionConfirmationId: input.productionConfirmationId, candidateTaskId: g.taskId, candidateRevisionId: g.candidate.artifact.revisionId, mode: "preserve_base" }) } })
      }
      if (effective.stopAfter === "prose") return complete()
    }
    if (effective.reviewPolicy !== "none") {
      const state = readState(reviews, chapterIndex)
      sources.productionConfirmationId = state.production?.confirmationId ?? null; sources.proseRevisionId = state.currentProse?.revisionId ?? null
      if (state.availability === "needs_previous_chapter") return previousChapterBlocker(state.previousChapter?.availability)
      if (state.availability !== "ready" || !state.currentProse || !current(state.production)) return blocked("NEEDS_REVIEW_SOURCES", "审稿需要当前有效的制作卡与正文；本轮不会补写缺失内容。")
      const input = { chapterIndex, productionConfirmationId: state.production.confirmationId, proseRevisionId: state.currentProse.revisionId,
        ...(chapterIndex > 1 ? { previousChapterMemoryConfirmationId: previous(state) } : {}) }
      const quality = cycle(chapterIndex)
      if (quality?.revisionAttempted && !quality.revisionAdopted) return quality.revisionTaskId
        ? action("observe", "read_novel_generation", { taskId: quality.revisionTaskId }, "本轮修订已尝试，请核对原任务或待采用候选，不再重复修订。", { taskId: quality.revisionTaskId })
        : blocked("REVISION_ATTEMPT_EXHAUSTED", "本轮修订已尝试，请核对原结果后另行决定。")
      let selectedReport = null, pending = null
      const reviewIdentities = identities("listNovelChapterReviewGenerationIdentities", explicitReportReference ? undefined : chapterIndex)
      // Selected identities are first in the existing store projection, ahead of recent rows.
      for (const identity of explicitReportReference ? reviewIdentities.slice(0, artifactRefs.length) : reviewIdentities) {
        const g = (reviews.read({ ...scope, taskId: identity.taskId })).item
        if (explicitReportReference && (g.report?.artifact.artifactId !== explicitReportReference.artifactId || g.report.artifact.revisionId !== explicitReportReference.revisionId)) continue
        if (!current(g) || !same(g, input, ["chapterIndex", "productionConfirmationId"]) || g.prose?.artifactId !== state.currentProse.artifactId || g.prose.revisionId !== input.proseRevisionId) continue
        if (g.status === "failed" && retryFailedGeneration(g)) continue
        if (g.status === "succeeded" && g.report) { selectedReport = g; break }
        pending ??= g
      }
      if (quality?.revisionAdopted && effective.stopAfter === "revision") return complete()
      if (!selectedReport) {
        if (explicitReportReference) return blocked("SELECTED_REVIEW_SOURCE_CHANGED", "选中的报告不再对应本章当前正文与制作卡，请重新核对确切来源；本轮不会改用其他报告或另行审稿。")
        if (quality?.verificationTaskId) return action("observe", "read_novel_generation", { taskId: quality.verificationTaskId }, "本轮复核已提交，请核对原任务。", { taskId: quality.verificationTaskId })
        if (pending) return action("observe", "read_novel_generation", { taskId: pending.taskId }, "当前来源已有审稿任务，请核对原结果。", { taskId: pending.taskId })
        return action("generate", "generate_novel_chapter_review", input, `生成第 ${chapterIndex} 章当前正文的审稿报告。`)
      }
      if (effective.reviewPolicy === "revise_once" && !quality?.revisionAttempted) {
        const report = selectedReport.report, manualSelection = Boolean(explicitReportReference && report.assessmentStatus === "edited_markdown")
        if (report.assessmentStatus !== "original" && !manualSelection) return blocked("REVIEW_EDITED", "报告已人工编辑，请明确核对后再决定修订，不依据旧评分自动改写。")
        if (manualSelection || report.originalAssessment.critical + report.originalAssessment.warning + report.originalAssessment.suggestion > 0) {
          const canonical = readState(prose, chapterIndex)
          if (!current(canonical.confirmedProse) || canonical.hasPendingEdit || canonical.currentArtifact?.revisionId !== input.proseRevisionId) {
            return blocked("PROSE_NEEDS_CONFIRMATION", "按报告修订前，请先确认当前正文版本。")
          }
          const intent = { chapterIndex, reviewArtifactId: report.artifact.artifactId, reviewRevisionId: report.artifact.revisionId }
          const binding = { ...input, previousConfirmationId: canonical.confirmedProse.id }
          return reuse({ tool: "generate_novel_chapter_revision", input: intent, owner: prose, method: "listNovelChapterProseGenerationIdentities",
            source: { ...binding, baseCanonicalRevisionId: canonical.currentArtifact.revisionId, reviewTaskId: selectedReport.taskId, reviewRevisionId: intent.reviewRevisionId },
            matches: g => same(g, binding, ["chapterIndex", "productionConfirmationId", "previousConfirmationId"]) &&
              g.baseProse?.artifactId === canonical.currentArtifact.artifactId && g.baseProse.revisionId === canonical.currentArtifact.revisionId &&
              g.revisionSource?.taskId === selectedReport.taskId && g.revisionSource.artifactId === intent.reviewArtifactId && g.revisionSource.revisionId === intent.reviewRevisionId,
            message: `按已保存报告生成第 ${chapterIndex} 章的一次修订候选。`, adopt: { tool: "confirm_novel_chapter_prose", input: g => ({
              continueAfterConfirmation: continuation("revision"), chapterIndex, expectedProseStateVersion: canonical.proseStateVersion,
              expectedPreviousConfirmationId: canonical.confirmedProse.id, expectedCanonicalRevisionId: canonical.currentArtifact.revisionId,
              expectedProductionConfirmationId: input.productionConfirmationId, candidateTaskId: g.taskId, candidateRevisionId: g.candidate.artifact.revisionId, mode: "preserve_base" }) } })
        }
      }
      if (effective.stopAfter !== "memory") return complete()
    }
    return nextMemory()

    function nextMemory(intermediate = false) {
      const memory = readState(memories, chapterIndex)
      sources.memoryConfirmationId = memory.currentConfirmation?.id ?? null
      if (memory.sources.availability !== "ready") return blocked("NEEDS_MEMORY_SOURCES", "承接记忆需要已确认的当前正文与前章记忆。")
      const memoryInput = { chapterIndex, proseConfirmationId: memory.sources.prose.confirmationId, previousChapterMemoryConfirmationId: memory.sources.previousMemory?.confirmationId ?? null }
      if (current(memory.currentConfirmation) && memory.currentConfirmation.proseConfirmationId === memoryInput.proseConfirmationId &&
        memory.currentConfirmation.proseArtifact.revisionId === memory.sources.prose.artifact.revisionId && memory.currentConfirmation.previousChapterMemoryConfirmationId === memoryInput.previousChapterMemoryConfirmationId) return complete()
      if (intermediate && !allowIntermediateMemory()) return blocked("NEEDS_PREVIOUS_CHAPTER",
        `第 ${chapterIndex + 1} 章需要第 ${chapterIndex} 章已采用的承接记忆。请单独确认记忆整理范围。`)
      const candidate = memory.candidates.find(current)
      const confirmation = g => ({ continueAfterConfirmation: Boolean(goal && chapterIndex < effective.chapterRange.endChapter), chapterIndex,
        candidateId: g.candidate.candidateId, ledgerRevisionId: g.candidate.ledgerRevisionId, expectedMemoryStateVersion: memory.memoryStateVersion,
        expectedPreviousConfirmationId: memory.currentConfirmation?.id ?? null, expectedProseConfirmationId: memoryInput.proseConfirmationId,
        expectedPreviousChapterMemoryConfirmationId: memoryInput.previousChapterMemoryConfirmationId })
      if (candidate) return action("adopt", "confirm_novel_chapter_memory", confirmation({ candidate }), "已有当前来源的记忆候选，请核对事实后确认采用。", {
        ...(candidate.taskId ? { taskId: candidate.taskId } : {}), artifactRefs: [candidate.artifact] })
      return reuse({ tool: "generate_novel_chapter_memory", input: memoryInput, owner: memories, method: "listNovelChapterMemoryGenerationIdentities",
        source: { ...memoryInput, proseArtifactId: memory.sources.prose.artifact.artifactId,
          proseRevisionId: memory.sources.prose.artifact.revisionId, memoryRetry },
        matches: g => same(g, memoryInput, ["chapterIndex", "proseConfirmationId"]) &&
          g.prose?.artifactId === memory.sources.prose.artifact.artifactId && g.prose.revisionId === memory.sources.prose.artifact.revisionId,
        message: `整理第 ${chapterIndex} 章已确认正文的承接记忆候选。`, adopt: { tool: "confirm_novel_chapter_memory", input: confirmation } })
    }
  } })
}
