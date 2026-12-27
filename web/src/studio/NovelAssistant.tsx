import { useState, type ReactNode } from "react"
import { ArrowRight } from "lucide-react"
import { apiRequest } from "../lib/api"
import { NovelProjectNextStep } from "../features/narrative/NovelProjectNextStep"
import type { NovelProjectProgress } from "../features/narrative/novel-project-progress-client"
import type { NovelRunGoal } from "../features/narrative/novel-run-goal"
import {
  novelStageLabel,
  novelGoalRangeLabel,
  singleChapterGoal,
} from "../features/narrative/novel-run-goal-display"
import { Notice } from "./common"
import type { Work, Revision } from "./Project"
import { run } from "./Runner"
import { useWritingTurn, type WritingPanel, type WritingRun } from "./WritingProgress"

type Intake = {
  inputRevisionId: string | null
  targetChapters: number | null
  targetWordsPerChapter: number | null
  goal?: NovelRunGoal | null
}
export type NovelDesk = {
  input: Intake
  progress: NovelProjectProgress
  run?: (WritingRun & { goal?: NovelRunGoal }) | null
}
export type ManuscriptProps = {
  assistant: WritingPanel
  work: Work
  chapter: number
  stage: string
  text: string
  viewed?: Revision
  dirty: boolean
  disabled: boolean
  conversationId: string
  refresh: () => void
  onOpen: (id: string) => void
  onStage: (stage: string, chapter: number) => void
  tools?: ReactNode
  editAction?: ReactNode
}

