import { openJob, type Job, labels } from "./Runner"
import {
  Sparkles,
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  Clock3,
  FileText,
  LoaderCircle,
  Square,
  X,
} from "lucide-react"
import { useMemo, useState } from "react"
import { executionRows, revisionIndex, type ExecutionRow, type RevisionIndex } from "./writing-execution"
import type { WritingControls, WritingRun } from "./WritingProgress"
import type { Work } from "./Project"

type Reader = { onOpen: (id: string) => void; dirty: boolean }
const icons = {
  done: Check,
  failed: X,
  waiting: Clock3,
  planned: Circle,
  running: LoaderCircle,
  queued: Clock3,
  cancelled: Square,
  paused: Square,
  stale: CircleAlert,
}

// Same disclosure, status and artifact receipt layout as the Agent transcript.
export function ExecutionStep({
  row,
  onOpen,
  dirty,
}: {
  row: ExecutionRow
  onOpen?: Reader["onOpen"]
  dirty?: boolean
}) {
  const Icon = icons[row.state],
    ref = row.receipt
  return (
    <div className="creative-tool-block writing-tool" data-step-state={row.state}>
      <details>
        <summary>
          <Icon
            size={16}
            aria-hidden="true"
            className={row.state === "running" ? "agent-chat-spin" : undefined}
          />
          <span>{row.name}</span>
          <small>{row.status}</small>
          <ChevronDown size={14} aria-hidden="true" />
        </summary>
        <div className="creative-tool-detail">{row.detail}</div>
      </details>
      {ref && (
        <button
          type="button"
          className="creative-artifact-receipt"
          aria-label={ref.title + " 第 " + ref.version + " 版 · 查看"}
          disabled={dirty || !onOpen}
          title={dirty ? "请先保存编辑中的文稿" : ref.title}
          onClick={() => onOpen?.(ref.id)}
        >
          <FileText size={16} aria-hidden="true" />
          <span>{ref.title}</span>
          <small>第 {ref.version} 版 · 查看</small>
        </button>
      )}
    </div>
  )
}
export function OperationReceipt({
  operation,
}: {
  operation?: { summary: string; status: string; evidence?: string[] }
}) {
  if (!operation) return null
  const status =
    operation.status === "needs_clarification"
      ? "等待补充"
      : operation.status === "stopped"
        ? "已停止"
        : "已完成"
  return (
    <ExecutionStep
      row={{
        key: "operation",
        name: "理解本轮要求",
        state: operation.status === "needs_clarification" ? "waiting" : "done",
        status,
        detail: operation.summary,
      }}
    />
  )
}

