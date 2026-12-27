import { useState } from "react"
import {
  ComicProjectNextStep,
  comicStageLabel,
  remainingComicGoal,
} from "../features/narrative/ComicProjectNextStep"
import type { ComicProjectProgress } from "../features/narrative/comic-project-progress"
import type { ComicRunGoal } from "../features/narrative/comic-run-goal"
import { Notice } from "./common"
import { apiRequest } from "../lib/api"
import { run } from "./Runner"
import { useWritingTurn, type WritingRun } from "./WritingProgress"
import type { ManuscriptProps } from "./NovelAssistant"

type Production = {
  episodeCount: number
  targetDurationSeconds: number
  shotDurationSeconds: number
  targetShotCount: number
}
type Episode = {
  progress: ComicProjectProgress
  memory?: ComicProjectProgress
  settings?: { plan: Production; sourceMode: string; ratio: string; style: string }
}
export type ComicDesk = {
  episodes: Record<number, Episode>
  run?: (WritingRun & { goal?: ComicRunGoal; chapter: number }) | null
}
type Props = ManuscriptProps & {
  canonGuide?: React.ReactNode
  desk: ComicDesk
  options: Record<string, string>
  duration: number
  ratio: string
  style: string
  shotCount: number
  onConfigure: () => void
  onApply: () => Promise<void>
}

