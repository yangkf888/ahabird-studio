import "../features/narrative/narrative-studio.css"
import "../features/narrative/project-content-workspace.css"
import "../features/narrative/novel-workbench.css"
import "../features/narrative/novel-project.css"
import "../features/narrative/comic-progress.css"
import "../features/narrative/comic-studio-workspace.css"
import "../features/narrative/narrative-project-header.css"
import { ProjectAgentPanelToggle } from "../features/agent-chat/ProjectAgentPanel"
import { DocumentMarkdown } from "./DocumentMarkdown"
import { ComicCanon, ComicDirectory, NovelDirectory } from "./ManuscriptDirectory"
import { ChoiceSelect } from "../components/ui/choice-select"
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react"
import {
  SlidersHorizontal,
  Ratio,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Pencil,
  Eye,
  BookOpenText,
  RefreshCw,
  Clipboard,
  ClipboardPaste,
  Download,
  FileUp,
  Layers,
  Save,
  Square,
  ArrowRight,
  History,
} from "lucide-react"
import { Notice, Dialog, formatTime, useRead, type Go } from "./common"
import type { Work, Article, Revision } from "./Project"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { run, openJob, cancelJob, type Job } from "./Runner"
import { NovelComicProjectScopeDialog } from "../features/narrative/NovelComicProjectScopeDialog"
import type { NovelComicScope, NovelComicTarget } from "../features/narrative/novel-comic-project-client"
import { NovelAssistant } from "./NovelAssistant"
import { ComicAssistant } from "./ComicAssistant"
import { ComicCards, type ComicCard } from "../features/narrative/ComicCards"
import { inFlight, type WritingPanel } from "./WritingProgress"
const novel = [
  ["brief", "创作简报"],
  ["bible", "小说设定"],
  ["macro", "全书大纲"],
  ["outline", "分章细纲"],
  ["plan", "制作卡"],
  ["draft", "章节正文"],
  ["review", "审稿"],
  ["revision", "修订稿"],
  ["memory", "章节记忆"],
  ["verification", "修订核验"],
]
const comic = [
  ["source", "改编原文"],
  ["script", "一提剧本"],
  ["subjects", "二提主体"],
  ["shots", "三提分镜"],
  ["memory", "承接记忆"],
]
const chapterStages = new Set([
  "plan",
  "draft",
  "review",
  "revision",
  "memory",
  "verification",
  "source",
  "script",
  "subjects",
  "shots",
  "outline",
])
function download(title: string, body: string) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([body], { type: "text/markdown;charset=utf-8" }))
  link.download = title.replace(/[/\\:\x00-\x1f]/g, "_") + ".md"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