function ShotProgress({ run }: { run: WritingRun }) {
  if (!run.shots) return null
  const { completed, count } = run.shots
  const active = run.status === "running" && run.currentStep?.stage === "shots" && completed < count
  const halted = run.status === "failed" || run.status === "interrupted" || run.status === "cancelled"
  return (
    <section className="writing-shots" aria-label="三提分镜 · 逐镜生成进度">
      <strong role="status">
        分镜已保存 {completed} / {count} 镜{active ? " · 正在生成第 " + (completed + 1) + " 镜" : ""}
      </strong>
      <progress value={completed} max={count} aria-label="已保存镜头" />
      <details>
        <summary>
          查看逐镜记录（{count} 镜）
          <ChevronDown size={14} aria-hidden="true" />
        </summary>
        <ol>
          {Array.from({ length: count }, (_, i) => (
            <li key={i}>
              <span>第 {i + 1} 镜</span>
              <span>
                {i < completed
                  ? "已保存"
                  : i === completed && active
                    ? "正在生成"
                    : halted
                      ? i === completed
                        ? "未完成"
                        : "未执行"
                      : "待生成"}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

export function ExecutionSteps({
  run,
  comic,
  shotPlan,
  versions,
  dirty,
  onOpen,
}: Reader & {
  run: WritingRun
  comic: boolean
  versions: RevisionIndex
  shotPlan?: { targetShotCount: number; shotDurationSeconds: number }
}) {
  const { rows, pending } = useMemo(() => executionRows(run, comic, versions), [run, comic, versions])
  const render = (row: ExecutionRow) => (
    <ExecutionStep key={row.key} row={row} onOpen={onOpen} dirty={dirty} />
  )
  // Long projects keep the active item and the next actions on screen.
  const compact = rows.length > 24 ? rows.length - 8 : 0
  return (
    <>
      {!!compact && (
        <details className="writing-more">
          <summary>查看前 {compact} 条执行记录</summary>
          {rows.slice(0, compact).map(render)}
        </details>
      )}
      {rows.slice(compact).map(render)}
      {comic && run.shots && <ShotProgress run={run} />}
      {pending.length > 8 ? (
        <details className="writing-more">
          <summary>查看后续 {pending.length} 个阶段</summary>
          {pending.map(render)}
        </details>
      ) : (
        pending.map(render)
      )}
      {shotPlan && !run.shots && run.steps.some((step) => step.stage === "shots") && (
        <small className="writing-budget">
          本集计划 {shotPlan.targetShotCount} 镜 · 每镜 {shotPlan.shotDurationSeconds} 秒
        </small>
      )}
    </>
  )
}

export function AssistantExecution({ record }: { record: React.ReactNode }) {
  if (!record) return null
  return (
    <article className="creative-turn local-agent-reply">
      <div className="creative-assistant-label">
        <Sparkles size={17} /> AhaBird
      </div>
      {record}
    </article>
  )
}

// Older stopped jobs may have only a user message. Fetch that one task on
// demand, scoped to this project. Do not infer a success from a missing reply.
export function WritingHistory({
  work,
  writing,
  jobId,
  output,
  created,
}: {
  work: Work
  writing: WritingControls
  jobId: string
  output?: Pick<Job, "kind" | "result">
  created?: string
}) {
  const data = output?.result
  const [expanded, expand] = useState(false)
  const [loaded, load] = useState<Job>()
  const [failed, fail] = useState(false)
  const [loading, busy] = useState(false)
  const versions = useMemo(
    () => (expanded ? revisionIndex(work.revisions) : new Map()),
    [expanded, work.revisions],
  )
  if (output && !["sequence", "stage"].includes(output.kind)) return null
  const complete =
    data?.completed?.length && !data.currentStep && !data.waiting && data.total === data.completed.length
  const known = complete || (output?.kind === "stage" && data?.revisionId)
  const details = loaded?.result ?? data
  const summary = known
    ? "查看执行记录" + (data?.completed?.length ? " · " + data.completed.length + " 份文稿" : "")
    : "查看本轮执行记录"
  async function show(open: boolean) {
    expand(open)
    if (!open || known || loaded || loading) return
    busy(true)
    fail(false)
    try {
      const task = await openJob(jobId)
      if (task.documentId !== work.project.id || task.id !== jobId) throw Error()
      load(task)
    } catch {
      fail(true)
    } finally {
      busy(false)
    }
  }
  const steps = [...(details?.completed ?? [])]
  const run: WritingRun = {
    id: jobId,
    created: created ?? "",
    updated: loaded?.updated ?? created ?? "",
    kind: loaded?.kind ?? output?.kind,
    status: loaded?.status ?? "success",
    error: loaded?.error,
    autoComplete: !!details?.autoComplete,
    revisionId: details?.revisionId,
    shots: details?.shots,
    completed: steps,
    steps,
    total: details?.total,
    waiting: details?.waiting,
    currentStep: details?.currentStep,
    current: details?.current,
    startedAt: details?.startedAt,
  }
  return (
    <details className="writing-history" onToggle={(e) => void show(e.currentTarget.open)}>
      <summary>
        {summary}
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      {expanded &&
        (failed ? (
          <p className="creative-hint">未能读取这轮记录，展开后可重试。</p>
        ) : !known && !loaded ? (
          <p className="creative-hint">正在读取执行记录…</p>
        ) : (
          <>
            {loaded && (
              <p className="creative-hint">
                {labels[loaded.kind] ?? "任务"} · {labels[loaded.status] ?? "历史记录"}
              </p>
            )}
            {["sequence", "stage"].includes(run.kind ?? "") && (
              <ExecutionSteps
                run={run}
                comic={!!work.comic}
                versions={versions}
                onOpen={writing.onOpen}
                dirty={writing.dirty}
              />
            )}
            {run.error && <p className="creative-hint">{run.error}</p>}
          </>
        ))}
    </details>
  )
}
