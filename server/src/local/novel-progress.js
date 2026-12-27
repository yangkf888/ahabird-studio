// The domain projection decides the next action. This adapter only translates
// Studio's project-scoped revisions to its chapter, candidate and source facts.
import { createHash } from "node:crypto"
import { createNovelProjectProgress } from "../modules/narrative/novel-project-progress.js"
import { novelReplanInstructionDigest } from "../shared/novel-replan-impact.js"
import { userExcludesNovelMemory } from "../modules/narrative/novel-run-goal.js"
import { problem, validate } from "./errors.js"

export const stageNames = {
  bible: "故事架构",
  macro: "故事总纲",
  outline: "章节卡",
  plan: "制作卡",
  draft: "章节正文",
  memory: "承接记忆",
  review: "章节检查",
  revision: "修订稿",
  verification: "修订核验",
}
const toolStages = {
  generate_novel_bible: "bible",
  generate_novel_outline: "macro",
  generate_novel_chapter_batch: "outline",
  generate_novel_chapter_production: "plan",
  generate_novel_chapter_prose: "draft",
  generate_novel_chapter_review: "review",
  generate_novel_chapter_revision: "revision",
  generate_novel_chapter_memory: "memory",
}
export function writingVersion(rows) {
  return createHash("sha256")
    .update(JSON.stringify(rows.filter((r) => !r.stage.includes("-")).map((r) => [r.id, r.adopted])))
    .digest("hex")
}
const artifact = (r) => ({ artifactId: r.id, revisionId: r.id })
const current = (r) => (r ? { id: r.id, confirmationId: r.id, sourceDisposition: "current" } : null)
const result = (item) => ({ item })
const slot = (stage, n = 0) => stage + ":" + n