const stops = ["bible", "outline", "chapter_plan", "production", "prose", "memory"] as const
const writeGoal = (first: number, last: number, stop: NovelRunGoal["stopAfter"]): NovelRunGoal => ({
  version: 1,
  operation: "write",
  reviewPolicy: "none",
  stopAfter: stop,
  chapterRange: stop === "bible" || stop === "outline" ? null : { startChapter: first, endChapter: last },
})
export function NovelAssistant({
  work,
  desk,
  stage,
  chapter,
  dirty,
  disabled,
  text,
  viewed,
  assistant,
  onOpen,
  onStage,
  refresh,
  conversationId,
  editAction,
}: ManuscriptProps & { desk: NovelDesk }) {
  const id = work.project.id,
    base = "/work/" + id
  const { input, run: last, progress } = desk
  const turn = useWritingTurn({ work, run: last, refresh, onOpen, dirty, disabled })
  const firstBrief = work.revisions.find((r) => r.stage === "brief")
  const editingBrief = stage === "brief" && (dirty || (!!viewed && !viewed.adopted))
  const ready =
    !!input.inputRevisionId && !!input.targetChapters && !!input.targetWordsPerChapter && !editingBrief
  const [chapters, setChapters] = useState<string>()
  const [words, setWords] = useState<string>()
  const [override, setGoal] = useState<NovelRunGoal | null>(null)
  const target = ready || chapters === undefined ? input.targetChapters : Number(chapters) || null
  const length = words === undefined ? input.targetWordsPerChapter : Number(words) || null
  const next = progress.chapterIndex ?? 1
  const initial = (!last && input.goal) || null
  const interrupted = last && ["cancelled", "failed", "interrupted"].includes(last.status)
  const previous = interrupted ? last.goal : undefined
  const goal =
    override ??
    previous ??
    initial ??
    writeGoal(next, !input.inputRevisionId ? (target ?? 1) : next, "memory")
  const first = goal.chapterRange?.startChapter ?? next
  const end = goal.chapterRange?.endChapter ?? first
  const busy = disabled || turn.busy
  const needsReview = progress.nextAction?.kind === "adopt"
  const waiting = turn.waiting
  const initialText = stage === "brief" ? text : work.draft.message
  const stale = !!last?.stale
  const start = async (selected?: NovelRunGoal) => {
    if (turn.busy) return false
    return turn.perform(async () => {
      if (dirty && stage !== "brief") throw new Error("请先保存编辑中的文稿，再继续写作。")
      const source = ready
        ? ""
        : stage === "brief"
          ? text
          : firstBrief
            ? (await apiRequest<{ body: string }>(base + "/" + firstBrief.id)).body
            : work.draft.message
      const request = source.trim()
      let inputRevisionId = input.inputRevisionId
      const chosen = selected ?? goal
      if (!ready) {
        const total = target
        const size = length
        if (total) setChapters(String(total))
        if (size) setWords(String(size))
        if (!request) throw new Error("请先写下故事想法，或从创作简报中导入原稿。")
        if (!total || !size) throw new Error("请补齐目标章数和每章字数，确认后再开始写作。")
        if (chosen.chapterRange && chosen.chapterRange.endChapter > total)
          throw new Error("本轮结束章节不能超过目标章数。")
        const saved = await apiRequest<{ id: string }>(base + "/novel-input", {
          body: {
            body: request,
            expected: input.inputRevisionId,
            parentId: firstBrief?.id,
            targetChapters: total,
            targetWordsPerChapter: size,
          },
        })
        inputRevisionId = saved.id
        refresh()
      }
      const assetIds = work.draft.assets.map((a) => a.id)
      await run({
        documentId: id,
        conversationId,
        kind: "sequence",
        inputRevisionId,
        novelGoal: chosen,
        autoComplete: turn.auto,
        assetIds,
      })
      setGoal(null)
    })
  }
  const goalControls = (
    <div className="writing-goal">
      <label>
        本轮完成到
        <select
          aria-label="本轮完成到"
          disabled={busy}
          value={goal.stopAfter}
          onChange={(e) => setGoal(writeGoal(first, end, e.target.value as NovelRunGoal["stopAfter"]))}
        >
          {stops.map((s) => (
            <option key={s} value={s}>
              {novelStageLabel[s]}
            </option>
          ))}
        </select>
      </label>
      {goal.chapterRange && (target ?? 1) > 1 && (
        <label>
          写至第
          <input
            type="number"
            aria-label="本轮结束章节"
            min={first}
            max={target ?? 200}
            disabled={busy}
            value={end}
            onChange={(e) => setGoal(writeGoal(first, Number(e.target.value), goal.stopAfter))}
          />
          章
        </label>
      )}
    </div>
  )
  const approvedProse = work.revisions.find(
    (r) => r.chapter === chapter && r.adopted && (r.stage === "revision" || r.stage === "draft"),
  )
  const visible = ready && !turn.live && !waiting
  const final = progress.status === "complete"
  const action = progress.nextAction
  const displayGoal = final ? undefined : needsReview ? progress.suggestedGoal : goal
  const preview = displayGoal ? { ...progress, suggestedGoal: displayGoal } : progress
  const guide = (
    <>
      {!last && !work.messages.length && work.draft.message && (
        <article className="creative-turn local-turn-user">
          <div className="creative-user-message">
            <div className="local-turn-prompt">{work.draft.message}</div>
          </div>
        </article>
      )}
      <Notice text={turn.error} />
      {!ready && !turn.live && !waiting && (
        <section aria-label="确认小说目标" className="novel-project-next writing-intake">
          <header>
            <span className="novel-workbench-eyebrow">小说助手 · 创作要求</span>
          </header>
          <h3>{target && length ? "确认写作目标" : "还需要补充信息"}</h3>
          <p>先确定全书章数和每章篇幅。故事架构、总纲和章节卡会沿用这份要求。</p>
          <div className="writing-goal">
            <label>
              目标章数
              <input
                type="number"
                aria-label="目标章数"
                min={1}
                max={200}
                value={chapters ?? input.targetChapters ?? ""}
                disabled={busy}
                onChange={(e) => {
                  setChapters(e.target.value)
                  setGoal(null)
                }}
                placeholder="几章"
              />
            </label>
            <label>
              每章约
              <input
                type="number"
                aria-label="每章目标字数"
                min={200}
                max={20000}
                value={words ?? input.targetWordsPerChapter ?? ""}
                disabled={busy}
                onChange={(e) => setWords(e.target.value)}
                placeholder="字数"
              />
              字
            </label>
          </div>
          {goalControls}
          <button
            className="creative-primary"
            type="button"
            disabled={busy || (!initialText.trim() && !firstBrief) || !target || !length}
            onClick={() => void start()}
          >
            保存简报并开始创作
            <ArrowRight size={15} />
          </button>
          {!initialText.trim() && <small>可以在下方输入故事要求，或编辑左侧的创作简报。</small>}
        </section>
      )}
      {visible && (
        <>
          {!final && !needsReview && (
            <div className="writing-scope">
              <strong>
                全书 {target} 章 · 每章约 {length?.toLocaleString()} 字
              </strong>
              {goalControls}
            </div>
          )}
          <NovelProjectNextStep
            progress={preview}
            disabled={busy || dirty}
            autoComplete={turn.auto && !needsReview}
            onRefresh={refresh}
            onAction={(_, requested) => {
              if (action?.kind === "adopt" && action.taskId && requested === preview.suggestedGoal)
                onOpen(action.taskId)
              else void start(requested)
            }}
          />
          {needsReview && action?.taskId && viewed?.id === action.taskId && !dirty && (
            <button
              type="button"
              className="creative-primary"
              disabled={busy}
              onClick={() =>
                void turn.perform(async () => {
                  await apiRequest(base + "/adopt", {
                    body: {
                      id: viewed.id,
                      expected: work.revisions.find(
                        (r) => r.stage === viewed.stage && r.chapter === viewed.chapter && r.adopted,
                      )?.id,
                    },
                  })
                })
              }
            >
              确认采用此候选
            </button>
          )}
          {approvedProse && (
            <details className="novel-quality-actions">
              <summary>可选的质量检查</summary>
              <button
                disabled={busy}
                onClick={() => void start(singleChapterGoal(chapter, "review", "review"))}
              >
                只审稿
              </button>
              <button
                disabled={busy}
                onClick={() => void start(singleChapterGoal(chapter, "review_revise", "verification"))}
              >
                审稿并修订一次
              </button>
            </details>
          )}
        </>
      )}
      {!turn.live && !waiting && viewed && stage !== "brief" && (
        <div className="writing-edit-action">{editAction}</div>
      )}
      {stale && !ready && (
        <button className="creative-secondary" onClick={() => onStage("brief", 1)}>
          查看创作简报
        </button>
      )}
    </>
  )
  return assistant(guide, undefined, {
    running: turn.busy,
    record: turn.log,
    onOpen,
    viewedId: viewed?.id,
    dirty,
    auto: turn.auto,
    resetAuto: turn.resetAuto,
    needsInput: !ready || !!waiting,
    footer: (
      <>
        {!final && ready && last?.goal && (turn.live || waiting) && (
          <div className="writing-limit">
            {novelGoalRangeLabel(last.goal)} · 完成到{novelStageLabel[last.goal.stopAfter]}停止
          </div>
        )}
        {turn.footer}
      </>
    ),
  })
}
