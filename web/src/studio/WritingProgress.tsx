import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ArrowRight, RefreshCw, Square } from "lucide-react"
import { NarrativeCompletionChoice } from "../features/agent-chat/NarrativeCompletionChoice"
import { Dialog, Notice } from "./common"
import { cancelJob } from "./Runner"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { ExecutionSteps } from "./WritingExecution"
import { revisionIndex } from "./writing-execution"
import type { Work } from "./Project"
import "./writing-progress.css"

export type WritingStep = { stage: string; chapter: number; title: string }
export type SavedStep = WritingStep & { id: string; automatic?: boolean }
export type WritingRun = {
  id: string
  status: string
  kind?: string
  conversationId?: string
  error?: string
  created: string
  updated: string
  steps: WritingStep[]
  completed: SavedStep[]
  current?: string
  startedAt?: string
  currentStep?: WritingStep
  waiting?: SavedStep
  revisionId?: string
  shots?: { completed: number; count: number }
  total?: number
  autoComplete: boolean
  stale?: boolean
}
export type WritingControls = {
  running: boolean
  auto: boolean
  dirty: boolean
  viewedId?: string
  needsInput: boolean
  director?: Record<string, string | number>
  resetAuto: () => void
  record: ReactNode
  onOpen: (id: string) => void
  footer: ReactNode
}
export type WritingPanel = (guide: ReactNode, tools?: ReactNode, flow?: WritingControls) => ReactNode
export const inFlight = (run?: WritingRun | null) => !!run && ["running", "queued"].includes(run.status)
export const waitingForAdoption = (run?: WritingRun | null) =>
  run?.status === "awaiting_adoption" && !run.stale ? run.waiting : undefined

function Elapsed({ since }: { since: string }) {
  const [time, tick] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((time - Date.parse(since)) / 1000))
  return (
    <time>
      {seconds >= 60 ? Math.floor(seconds / 60) + " 分 " : ""}
      {seconds % 60} 秒
    </time>
  )
}

