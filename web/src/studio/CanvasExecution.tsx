import { useEffect, useState } from "react"
import { Check, Copy, LoaderCircle, Square } from "lucide-react"
import { ExecutionStep } from "./WritingExecution"
import type { ExecutionRow } from "./writing-execution"
import { run, type Job } from "./Runner"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { Dialog, Notice } from "./common"
import { ratioLabel, ratios } from "../app/ui/creation-defaults"
import "./canvas-execution.css"

const tools: Record<string, string> = {
  search_skills: "查找创作技能",
  load_skill: "加载创作技能",
  check_voiceover: "估算口播时长",
  generate_image: "准备图片方案",
  generate_video: "准备视频方案",
  write_artifact: "整理文稿",
  ask_user: "澄清需求",
  prepare_image_set: "准备套图清单",
}
type Result = NonNullable<Job["result"]>
export type CanvasActivity = {
  name?: string
  tool?: string
  title?: string
  round?: number
  detail?: string
  status: "preparing" | "running" | "returned" | "done" | "question" | "failed" | "cancelled"
  startedAt?: string
  endedAt?: string
}
const display: Record<CanvasActivity["status"], [ExecutionRow["state"], string]> = {
  preparing: ["running", "正在准备"],
  running: ["running", "等待响应"],
  returned: ["done", "已收到响应"],
  done: ["done", "已完成"],
  question: ["waiting", "等待补充"],
  failed: ["failed", "未完成"],
  cancelled: ["cancelled", "已停止"],
}
const timeLabel = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return (seconds >= 60 ? Math.floor(seconds / 60) + " 分 " : "") + seconds + " 秒"
}

export function CanvasExecution({ result, onStop }: { result?: Result; onStop?: () => void }) {
  const [clock, tick] = useState(Date.now)
  const activity = result?.activity
  const active = activity?.find((item) => item.status === "running" || item.status === "preparing")
  useEffect(() => {
    if (!active?.startedAt || !onStop) return
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active?.startedAt, !!onStop])
  const rows: CanvasActivity[] =
    activity ??
    (result?.trace ?? []).map((t) => ({
      tool: t.tool,
      title: t.title,
      status: !t.ok ? "failed" : t.tool === "ask_user" ? "question" : "done",
    }))
  const previous = result?.previousModel
  if (!rows.length && !onStop && !previous) return null
  return (
    <section className="local-canvas-steps" aria-label="画布执行记录">
      {previous && !activity && (
        <ExecutionStep
          row={{
            key: "legacy",
            name: previous.lane === "understanding" ? "视频理解模型" : "本轮模型",
            state: "done",
            status: "历史记录",
            detail: [
              previous.model,
              previous.method,
              result?.turns ? result.turns + " 次模型调用" : "",
              previous.lane === "understanding" ? "旧任务未记录视频内容是否被模型识别。" : "",
            ]
              .filter(Boolean)
              .join(" · "),
          }}
        />
      )}
      {rows.map((item, index) => {
        const [state, status] = display[item.status] ?? display.done
        const name =
          item.name ??
          (item.tool === "load_skill" && item.title
            ? "加载「" + item.title + "」"
            : (tools[item.tool ?? ""] ?? "处理本轮要求"))
        const elapsed =
          item.startedAt && item.endedAt
            ? timeLabel(Date.parse(item.endedAt) - Date.parse(item.startedAt))
            : ""
        const details = [
          item.detail || item.title || name,
          item.round ? "第 " + item.round + " 次模型调用" : "",
          elapsed ? "用时 " + elapsed : "",
        ]
          .filter(Boolean)
          .join("\n")
        return (
          <ExecutionStep
            key={index + "-" + name}
            row={{ key: String(index), name, state, status, detail: details }}
          />
        )
      })}
      {onStop && (
        <div className="creative-thinking local-canvas-busy" role="status">
          <LoaderCircle size={15} className="agent-chat-spin" />
          {active?.name ?? "正在处理任务"}
          {active?.startedAt && <time>{timeLabel(clock - Date.parse(active.startedAt))}</time>}
          <button type="button" className="creative-secondary" onClick={onStop}>
            <Square size={12} /> 停止
          </button>
        </div>
      )}
    </section>
  )
}

