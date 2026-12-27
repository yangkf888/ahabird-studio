import type { CanvasActivity } from "./CanvasExecution"
import { ChoiceSelect } from "../components/ui/choice-select"
import { ratioLabel } from "../app/ui/creation-defaults"
import { useState, useEffect, useRef } from "react"
import { Dialog, Notice, type Go, type Kind, useRead } from "./common"
import { apiRequest, normalizeRequestErrorMessage, StudioError } from "../lib/api"
import type { BoundV2CanvasNodeGenerationAdapter } from "../features/canvas/v2-canvas-node-generation-adapter"
import type { BoundV2CanvasMediaTransformAdapter } from "../features/canvas/v2-canvas-media-transform-adapter"
import {
  readV2CanvasNodeGenerationItem,
  type V2CanvasNodeGenerationItem as Generation,
} from "../features/canvas/v2-canvas-node-generation-client"
import { mediaPath } from "../features/assets/api"
import { editObjectStorage, storageChanged } from "./ObjectStorage"
import { SettingsDialog } from "./Settings"
import { GenerationPreview, type PlanPreview } from "./config/AgentReview"
export type Proposal = {
  kind: "image" | "video"
  prompt: string
  title: string
  ratio: string
  resolution?: string
  assetIds: string[]
  duration?: number
  role?: string
}
export type Job = {
  id: string
  skill?: string
  skillId?: string
  ratio?: string
  resolution?: string
  imageSize?: string
  explicitImageSize?: boolean
  duration?: number
  batchIds?: string[]
  documentId: string
  kind: string
  model: string
  methodName?: string
  channelName?: string
  groupName?: string
  status: string
  created: string
  updated?: string
  error?: string
  prompt: string
  resumable?: boolean
  result?: {
    operation?: { summary: string; status: string; evidence?: string[] }
    shots?: { completed: number; count: number }
    autoComplete?: boolean
    writingAction?: { end: string; steps: string[]; manualOnly: boolean }
    questions?: { title: string; options?: string[] }[]
    blocked?: boolean
    incompleteRemake?: boolean
    inputStage?: "brief" | "source"
    completed?: { id: string; stage: string; chapter: number; title: string; automatic?: boolean }[]
    waiting?: { id: string; stage: string; chapter: number; title: string }
    currentStep?: { stage: string; chapter: number; title: string }
    startedAt?: string
    current?: string
    total?: number
    proposals?: Proposal[]
    previousModel?: { model: string; lane: string; method?: string }
    activity?: CanvasActivity[]
    remake?: {
      methodId: string
      methodTitle: string
      candidates: { key: string; title: string; revisionId: string }[]
    }
    trace?: { tool: string; title?: string; ok: boolean }[]
    turns?: number
    text?: string
    assetId?: string
    inspection?: { status: "ok" | "warning" | "unavailable"; message: string }[]
    additionalImages?: { assetId: string; mediaId: string }[]
    revisionId?: string
  }
  assetIds: string[]
  pending?: boolean
}
type Request = { documentId: string; nodeId?: string; kind: string; [key: string]: unknown }
type Plan = PlanPreview & { key: string }
type Waiting = { request: Request; resolve: (value: Job) => void; reject: (error: unknown) => void }
const queue: Waiting[] = []
const show = () => window.dispatchEvent(new Event("studio:run"))
export const run = (request: Request) =>
  new Promise<Job>((resolve, reject) => {
    queue.push({ request, resolve, reject })
    show()
  })
export const editSettings = () => window.dispatchEvent(new Event("studio:settings"))
export const editModelDefaults = () =>
  window.dispatchEvent(new CustomEvent("studio:settings", { detail: "defaults" }))
