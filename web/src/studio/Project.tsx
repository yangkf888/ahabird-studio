import { useConversationDrafts } from "./conversationDrafts"
import { agentProjectChanged } from "./config/AgentReview"
import { ratioLabel, useCreationPreferences } from "../app/ui/creation-defaults"
import { requestFromDraft } from "./Controls"
import {
  useEffect,
  useMemo,
  useState,
  useRef,
  useCallback,
  lazy,
  Suspense,
  type ReactNode,
  type CSSProperties,
} from "react"
import {
  Sparkles,
  BookOpenText,
  FileText,
  Copy,
  Check,
  Play,
  X,
  LoaderCircle,
  ArrowLeft,
  Layers,
} from "lucide-react"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { mediaPath } from "../features/assets/api"
import { type AssetItem } from "../features/assets/types"
import { assetAdapter } from "../features/assets/v2-asset-workspace-adapter"
import { createV2CanvasDocumentAdapter } from "../features/canvas/v2-canvas-document-adapter"
import { taskAdapter } from "../features/canvas/v2-canvas-task-adapter"
import "../styles/workspace-sizing.css"
import "../features/agent-chat/creative-agent.css"
import { ProjectAgentPanel, ProjectAgentPanelToggle } from "../features/agent-chat/ProjectAgentPanel"
import { ProjectAgentPanelResize, readProjectAgentPanelWidth } from "../features/agent-chat/ProjectAgentPanelResize"
import {
  ProjectComposer,
  ProjectWelcome,
  ConversationActions,
  CreationPlan,
  type Conversation,
} from "./ProjectAgent"
import { type Kind, type Project, type Go, type Draft, useRead, emptyDraft, Notice, Dialog } from "./common"
import { generationAdapter, transformAdapter, run, openJob, cancelJob, type Job, JobResult } from "./Runner"
import { Narrative } from "./Narrative"
import "../features/canvas/styles/canvas-studio.css"
import "../features/canvas/styles/canvas-flow-effects.css"
import "./project-workspace.css"