export function ComicAssistant({
  work,
  desk,
  canonGuide,
  chapter,
  stage,
  viewed,
  text,
  assistant,
  conversationId,
  disabled,
  dirty,
  onOpen,
  onStage,
  refresh,
  tools,
  editAction,
  options,
  duration,
  ratio,
  style,
  shotCount,
  onConfigure,
  onApply,
}: Props) {
  const documentId = work.project.id
  const current = desk.episodes[chapter],
    runState = desk.run
  const turn = useWritingTurn({ work, run: runState, refresh, onOpen, dirty, disabled })
  const [mode, setMode] = useState("novel")
  const [count, setCount] = useState<string>()
  const [minutes, setMinutes] = useState<string>()
  const [stopAfter, stop] = useState<ComicRunGoal["stopAfter"]>("shots")
  const plan = current?.settings?.plan ?? desk.episodes[chapter - 1]?.settings?.plan
  const total = Number(count ?? plan?.episodeCount ?? chapter)
  const length = Number(minutes ?? (plan ? plan.targetDurationSeconds / 60 : ""))
  const targetCount = length && duration ? Math.round((length * 60) / duration) : null
  const progress = current?.progress
  const episode = progress?.episode
  const step = progress?.stage ?? "script"
  const existing = work.revisions.filter((r) => r.chapter === chapter)
  const orig = existing.find((r) => r.stage === "source")
  const needsSource =
    !episode ||
    (!current.settings && !existing.some((r) => r.stage === "script" && r.adopted)) ||
    (stage === "source" && (dirty || (viewed && !viewed.adopted))) ||
    progress?.blockers.some(
      (b) =>
        b.code === "EPISODE_SOURCES_CHANGED" || (b.code === "CANDIDATE_SOURCES_CHANGED" && step === "script"),
    )
  const prior = chapter > 1 && !desk.episodes[chapter - 1]?.progress.sources.currentMemoryId
  const busy = disabled || turn.busy
  const order = ["script", "subjects", "shots"] as const
  const stages = order.slice(
    needsSource ? (mode === "script" ? 1 : 0) : Math.max(0, order.indexOf(step as (typeof order)[number])),
  )
  const interrupted = runState && ["failed", "interrupted", "cancelled"].includes(runState.status)
  const continuation = progress && interrupted ? remainingComicGoal(progress, runState.goal ?? null) : null
  const last = stages.some((s) => s === stopAfter) ? stopAfter : (continuation?.stopAfter ?? "shots")
  const resume = !!(
    interrupted &&
    runState?.chapter === chapter &&
    runState.shots?.completed &&
    step === "shots" &&
    progress?.nextAction?.kind === "generate"
  )
  const start = async (explicit?: ComicRunGoal, continueShots = false) => {
    if (busy) return false
    return turn.perform(async () => {
      if (dirty && stage !== "source") throw new Error("请先保存当前编辑的版本。")
      if (explicit?.scope.kind === "episode" && explicit.scope.episodeId !== episode?.id) {
        onStage("script", chapter - 1)
        return
      }
      let episodeId = episode?.id
      let revisionId = episode?.revisionId
      if (needsSource) {
        const article =
          stage === "source"
            ? text
            : orig
              ? (await apiRequest<{ body: string }>("/work/" + documentId + "/" + orig.id)).body
              : ""
        if (!article.trim()) throw new Error("请先粘贴或导入本集原文。")
        if (!length || !total) throw new Error("请填写总集数和每集时长。")
        const confirmed = await apiRequest<{ id: string }>("/work/" + documentId + "/comic-input", {
          body: {
            chapter,
            body: article,
            sourceMode: mode,
            ratio,
            duration,
            style,
            episodeCount: total,
            episodeDurationMinutes: length,
            expected: episode?.revisionId,
            parentId: orig?.id,
            scriptParentId: existing.find((r) => r.stage === "script")?.id,
          },
        })
        episodeId = existing.filter((r) => r.stage === "source").at(-1)?.id ?? confirmed.id
        revisionId = confirmed.id
        refresh()
      }
      if (!episodeId || !revisionId) throw new Error("请先核对本集取材范围。")
      const assetIds = work.draft.assets.map((a) => a.id)
      const target =
        explicit && (explicit.stopAfter === "memory" || progress?.nextAction?.kind === "regenerate_stage")
          ? explicit.stopAfter
          : last
      const goal: ComicRunGoal = {
        version: 1,
        scope: { kind: "episode", episodeId, expectedEpisodeRevisionId: revisionId },
        stopAfter: target,
      }
      await run({
        kind: "sequence",
        documentId,
        chapter,
        conversationId,
        comicGoal: goal,
        autoComplete: turn.auto,
        ...(continueShots ? { resumeId: runState?.id } : {}),
        assetIds,
        ratio,
        duration,
        style,
        shotCount,
        ...options,
      })
    })
  }
  const controls = (
    <div className="comic-run-goal">
      <div>
        <strong>第 {chapter} 集</strong>
        <label>
          本轮完成到
          <select
            className="comic-run-goal__trigger"
            aria-label="本轮完成到"
            value={last}
            disabled={busy}
            onChange={(e) => stop(e.target.value as ComicRunGoal["stopAfter"])}
          >
            {stages.map((s) => (
              <option key={s} value={s}>
                {comicStageLabel[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        每镜 {current?.settings?.plan.shotDurationSeconds ?? duration} 秒 ·{" "}
        {current?.settings?.ratio ?? ratio} ·{" "}
        {current?.settings?.plan.targetShotCount || targetCount || shotCount
          ? (current?.settings?.plan.targetShotCount || targetCount || shotCount) + " 镜"
          : "自动规划镜数"}
      </p>
      <button className="st-link" onClick={onConfigure}>
        导演设置
      </button>
    </div>
  )
  const viewing = stage === "source" && text.trim()
  const locked = turn.live || !!turn.waiting
  const memoryCandidate = current?.memory?.candidate?.candidateId
  const showProgress =
    (memoryCandidate && current.memory?.status === "awaiting_adoption") ||
    (!progress?.nextAction && current?.memory?.nextAction?.kind === "regenerate_stage")
      ? current.memory
      : progress
  const guide = (
    <>
      {!runState && !work.messages.length && work.draft.message && (
        <article className="creative-turn local-turn-user">
          <div className="creative-user-message">
            <div className="local-turn-prompt">{work.draft.message}</div>
          </div>
        </article>
      )}
      <Notice text={turn.error} />
      {resume && (
        <button
          type="button"
          disabled={busy || dirty}
          className="creative-primary"
          onClick={() => void start(undefined, true)}
        >
          从第 {(runState?.shots?.completed ?? 0) + 1} 镜继续
        </button>
      )}
      {!locked &&
        (prior ? (
          <section className="creative-next-step">
            <strong>前集需要承接记忆</strong>
            <p>
              继续第 {chapter} 集前，请先整理并确认第 {chapter - 1} 集承接记忆。
            </p>
            <button className="creative-secondary" onClick={() => onStage("script", chapter - 1)}>
              返回第 {chapter - 1} 集
            </button>
          </section>
        ) : needsSource ? (
          <section className="creative-next-step writing-intake" aria-label="确认本集来源">
            <strong>第 {chapter} 集 · 确认来源与分集</strong>
            {progress?.blockers.map((b) => (
              <p key={b.code}>{b.message}</p>
            ))}
            <div className="writing-goal">
              <label>
                素材类型
                <select
                  aria-label="素材类型"
                  value={mode}
                  disabled={busy}
                  onChange={(e) => setMode(e.target.value)}
                >
                  <option value="novel">小说原文或故事想法</option>
                  <option value="script">已有正式剧本</option>
                </select>
              </label>
              <label>
                共
                <input
                  type="number"
                  aria-label="总集数"
                  value={count ?? total}
                  min={chapter}
                  max={200}
                  onChange={(e) => setCount(e.target.value)}
                />
                集
              </label>
              <label>
                每集约
                <input
                  type="number"
                  aria-label="每集时长（分钟）"
                  min={1}
                  max={60}
                  value={minutes ?? (length || "")}
                  placeholder="分钟"
                  onChange={(e) => setMinutes(e.target.value)}
                />
                分钟
              </label>
            </div>
            <p>
              {mode === "script"
                ? "保留原剧本，直接提取主体与场景。生成分镜时，每场对应一镜，请用「### 场次 01｜场名」分隔各场。"
                : "先核对本集原文，再生成剧本。下一集单独选择来源。"}
            </p>
            {controls}
            {stage !== "source" ? (
              <button className="creative-secondary" onClick={() => onStage("source", chapter)}>
                查看本集原文
              </button>
            ) : (
              <button
                className="creative-primary"
                onClick={() => void start()}
                disabled={busy || !viewing || !length || total < chapter}
              >
                {mode === "script" ? "确认剧本并提取主体" : "确认原文并开始改编"}
              </button>
            )}
          </section>
        ) : (
          showProgress && (
            <>
              <ComicProjectNextStep
                progress={showProgress}
                autoComplete={turn.auto}
                disabled={busy || dirty}
                onRefresh={refresh}
                onAction={(goal) => void start(goal)}
                onOpenCandidate={onOpen}
                onApply={() => void turn.perform(onApply)}
                onPrepareNextEpisode={
                  !plan || chapter < plan.episodeCount ? () => onStage("source", chapter + 1) : undefined
                }
              >
                {showProgress.nextAction?.kind === "generate" && showProgress.stage !== "memory" && controls}
              </ComicProjectNextStep>
              {viewed && stage !== "source" && <div className="writing-edit-action">{editAction}</div>}
            </>
          )
        ))}
    </>
  )
  return assistant(canonGuide ?? guide, tools, {
    running: turn.busy,
    record: turn.log,
    onOpen,
    dirty,
    auto: turn.auto,
    resetAuto: turn.resetAuto,
    viewedId: viewed?.id,
    needsInput: !!needsSource || !!turn.waiting,
    director: { ...options, ratio, duration, style, shotCount },
    footer: turn.footer,
  })
}