export const openJob = (id: string) => apiRequest<Job>("/jobs/" + id)
export const cancelJob = (id: string) => apiRequest<Job>("/jobs/" + id + "/stop", { body: {} })
export function Runner() {
  const [entry, setEntry] = useState<Waiting>()
  const [plan, setPlan] = useState<Plan>()
  const [warning, warn] = useState("")
  const [busy, wait] = useState(false)
  const [settings, configure] = useState<"channels" | "defaults" | null>(null)
  const [needsVideo, setNeedsVideo] = useState(false)
  const [revision, reload] = useState(0)
  const submitted = useRef(false)
  useEffect(() => {
    const recheck = () => reload((n) => n + 1)
    const start = () => setEntry(queue[0])
    const open = (e: Event) => configure((e as CustomEvent).detail === "defaults" ? "defaults" : "channels")
    window.addEventListener(storageChanged, recheck)
    window.addEventListener("studio:run", start)
    window.addEventListener("studio:settings", open)
    start()
    return () => {
      window.removeEventListener(storageChanged, recheck)
      window.removeEventListener("studio:run", start)
      window.removeEventListener("studio:settings", open)
    }
  }, [])
  function finish(job?: Job) {
    if (!entry) return
    if (job) entry.resolve(job)
    else entry.reject(new StudioError({ message: "已取消生成。", code: "STUDIO_CANCELLED", status: 409 }))
    queue.shift()
    setPlan(undefined)
    warn("")
    setEntry(queue[0])
  }
  useEffect(() => {
    if (!entry || settings) return
    let current = true
    warn("")
    setPlan(undefined)
    setNeedsVideo(false)
    apiRequest<Plan>("/jobs/prepare", { body: entry.request })
      .then((p) => {
        if (current) setPlan(p)
      })
      .catch((error) => {
        if (!current) return
        setNeedsVideo(error instanceof StudioError && error.code === "VIDEO_MODEL_REQUIRED")
        warn(normalizeRequestErrorMessage(error))
      })
    return () => {
      current = false
    }
  }, [entry, settings, revision])
  async function confirm() {
    if (!entry || !plan || submitted.current) return
    submitted.current = true
    wait(true)
    warn("")
    try {
      const job = await apiRequest<Job>("/jobs/submit", { body: { key: plan.key } })
      window.dispatchEvent(new Event("studio:jobs"))
      finish(job)
    } catch (e) {
      warn(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
      submitted.current = false
    }
  }
  return settings ? (
    <SettingsDialog initialTab={settings} close={() => configure(null)} />
  ) : entry ? (
    <Dialog
      title={plan ? "确认" + plan.label : "准备生成"}
      onClose={() => {
        if (!busy) finish()
      }}
    >
      <Notice text={warning} />
      {plan ? <GenerationPreview plan={plan} /> : !warning && "正在检查原稿、模型与参考素材…"}
      <div
        className="st-row st-end st-plan-actions"
        data-writing-approval={["writing_chat", "writing_action"].includes(entry.request.kind) || undefined}
      >
        <button disabled={busy} onClick={() => finish()}>
          取消
        </button>
        {warning && (
          <button className="st-soft" onClick={() => reload((n) => n + 1)}>
            重新检查
          </button>
        )}
        {plan?.files?.length || /对象存储|上传通道|中转站上传/.test(warning) ? (
          <button className="st-soft" disabled={busy} onClick={editObjectStorage}>
            上传通道
          </button>
        ) : null}
        <button
          className={needsVideo ? "st-primary" : "st-soft"}
          disabled={busy}
          onClick={() => configure(needsVideo ? "defaults" : "channels")}
        >
          {needsVideo ? "选择视频理解模型" : "模型设置"}
        </button>
        {plan && (
          <button disabled={busy} className="st-primary" onClick={() => void confirm()}>
            {busy ? "提交中…" : entry.request.kind === "writing_chat" ? "确认发送" : "确认生成"}
          </button>
        )}
      </div>
    </Dialog>
  ) : null
}

async function canvasRun(
  kind: string,
  input: {
    documentId: string
    nodeId: string
    catalog: { catalogVersion: string; routeKey?: string }
    routeKey?: string
  },
) {
  const { catalog, ...params } = input
  const initial = await run({
    ...params,
    kind,
    routeKey: params.routeKey ?? catalog.routeKey,
    catalogVersion: catalog.catalogVersion,
  })
  let task = initial
  while (kind === "text" && ["running", "queued"].includes(task.status)) {
    await new Promise((r) => setTimeout(r, 700))
    task = await openJob(initial.id)
  }
  if (["failed", "cancelled", "interrupted"].includes(task.status)) throw new Error(task.error || "任务已停止。")
  return readV2CanvasNodeGenerationItem(await apiRequest<Generation>("/generations/" + initial.id))
}
export const generationAdapter: BoundV2CanvasNodeGenerationAdapter = {
  submitImage: (input) => canvasRun("image", input) as Promise<Extract<Generation, { kind: "image" }>>,
  submitVideo: (input) => canvasRun("video", input) as Promise<Extract<Generation, { kind: "video" }>>,
  submitText: (input) => canvasRun("text", input) as Promise<Extract<Generation, { kind: "text" }>>,
  submitAudio: (input) => canvasRun("audio", input) as Promise<Extract<Generation, { kind: "audio" }>>,
  get: async (id) => readV2CanvasNodeGenerationItem(await apiRequest("/generations/" + id)),
  listCurrent: async (id) =>
    (await apiRequest<unknown[]>("/generations?documentId=" + id)).map(readV2CanvasNodeGenerationItem),
}
export const transformAdapter: BoundV2CanvasMediaTransformAdapter = {
  extractFrames: ({ documentId, sourceNodeId }) =>
    apiRequest("/projects/" + documentId + "/transform", { body: { sourceNodeId, operation: "extract_frames" } }),
  separateAudio: ({ documentId, sourceNodeId }) =>
    apiRequest("/projects/" + documentId + "/transform", { body: { sourceNodeId, operation: "separate_audio" } }),
}
export function JobResult({ job }: { job: Pick<Job, "result" | "kind"> }) {
  const id = job.result?.assetId
  const checks = job.result?.inspection ?? []
  if (!id) return job.result?.text ? <pre>{job.result.text}</pre> : null
  return (
    <div className="st-result">
      {job.kind === "video" ? (
        <video controls playsInline preload="metadata" src={mediaPath(id)} />
      ) : ["audio", "music"].includes(job.kind) ? (
        <audio controls preload="metadata" src={mediaPath(id)} />
      ) : (
        <img alt="任务结果" loading="lazy" src={mediaPath(id)} />
      )}
      {checks.map((item, index) => (
        <small key={index} className="st-inspection" data-status={item.status}>
          {checks.length > 1 ? "第 " + (index + 1) + " 张 · " : ""}
          {item.status === "ok" ? "规格符合" : item.status === "warning" ? "请核对规格" : "未完成检查"} ·{" "}
          {item.message}
        </small>
      ))}
      <a download href={mediaPath(id) + "?download=1"}>
        保存到本机
      </a>
      {job.result?.additionalImages?.map((entry, i) => (
        <div key={entry.assetId}>
          <img loading="lazy" alt={"任务结果 " + (i + 2)} src={mediaPath(entry.assetId)} />
          <a download href={mediaPath(entry.assetId) + "?download=1"}>
            保存第 {i + 2} 张
          </a>
        </div>
      ))}
    </div>
  )
}
export const labels: Record<string, string> = {
  writing_chat: "写作对话",
  sequence: "连续创作",
  stage: "文稿",
  agent: "Agent",
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "语音",
  music: "音乐",
  queued: "排队中",
  running: "生成中",
  awaiting_adoption: "待采用",
  success: "已完成",
  failed: "失败",
  cancelled: "已取消",
  interrupted: "已中断",
}
type TaskRow = Pick<
  Job,
  "channelName" | "groupName" | "id" | "kind" | "prompt" | "model" | "created" | "status" | "documentId"
> & {
  projectTitle: string
  projectType: Kind
  preview?: string
  archived: number
}
export function Tasks({ go }: { go: Go }) {
  const [revision, reload] = useState(0)
  const [active, select] = useState<TaskRow>()
  const [error, report] = useState("")
  const [notice, notify] = useState("")
  const [status, filter] = useState("all")
  const [kind, setKind] = useState("all")
  const [query, search] = useState("")
  const [page, jump] = useState(1)
  const list = useRead<{ items: TaskRow[]; hasMore: boolean }>(
    "/jobs/history?" + new URLSearchParams({ status, kind, q: query, page: String(page) }),
    revision,
  )
  const { value: job, error: detailError } = useRead<Job>(active ? "/jobs/" + active.id : null, revision)
  const busy = Boolean(
    list.value?.items.some((j) => ["running", "queued"].includes(j.status)) ||
    (job && ["running", "queued"].includes(job.status)),
  )
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => {
      if (!document.hidden) reload((n) => n + 1)
    }, 1800)
    return () => clearInterval(timer)
  }, [busy])
  return (
    <section className="st-page">
      <div className="st-heading">
        <h2>任务中心</h2>
        <button className="st-soft" onClick={() => reload((n) => n + 1)}>
          刷新
        </button>
      </div>
      <div className="st-tools">
        <div className="st-filters">
          {["all", "running", "success", "failed", "cancelled"].map((s) => (
            <button
              key={s}
              aria-pressed={s === status}
              onClick={() => {
                jump(1)
                filter(s)
              }}
            >
              {labels[s] || "全部"}
            </button>
          ))}
        </div>
        <div className="st-row">
          <ChoiceSelect
            label="任务类型"
            value={kind}
            onChange={(value) => {
              jump(1)
              setKind(value)
            }}
            options={[
              "all",
              "agent",
              "text",
              "image",
              "video",
              "audio",
              "music",
              "stage",
              "sequence",
              "writing_chat",
            ].map((k) => ({
              value: k,
              label: labels[k] || "全部类型",
            }))}
          />
          <label className="st-search">
            <input
              type="search"
              maxLength={200}
              placeholder="搜索项目、模型或提示词"
              value={query}
              onChange={(e) => {
                jump(1)
                search(e.target.value)
              }}
            />
          </label>
        </div>
      </div>
      <Notice text={error || list.error || detailError} />
      <div className="st-job-list">
        {list.value?.items.map((j) => (
          <button
            key={j.id}
            onClick={() => {
              notify("")
              report("")
              select(j)
            }}
          >
            <b>{labels[j.kind]}</b>
            <span>
              <strong>{j.projectTitle}</strong>　{j.prompt}
            </span>
            <small title={[j.model, j.channelName, j.groupName].filter(Boolean).join(" · ")}>
              {j.model}
              {j.groupName && " · " + j.groupName}
            </small>
            <span>{labels[j.status]}</span>
            <time>{new Date(j.created).toLocaleString()}</time>
          </button>
        ))}
        {list.value && !list.value.items.length && <p>未找到任务。确认生成后，可以在这里查看进度和结果。</p>}
      </div>
      {(page > 1 || list.value?.hasMore) && (
        <div className="st-row st-end">
          <button className="st-soft" disabled={page === 1} onClick={() => jump(page - 1)}>
            上一页
          </button>
          {page}
          <button className="st-soft" disabled={!list.value?.hasMore} onClick={() => jump(page + 1)}>
            下一页
          </button>
        </div>
      )}
      {job && active && (
        <Dialog
          title={(labels[job.kind] || "") + " · " + (labels[job.status] || "")}
          onClose={() => select(undefined)}
        >
          <div className="st-row st-spread">
            <div>
              <h3>{job.model}</h3>
              {job.channelName && (
                <small>
                  {job.channelName} / {job.groupName}
                  {job.methodName && " · " + job.methodName}
                </small>
              )}
            </div>
            {!active.archived && (
              <button className="st-link" onClick={() => go("/" + active.projectType + "/" + job.documentId)}>
                打开原项目
              </button>
            )}
          </div>
          <p className="st-explain">
            {[
              job.skill,
              !job.explicitImageSize && job.ratio && ratioLabel(job.ratio),
              !job.explicitImageSize && (job.imageSize === "auto" ? "尺寸由模型决定" : job.resolution),
              job.imageSize &&
                job.imageSize !== "auto" &&
                "请求尺寸 " + job.imageSize.replace("x", " × ") + " px",
              job.duration && job.duration + " 秒",
              job.result?.turns && job.result.turns + " 次模型调用",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <pre>{job.prompt}</pre>
          <Notice text={job.error || ""} />
          <JobResult job={job} />
          {job.result?.completed?.map((s) => (
            <p className="st-good" key={s.id}>
              {s.title} · 已采用
            </p>
          ))}
          {!["stage", "sequence"].includes(job.kind) && (
            <div className="st-row st-end">
              <button
                className="st-soft"
                onClick={() => void navigator.clipboard.writeText(job.prompt).then(() => notify("已复制提示词。"))}
              >
                复制提示词
              </button>
              <button
                className="st-primary"
                disabled={notice === "已保存到本机灵感库。"}
                onClick={() =>
                  void apiRequest("/inspiration", {
                    body: {
                      jobId: job.id,
                      mode: job.kind,
                      title: Array.from(job.prompt.replace(/\s+/g, " ")).slice(0, 32).join(""),
                      body: job.prompt,
                      assetId: job.result?.assetId,
                      skillId: job.skillId?.startsWith("local_") ? undefined : job.skillId,
                    },
                  })
                    .then(() => notify("已保存到本机灵感库。"))
                    .catch((e) => report(normalizeRequestErrorMessage(e)))
                }
              >
                存入灵感库
              </button>
            </div>
          )}
          {notice && (
            <p role="status" className="st-good">
              {notice}
            </p>
          )}
          {job.resumable && (
            <button
              className="st-primary"
              onClick={() =>
                void apiRequest("/jobs/" + job.id + "/resume", { body: {} })
                  .then(() => reload((n) => n + 1))
                  .catch((e) => report(normalizeRequestErrorMessage(e)))
              }
            >
              按原任务继续查询
            </button>
          )}
          <Notice text={error} />
          {["running", "queued"].includes(job.status) && (
            <button
              className="st-soft"
              onClick={() =>
                void cancelJob(job.id)
                  .then(() => reload((n) => n + 1))
                  .catch((e) => report(normalizeRequestErrorMessage(e)))
              }
            >
              停止本地任务
            </button>
          )}
        </Dialog>
      )}
    </section>
  )
}