const Canvas = lazy(() =>
  import("../features/canvas/CanvasWorkspace").then((m) => ({ default: m.CanvasWorkspace })),
)
export type Revision = {
  id: string
  stage: string
  chapter: number
  title: string
  created: string
  adopted: boolean
  origin: string
  parentId?: string
  sources: string[]
  characters: number
}
export type Article = Revision & { body: string }
type Message = {
  id: string
  role: string
  body: string
  skillId?: string
  skillTitle?: string
  output?: Pick<Job, "kind" | "result">
  assetIds: string[]
  revisionId?: string
  jobId?: string
}
export type Work = {
  project: Project
  adaptations?: { id: string; title: string; chapters: number }[]
  sources?: {
    id: string
    episode: number
    title: string
    updated: boolean
    removed: boolean
    versions: { chapter: number; id: string }[]
  }[]
  active: { id: string; status: string; kind: string; conversationId?: string }[]
  revisions: Revision[]
  conversationId: string
  conversations: Conversation[]
  messages: Message[]
  draft: Draft
}
function MessageCard({ message, id, updated }: { message: Message; id: string; updated: () => void }) {
  const [copied, copy] = useState(false)
  const [error, report] = useState("")
  const output = message.output
  const [preview, view] = useState<NonNullable<NonNullable<Job["result"]>["proposals"]>[number]>()
  const [busy, setBusy] = useState(false)
  const [notice, inform] = useState("")
  async function deliver(index?: number, canvasOnly = false) {
    if (!message.jobId || busy) return
    report("")
    setBusy(true)
    inform("")
    try {
      if (canvasOnly) {
        await apiRequest("/work/" + id + "/proposals", {
          body: { jobId: message.jobId, idempotencyKey: crypto.randomUUID() },
        })
        inform("已把各项提示词和制作节点放入画布。")
      } else {
        const job = await run({ documentId: id, kind: "proposal", jobId: message.jobId, index })
        inform("已提交，任务中心可查看进度。")
        const ids = job.batchIds ?? [job.id]
        const active = new Set(ids)
        let failed = 0
        while (active.size) {
          await new Promise((r) => setTimeout(r, 900))
          const group = await Promise.all([...active].map(openJob))
          for (const item of group)
            if (!["running", "queued"].includes(item.status)) {
              active.delete(item.id)
              if (item.status !== "success") failed++
            }
          inform("已结束 " + (ids.length - active.size) + " / " + ids.length)
        }
        if (failed) throw new Error(failed + " 项未完成。已完成的作品可以在素材库查看。")
        inform("已完成，结果已保存至素材库。")
      }
      updated()
    } catch (e) {
      if ((e as { code?: string }).code !== "STUDIO_CANCELLED") report(normalizeRequestErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const add = async (kind: string) => {
    try {
      await apiRequest("/work/" + id + "/canvas", {
        body: { revisionId: message.revisionId, kind, jobId: message.jobId, idempotencyKey: crypto.randomUUID() },
      })
      updated()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    }
  }
  const mine = message.role === "user"
  return (
    <article className={"creative-turn" + (mine ? " local-turn-user" : "")}>
      <div className={mine ? "creative-user-message" : "local-agent-reply"}>
        {!mine && (
          <div className="creative-assistant-label">
            <Sparkles size={17} />
            AhaBird
          </div>
        )}
        {message.skillTitle && mine && (
          <small className="creative-sent-skill">
            <Layers size={13} />
            {message.skillTitle}
          </small>
        )}
        {message.role === "user" && message.assetIds.length > 0 && (
          <div className="st-files">
            {message.assetIds.map((assetId, i) => (
              <a key={assetId} href={mediaPath(assetId)} target="_blank" rel="noreferrer">
                附件 {i + 1}
              </a>
            ))}
          </div>
        )}
        <div className={mine ? "local-turn-prompt" : "creative-final-message"}>{message.body}</div>
        {output?.result?.assetId && <JobResult job={output} />}
        {!!output?.result?.proposals?.length && (
          <div className="local-agent-candidates">
            <b>已保存 {output.result.proposals.length} 份提示词候选</b>
            <p>选择一个版本继续制作，核对模型和参数后再确认生成。</p>
            {output.result.proposals.map((proposal, i) => (
              <section key={i}>
                <strong>
                  {[proposal.title, ratioLabel(proposal.ratio), proposal.resolution,
                    proposal.duration && proposal.duration + " 秒"].filter(Boolean).join(" · ")}
                </strong>
                <div className="st-row">
                  <button className="creative-secondary" onClick={() => view(proposal)}>
                    查看候选 {i + 1}
                  </button>
                  <button className="creative-primary" disabled={busy} onClick={() => void deliver(i)}>
                    采用候选 {i + 1} 并准备生成
                  </button>
                </div>
              </section>
            ))}
            <div className="st-row">
              {output.result.proposals.length > 1 && (
                <button disabled={busy} className="creative-primary" onClick={() => void deliver()}>
                  制作整套 {output.result.proposals.length} 张
                </button>
              )}
              <button className="creative-secondary" disabled={busy} onClick={() => void deliver(undefined, true)}>
                把制作方案放到画布
              </button>
            </div>
          </div>
        )}
        {preview && (
          <Dialog title={preview.title} onClose={() => view(undefined)}>
            <pre>{preview.prompt}</pre>
            <div className="st-row st-end">
              <button className="st-primary" onClick={() => view(undefined)}>
                返回对话
              </button>
            </div>
          </Dialog>
        )}
        {notice && (
          <p role="status" className="st-good">
            {notice}
          </p>
        )}
        <div className="creative-turn-actions local-message-actions">
          <button
            title="复制"
            aria-label={copied ? "已复制" : "复制消息"}
            onClick={() =>
              void navigator.clipboard
                .writeText(message.body)
                .then(() => {
                  copy(true)
                  setTimeout(() => copy(false), 1500)
                })
                .catch(() => report("复制失败，请手动选择内容。"))
            }
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
          {message.revisionId && (
            <>
              <button onClick={() => void add("text")}>文稿上画布</button>
              <button onClick={() => void add("image")}>作为图片提示词</button>
              <button onClick={() => void add("video")}>作为视频提示词</button>
            </>
          )}
          {output?.result?.assetId && <button onClick={() => void add("asset")}>放到画布</button>}
        </div>
        <Notice text={error} />
      </div>
    </article>
  )
}
export function ProjectPage({
  scope,
  id,
  kind,
  go,
  canvas,
}: {
  scope: string
  id: string
  kind: Kind
  go: Go
  canvas?: boolean
}) {
  const [revision, refresh] = useState(0)
  const [external, updateCanvas] = useState(0)
  const prefs = useCreationPreferences()
  const { value: work, error } = useRead<Work>("/work/" + id, revision)
  const professional = (kind === "novel" || kind === "comic") && !canvas
  // The desktop workspace opens with the Agent beside an editable canvas.
  // On small screens it overlays the canvas, so only open it with an existing conversation or brief.
  const [panel, setPanel] = useState(() => professional || (!canvas && window.innerWidth > 930))
  const resizeHost = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const [panelWidth, setPanelWidth] = useState(readProjectAgentPanelWidth)
  const { conversationId, chooseThread, edit, currentDraft, draft, history } = useConversationDrafts(
    scope,
    id,
    work?.conversationId,
  )
  const archived =
    !!work && conversationId !== work.conversationId && work.conversations?.some((t) => t.id === conversationId)
  const { value: older, error: historyError } = useRead<Message[]>(
    archived ? "/work/" + id + "/messages?conversationId=" + conversationId : null,
    revision,
  )
  const messages = work?.conversationId === conversationId ? work.messages : archived ? (older ?? []) : []
  const readingHistory = !!archived && !older && !historyError
  const [notes, showNotes] = useState(false)
  const [noteId, readNote] = useState<string>()
  const { value: note, error: noteError } = useRead<Article>(notes && noteId ? "/work/" + id + "/" + noteId : null)
  const [copyProblem, setCopyProblem] = useState("")
  const [context, selectContext] = useState<AssetItem>()
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [pending, setPending] = useState(false)
  const active = Boolean(work?.active?.length)
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => {
      refresh((n) => n + 1)
      updateCanvas((n) => n + 1)
    }, 1900)
    return () => clearTimeout(timer)
  }, [active, work])
  const [job, setJob] = useState<Job>()
  const [problem, report] = useState("")
  const [bg, setBg] = useState<HTMLDivElement | null>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const adapter = useMemo(() => createV2CanvasDocumentAdapter(), [])
  const brief = draft ?? (!professional && conversationId === "main" ? work?.draft : null) ?? emptyDraft()
  const ready = useRef(false)
  const changed = useCallback(() => {
    refresh((n) => n + 1)
    updateCanvas((n) => n + 1)
  }, [])
  useEffect(() => {
    const update = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) changed()
    }
    window.addEventListener(agentProjectChanged, update)
    return () => window.removeEventListener(agentProjectChanged, update)
  }, [changed, id])
  const loadDocument = useCallback((ref: string) => apiRequest<Article>("/work/" + id + "/" + ref), [id])
  const loadBody = useCallback(
    (ref: { revisionId: string }) => loadDocument(ref.revisionId).then((v) => ({ title: v.title, text: v.body })),
    [loadDocument],
  )
  const openDocument = useCallback(
    (nextId: string) => {
      if (id !== nextId) go("/canvas/" + nextId)
    },
    [go, id],
  )
  const setSelected = useCallback((asset: { id: string; mediaType: string; originalName: string } | null) => {
    selectContext(
      asset
        ? { id: asset.id, type: asset.mediaType, originalName: asset.originalName, publicUrl: mediaPath(asset.id) }
        : undefined,
    )
  }, [])
  useEffect(() => {
    if (ready.current || !work) return
    ready.current = true
    chooseThread(conversationId)
    if (
      !professional &&
      !canvas &&
      (work.draft.message ||
        work.draft.skillId ||
        work.messages.length ||
        draft?.message ||
        draft?.assets.length ||
        draft?.skillId)
    )
      setPanel(true)
    if (work.project.projectType !== kind && !canvas) go("/" + work.project.projectType + "/" + id)
  }, [work, kind, go, id, canvas, professional, conversationId, draft])
  useEffect(() => {
    if (!panel || !scroll.current || !messages.length) return
    scroll.current.scrollTop = scroll.current.scrollHeight
  }, [messages.length, panel, pending, conversationId])
  function selectThread(next: string) {
    if (pending || conversationId === next) return
    if (!draft && (brief.message || brief.assets.length || brief.skillId)) edit(brief)
    chooseThread(next)
    report("")
    setJob(undefined)
    requestAnimationFrame(() => editor.current?.focus())
  }
  const send = async () => {
    if (!work || pending || readingHistory || !brief.message.trim()) return
    setJob(undefined)
    if (
      brief.mode === "video" &&
      (!Number.isInteger(brief.output?.duration) ||
        !brief.output?.duration ||
        brief.output.duration < 1 ||
        brief.output.duration > 60)
    ) {
      report("请填写 1 至 60 秒的具体视频时长。")
      return
    }
    setPending(true)
    report("")
    try {
      const initial = await run({ ...requestFromDraft(id, brief, prefs), conversationId })
      setJob(initial)
      refresh((n) => n + 1)
      const cleared = emptyDraft()
      if (!currentDraft.current || currentDraft.current === brief) edit(cleared)
      let current = initial
      while (current.status === "running" || current.status === "queued") {
        await new Promise((r) => setTimeout(r, 900))
        if (!mounted.current) return
        current = await openJob(current.id)
      }
      if (current.status !== "success") {
        report(current.error || "任务已停止。")
        if (currentDraft.current === cleared) edit(brief)
      }
      setJob(current)
      changed()
    } catch (e) {
      if ((e as { code?: string }).code !== "STUDIO_CANCELLED") report(normalizeRequestErrorMessage(e))
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    if (!work || professional || canvas) return
    const pendingKey = "studio:pending:" + id
    try {
      if (sessionStorage.getItem(pendingKey)) {
        sessionStorage.removeItem(pendingKey)
        void send()
      }
    } catch {
      /* The saved brief remains available. */
    }
  }, [work, id, professional, canvas])
  if (error && !work)
    return (
      <div className="st-page">
        <Notice text={error} />
        <button className="st-soft" onClick={() => go("/projects")}>
          项目列表
        </button>
      </div>
    )
  if (!work) return <div className="st-center">正在打开项目…</div>
  const empty = !messages.length && !pending && !readingHistory
  const trace = pending ? job?.result?.trace : messages.at(-1)?.output?.result?.trace
  const agentId = professional ? kind + "-project-agent" : "canvas-project-agent"
  const assistant = (guide?: ReactNode, tools?: ReactNode) => (
    <>
      {panel && (
        <ProjectAgentPanelResize
          containerRef={resizeHost}
          reservedWidth={professional ? (kind === "comic" ? 240 : 250) : 12}
          width={panelWidth}
          onWidthChange={setPanelWidth}
        />
      )}
      <ProjectAgentPanel
        id={agentId}
        ariaLabel={professional ? (kind === "novel" ? "小说助手" : "漫剧助手") : "画布 Agent 面板"}
        hidden={!panel}
        className={!professional ? "project-agent-panel--canvas" : undefined}
        onClose={() => setPanel(false)}
      >
        <ConversationActions
          items={history(work.conversations ?? [])}
          disabled={pending}
          selected={conversationId}
          onSelect={selectThread}
        />
        <section
          className="agent-chat creative-agent creative-agent--project creative-agent--panel"
          aria-label="项目创作对话"
        >
          <div className="creative-project" data-canvas="false">
            <div className="creative-thread">
              <CreationPlan trace={trace} />
              <div
                className={"creative-transcript" + (empty && !professional ? " creative-transcript--welcome" : "")}
                ref={scroll}
              >
                {readingHistory && (
                  <p className="creative-thinking">
                    <LoaderCircle size={16} className="agent-chat-spin" />
                    读取对话…
                  </p>
                )}
                {empty && !professional && (
                  <ProjectWelcome
                    choose={(message) => {
                      edit({ ...brief, message })
                      requestAnimationFrame(() => editor.current?.focus())
                    }}
                  />
                )}
                {messages.map((message) => (
                  <MessageCard key={message.id} message={message} id={id} updated={changed} />
                ))}
                {!pending &&
                  work.active
                    .filter((task) => !task.conversationId || task.conversationId === conversationId)
                    .map((task) => (
                      <div key={task.id} className="creative-thinking">
                        <LoaderCircle className="agent-chat-spin" size={16} />
                        任务处理中…
                        <button
                          className="creative-secondary"
                          onClick={() =>
                            void cancelJob(task.id)
                              .then(changed)
                              .catch((e) => report(normalizeRequestErrorMessage(e)))
                          }
                        >
                          停止
                        </button>
                      </div>
                    ))}
                {pending && (
                  <div className="creative-thinking" role="status">
                    <LoaderCircle size={16} className="agent-chat-spin" />
                    {job ? "任务处理中…" : "正在准备…"}
                  </div>
                )}
                {guide}
              </div>
              <Notice text={error || historyError || problem} />
              <ProjectComposer
                key={conversationId}
                draft={brief}
                scope={scope}
                input={editor}
                context={context}
                change={edit}
                pending={pending || readingHistory}
                send={() => void send()}
                openNotes={() => {
                  readNote(undefined)
                  setCopyProblem("")
                  showNotes(true)
                }}
                tools={tools}
                stop={
                  pending && job
                    ? () => void cancelJob(job.id).catch((e) => report(normalizeRequestErrorMessage(e)))
                    : undefined
                }
                placeholder={
                  professional
                    ? kind === "novel"
                      ? "告诉我故事方向，或继续修改章节…"
                      : "描述改编要求，或继续制作当前剧集…"
                    : messages.length
                      ? "继续描述修改，或引用画布上的素材…"
                      : "告诉我你想创作什么，或引用画布上的素材…"
                }
              />
            </div>
          </div>
        </section>
      </ProjectAgentPanel>
    </>
  )
  const projectStyle =
    panelWidth === null ? undefined : ({ "--project-agent-width": panelWidth + "px" } as CSSProperties)
  return (
    <div
      ref={resizeHost}
      style={projectStyle}
      className={
        "native-canvas-page canvas-studio st-work" +
        (professional ? " narrative-studio-project-page narrative-studio-project-page--" + kind : "")
      }
      data-agent-open={panel}
    >
      {!professional && <div className="canvas-workspace-backdrop" ref={setBg} />}
      <div className="native-canvas-main">
        {professional ? (
          <Narrative
            work={work}
            scope={scope}
            go={go}
            refresh={changed}
            openPanel={() => setPanel(true)}
            panelOpen={panel}
            assistant={assistant}
          />
        ) : (
          <Suspense fallback={<div className="st-center">正在打开画布…</div>}>
            <Canvas
              documentId={id}
              documentAdapter={adapter}
              documentScopeKey={scope}
              assetScopeKey={scope}
              assetToken={scope}
              assetAdapter={assetAdapter}
              taskAdapter={taskAdapter}
              taskScopeKey={scope}
              taskToken={scope}
              mediaTransformAdapter={transformAdapter}
              generationToken={scope}
              generationAdapter={generationAdapter}
              canCreateAudio
              agentControl={{ open: panel, onOpen: () => setPanel(true) }}
              backgroundHost={bg}
              onDocumentReady={openDocument}
              onOpenProject={(p) => go("/" + (p.projectType || "canvas") + "/" + p.id)}
              onReadArtifact={loadBody}
              onAgentReferenceSelectionChange={setSelected}
              externalRevision={external}
              onAgentSkill={(item) => {
                edit({
                  skillId: item.skillId,
                  message: item.message,
                  output: {
                    ratio: item.preferences.videoAspectRatio || item.preferences.imageAspectRatio,
                    duration: item.preferences.videoDurationSeconds,
                  },
                  assets: item.assets.map((asset) => ({ ...asset, type: asset.mediaType })),
                })
                setPanel(true)
              }}
            />
          </Suspense>
        )}
        {!professional && !panel && (
          <ProjectAgentPanelToggle
            className="project-agent-panel__toggle--canvas"
            controls={agentId}
            label="Agent"
            onClick={() => setPanel(true)}
          />
        )}
        {!professional && (
          <button
            className="local-canvas-back"
            title="返回项目"
            aria-label="返回项目"
            onClick={() => go("/projects")}
          >
            <ArrowLeft size={16} />
          </button>
        )}
        {!professional && (kind === "comic" || kind === "novel") && (
          <button className="st-to-editor" onClick={() => go("/" + kind + "/" + id)}>
            <BookOpenText size={16} />
            返回编辑器
          </button>
        )}
      </div>
      {!professional && assistant()}
      {notes && (
        <Dialog
          title="项目文稿"
          wide
          onClose={() => {
            showNotes(false)
            readNote(undefined)
          }}
        >
          <Notice text={noteError || copyProblem} />
          {noteId && !note ? (
            <div className="st-row">
              <button className="st-soft" onClick={() => readNote(undefined)}>
                返回列表
              </button>
              {!noteError && <span role="status">正在读取文稿…</span>}
            </div>
          ) : !note ? (
            work.revisions.length ? (
              work.revisions.map((r) => (
                <button key={r.id} className="st-list-row" onClick={() => readNote(r.id)}>
                  <FileText size={16} />
                  {r.title}
                  <small>{r.characters} 字</small>
                </button>
              ))
            ) : (
              <p>项目暂无文稿。</p>
            )
          ) : (
            <>
              <div className="st-row">
                <button
                  onClick={() => {
                    setCopyProblem("")
                    readNote(undefined)
                  }}
                >
                  <X size={16} />
                  返回列表
                </button>
                <button
                  className="st-soft"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(note.body)
                      setCopyProblem("")
                    } catch {
                      setCopyProblem("复制失败，请手动选择文稿。")
                    }
                  }}
                >
                  <Copy size={15} />
                  复制内容
                </button>
                <button
                  className="st-primary"
                  onClick={() => {
                    edit({ ...brief, message: note.body })
                    showNotes(false)
                  }}
                >
                  <Play size={15} />
                  带入对话
                </button>
              </div>
              <pre>{note.body}</pre>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