export function useWritingTurn({
  work,
  run,
  refresh,
  onOpen,
  dirty,
  disabled,
}: {
  work: Work
  run?: WritingRun | null
  refresh: () => void
  onOpen: (id: string) => void
  dirty: boolean
  disabled: boolean
}) {
  const documentId = work.project.id
  const versions = useMemo(() => revisionIndex(work.revisions), [work.revisions])
  const [auto, setAuto] = useState(false)
  const [confirmAuto, setConfirmAuto] = useState<string>()
  const [pending, setPending] = useState(false)
  const [error, report] = useState("")
  const live = inFlight(run)
  const waiting = waitingForAdoption(run)
  const finished = run?.status === "success"
  useEffect(() => {
    if (!live) setConfirmAuto(undefined)
  }, [live])
  const last = run?.completed.at(-1)
  const finalText =
    finished && last?.stage === "memory"
      ? run?.completed
          .slice()
          .reverse()
          .find((s) => s.stage === "revision" || s.stage === "draft" || s.stage === "shots")
      : undefined
  const latest = waiting?.id ?? finalText?.id ?? last?.id ?? run?.revisionId
  // Follow new results, but a finished job from a previous visit must not
  // replace the chapter or episode the reader has deliberately opened.
  const focused = useRef(waiting || live ? undefined : latest)
  useEffect(() => {
    if (!latest || dirty || focused.current === latest) return
    focused.current = latest
    onOpen(latest)
  }, [latest, dirty, onOpen])
  const busy = live || pending
  async function perform(action: () => Promise<void>) {
    if (pending) return false
    setPending(true)
    report("")
    try {
      await action()
      setAuto(false)
      refresh()
      return true
    } catch (e) {
      if ((e as { code?: string }).code !== "STUDIO_CANCELLED") report(normalizeRequestErrorMessage(e))
      refresh()
      return false
    } finally {
      setPending(false)
    }
  }
  const proceed = (autoComplete: boolean, stop = false) =>
    perform(async () => {
      if (!run) return
      await apiRequest("/jobs/" + run.id + "/continue-writing", {
        body: { documentId, revisionId: waiting?.id, autoComplete, stop },
      })
    })
  const footer = (
    <div className="writing-choice">
      <NarrativeCompletionChoice
        checked={live ? !!run?.autoComplete : auto}
        disabled={disabled || pending || !!(live && (run?.autoComplete || !run?.currentStep))}
        onChange={(value) => (live ? setConfirmAuto(value ? run?.id : undefined) : setAuto(value))}
      />
      {confirmAuto && live && run?.id === confirmAuto && (
        <Dialog title="自动完成本轮剩余步骤" onClose={() => setConfirmAuto(undefined)}>
          <p>
            自动采用从当前步骤到「{run.steps.at(-1)?.title}
            」的文本候选。后续调用会使用已确认的模型，可能产生费用。
          </p>
          <div className="st-row st-end">
            <button className="st-soft" onClick={() => setConfirmAuto(undefined)}>
              取消
            </button>
            <button
              className="st-primary"
              disabled={!live || pending}
              onClick={() => {
                setConfirmAuto(undefined)
                void proceed(true)
              }}
            >
              确认自动完成
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
  const comicRun = work.comic?.run
  const episode = comicRun && work.comic?.episodes[comicRun.chapter]
  const scope = comicRun?.goal?.scope
  const shotPlan =
    comicRun?.id === run?.id &&
    scope?.kind === "episode" &&
    episode?.progress.episode?.revisionId === scope.expectedEpisodeRevisionId
      ? episode.settings?.plan
      : undefined
  const log = run && (
    <section aria-label="本轮创作记录" className="writing-log">
      <header>
        <strong role="status">
          {live
            ? run.status === "queued"
              ? "正在排队"
              : "正在创作"
            : waiting
              ? "等待你核对"
              : run.stale
                ? "版本已更新"
                : finished
                  ? "本轮已完成"
                  : run.status === "cancelled"
                    ? "本轮已停止"
                    : run.status === "interrupted"
                      ? "本轮已中断"
                      : "本轮未完成"}
        </strong>
        {run.total ? (
          <span>
            {(waiting || live) && run.completed.length < run.total
              ? "第 " + (run.completed.length + 1) + " / " + run.total + " 阶段"
              : "已完成 " + run.completed.length + " / " + run.total + " 个阶段"}
          </span>
        ) : null}
        <button type="button" className="novel-icon-button" aria-label="刷新任务进度" onClick={refresh}>
          <RefreshCw size={14} />
        </button>
      </header>
      <ExecutionSteps
        run={run}
        comic={!!work.comic}
        shotPlan={shotPlan}
        versions={versions}
        dirty={dirty}
        onOpen={onOpen}
      />
      {live && (
        <div className="writing-now">
          <span role="status">{run.current ?? "正在准备…"} </span>
          <Elapsed since={run.startedAt ?? run.created} />
          <button
            type="button"
            className="creative-secondary"
            disabled={pending}
            onClick={() =>
              void perform(async () => {
                await cancelJob(run.id)
              })
            }
          >
            <Square size={12} /> 停止
          </button>
        </div>
      )}
      {live && <small>本轮到「{run.steps.at(-1)?.title ?? run.current ?? "本阶段"}」停止。</small>}
      {waiting && (
        <div className="writing-waiting">
          <div className="creative-next-step__actions">
            <button
              className="creative-primary"
              disabled={pending || disabled || dirty}
              onClick={() => void proceed(auto)}
            >
              {run.completed.length + 1 < (run.total ?? 0)
                ? auto
                  ? "采用并自动完成本轮"
                  : "采用并继续"
                : "采用候选"}
              <ArrowRight size={14} />
            </button>
            {run.completed.length + 1 < (run.total ?? 0) && (
              <button
                className="creative-secondary"
                disabled={pending || disabled || dirty}
                onClick={() => void proceed(false, true)}
              >
                仅采用并停止
              </button>
            )}
          </div>
        </div>
      )}
      {run.stale && <p>创作来源或候选已更新，请核对当前版本后继续。</p>}
      {!live && !finished && !waiting && run.error && <Notice text={run.error} />}
    </section>
  )
  return { busy, auto, resetAuto: () => setAuto(false), perform, live, waiting, footer, log, report, error }
}
