import { PersonalSkills } from "./PersonalSkills"
import { Controls, ModeSelect, withDraftAssets } from "./Controls"
import { ComposerPreferences } from "./ComposerPreferences"
import { HomeHeader } from "./Navigation"
import { Ideas } from "./Ideas"
import { PopularSkills } from "../features/creation/PopularSkills"
import { ProjectThumbnail } from "../features/creation/ProjectThumbnail"
import { useState, useRef, type ChangeEvent, type CSSProperties, type RefObject } from "react"
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Ellipsis,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
  Blend,
  AtSign,
  Grid2X2,
  SlidersHorizontal,
  History,
  FilePenLine,
  Trash2,
  Layers,
} from "lucide-react"
import { CreationSky } from "../features/creation/CreationSky"
import { AgentSkillLibrary } from "../features/agent-chat/AgentSkillLibrary"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { mediaPath, uploadAssetFile } from "../features/assets/api"
import type { AssetItem } from "../features/assets/types"
import {
  Dialog,
  Empty,
  Notice,
  emptyDraft,
  formatTime,
  kinds,
  newProject,
  projectPath,
  tabs,
  useRead,
  type Kind,
  type Project,
  type Skill,
  type Draft,
  type Go,
} from "./common"
import "../features/creation/creation-title-sheen.css"
import "../features/agent-chat/agent-chat.css"
import "../pages/skill-library-page.css"

export function Skills({
  scope,
  choose,
}: {
  scope: string
  choose: (skill: Pick<Skill, "id" | "title">, example?: string) => void
}) {
  const [revision, refresh] = useState(0)
  const { value, error } = useRead<Skill[]>("/skills", revision)
  return (
    <div className="skill-library-page">
      <Notice text={error} />
      <PersonalSkills refresh={() => refresh((n) => n + 1)} choose={choose} />
      {value ? (
        <AgentSkillLibrary
          standalone
          scopeKey={scope}
          catalog={value}
          onUseSkill={(id, exampleId) => {
            const skill = value.find((item) => item.id === id)
            if (skill) choose(skill, skill.examples.find((item) => item.id === exampleId)?.message)
          }}
        />
      ) : (
        !error && "正在加载本地技能库…"
      )}
    </div>
  )
}

export function AssetThumb({ asset }: { asset: AssetItem }) {
  return asset.type === "image" ? (
    <img alt={asset.originalName || "图片"} loading="lazy" src={mediaPath(asset.id)} />
  ) : asset.type === "video" ? (
    <img alt={asset.originalName || "视频封面"} loading="lazy" src={"/api/posters/" + asset.id} />
  ) : (
    <span>音频</span>
  )
}