type Candidate = NonNullable<Result["remake"]>["candidates"][number]
export function RemakeCandidates({
  doc,
  thread,
  jobId,
  remake,
  updated,
}: {
  doc: string
  thread: string
  jobId: string
  remake: NonNullable<Result["remake"]>
  updated: () => void
}) {
  const [candidate, select] = useState<Candidate>()
  const [content, load] = useState("")
  const [choose, chooseMode] = useState(false)
  const [copied, copy] = useState(false)
  const [duration, seconds] = useState("")
  const [ratio, aspect] = useState<string>("9:16")
  const [error, report] = useState("")
  const [submitting, wait] = useState(false)
  const [submitted, notify] = useState(false)
  useEffect(() => {
    if (!candidate) return
    let current = true
    apiRequest<{ body: string }>("/work/" + doc + "/" + candidate.revisionId)
      .then((a) => {
        if (current) load(a.body)
      })
      .catch((e) => {
        if (current) report(normalizeRequestErrorMessage(e))
      })
    return () => {
      current = false
    }
  }, [candidate, doc])
  function open(item: Candidate, production: boolean) {
    report("")
    copy(false)
    load("")
    chooseMode(production)
    select(item)
  }
  async function prepare() {
    if (submitting || !candidate || !content) return
    wait(true)
    report("")
    try {
      await run({
        kind: "remake_selection",
        documentId: doc,
        conversationId: thread,
        jobId,
        revisionId: candidate.revisionId,
        duration: Number(duration),
        ratio,
      })
      notify(true)
      select(undefined)
      updated()
    } catch (e) {
      if ((e as { code?: string }).code !== "STUDIO_CANCELLED") report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="local-agent-candidates" aria-label="复刻提示词候选">
      {remake.candidates.map((item, index) => (
        <section key={item.revisionId}>
          <strong>{item.title}</strong>
          <div className="st-row">
            <button className="creative-secondary" onClick={() => open(item, false)}>
              查看候选 {index + 1}
            </button>
            <button className="creative-primary" onClick={() => open(item, true)}>
              采用候选 {index + 1} 并准备生成
            </button>
          </div>
        </section>
      ))}
      {submitted && <small role="status">已提交选中的视频任务，请在任务中心查看进度。</small>}
      {candidate && (
        <Dialog
          title={candidate.title}
          onClose={() => {
            if (!submitting) select(undefined)
          }}
        >
          {content ? <pre>{content}</pre> : !error && <p>正在读取已保存的候选…</p>}
          {choose && (
            <div className="local-remake-settings">
              <p>沿用本版提示词和商品图片，分析用的原视频不参与生成。下一步核对模型和输入，确认后才提交。</p>
              <label>
                时长（秒）
                <input
                  type="number"
                  className="st-field"
                  placeholder="输入秒数"
                  value={duration}
                  min={1}
                  max={60}
                  onChange={(e) => seconds(e.target.value)}
                />
              </label>
              <label>
                画幅
                <select className="st-field" value={ratio} onChange={(e) => aspect(e.target.value)}>
                  {ratios.map((r) => (
                    <option key={r} value={r}>
                      {ratioLabel(r)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <Notice text={error} />
          <div className="st-row st-end">
            <button disabled={submitting} onClick={() => select(undefined)}>
              返回
            </button>
            <button
              disabled={!content}
              className="st-soft"
              onClick={() =>
                void navigator.clipboard
                  .writeText(content)
                  .then(() => copy(true))
                  .catch(() => report("未能复制，请手动选择提示词。"))
              }
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "已复制" : "复制"}
            </button>
            {choose ? (
              <button
                className="st-primary"
                disabled={
                  submitting ||
                  !content ||
                  !Number.isInteger(Number(duration)) ||
                  Number(duration) < 1 ||
                  Number(duration) > 60
                }
                onClick={() => void prepare()}
              >
                核对生成参数
              </button>
            ) : (
              <button className="st-primary" disabled={!content} onClick={() => chooseMode(true)}>
                选择此版
              </button>
            )}
          </div>
        </Dialog>
      )}
    </section>
  )
}