export function projectNovel({ project, rows, input, goal = null, instructions = "", completed = [] }) {
  validate(project.projectType === "novel")
  const target = input.targetChapters ?? Math.max(1, ...rows.map((r) => r.chapter))
  const latest = new Map(),
    adopted = new Map(),
    active = new Set()
  for (const row of rows) {
    const key = slot(row.stage, row.chapter)
    if (!latest.has(key)) latest.set(key, row)
    if (row.adopted) {
      adopted.set(key, row)
      active.add(row.id)
    }
  }
  const get = (stage, n) => adopted.get(slot(stage, n))
  function candidate(stage, n = 0) {
    const row = latest.get(slot(stage, n))
    if (
      !row ||
      row.adopted ||
      row.origin === "agent-previous-source" ||
      !row.sources.every((id) => active.has(id))
    )
      return null
    if (stage === "memory" && row.sources.length && !row.sources.includes(prose(n)?.id)) return null
    return row
  }
  const prose = (n) => get("revision", n) ?? get("draft", n)
  const memory = (n) => {
    const m = get("memory", n),
      body = prose(n)
    return m && body && (!m.sources.length || m.sources.includes(body.id)) ? m : null
  }
  const previousChapter = (n) => ({
    availability: !prose(n - 1) ? "needs_prose" : memory(n - 1) ? "ready" : "needs_memory",
    sources: { previousMemory: current(memory(n - 1)) },
  })
  const bible = get("bible"),
    macro = get("macro"),
    rev = rows.length
  const source = {
    inputRevisionId: input.inputRevisionId,
    bibleConfirmationId: bible?.id,
    outlineConfirmationId: macro?.id,
  }
  const range = goal?.chapterRange ?? { startChapter: 1, endChapter: target }
  const cards = Array.from({ length: target }, (_, i) => get("outline", i + 1))
  const planRevisionId = rows.find((r) => r.adopted && r.stage === "outline")?.id ?? null
  const nextCard = cards.findIndex((r) => !r) + 1
  // One local Markdown chapter card is a single version and a single adoption.
  const next = nextCard
    ? { startChapter: nextCard, endChapter: nextCard, previousChapter: previousChapter(nextCard) }
    : null
  const facts = []
  for (let n = range.startChapter; n <= Math.min(target, range.endChapter); n++) {
    const report = get(get("revision", n) ? "verification" : "review", n)
    facts.push({
      chapterIndex: n,
      productionCurrent: !!get("plan", n),
      proseCurrent: !!prose(n),
      memoryCurrent: !!memory(n),
      reviewTaskId: report?.id,
      reviewEdited: !report?.assessment,
      reviewHasIssues: report?.assessment && Object.values(report.assessment).some((count) => count > 0),
    })
  }
  const qualityCycle = {
    chapters: completed
      .filter((r) => r.stage === "revision")
      .map((r) => ({
        chapterIndex: r.chapter,
        revisionAttempted: true,
        revisionAdopted: get("revision", r.chapter)?.id === r.id,
        verificationTaskId: get("verification", r.chapter)?.id,
        verificationStatus: "succeeded",
      })),
  }
  const generations = new Map()
  const register = (row, details) => {
    if (!row) return []
    const n = row.chapter
    generations.set(row.id, {
      ...source,
      taskId: row.id,
      status: "succeeded",
      sourceDisposition: "current",
      chapterIndex: n,
      candidate: { artifact: artifact(row) },
      ...details,
    })
    return [{ taskId: row.id }]
  }
  const confirmedReport = (n) => get(get("revision", n) ? "verification" : "review", n)
  const store = {
    readNovelProjectProgressFacts: () => ({ chapters: facts }),
    listNovelGenerationIdentities: () =>
      register(candidate("bible"), { previousBibleConfirmationId: bible?.id }),
    listNovelOutlineGenerationIdentities: () =>
      register(candidate("macro"), { previousOutlineConfirmationId: macro?.id }),
    listNovelChapterGenerationIdentities: () => {
      const n = goal?.operation === "replan" ? range.startChapter : nextCard
      const card = candidate("outline", n)
      if (!card) return []
      return register(card, {
        planRevisionId,
        mode: n > 12 ? "rolling" : "initial",
        requestedChapter: n,
        startChapter: n,
        endChapter: n,
        previousChapterMemoryConfirmationId: n > 12 ? memory(n - 1)?.id : null,
        candidate: { cards: [{ chapterIndex: n, artifact: artifact(card) }] },
      })
    },
    listNovelChapterProductionGenerationIdentities: ({ chapterIndex: n }) =>
      register(candidate("plan", n), {
        planRevisionId,
        previousConfirmationId: get("plan", n)?.id,
        previousChapterMemoryConfirmationId: memory(n - 1)?.id,
      }),
    listNovelChapterProseGenerationIdentities: ({ chapterIndex: n, source: binding }) => {
      const row = candidate(binding?.reviewTaskId ? "revision" : "draft", n)
      const origin = prose(n)
      return register(row, {
        productionConfirmationId: get("plan", n)?.id,
        previousConfirmationId: origin?.id,
        baseProse: origin && artifact(origin),
        previousChapterMemoryConfirmationId: memory(n - 1)?.id,
        ...(binding?.reviewTaskId
          ? { revisionSource: { taskId: binding.reviewTaskId, ...artifact(get("review", n)) } }
          : {}),
      })
    },
    listNovelChapterReviewGenerationIdentities: ({ chapterIndex: n }) => {
      const report = confirmedReport(n),
        body = prose(n)
      if (!report || !body) return []
      return register(report, {
        productionConfirmationId: get("plan", n)?.id,
        prose: artifact(body),
        previousChapterMemoryConfirmationId: memory(n - 1)?.id,
        report: {
          artifact: artifact(report),
          assessmentStatus: report.assessment ? "original" : "edited_markdown",
          originalAssessment: report.assessment,
        },
      })
    },
  }
  const generation = { read: ({ taskId }) => result(generations.get(taskId)) }
  const owner = (read) => ({ ...generation, readProject: ({ chapterIndex }) => result(read(chapterIndex)) })
  const owners = {
    projects: {
      read: () =>
        result({
          canvasStateVersion: project.stateVersion,
          novelStateVersion: rev,
          confirmedBible: current(bible),
          currentInput: input.inputRevisionId
            ? { id: input.inputRevisionId, brief: { targetChapters: target } }
            : null,
        }),
    },
    bibles: generation,
    outlines: owner(() => ({ confirmedOutline: current(macro), outlineStateVersion: rev })),
    chapters: owner(() => ({
      currentRevisionId: planRevisionId,
      planStateVersion: rev,
      chapters: cards.map((card, i) => ({
        ...current(card),
        chapterIndex: i + 1,
        planningStatus: card ? "planned" : "deferred",
      })),
      nextInitialRange: nextCard <= 12 ? next : null,
      nextRolling: nextCard > 12 ? next : null,
    })),
    productions: owner((n) => ({
      availability:
        n > 1 && !memory(n - 1) ? "needs_previous_chapter" : get("outline", n) ? "ready" : "needs_plan",
      confirmedProduction: current(get("plan", n)),
      planRevisionId,
      productionStateVersion: rev,
      previousChapter: previousChapter(n),
    })),
    prose: owner((n) => ({
      availability: get("plan", n) ? "ready" : "needs_production",
      production: current(get("plan", n)),
      confirmedProse: current(prose(n)),
      currentArtifact: prose(n) && artifact(prose(n)),
      previousChapter: previousChapter(n),
      proseStateVersion: rev,
      hasPendingEdit: !!prose(n) && !!candidate(prose(n).stage, n),
    })),
    memories: owner((n) => {
      const pending = candidate("memory", n),
        m = memory(n),
        body = prose(n)
      return {
        sources: {
          availability: body && (n === 1 || memory(n - 1)) ? "ready" : "needs_prose",
          prose: body && { ...current(body), artifact: artifact(body) },
          previousMemory: current(memory(n - 1)),
        },
        memoryStateVersion: rev,
        candidates: pending
          ? [
              {
                ...current(pending),
                taskId: pending.id,
                artifact: artifact(pending),
                candidateId: pending.id,
                ledgerRevisionId: pending.id,
              },
            ]
          : [],
        currentConfirmation: m
          ? {
              ...current(m),
              proseConfirmationId: body.id,
              proseArtifact: artifact(body),
              previousChapterMemoryConfirmationId: memory(n - 1)?.id ?? null,
            }
          : null,
      }
    }),
    reviews: owner((n) => ({
      availability: n > 1 && !memory(n - 1) ? "needs_previous_chapter" : "ready",
      previousChapter: previousChapter(n),
      production: current(get("plan", n)),
      currentProse: prose(n) && artifact(prose(n)),
    })),
    replans: {
      read: ({ startChapter: n, endChapter }) =>
        result({
          eligible: n === endChapter && !!get("outline", n) && !get("plan", n) && !prose(n) && !!macro,
          blockers: [
            { code: "REPLAN_NEEDS_REVIEW", message: "请只选择一章已规划且尚未制作或写作的章节卡。" },
          ],
          digest: novelReplanInstructionDigest(String(get("outline", n)?.id)),
          previousChapter: previousChapter(n),
        }),
    },
  }
  let progress
  try {
    progress = createNovelProjectProgress({ store, owners }).read({
      documentId: project.id,
      goal,
      qualityCycle,
      replanInstruction: instructions,
      replanAdopted: goal?.operation === "replan" && completed.some((c) => c.stage === "outline"),
      allowIntermediateMemory: () => !userExcludesNovelMemory(instructions),
    }).item
  } catch (e) {
    if (e.code === "NOVEL_VALIDATION_ERROR" || e.code === "VALIDATION_ERROR") problem(e.message)
    throw e
  }
  return progress
}

export function nextNovelStep(progress, rows) {
  const action = progress.nextAction
  if (!action) return null
  const saved = action.kind === "adopt" && rows.find((r) => r.id === action.taskId)
  let stage = saved ? saved.stage : toolStages[action.tool]
  if (
    stage === "review" &&
    rows.some((r) => r.chapter === progress.chapterIndex && r.adopted && r.stage === "revision")
  )
    stage = "verification"
  validate(stage && stageNames[stage], "请先核对此阶段已保存的候选。")
  const chapter = stage === "bible" || stage === "macro" ? 0 : progress.chapterIndex
  return {
    stage,
    chapter,
    title: (chapter ? "第 " + chapter + " 章 · " : "") + stageNames[stage],
    ...(saved ? { id: saved.id } : {}),
  }
}