export function DraftBox({
  draft,
  change,
  send,
  placeholder,
  scope,
  pending = false,
  context,
  home,
}: {
  draft: Draft
  change: (next: Draft) => void
  send: () => void
  placeholder: string
  scope: string
  pending?: boolean
  context?: AssetItem
  home?: {
    catalog: Skill[] | null
    kind: Kind
    openSkills: () => void
    editor: RefObject<HTMLTextAreaElement | null>
    blank: () => void
  }
}) {
  const [picker, setPicker] = useState<"skills" | "media" | "preferences" | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const direct = home?.kind === "canvas" || home?.kind === "commerce"
  const directMode = direct && draft.mode && draft.mode !== "agent"
  const [uploading, setUploading] = useState(false)
  const [problem, setProblem] = useState("")
  const { value } = useRead<{ items: AssetItem[] }>(picker === "media" ? "/assets?limit=128" : null)
  const current = useRef(draft)
  current.current = draft
  async function upload(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    setProblem("")
    try {
      for (const file of Array.from(files)) {
        const { asset } = await uploadAssetFile(scope, file)
        if (asset) {
          current.current = withDraftAssets(current.current, [...current.current.assets, asset])
          change(current.current)
        }
      }
    } catch (e) {
      setProblem(normalizeRequestErrorMessage(e))
    } finally {
      setUploading(false)
    }
  }
  const add = (asset: AssetItem) =>
    change(
      withDraftAssets(
        draft,
        draft.assets.some((a) => a.id === asset.id)
          ? draft.assets.filter((a) => a.id !== asset.id)
          : [...draft.assets, asset],
      ),
    )
  const canSend = Boolean(draft.message.trim()) && !uploading && !pending
  const homeSkill = home?.catalog?.find((s) => s.id === draft.skillId)
  // Custom skills can be added from the picker after the homepage has loaded.
  const needsCatalog = !home || (home.catalog && !homeSkill)
  const { value: skillList } = useRead<Skill[]>(draft.skillId && needsCatalog ? "/skills" : null)
  const chosen = homeSkill ?? skillList?.find((s) => s.id === draft.skillId)
  return (
    <div
      className={home ? "st-editor home-composer ui-composer-surface" : "st-editor"}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!e.currentTarget.contains(e.target as Node)) return
        e.preventDefault()
        void upload(e.dataTransfer.files)
      }}
    >
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept="image/*,audio/*,video/*"
        onChange={async (e: ChangeEvent<HTMLInputElement>) => {
          const el = e.currentTarget
          await upload(el.files)
          el.value = ""
        }}
      />
      {(draft.assets.length > 0 || draft.skillId) && (
        <div className="st-selected">
          {draft.skillId && (
            <button className="st-tag" onClick={() => change({ ...draft, skillId: undefined })}>
              <Blend size={15} />
              {chosen?.title || "已选 Skill"}
              <X size={14} />
            </button>
          )}
          {draft.assets.map((asset) => (
            <button key={asset.id} title={"移除 " + asset.originalName} onClick={() => add(asset)}>
              <AssetThumb asset={asset} />
              <X size={14} />
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={home?.editor}
        rows={home ? 2 : undefined}
        value={draft.message}
        aria-label="创作需求"
        placeholder={chosen?.hint || placeholder}
        onChange={(e) => change({ ...draft, message: e.target.value })}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault()
            void upload(e.clipboardData.files)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (canSend) send()
          }
        }}
      />
      <Notice text={problem} />
      {directMode && <Controls draft={draft} change={change} showMode={false} />}
      <div className="st-row st-composer-row">
        <button
          onClick={() => input.current?.click()}
          disabled={uploading}
          aria-label="上传参考素材"
          title="上传参考素材"
          className="st-upload"
        >
          {uploading ? "…" : <Plus size={19} />}
        </button>
        {home ? (
          <>
            <button
              className="home-mention"
              onClick={() => setPicker("media")}
              title="从资产选择参考素材"
              aria-label="从资产选择参考素材"
            >
              <AtSign size={16} />
            </button>
            {direct && <ModeSelect home draft={draft} change={change} />}
            <button
              className="home-tool home-preferences"
              onClick={() => setPicker("preferences")}
              aria-label="模型与偏好"
              title="模型与偏好"
            >
              <SlidersHorizontal size={16} />
              <span>模型与偏好</span>
            </button>
            <button
              className="home-tool home-skills"
              onClick={home.openSkills}
              title="选择 Skill"
              aria-label="技能"
            >
              <Grid2X2 size={15} />
              <span>技能</span>
            </button>
            {home.kind !== "canvas" && (
              <button
                className="home-tool home-empty"
                disabled={pending}
                onClick={home.blank}
                title={"新建空白" + tabs[home.kind].name}
                aria-label={"新建空白" + tabs[home.kind].name}
              >
                <Plus size={15} />
                <span>空白{home.kind === "commerce" ? "画布" : "项目"}</span>
              </button>
            )}
          </>
        ) : (
          <>
            <button onClick={() => setPicker("media")} title="从素材库选择">
              <Layers size={16} />
              <span>素材</span>
            </button>
            <button onClick={() => setPicker("skills")} title="选择 Skill">
              <Blend size={16} />
              Skill
            </button>
          </>
        )}
        {context && !draft.assets.some((a) => a.id === context.id) && (
          <button onClick={() => add(context)} title="添加选中节点">
            <Plus size={14} />
            选中节点
          </button>
        )}
        <button disabled={!canSend} onClick={send} className="st-send" aria-label="发送创作需求">
          <ArrowUp size={20} />
        </button>
      </div>
      {picker === "preferences" && (
        <ComposerPreferences direct={direct} draft={draft} change={change} close={() => setPicker(null)} />
      )}
      {picker === "skills" && (
        <Dialog wide title="选择创作方法" onClose={() => setPicker(null)}>
          <Skills
            scope={scope}
            choose={(skill, message) => {
              change({ ...draft, message: message ?? draft.message, skillId: skill.id, mode: "agent", output: {} })
              setPicker(null)
            }}
          />
        </Dialog>
      )}
      {picker === "media" && (
        <Dialog wide title="选择参考素材" onClose={() => setPicker(null)}>
          <div className="st-pick">
            {value?.items.map((asset) => (
              <button
                key={asset.id}
                onClick={() => add(asset)}
                aria-pressed={draft.assets.some((a) => a.id === asset.id)}
                title={asset.originalName || "素材"}
              >
                <AssetThumb asset={asset} />
              </button>
            ))}
          </div>
          {value && !value.items.length && <Empty title="还没有素材" />}
          <div className="st-row st-end">
            <button
              className="st-soft"
              onClick={() => {
                setPicker(null)
                input.current?.click()
              }}
            >
              <Upload size={15} />
              本机上传
            </button>
            <button className="st-primary" onClick={() => setPicker(null)}>
              完成选择
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

export function Welcome({ scope, go, initial }: { scope: string; go: Go; initial?: Draft }) {
  const [kind, setKind] = useState<Kind>("canvas")
  const { value: catalog, error: catalogError } = useRead<Skill[]>("/skills")
  const [library, showLibrary] = useState(false)
  const editor = useRef<HTMLTextAreaElement>(null)
  const focusDraft = () =>
    requestAnimationFrame(() => {
      const field = editor.current
      if (!field) return
      field.focus({ preventScroll: true })
      const panel = field.closest<HTMLElement>('[role="tabpanel"]')
      const viewport = panel?.closest("main")
      if (panel && viewport) {
        const box = panel.getBoundingClientRect(),
          bounds = viewport.getBoundingClientRect()
        if (box.top < bounds.top + 10 || box.bottom > bounds.bottom - 10)
          panel.scrollIntoView?.({ block: "center" })
      }
    })
  function selectTab(next: Kind) {
    setError("")
    setKind(next)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [drafts, update] = useState<Partial<Record<Kind, Draft>>>(() => ({ canvas: initial }))
  const draft = drafts[kind] ?? emptyDraft()
  const change = (value: Draft) => {
    setError("")
    update((old) => ({ ...old, [kind]: value }))
  }
  const direct = kind === "canvas" || kind === "commerce"
  async function start(source?: Draft) {
    if (busy) return
    if (source?.mode === "video" && !source.output?.duration) {
      setError("请填写视频时长。")
      return
    }
    setBusy(true)
    setError("")
    try {
      const name = Array.from(source?.message?.trim().split("\n")[0] || "")
        .slice(0, 40)
        .join("")
      const { item } = await newProject(kind, name, source)
      if (source && direct) {
        try {
          sessionStorage.setItem("studio:pending:" + item.id, "1")
        } catch {
          /* The draft is already saved. */
        }
      }
      go(projectPath(item))
    } catch (e) {
      setError(normalizeRequestErrorMessage(e))
      setBusy(false)
    }
  }
  function selectSkill(id: string, example?: string) {
    const remove = id === draft.skillId && example === undefined && !library
    change({
      ...draft,
      skillId: remove ? undefined : id,
      message: example ?? draft.message,
      mode: "agent",
      output: !draft.mode || draft.mode === "agent" ? draft.output : {},
    })
    showLibrary(false)
    setError("")
    focusDraft()
  }
  function useIdea(source: Draft) {
    update((old) => ({ ...old, canvas: source }))
    selectTab("canvas")
    focusDraft()
  }
  return (
    <div className="st-welcome creation-page creation-entry creation-entry--welcome">
      <CreationSky />
      <HomeHeader go={go} />
      <header className="creation-entry-heading creation-entry-heading--agent">
        <h1 className="creation-agent-title" aria-label="从想法到成品，交给 Agent">
          从想法到成品，交给{" "}
          <span className="creation-agent-title-accent">
            Agent
            <svg aria-hidden="true" viewBox="0 0 150 21" fill="none">
              <path d="M2 16Q55 -3 142 9Q151 11 139 11Q68 5 10 18Q-3 21 2 16Z" fill="currentColor" />
            </svg>
          </span>
        </h1>
        <div
          className="creation-agent-tabs"
          role="tablist"
          aria-label="项目类型"
          style={{ "--creation-tab-index": kinds.indexOf(kind) } as CSSProperties}
        >
          <span className="creation-agent-tab-indicator" aria-hidden="true" />
          {kinds.map((id, index) => {
            const Icon = id === "canvas" ? Sparkles : tabs[id].icon
            return (
              <button
                key={id}
                type="button"
                id={"home-tab-" + id}
                role="tab"
                aria-controls="home-composer"
                tabIndex={kind === id ? 0 : -1}
                aria-selected={kind === id}
                onClick={() => selectTab(id)}
                onKeyDown={(e) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return
                  e.preventDefault()
                  const next =
                    kinds[
                      e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? kinds.length - 1
                          : (index + kinds.length + (e.key === "ArrowLeft" ? -1 : 1)) % kinds.length
                    ]
                  selectTab(next)
                  document.getElementById("home-tab-" + next)?.focus()
                }}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{tabs[id].title}</span>
              </button>
            )
          })}
        </div>
      </header>
      <div className="home-compose" role="tabpanel" id="home-composer" aria-labelledby={"home-tab-" + kind}>
        <DraftBox
          key={kind}
          draft={draft}
          change={change}
          scope={scope}
          pending={busy}
          home={{ catalog, kind, openSkills: () => showLibrary(true), editor, blank: () => void start() }}
          send={() => void start(draft)}
          placeholder={kind === "canvas" ? "描述你想创作什么，发送后自动新建画布…" : tabs[kind].placeholder}
        />
        <Notice text={error} />
      </div>
      {library && (
        <Dialog wide title="选择创作方法" onClose={() => showLibrary(false)}>
          <Skills scope={scope} choose={(skill, example) => selectSkill(skill.id, example)} />
        </Dialog>
      )}
      <div hidden={kind !== "canvas"}>
        <PopularSkills
          catalog={catalog}
          failed={!!catalogError}
          selectedId={drafts.canvas?.skillId}
          disabled={busy}
          onUse={selectSkill}
          onExpand={() => showLibrary(true)}
        />
      </div>
      <Projects mini go={go} />
      <Ideas choose={useIdea} homeGo={go} />
    </div>
  )
}

function homeDate(date: string) {
  const d = new Date(date)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join(
    "/",
  )
}
const resolveCover = async (id: string) => mediaPath(id)

export function Projects({ mini = false, go }: { mini?: boolean; go: Go }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [loaded, setLoaded] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [type, setType] = useState<Kind | "all">("all")
  const [edit, setEdit] = useState<{ p: Project; mode: "rename" | "delete" | "menu" } | null>(null)
  const [title, setTitle] = useState("")
  useLoadPages(refresh, mini, setProjects, setLoaded, setError)
  useEffect(() => {
    const update = () => setRefresh((value) => value + 1)
    window.addEventListener("studio:agent-project", update)
    return () => window.removeEventListener("studio:agent-project", update)
  }, [])
  const visible = projects.filter(
    (p) => (type === "all" || p.projectType === type) && p.title.toLowerCase().includes(query.toLowerCase().trim()),
  )
  async function act() {
    if (!edit || edit.mode === "menu") return
    try {
      await apiRequest("/projects/" + edit.p.id, {
        method: edit.mode === "rename" ? "PATCH" : "DELETE",
        body: {
          idempotencyKey: crypto.randomUUID(),
          expectedStateVersion: edit.p.stateVersion,
          ...(edit.mode === "rename" ? { title: title.trim() } : {}),
        },
      })
      setEdit(null)
      setRefresh((v) => v + 1)
    } catch (e) {
      setError(normalizeRequestErrorMessage(e))
      setEdit(null)
      setRefresh((v) => v + 1)
    }
  }
  return (
    <section className={mini ? "st-recent studio-projects--recent" : "st-page"}>
      <div className="st-heading">
        <h2>
          {mini ? (
            <>
              <History size={20} />
              {loaded && !projects.length ? "快速开始" : "最近项目"}
            </>
          ) : (
            "项目"
          )}
        </h2>
        {mini ? (
          <button className="st-link" onClick={() => go("/projects")}>
            全部项目 <ArrowUpRight size={15} />
          </button>
        ) : (
          <button className="st-primary" onClick={() => go("/")}>
            <Sparkles size={15} />
            新建项目
          </button>
        )}
      </div>
      {!mini && (
        <div className="st-tools">
          <div className="st-filters">
            {(["all", ...kinds] as const).map((id) => (
              <button key={id} aria-pressed={type === id} onClick={() => setType(id)}>
                {id === "all" ? "全部" : tabs[id].title}
              </button>
            ))}
          </div>
          <label className="st-search">
            <Search size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索项目" />
          </label>
        </div>
      )}
      <Notice text={error} />
      {loaded &&
        !visible.length &&
        (mini ? (
          <div className="st-starters">
            {kinds.map((id) => {
              const Icon = tabs[id].icon
              return (
                <button
                  className={"st-sample st-" + id}
                  key={id}
                  onClick={() =>
                    void newProject(id, "")
                      .then(({ item }) => go(projectPath(item)))
                      .catch((e) => setError(normalizeRequestErrorMessage(e)))
                  }
                >
                  <Icon size={24} />
                  <span>{tabs[id].name}</span>
                  <Plus size={17} />
                </button>
              )
            })}
          </div>
        ) : (
          <Empty title={projects.length ? "没有找到匹配的项目" : "新建第一个项目，开始创作吧"} />
        ))}
      <div className="st-grid">
        {visible.map((p) => {
          const { icon: Icon, name } = tabs[p.projectType]
          return (
            <article key={p.id} className="st-card">
              <button onClick={() => go(projectPath(p))} className="st-project">
                {mini ? (
                  <ProjectThumbnail
                    projectId={p.id}
                    projectType={p.projectType}
                    title={p.title}
                    showTitle={false}
                    coverAssetId={p.coverAssetId}
                    resolveCover={resolveCover}
                  />
                ) : (
                  <div className={"st-cover st-" + p.projectType}>
                    {p.coverAssetId ? (
                      <img alt="" src={mediaPath(p.coverAssetId)} />
                    ) : (
                      <Icon size={36} strokeWidth={1.45} />
                    )}
                    <span>{name}</span>
                  </div>
                )}
                <strong>{p.title}</strong>
                <time>{mini ? "更新于 " + homeDate(p.updatedAt) : formatTime(p.updatedAt)}</time>
              </button>
              <button
                className="st-icon st-more"
                aria-label={p.title + "的操作"}
                onClick={() => {
                  setTitle(p.title)
                  setEdit({ p, mode: "menu" })
                }}
              >
                <Ellipsis size={18} />
              </button>
            </article>
          )
        })}
      </div>
      {edit && (
        <Dialog title={edit.mode === "delete" ? "移除项目" : edit.p.title} onClose={() => setEdit(null)}>
          {edit.mode === "menu" ? (
            <div className="st-actions">
              <button className="st-soft" onClick={() => setEdit({ ...edit, mode: "rename" })}>
                <FilePenLine size={16} />
                重命名
              </button>
              <button className="st-soft st-danger" onClick={() => setEdit({ ...edit, mode: "delete" })}>
                <Trash2 size={16} />
                移除项目
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void act()
              }}
            >
              {edit.mode === "rename" ? (
                <input
                  aria-label="项目名称"
                  className="st-field"
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              ) : (
                <p>确定从项目列表移除「{edit.p.title}」？素材库中的文件会保留。</p>
              )}
              <div className="st-row st-end">
                <button type="button" onClick={() => setEdit(null)}>
                  取消
                </button>
                <button
                  disabled={edit.mode === "rename" && !title.trim()}
                  className={"st-primary" + (edit.mode === "delete" ? " st-red" : "")}
                >
                  <Check size={16} />
                  {edit.mode === "delete" ? "移除" : "保存"}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </section>
  )
}

import { useEffect } from "react"
function useLoadPages(
  revision: number,
  mini: boolean,
  setProjects: (v: Project[]) => void,
  setLoaded: (v: boolean) => void,
  setError: (v: string) => void,
) {
  useEffect(() => {
    let live = true
    async function load() {
      let cursor: string | null = null
      const all: Project[] = []
      do {
        const page: { items: Project[]; nextCursor: string | null } = await apiRequest(
          "/projects?limit=" + (mini ? 6 : 100) + (cursor ? "&cursor=" + cursor : ""),
        )
        all.push(...page.items)
        cursor = page.nextCursor
      } while (cursor && !mini && live)
      if (live) setProjects(all)
    }
    void load()
      .catch((e) => {
        if (live) setError(normalizeRequestErrorMessage(e))
      })
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [revision, mini, setProjects, setLoaded, setError])
}