const settings = {
  genre: "剧本题材",
  extractionMode: "提炼方式",
  subjectTemplate: "主体模板",
  preset: "画风预设",
  density: "主体数量",
  rerun: "重提方式",
  shotTemplate: "分镜模板",
  pacing: "分镜节奏",
}
type Choices = Record<keyof typeof settings, Array<{ label: string; value: string }>> & { ratios: string[] }
type Props = {
  work: Work
  go: Go
  scope: string
  refresh: () => void
  openPanel: () => void
  panelOpen: boolean
  assistant: WritingPanel
  conversationId?: string
}
const novelTabs = [
  [2, "故事总纲"],
  [1, "故事架构"],
  [3, "章节卡"],
  [4, "制作卡"],
  [5, "章节正文"],
  [8, "承接记忆"],
  [6, "章节检查"],
] as const
const comicTabs = ["小说原文", "正式剧本", "主体与场景", "分镜提示词", "承接记忆", "剧集圣经"] as const
const stageHints: Record<string, string> = {
  brief: "写下题材、主角、核心冲突和结局方向。采用简报后就可以准备故事架构。",
  bible: "梳理世界观、人物关系和故事规则，给后续章节提供统一依据。",
  macro: "规划故事的开端、转折和结局，再分章展开。",
  outline: "安排本章的主要事件、冲突和结尾悬念。",
  plan: "确定本章的场景、叙事视角和关键节拍。",
  draft: "依据已采用的章节卡与制作卡写出本章正文。",
  review: "检查本章的人物动机、事件因果和叙事节奏。",
  revision: "参考检查结果修订正文，保留原稿版本。",
  memory: "提炼人物状态、未解决冲突和下一章的衔接线索。",
  source: "粘贴小说原文或导入文稿，确认本集改编范围。",
  script: "将本集原文改编成可拍摄的场景、动作和对白。",
  subjects: "从正式剧本中提取角色、道具与场景，统一视觉设定。",
  shots: "按剧本和主体设定编写分镜提示词，采用后可应用到画布。",
}
export function Narrative({
  work,
  go,
  scope,
  refresh,
  openPanel,
  panelOpen,
  assistant,
  conversationId = "main",
}: Props) {
  const { project: p, revisions } = work
  const isComic = p.projectType === "comic"
  const stages = isComic ? comic : novel
  const progressKey = scope + ":" + p.id + ":writing"
  const readProgress = () => {
    try {
      return JSON.parse(localStorage.getItem(progressKey) || "{}") || {}
    } catch {
      return {}
    }
  }
  const [chapter, select] = useState<number>(() =>
    Math.max(1, Math.min(10000, Number.parseInt(readProgress().chapter) || 1)),
  )
  const [step, setStep] = useState<number>(() =>
    Math.max(0, Math.min(stages.length - 1, Number.parseInt(readProgress().step) || 0)),
  )
  const [key, label] = stages[step]
  const [target, open] = useState<string>()
  const unit = isComic ? "集" : "章"
  const index = chapterStages.has(key) ? chapter : 0
  const [planned, planCount] = useState(() =>
    Math.min(10000, Math.max(1, Number.parseInt(readProgress().count) || 1)),
  )
  const count = Math.max(
    planned,
    chapter,
    work.novel?.input.targetChapters ?? 0,
    ...revisions.map((r) => r.chapter),
  )
  const [canon, showCanon] = useState(false)
  const [preview, showPreview] = useState(false)
  const [cards, setCards] = useState<ComicCard[]>([])
  const [incomplete, setIncomplete] = useState(false)
  const [incoming, importBody] = useState<string>()
  const editor = useRef<HTMLTextAreaElement>(null)
  const pane = useRef<HTMLElement>(null)
  const tabs = useRef<HTMLElement>(null)
  const versions = useMemo(
    () => revisions.filter((r) => r.stage === key && r.chapter === index),
    [revisions, key, index],
  )
  const chosen = versions.find((r) => r.adopted)
  const viewed = versions.find((r) => r.id === target) ?? versions[0]
  const title = (index ? "第 " + index + " " + unit + " · " : "") + label
  const [body, write] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, report] = useState("")
  const [history, toggleHistory] = useState(false)
  const [extra, setExtra] = useState("")
  const [job, track] = useState<Job>()
  const [adapting, adapt] = useState(false)
  const sourceInfo = work.sources?.find((r) => r.episode === chapter)
  const [adaptIntent, makeIntent] = useState("")
  const [exporting, prepareExport] = useState(false)
  const [duration, setDuration] = useState<number>(() => readProgress().duration || 5)
  const [ratio, setRatio] = useState<string>(() => readProgress().ratio || "9:16")
  const [style, setStyle] = useState<string>(() => readProgress().style || "")
  const [options, setOptions] = useState<Record<string, string>>(() => readProgress().options || {})
  const [shotCount, setCount] = useState<number>(() => readProgress().shotCount ?? 0)
  const [showOptions, configure] = useState(false)
  const { value: choices } = useRead<Choices>(isComic ? "/jobs/writing-options" : null)
  useEffect(() => {
    try {
      localStorage.setItem(
        progressKey,
        JSON.stringify({ step, chapter, count, duration, ratio, style, options, shotCount }),
      )
    } catch {
      /* draft saving reports storage errors separately */
    }
  }, [progressKey, chapter, step, count, duration, ratio, style, options, shotCount])
  const [status, setStatus] = useState("")
  const [loaded, setLoaded] = useState<string>()
  const [loadFailure, setLoadFailure] = useState("")
  const [retry, reload] = useState(0)
  const [rename, setRename] = useState(false)
  const [name, setName] = useState(p.title)
  const file = useRef<HTMLInputElement>(null)
  const base = "/work/" + p.id
  const draftKey = [scope, p.id, key, index, viewed?.id || "new"].join(":")
  const loading = loaded !== draftKey
  const original = useRef("")
  const source = step === 0 && chapter === 1 ? work.draft.message : ""
  const lastReply = conversationId === work.conversationId ? work.messages.at(-1) : undefined
  const inputMessage =
    lastReply?.output?.kind === "writing_chat" && lastReply.output.result?.inputStage === key
      ? work.messages.find((m) => m.jobId === lastReply.jobId && m.role === "user")?.body
      : undefined
  useEffect(() => {
    let live = true
    report("")
    setStatus("")
    setLoadFailure("")
    setLoaded(undefined)
    write("")
    original.current = ""
    async function load() {
      const article = viewed ? await apiRequest<Article>(base + "/" + viewed.id) : null
      const text = article?.body ?? source
      if (!live) return
      setCards(article?.cards ?? [])
      setIncomplete(!!article?.incomplete)
      original.current = text
      let draft = null
      try {
        draft = localStorage.getItem(draftKey)
      } catch {
        setStatus("浏览器无法读取本机草稿，编辑后请手动保存版本。")
      }
      showPreview(!!viewed && draft === null)
      write(draft ?? text)
      if (draft !== null && draft !== text) setStatus("已恢复未保存的草稿。")
      setLoaded(draftKey)
    }
    void load().catch((e) => {
      if (live) setLoadFailure(normalizeRequestErrorMessage(e))
    })
    return () => {
      live = false
    }
  }, [base, draftKey, viewed?.id, source, retry])
  function change(text: string) {
    write(text)
    try {
      if (text === original.current) localStorage.removeItem(draftKey)
      else localStorage.setItem(draftKey, text)
      setStatus(text !== original.current ? "草稿已保留在本机" : "")
    } catch {
      report("浏览器空间不足，请手动保存版本。")
    }
  }
  const dirty = body !== original.current
  const perform = async (callback: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    report("")
    setStatus("")
    try {
      await callback()
    } catch (e) {
      if ((e as { code?: string }).code !== "STUDIO_CANCELLED") report(normalizeRequestErrorMessage(e))
    } finally {
      setBusy(false)
      track(undefined)
    }
  }
  async function save(adopt: boolean) {
    if (!body.trim() || loading) return
    let item = viewed
    if (!item || dirty) {
      item = await apiRequest<Revision>(base + "/save", {
        body: {
          stage: key,
          chapter: index,
          title,
          body,
          parentId: versions[0]?.id,
          sources: viewed?.sources ?? [],
        },
      })
      original.current = body
      try {
        localStorage.removeItem(draftKey)
      } catch {
        /* The server has already persisted the new revision. */
      }
      open(item.id)
      refresh()
    }
    if (adopt) {
      const writing = work.novel?.run ?? work.comic?.run
      if (writing?.status === "awaiting_adoption" && writing.waiting?.id === item.id && !writing.stale) {
        await apiRequest("/jobs/" + writing.id + "/continue-writing", {
          body: { documentId: p.id, revisionId: item.id, autoComplete: false, stop: true },
        })
      } else {
        await apiRequest(base + "/adopt", { body: { id: item.id, expected: chosen?.id } })
      }
    }
    refresh()
    setStatus(adopt ? "已采用该版本。" : "版本已保存。")
  }
  const firstMissing = stages.findIndex(
    ([name], i) =>
      i > 0 &&
      !revisions.some(
        (r) => r.stage === name && r.chapter === (chapterStages.has(name) ? chapter : 0) && r.adopted,
      ),
  )
  async function generate() {
    if (dirty) await save(false)
    const result = await run({
      kind: "stage",
      documentId: p.id,
      stage: key,
      chapter: index,
      instructions: extra,
      ...options,
      shotCount,
      duration: key === "shots" ? duration : undefined,
      style,
      ratio,
      assetIds: work.draft.assets.map((a) => a.id),
    })
    track(result)
    let state = result
    while (["queued", "running"].includes(state.status)) {
      await new Promise((r) => setTimeout(r, 850))
      state = await openJob(state.id)
      track(state)
    }
    if (state.status !== "success" || !state.result?.revisionId)
      throw new Error(state.error || "任务未生成新版本。")
    open(state.result.revisionId)
    setExtra("")
    refresh()
  }
  function switchTo(next: number, c = chapter) {
    showCanon(false)
    setStep(next)
    select(c)
    open(undefined)
    setExtra("")
    toggleHistory(false)
  }
  const openStage = (stage: string, n: number) => {
    const next = stages.findIndex(([name]) => name === stage)
    if (next >= 0) switchTo(next, n || chapter)
  }
  const openSaved = (id: string) => {
    const row = revisions.find((r) => r.id === id)
    if (row) {
      openStage(row.stage, row.chapter)
      open(row.id)
    }
  }
  const candidates = useMemo(() => {
    const approved = new Map<number, Revision>()
    for (const revision of revisions) {
      if (!revision.adopted || !revision.chapter) continue
      if (revision.stage === "revision" || (revision.stage === "draft" && !approved.has(revision.chapter)))
        approved.set(revision.chapter, revision)
    }
    return Array.from(approved.values()).sort((a, b) => a.chapter - b.chapter)
  }, [revisions])
  async function createComic(selection: NovelComicScope, target?: NovelComicTarget) {
    const targetComic = target?.documentId
    const approved = candidates.filter((r) => selection.chapters.some((c) => c.artifactRevisionId === r.id))
    if (!approved.length) throw new Error("请先选择已经采用的正文。")
    const existing = work.adaptations?.find((x) => x.id === targetComic)
    const { item, episode } = await apiRequest<{ item: { id: string }; episode: number }>(base + "/adapt", {
      body: {
        key: adaptIntent,
        targetId: existing?.id,
        expectedEpisodes: existing?.chapters,
        expectedSourceVersion: selection.expectedDocumentStateVersion,
        expectedTargetVersion: target?.expectedDocumentStateVersion,
        revisions: approved.map((r) => r.id),
      },
    })
    try {
      localStorage.setItem(scope + ":" + item.id + ":writing", JSON.stringify({ chapter: episode, step: 0 }))
    } catch {
      /* project still opens */
    }
    go("/comic/" + item.id)
  }
  async function exportAll() {
    const items = isComic
      ? revisions
          .filter((r) => r.adopted && ["script", "subjects", "shots"].includes(r.stage))
          .sort(
            (a, b) =>
              a.chapter - b.chapter ||
              comic.findIndex(([k]) => k === a.stage) - comic.findIndex(([k]) => k === b.stage),
          )
      : candidates
    if (!items.length) throw new Error("尚无已采用的正文或漫剧内容。")
    const rows = []
    for (const item of items) {
      const article = await apiRequest<Article>(base + "/" + item.id)
      rows.push("## " + item.title + "\n\n" + article.body)
    }
    download(p.title, "# " + p.title + "\n\n" + rows.join("\n\n"))
    prepareExport(false)
  }
  const apply = async () => {
    const selected = revisions.find((r) => r.chapter === chapter && r.stage === "shots" && r.adopted)
    if (!selected) throw new Error("请先采用本集的分镜候选。")
    const episode = work.comic?.episodes[chapter]?.settings
    const data = await apiRequest<{ nodeCount: number; existing?: boolean }>(base + "/deploy", {
      body: {
        id: selected.id,
        duration: episode?.plan.shotDurationSeconds ?? duration,
        ratio: episode?.ratio ?? ratio,
        idempotencyKey: crypto.randomUUID(),
      },
    })
    if (data.nodeCount || data.existing) go("/comic/" + p.id + "/canvas")
  }
  useLayoutEffect(() => {
    if (pane.current) pane.current.scrollTop = 0
    const strip = tabs.current
    const active = strip?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (strip && active) {
      const left = active.offsetLeft
      if (left < strip.scrollLeft || left + active.offsetWidth > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = Math.max(0, left - 16)
    }
  }, [chapter, step, canon])
  useLayoutEffect(() => {
    const box = editor.current
    if (!box) return
    box.style.height = "auto"
    box.style.height = box.scrollHeight + "px"
  }, [body, preview, canon, panelOpen, step, loading])
  const blocked = busy || loading || inFlight(work.novel?.run ?? work.comic?.run)
  const adopted = !loading && !!viewed?.adopted && !dirty
  const hasText = !!body.trim()
  const canAdopt = !blocked && hasText && !adopted && (!incomplete || dirty)
  const nextIndex = !isComic && ["draft", "revision", "verification"].includes(key) ? 8 : step + 1
  const canAdvance = adopted && key !== "memory" && nextIndex < stages.length
  const next = () => switchTo(nextIndex)
  const create = () => {
    if (count < 10000) {
      planCount(count + 1)
      switchTo(isComic ? 0 : 3, count + 1)
    }
  }
  const directory = { work, count, chapter, step, disabled: busy, select: switchTo, create }
  const stageName = (n: number) =>
    isComic ? comicTabs[n] : (novelTabs.find(([v]) => v === n)?.[1] ?? stages[n][1])
  const currentLabel = stageName(step)
  const position = index ? "第 " + chapter + " " + unit : "从故事开始"
  const statusText = loading
    ? loadFailure
      ? "读取失败"
      : "正在读取"
    : adopted
      ? "已采用"
      : dirty
        ? "草稿"
        : viewed
          ? "待采用"
          : "待创作"
  const nextLabel = canAdvance ? stageName(nextIndex) : ""
  const episodeReady =
    isComic && adopted && (firstMissing === -1 || (!work.comic && firstMissing === 4)) && step > 0
  const deploy =
    isComic &&
    (key === "shots"
      ? adopted
      : !dirty && revisions.some((r) => r.stage === "shots" && r.chapter === chapter && r.adopted))
  const nextAction = canAdopt ? (
    <button className="creative-primary" onClick={() => void perform(() => save(true))}>
      采用此版
      <CheckCircle2 size={15} />
    </button>
  ) : episodeReady && !deploy && chapter < 10000 ? (
    <button className="creative-primary" disabled={blocked} onClick={() => switchTo(0, chapter + 1)}>
      继续下一集
      <ArrowRight size={15} />
    </button>
  ) : canAdvance ? (
    <button className="creative-primary" disabled={blocked} onClick={next}>
      下一步 · {nextLabel}
      <ArrowRight size={15} />
    </button>
  ) : deploy ? (
    <button className="creative-primary" disabled={blocked} onClick={() => void perform(apply)}>
      应用到画布
      <Layers size={15} />
    </button>
  ) : adopted && key === "memory" ? (
    <button
      className="creative-primary"
      disabled={blocked || chapter >= 10000}
      onClick={() => switchTo(3, chapter + 1)}
    >
      继续下一章
      <ArrowRight size={15} />
    </button>
  ) : null
  const generateAction = job ? (
    <button
      className="creative-secondary"
      onClick={() => void cancelJob(job.id).catch((e) => report(normalizeRequestErrorMessage(e)))}
    >
      <Square size={14} />
      停止
    </button>
  ) : (
    <button
      className={nextAction ? "creative-secondary" : "creative-primary"}
      disabled={blocked}
      onClick={() => void perform(generate)}
    >
      {viewed ? "生成新版" : "生成候选"}
    </button>
  )
  const guidance = canon ? (
    <section className="creative-next-step" aria-label="剧集圣经导航">
      <strong>剧集圣经</strong>
      <p>展开文稿对照各集设定，或打开所属剧集继续编辑。</p>
      <div className="creative-next-step__actions">
        <button className="creative-secondary" onClick={() => showCanon(false)}>
          返回第 {chapter} 集 · {currentLabel}
        </button>
      </div>
    </section>
  ) : (
    <section
      className={isComic ? "creative-next-step" : "novel-project-next"}
      aria-label={isComic ? "本集进度与下一步" : "小说项目下一步"}
    >
      <header>
        {isComic ? (
          <strong>
            {position} · {currentLabel}
          </strong>
        ) : (
          <span className="novel-workbench-eyebrow">
            项目进度 · {job ? "正在创作" : canAdopt ? "等待你核对" : "下一步"}
          </span>
        )}
        <button className="novel-icon-button" onClick={refresh} title="刷新项目进度" aria-label="刷新项目进度">
          <RefreshCw size={15} />
        </button>
      </header>
      {!isComic && <h3>{position}</h3>}
      <p>
        {!isComic && <strong>{currentLabel} · </strong>}
        {episodeReady ? "已采用本集的剧本、主体与场景和分镜提示词。" : stageHints[key]}
      </p>
      <details className="local-more-brief" key={key + ":" + chapter}>
        <summary>补充创作要求</summary>
        <input
          className="local-instruction"
          aria-label="补充创作要求"
          disabled={busy}
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="补充创作要求或修改意见…"
        />
      </details>
      {job?.result?.current && (
        <p role="status">
          {job.result.current} · {job.result.completed?.length || 0}/{job.result.total}
        </p>
      )}
      <div className="creative-next-step__actions">
        {!job && nextAction}
        {!job && deploy && episodeReady && chapter < 10000 && (
          <button className="creative-secondary" disabled={blocked} onClick={() => switchTo(0, chapter + 1)}>
            继续下一集
          </button>
        )}
        {generateAction}
      </div>
      {!isComic && index > 0 && (
        <details className="novel-quality-actions">
          <summary>可选的质量检查</summary>
          <button disabled={busy} onClick={() => switchTo(6)}>
            章节检查
          </button>
          <button disabled={busy} onClick={() => switchTo(7)}>
            修订稿
          </button>
          <button disabled={busy} onClick={() => switchTo(8)}>
            承接记忆
          </button>
        </details>
      )}
      {isComic && (
        <small>
          画面比例 {ratio} · 每镜 {duration} 秒{style ? " · " + style : ""}
        </small>
      )}
    </section>
  )
  const tools = isComic ? (
    <button
      className="ui-composer-tool local-ratio-tool"
      type="button"
      title={"导演设置 · " + ratio}
      aria-label={"画面比例 " + ratio + "，打开导演设置"}
      onClick={() => configure(true)}
    >
      <Ratio size={15} />
      <span>{ratio}</span>
    </button>
  ) : null
  function receiveText(value: string) {
    if (!value.trim()) throw new Error("没有可导入的文字。")
    if (Array.from(value).length > 500000 || value.includes("\0"))
      throw new Error("请使用 50 万字以内的 UTF-8 文稿。")
    if (body.trim()) importBody(value)
    else {
      showPreview(false)
      change(value)
    }
  }
  const reader = (
    <section
      className={"local-writing" + (isComic ? " agent-artifact-reader" : "")}
      data-stage={key}
      aria-label={currentLabel + "编辑区"}
    >
      {isComic && <h2>{viewed?.title || "第 " + chapter + " 集 · " + currentLabel}</h2>}
      <div className="local-editbar">
        {!isComic && (key === "draft" || key === "revision") && (
          <div className="local-prose-choice">
            <button disabled={busy} aria-pressed={key === "draft"} onClick={() => switchTo(5)}>
              原稿
            </button>
            <button disabled={busy} aria-pressed={key === "revision"} onClick={() => switchTo(7)}>
              修订稿
            </button>
          </div>
        )}
        {!isComic &&
          (key === "review" || key === "verification") &&
          revisions.some((r) => r.chapter === chapter && r.stage === "verification") && (
            <div className="local-prose-choice">
              <button disabled={busy} aria-pressed={key === "review"} onClick={() => switchTo(6)}>
                审稿报告
              </button>
              <button disabled={busy} aria-pressed={key === "verification"} onClick={() => switchTo(9)}>
                修订核验
              </button>
            </div>
          )}
        <button
          type="button"
          title="历史版本"
          aria-label="历史版本"
          onClick={() => toggleHistory(true)}
          disabled={busy}
        >
          <History size={15} />
          {viewed ? "第 " + (versions.length - versions.indexOf(viewed)) + " 版" : "历史版本"}
        </button>
        <span className={adopted ? "st-good" : ""}>{statusText}</span>
        <span className="local-count">{Array.from(body).length.toLocaleString()} 字</span>
        <button
          title="导入 TXT 或 Markdown"
          aria-label="导入 TXT 或 Markdown"
          disabled={blocked}
          onClick={() => file.current?.click()}
        >
          <FileUp size={16} />
        </button>
        <input
          hidden
          type="file"
          ref={file}
          accept=".txt,.md,.markdown"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (!f) return
            void perform(async () => {
              if (f.size > 2200000) throw new Error("单次导入最多 50 万字。")
              const text = new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer())
              receiveText(text)
            })
          }}
        />

        <button
          title="粘贴文稿"
          aria-label="粘贴文稿"
          disabled={blocked}
          onClick={() =>
            void perform(async () => {
              let clipboard: string
              try {
                clipboard = await navigator.clipboard.readText()
              } catch {
                throw new Error("无法读取剪贴板。请切换到编辑模式，用 Ctrl+V 或 ⌘V 粘贴。")
              }
              receiveText(clipboard)
            })
          }
        >
          <ClipboardPaste size={16} />
        </button>
        <button
          title="复制"
          aria-label="复制文稿"
          disabled={!body || loading || busy}
          onClick={() =>
            void perform(async () => {
              await navigator.clipboard.writeText(body)
              setStatus("已复制。")
            })
          }
        >
          <Clipboard size={16} />
        </button>
        <button
          title="导出 Markdown"
          aria-label="导出当前文稿"
          disabled={!body || loading || busy}
          onClick={() => download(p.title + "-" + title, body)}
        >
          <Download size={16} />
        </button>
        <button title={preview ? "编辑" : "预览"} disabled={blocked || !body} onClick={() => showPreview(!preview)}>
          {preview ? <Pencil size={15} /> : <Eye size={15} />}
          {preview ? "编辑" : "预览"}
        </button>
      </div>
      {inputMessage && !body.trim() && !viewed && !blocked && (
        <button className="creative-secondary" onClick={() => receiveText(inputMessage)}>
          {isComic ? "将刚才的要求带入本集原文" : "将刚才的要求带入创作简报"}
        </button>
      )}
      {key === "source" && sourceInfo && (
        <p className="st-source">
          来自《{sourceInfo.title}》第 {sourceInfo.versions.map((r) => r.chapter).join("、")} 章
          {sourceInfo.removed
            ? " · 原项目已移除，仍可使用保存的原文"
            : sourceInfo.updated
              ? " · 原文已有更新，本集保留改编时的版本"
              : ""}
        </p>
      )}
      {!loading && incomplete && (
        <p className="st-source" role="status">
          这份历史文稿的返回格式不完整，已保留原版本。请核对已收到的内容，可手动补写后另存版本。
        </p>
      )}
      {loading && loadFailure ? (
        <div>
          <Notice text={loadFailure} />
          <button className="st-soft" onClick={() => reload((n) => n + 1)}>
            重新读取文稿
          </button>
        </div>
      ) : loading ? (
        <p role="status" className="creative-hint">
          正在读取文稿…
        </p>
      ) : preview && isComic && !dirty && cards.length ? (
        <ComicCards
          key={draftKey}
          stage={key}
          cards={cards}
          adopted={adopted}
          refresh={() => {
            refresh()
            reload((n) => n + 1)
          }}
        />
      ) : preview && body ? (
        <div className="local-manuscript-read agent-artifact-reader__text is-narrative">
          <DocumentMarkdown
            text={body}
            className="agent-narrative-document"
            headingOffset={2}
            tableClassName="agent-narrative-table-scroll"
            links={false}
          />
        </div>
      ) : (
        <textarea
          ref={editor}
          className="local-manuscript-field"
          value={body}
          aria-label={title}
          readOnly={blocked}
          onChange={(e) => change(e.target.value)}
          placeholder={
            step === 0
              ? "输入创作需求、粘贴正文，或从本机导入 TXT / Markdown…"
              : "可手动撰写内容，或先采用上一步文稿，再让 Agent 生成候选版本。"
          }
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "s") {
              e.preventDefault()
              void perform(() => save(false))
            }
          }}
        />
      )}
      <Notice text={error} />
      <div className="local-editor-actions">
        <small role="status">{status || "保留版本，可随时回看"}</small>
        <button
          disabled={blocked || !hasText || (!!viewed && !dirty)}
          onClick={() => void perform(() => save(false))}
        >
          <Save size={15} />
          保存版本
        </button>
        <button className="creative-secondary" disabled={!canAdopt} onClick={() => void perform(() => save(true))}>
          采用此版
        </button>
        {key !== "memory" && nextIndex < stages.length && (
          <button className="creative-secondary" disabled={blocked || !canAdvance} onClick={next}>
            下一步
            <ArrowRight size={14} />
          </button>
        )}
        {!panelOpen && !blocked && <>{generateAction}</>}
      </div>
    </section>
  )
  return (
    <>
      <header
        className="narrative-studio-project-header narrative-studio-project-header--unified"
        aria-label={isComic ? "漫剧项目工具栏" : "小说项目工具栏"}
      >
        <div className={isComic ? "narrative-comic-project-identity" : "narrative-novel-project-identity"}>
          <button className="narrative-studio-project-back" onClick={() => go("/projects")}>
            <FolderOpen size={15} />
            {isComic ? "返回项目" : "小说项目"}
          </button>
          <div className="narrative-project-name">
            <strong title={p.title}>{p.title}</strong>
            <button
              title="修改标题"
              aria-label="修改标题"
              onClick={() => {
                setName(p.title)
                setRename(true)
              }}
            >
              <Pencil size={14} />
            </button>
          </div>
        </div>
        <div className="narrative-project-header-actions" role="group" aria-label="项目操作">
          <button title="导出整部作品" className="local-header-action" onClick={() => prepareExport(true)}>
            <Download size={15} />
            <span>导出</span>
          </button>
          {isComic && (
            <button className="local-header-action" title="导演设置" onClick={() => configure(true)}>
              <SlidersHorizontal size={15} />
              <span>导演设置</span>
            </button>
          )}
          <button
            className="local-header-action"
            title="打开画布"
            onClick={() => go("/" + p.projectType + "/" + p.id + "/canvas")}
          >
            <Layers size={15} />
            <span>画布</span>
          </button>
          {!isComic ? (
            <button
              className="narrative-project-adapt"
              onClick={() => {
                report("")
                makeIntent(crypto.randomUUID())
                adapt(true)
              }}
            >
              改编漫剧
            </button>
          ) : (
            <button
              className="narrative-project-adapt"
              title={deploy ? "将已采用的分镜放到画布" : "请在分镜提示词中采用一个版本"}
              disabled={busy || !deploy || canon}
              onClick={() => void perform(apply)}
            >
              应用到画布
            </button>
          )}
          {!panelOpen && (
            <ProjectAgentPanelToggle
              controls={p.projectType + "-project-agent"}
              label={isComic ? "漫剧助手" : "小说助手"}
              onClick={openPanel}
            />
          )}
        </div>
      </header>
      <section
        className={isComic ? "narrative-comic-workspace" : "narrative-novel-workspace"}
        data-agent-open={panelOpen}
        aria-label={isComic ? "漫剧项目工作区" : "小说项目工作区"}
      >
        {isComic ? (
          <main className="narrative-comic-content" aria-label="漫剧成果工作区">
            <ComicDirectory {...directory} />
            <div className="narrative-comic-editor-column">
              <div className="narrative-comic-overview">
                <div className="narrative-comic-overview-title">
                  <span className="narrative-comic-stage-status">
                    当前阶段：
                    {canon
                      ? "剧集圣经"
                      : step < 2
                        ? "剧本"
                        : step === 2
                          ? "主体与场景"
                          : step === 4
                            ? "承接记忆"
                            : "分镜"}
                  </span>
                </div>
                <span>第 {chapter} 集</span>
                {chapter > 1 && (
                  <button disabled={busy} className="local-header-action" onClick={() => switchTo(1, chapter - 1)}>
                    <BookOpenText size={14} />
                    查看上一集剧本
                  </button>
                )}
              </div>
              <section
                className="project-content-workspace narrative-focused-workspace narrative-focused-workspace--comic"
                aria-label="AI 漫剧工作区"
              >
                <nav ref={tabs} className="project-manuscript-sections" aria-label="漫剧成果">
                  {comicTabs.map((name, i) => (
                    <button
                      disabled={busy}
                      key={name}
                      aria-pressed={i === comic.length ? canon : !canon && i === step}
                      onClick={() => (i === comic.length ? showCanon(true) : switchTo(i))}
                    >
                      {name}
                    </button>
                  ))}
                </nav>
                <div className="project-content-body">
                  <article ref={pane} className="project-content-layer local-comic-reader">
                    {canon ? <ComicCanon work={work} chapter={chapter} select={switchTo} /> : reader}
                  </article>
                </div>
              </section>
            </div>
          </main>
        ) : (
          <main className="narrative-novel-content" aria-label="小说正文工作区">
            <section
              className="project-content-workspace narrative-focused-workspace narrative-focused-workspace--novel"
              aria-label="AI 小说工作区"
            >
              <div className="project-content-body">
                <div className="project-content-layer">
                  <section className="novel-project-panel" aria-label="小说成果">
                    <div
                      className="novel-workspace-section novel-workspace-section--chapters"
                      data-novel-section="chapters"
                    >
                      <section className="novel-chapter-workspace" aria-label="章节工作台">
                        <header>
                          <div>
                            <h3>{index ? position + " · " + currentLabel : currentLabel}</h3>
                            {!!index && (
                              <p className="novel-reading-status">
                                {statusText} · {Array.from(body).length.toLocaleString()} 字
                              </p>
                            )}
                          </div>
                          {!!index && count > 1 && (
                            <div className="novel-reading-navigation" aria-label="切换章节">
                              <button
                                disabled={busy || chapter <= 1}
                                onClick={() => switchTo(step, chapter - 1)}
                                aria-label="阅读上一章"
                              >
                                <ChevronLeft size={16} />
                              </button>
                              <button
                                disabled={busy || chapter >= count}
                                onClick={() => switchTo(step, chapter + 1)}
                                aria-label="阅读下一章"
                              >
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          )}
                        </header>
                        <div className="novel-chapter-workspace__layout">
                          <NovelDirectory {...directory} />
                          <article ref={pane}>
                            <nav ref={tabs} className="novel-chapter-workspace__tabs" aria-label="小说内容">
                              {novelTabs.map(([i, name]) => (
                                <button
                                  key={i}
                                  disabled={busy}
                                  aria-pressed={
                                    i === step ||
                                    (i === 5 && step === 7) ||
                                    (i === 6 && key === "verification")
                                  }
                                  onClick={() =>
                                    switchTo(
                                      i === 5 &&
                                        revisions.some(
                                          (r) => r.chapter === chapter && r.stage === "revision" && r.adopted,
                                        )
                                        ? 7
                                        : i,
                                    )
                                  }
                                >
                                  {name}
                                </button>
                              ))}
                            </nav>
                            {reader}
                          </article>
                        </div>
                      </section>
                    </div>
                  </section>
                </div>
              </div>
            </section>
          </main>
        )}
        {work.comic && isComic ? (
          <ComicAssistant
            key={p.id}
            work={work}
            canonGuide={canon?guidance:null}
            desk={work.comic}
            chapter={chapter}
            stage={key}
            text={body}
            viewed={viewed}
            disabled={loading || busy}
            dirty={dirty}
            onStage={openStage}
            onOpen={openSaved}
            assistant={assistant}
            refresh={refresh}
            conversationId={conversationId}
            editAction={generateAction}
            onApply={apply}
            onConfigure={() => configure(true)}
            tools={tools}
            options={options}
            duration={duration}
            ratio={ratio}
            style={style}
            shotCount={shotCount}
          />
        ) : work.novel && !isComic ? (
          <NovelAssistant
            key={p.id}
            work={work}
            desk={work.novel}
            chapter={chapter}
            stage={key}
            text={body}
            viewed={viewed}
            disabled={loading || busy}
            dirty={dirty}
            onStage={openStage}
            onOpen={openSaved}
            assistant={assistant}
            refresh={refresh}
            conversationId={conversationId}
            editAction={generateAction}
          />
        ) : (
          assistant(guidance, tools)
        )}
      </section>
      {incoming !== undefined && (
        <Dialog title="导入文稿" onClose={() => importBody(undefined)}>
          <p>将导入内容放入当前编辑区？未保存的草稿将被替换，已保存的历史版本会保留。</p>
          <div className="st-row st-end">
            <button onClick={() => importBody(undefined)}>取消</button>
            <button
              className="st-primary"
              onClick={() => {
                showPreview(false)
                change(incoming)
                importBody(undefined)
              }}
            >
              确认导入
            </button>
          </div>
        </Dialog>
      )}
      {showOptions && (
        <Dialog title="漫剧导演设置" onClose={() => configure(false)}>
          <div className="st-block">
            <label>
              画风与美术方向
              <input
                aria-label="画风"
                className="st-field"
                value={style}
                placeholder="画风与美术方向"
                onChange={(e) => setStyle(e.target.value)}
              />
            </label>
            <label>
              画面比例
              <ChoiceSelect
                label="画面比例"
                value={ratio}
                onChange={setRatio}
                options={choices?.ratios ?? ["9:16", "16:9", "1:1"]}
              />
            </label>
            {(Object.keys(settings) as Array<keyof typeof settings>).map((key) => (
              <label key={key}>
                {settings[key]}
                <ChoiceSelect
                  label={settings[key]}
                  value={options[key] || choices?.[key][0]?.value || ""}
                  options={choices?.[key] ?? []}
                  onChange={(value) => setOptions({ ...options, [key]: value })}
                />
              </label>
            ))}
            <label>
              目标镜头数（0 为自动）
              <input
                type="number"
                className="st-field"
                min={0}
                max={500}
                value={shotCount}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </label>
            <label>
              每镜时长（秒）
              <input
                type="number"
                className="st-field"
                min={1}
                max={60}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
          </div>
          <button className="st-primary" onClick={() => configure(false)}>
            完成设置
          </button>
        </Dialog>
      )}
      {history && (
        <Dialog title={title + " · 历史版本"} onClose={() => toggleHistory(false)}>
          {!versions.length && <p>尚未保存版本。</p>}
          {versions.map((v, i) => (
            <button
              className="st-list-row"
              key={v.id}
              onClick={() => {
                open(v.id)
                toggleHistory(false)
              }}
            >
              <b>v{versions.length - i}</b>
              <span>
                {formatTime(v.created)} · {v.origin === "manual" ? "手写" : "Agent"} · {v.characters} 字
              </span>
              {v.adopted && <CheckCircle2 size={17} />}
            </button>
          ))}
        </Dialog>
      )}
      {rename && (
        <Dialog title="重命名项目" onClose={() => setRename(false)}>
          <input className="st-field" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="st-row st-end">
            <button
              className="st-primary"
              disabled={!name.trim()}
              onClick={() =>
                void perform(async () => {
                  await apiRequest("/projects/" + p.id, {
                    method: "PATCH",
                    body: {
                      title: name.trim(),
                      expectedStateVersion: p.stateVersion,
                      idempotencyKey: crypto.randomUUID(),
                    },
                  })
                  setRename(false)
                  refresh()
                })
              }
            >
              保存
            </button>
          </div>
          <Notice text={error} />
        </Dialog>
      )}
      {exporting && (
        <Dialog title="导出整部作品" onClose={() => prepareExport(false)}>
          <p>
            {isComic ? "导出各集已采用的剧本、主体和分镜。" : "按章节导出已采用的正文，优先使用相应章节的修订稿。"}
          </p>
          <Notice text={error} />
          <div className="st-row st-end">
            <button className="st-primary" disabled={busy} onClick={() => void perform(exportAll)}>
              导出 Markdown
            </button>
          </div>
        </Dialog>
      )}
      {adapting && (
        <NovelComicProjectScopeDialog
          disabled={busy}
          error={error}
          preview={{
            version: 1,
            sourceDocumentId: p.id,
            documentStateVersion: p.stateVersion,
            title: p.title,
            chapters: candidates.map((row) => {
              const versions = revisions.filter((r) => r.chapter === row.chapter && r.stage === row.stage)
              return {
                chapterIndex: row.chapter,
                proseConfirmationId: row.id,
                artifactId: row.id,
                artifactRevisionId: row.id,
                currentRevisionId: versions[0].id,
                revisionNumber: versions.length - versions.findIndex((r) => r.id === row.id),
                title: row.title.replace(/^第\s*\d+\s*章\s*[·：:]\s*/u, ""),
                characterCount: row.characters,
                hasPendingEdit: versions[0].id !== row.id || !!(dirty && viewed?.id === row.id),
              }
            }),
            targets: work.adaptations?.map((t) => ({
              documentId: t.id,
              title: t.title,
              documentStateVersion: t.stateVersion,
              chapters: t.imported ?? [],
            })),
          }}
          onCancel={() => {
            if (!busy) adapt(false)
          }}
          onConfirm={(selection, target) => void perform(() => createComic(selection, target))}
        />
      )}
    </>
  )
}
