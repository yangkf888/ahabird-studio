import type { ComicRunGoal } from "./comic-run-goal"
import type { ComicProjectProgress } from "./comic-project-progress"
import type { ReactNode } from "react"
import { RefreshCw } from "lucide-react"
import "./comic-progress.css"

export const comicStageLabel = {
  script: "剧本",
  subjects: "主体与场景",
  shots: "分镜",
  memory: "承接记忆",
} as const
// Adoption updates project progress independently of the saved chat turn.
// An unscoped progress read has no goalReached flag, even after the last shot.
export function comicStageReady(progress: ComicProjectProgress, goal: ComicRunGoal, stage = goal.stopAfter) {
  const episode = progress.episode
  if (
    progress.status !== "ready" ||
    !episode ||
    goal.scope.kind !== "episode" ||
    goal.scope.episodeId !== episode.id ||
    goal.scope.expectedEpisodeRevisionId !== episode.revisionId
  )
    return false
  if (stage === "memory") return Boolean(progress.sources.currentMemoryId)
  if (progress.stage === "memory") return false
  if (progress.goal?.stopAfter === stage && progress.goalReached) return true
  if (stage === "script") return progress.stage !== "script"
  if (stage === "subjects") return progress.stage === "shots"
  return (
    progress.stage === "shots" &&
    !progress.goal &&
    !progress.nextAction &&
    progress.sources.shotPlanStateVersion !== null
  )
}
export function remainingComicGoal(
  progress: ComicProjectProgress,
  previous: ComicRunGoal | null,
): ComicRunGoal | null {
  const episode = progress.episode
  if (
    !episode ||
    !previous ||
    previous.scope.kind !== "episode" ||
    previous.scope.episodeId !== episode.id ||
    previous.scope.expectedEpisodeRevisionId !== episode.revisionId
  )
    return null
  const stop = previous.stopAfter
  const order = ["script", "subjects", "shots"]
  if (
    stop === "memory" ||
    progress.stage === "memory" ||
    order.indexOf(progress.stage) > order.indexOf(stop) ||
    (progress.goalReached && progress.stage === stop)
  )
    return null
  return {
    version: 1,
    scope: { kind: "episode", episodeId: episode.id, expectedEpisodeRevisionId: episode.revisionId },
    stopAfter: stop,
  }
}
// The local workbench opens the exact stored revision in the same reader used
// for manual edits. Keep approval and canvas import as separate user actions.
export function ComicProjectNextStep({
  progress,
  disabled,
  autoComplete,
  onRefresh,
  onAction,
  onPrepareNextEpisode,
  onOpenCandidate,
  onApply,
  children,
}: {
  progress: ComicProjectProgress
  disabled: boolean
  autoComplete: boolean
  onRefresh: () => void
  onAction: (goal: ComicRunGoal) => void
  onPrepareNextEpisode?: () => void
  onOpenCandidate: (id: string) => void
  onApply: () => void
  children?: ReactNode
}) {
  const { episode, stage, nextAction: action } = progress
  const complete = stage === "shots" && progress.status === "ready" && !action
  const candidate = progress.candidate?.taskId ?? progress.candidate?.candidateId
  const memoryGoal: ComicRunGoal | null =
    episode &&
    complete &&
    progress.sources.scriptArtifactId &&
    progress.sources.scriptRevisionId &&
    !progress.sources.currentMemoryId
      ? {
          version: 1,
          scope: { kind: "episode", episodeId: episode.id, expectedEpisodeRevisionId: episode.revisionId },
          stopAfter: "memory",
        }
      : null
  return (
    <section className="creative-next-step" aria-label="本集进度与下一步">
      <header>
        <strong>
          {episode ? "第 " + episode.episodeIndex + " 集 · " + comicStageLabel[stage] : "准备新集"}
        </strong>
        <button type="button" className="novel-icon-button" onClick={onRefresh} aria-label="刷新本集进度">
          <RefreshCw size={14} />
        </button>
      </header>
      {children}
      {complete && (
        <>
          <p>
            {
              {
                canvas_ready: "当前版本已应用到画布，可以打开画布继续制作。",
                not_started: "主体和分镜提示词已就绪，可以应用到画布。",
                stale: "主体或分镜有更新，重新应用会保留原节点并添加新版本。",
                unavailable: "暂时无法确认画布状态，请重新读取进度。",
              }[progress.canvas.status]
            }
          </p>
          <button className="creative-primary" type="button" disabled={disabled} onClick={onApply}>
            {progress.canvas.status === "canvas_ready" ? "打开本集画布" : "应用到画布"}
          </button>
        </>
      )}
      {memoryGoal && (
        <div>
          <p>准备下一集前，请先整理并确认本集承接记忆。</p>
          <button
            type="button"
            className="creative-secondary"
            disabled={disabled}
            onClick={() => onAction(memoryGoal)}
          >
            整理承接记忆
          </button>
        </div>
      )}
      {complete && progress.sources.currentMemoryId && onPrepareNextEpisode && (
        <div>
          <p>本集承接记忆已采用，可以继续下一集。</p>
          <button
            type="button"
            className="creative-primary"
            disabled={disabled}
            onClick={onPrepareNextEpisode}
          >
            继续下一集
          </button>
        </div>
      )}
      {progress.blockers.map((b) => (
        <div key={b.code}>
          <p>{b.message}</p>
          {b.suggestedGoal && (
            <button
              className="creative-secondary"
              type="button"
              disabled={disabled}
              onClick={() => onAction(b.suggestedGoal!)}
            >
              准备所需承接记忆
            </button>
          )}
        </div>
      ))}
      {action?.kind === "adopt" && candidate && (
        <button className="creative-secondary" disabled={disabled} onClick={() => onOpenCandidate(candidate)}>
          查看待采用候选
        </button>
      )}
      {action?.kind === "generate" && action.goal && (
        <>
          <p>{autoComplete ? "自动采用本轮目标内的文本候选。" : "每份候选都由你确认，采用后继续下一步。"}</p>
          <button
            className="creative-primary"
            type="button"
            disabled={disabled}
            onClick={() => onAction(action.goal!)}
          >
            {stage === "memory" ? "整理承接记忆" : "生成" + comicStageLabel[stage]}
          </button>
        </>
      )}
      {action?.kind === "regenerate_stage" && action.goal && (
        <button
          type="button"
          className="creative-secondary"
          disabled={disabled}
          onClick={() => onAction(action.goal!)}
        >
          重新生成{comicStageLabel[stage]}
        </button>
      )}
    </section>
  )
}
