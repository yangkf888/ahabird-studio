import { useCallback, useEffect, useRef, useState } from "react"
import { Bot, Check, X } from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../../lib/api"
import { Dialog, Notice } from "../common"
import { connectionChanged, type ConnectionStatus } from "./AgentAccess"
import { StorageNotice, type UploadNotice } from "../ObjectStorage"

export type PlanPreview = {
  referenceUpload?: UploadNotice
  model: string
  address: string
  methodName?: string
  methodSource?: "builtin" | "custom" | "plugin"
  requestUrl?: string
  pollPath?: string
  label: string
  prompt: string
  details: string[]
  files: string[]
  skill?: string
  context: string[]
  channelName?: string
  groupName?: string
}
type Review = {
  taskId: string
  projectTitle: string
  projectId: string
  expires: number
  confirmation: PlanPreview
}
export const agentProjectChanged = "studio:agent-project"
export function GenerationPreview({ plan }: { plan: PlanPreview }) {
  return (
    <div className="st-prepare">
      <h3>{plan.model}</h3>
      {plan.channelName && (
        <div className="cfg-binding">
          {plan.channelName} / {plan.groupName}
        </div>
      )}
      {plan.methodName && (
        <small className="cfg-call-target">
          {plan.methodName}
          {plan.methodSource === "plugin" ? " · 导入插件" : plan.methodSource === "custom" ? " · 自定义脚本" : ""}
        </small>
      )}
      <small>{plan.requestUrl ? "POST " + plan.requestUrl : plan.address}</small>
      {plan.pollPath && <small>查询　GET {plan.pollPath}</small>}
      {plan.skill && <p>Skill　{plan.skill}</p>}
      {!!plan.details.length && <p>{plan.details.join(" · ")}</p>}
      {!!plan.context.length && <p>关联内容　{plan.context.join("、")}</p>}
      {!!plan.files.length && plan.referenceUpload?.files.length !== plan.files.length && (
        <p>发送素材　{plan.files.join("、")}</p>
      )}
      {plan.referenceUpload && <StorageNotice upload={plan.referenceUpload} />}
      <pre>{plan.prompt}</pre>
      <small>确认后会将本次输入及所列内容发送到该模型服务，可能产生费用。请以服务商实际账单为准。</small>
    </div>
  )
}
export function AgentReview() {
  const [status, setStatus] = useState<ConnectionStatus>()
  const [items, open] = useState<Review[]>()
  const [busy, wait] = useState(false)
  const [error, report] = useState("")
  const [message, tell] = useState("")
  const previous = useRef<ConnectionStatus | null>(null)
  const order = useRef(0)
  const check = useCallback(async () => {
    const tick = ++order.current
    try {
      const next = await apiRequest<ConnectionStatus>("/agent/status")
      if (tick !== order.current) return
      for (const [id, seq] of Object.entries(next.changes)) {
        if (previous.current && previous.current.changes[id] !== seq)
          window.dispatchEvent(new CustomEvent(agentProjectChanged, { detail: id }))
      }
      if (previous.current?.version !== next.version || !next.pending) open(undefined)
      previous.current = next
      setStatus(next)
    } catch {
      /* A temporary service interruption is retried on focus. */
    }
  }, [])
  useEffect(() => {
    const refresh = () => void check()
    const storage = (e: StorageEvent) => {
      if (e.key === connectionChanged) refresh()
    }
    refresh()
    window.addEventListener("focus", refresh)
    window.addEventListener(connectionChanged, refresh)
    window.addEventListener("storage", storage)
    return () => {
      order.current++
      window.removeEventListener("focus", refresh)
      window.removeEventListener(connectionChanged, refresh)
      window.removeEventListener("storage", storage)
    }
  }, [check])
  useEffect(() => {
    if (!status?.enabled) return
    const timer = setInterval(() => {
      if (!document.hidden) void check()
    }, 1800)
    return () => clearInterval(timer)
  }, [status?.enabled, check])
  useEffect(() => {
    if (!message) return
    const clock = setTimeout(() => tell(""), 5000)
    return () => clearTimeout(clock)
  }, [message])
  async function view() {
    report("")
    try {
      const list = await apiRequest<{ version: string; items: Review[] }>("/agent/reviews")
      if (list.items.length && list.version === status?.version) open(list.items)
      else void check()
    } catch (e) {
      tell(normalizeRequestErrorMessage(e))
    }
  }
  const current = items?.[0]
  async function review(approve: boolean) {
    if (!current || busy || !status) return
    wait(true)
    report("")
    try {
      await apiRequest("/agent/review", { body: { taskId: current.taskId, version: status.version, approve } })
      open(undefined)
      if (approve) {
        window.dispatchEvent(new Event("studio:jobs"))
        tell("已提交，进度可在任务中心查看。")
      } else tell("已拒绝本次生成。")
      await check()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {!!status?.pending && (
        <button className="cfg-alert" onClick={() => void view()}>
          <Bot size={18} />
          外部 Agent · {status.pending} 个生成待确认
        </button>
      )}
      {message && (
        <p className="cfg-result" role="status">
          {message}
        </p>
      )}
      {current && (
        <Dialog
          title={"外部 Agent 申请 · " + current.confirmation.label}
          onClose={() => {
            if (!busy) open(undefined)
          }}
        >
          <p className="cfg-request-title">
            项目　{current.projectTitle} · {current.projectId.slice(0, 8)}
          </p>
          <GenerationPreview plan={current.confirmation} />
          <p className="cfg-warning">请求来自外部客户端。确认前请核对项目、内容、素材和服务地址。</p>
          <Notice text={error} />
          <div className="st-row st-end">
            <button className="st-soft" disabled={busy} onClick={() => void review(false)}>
              <X size={15} />
              拒绝
            </button>
            <button className="st-primary" disabled={busy} onClick={() => void review(true)}>
              <Check size={15} />
              确认生成
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
