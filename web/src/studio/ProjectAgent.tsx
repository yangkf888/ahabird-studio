import { lazy, Suspense, useEffect, useMemo, useRef, useState, type RefObject, type ReactNode } from "react"
import {
  Blend,
  Clapperboard,
  Clock3,
  FileText,
  Grid2X2,
  History,
  Image,
  Lightbulb,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  Waypoints,
  X,
} from "lucide-react"
import { Button } from "../components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger } from "../components/ui/select"
import { AgentComposer } from "../features/agent-chat/AgentComposer"
import { AgentReferenceAttachments, type AgentReferences } from "../features/agent-chat/AgentReferenceAttachments"
import { ProjectAgentPanelHeaderActions } from "../features/agent-chat/ProjectAgentPanel"
import { publicAsset } from "../lib/assets"
import { normalizeRequestErrorMessage } from "../lib/api"
import { mediaPath, uploadAssetFile } from "../features/assets/api"
import { assetAdapter } from "../features/assets/v2-asset-workspace-adapter"
import type { AssetItem, AssetType } from "../features/assets/types"
import { applyPromptMentionSuggestion, type PromptMentionSuggestion } from "../lib/prompt-mentions"
import { Dialog, formatTime, Notice, useRead, type Draft, type Skill } from "./common"
import { modeLabel, withDraftAssets } from "./Controls"
import { ComposerPreferences, DraftOptions } from "./ComposerPreferences"
import type { Job } from "./Runner"
import { Skills } from "./Welcome"
import "../features/agent-chat/project-agent-conversations.css"

const SubjectLibrarySelector = lazy(() =>
  import("../features/subjects/SubjectLibrarySelector").then(({ SubjectLibrarySelector }) => ({
    default: SubjectLibrarySelector,
  })),
)
export type Conversation = { id: string; title: string; updated: string; messages: number; draft?: boolean }
export function ConversationActions({
  items,
  selected,
  disabled,
  onSelect,
}: {
  items: Conversation[]
  selected: string
  disabled: boolean
  onSelect: (id: string) => void
}) {
  const [manage, show] = useState(false)
  const [query, search] = useState("")
  const filtered = items.filter((item) => item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const select = (id: string) => {
    if (!disabled) {
      show(false)
      search("")
      onSelect(id)
    }
  }
  const summary = (item: Conversation) => (
    <span className="project-agent-conversations__summary">
      <span className="project-agent-conversations__title">{item.title || "新对话"}</span>
      <time dateTime={item.updated}>
        {formatTime(item.updated)} · {item.draft ? "未发送草稿" : item.messages + " 条消息"}
      </time>
    </span>
  )
  return (
    <ProjectAgentPanelHeaderActions>
      <div className="project-agent-conversations">
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          className="project-agent-conversations__new"
          onClick={() => select(crypto.randomUUID())}
        >
          <Plus size={14} aria-hidden="true" />
          新对话
        </Button>
        <Select
          value={selected}
          className="project-agent-conversations__history"
          onValueChange={(id) => {
            if (id === "history") {
              search("")
              show(true)
            } else select(id)
          }}
        >
          <SelectTrigger disabled={disabled} aria-label="历史对话" className="project-agent-conversations__trigger">
            <span className="project-agent-conversations__label">
              <History size={14} aria-hidden="true" />
              历史对话
            </span>
          </SelectTrigger>
          <SelectContent
            portal
            minWidth={292}
            maxHeight={320}
            ariaLabel="当前项目历史对话"
            className="project-agent-conversations__menu"
          >
            {items.length === 0 && <p className="project-agent-conversations__status">当前项目还没有对话</p>}
            {items.slice(0, 12).map((item) => (
              <SelectItem
                key={item.id}
                value={item.id}
                title={item.title}
                textValue={item.title}
                className="project-agent-conversations__item"
              >
                {summary(item)}
              </SelectItem>
            ))}
            <SelectItem value="history" className="project-agent-conversations__item">
              全部历史对话
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      {manage && (
        <Dialog title="历史对话" onClose={() => show(false)}>
          <label className="local-conversation-filter">
            <Search size={16} />
            <input
              aria-label="搜索历史对话"
              placeholder="搜索当前项目的对话"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {filtered.map((item) => (
            <button
              type="button"
              className="st-list-row"
              key={item.id}
              disabled={disabled}
              aria-current={selected === item.id ? "true" : undefined}
              onClick={() => select(item.id)}
            >
              <Clock3 size={16} />
              {summary(item)}
            </button>
          ))}
          {!filtered.length && (
            <p className="creative-hint">{query ? "没有匹配的对话。" : "发送第一条消息后，对话会保存在这里。"}</p>
          )}
        </Dialog>
      )}
    </ProjectAgentPanelHeaderActions>
  )
}

const starters = [
  {
    label: "图片创作",
    hint: "海报、主图、角色设定",
    icon: Image,
    message: "基于参考素材设计一张海报，先给我创作方案",
  },
  {
    label: "视频创作",
    hint: "短视频、分镜、广告片",
    icon: Clapperboard,
    message: "根据我的想法设计一条短视频，先给我创作方案",
  },
  { label: "脚本创作", hint: "把想法写成可拍的脚本", icon: FileText, message: "把当前想法写成一份短视频脚本" },
  {
    label: "画布规划",
    hint: "梳理画布，安排下一步",
    icon: Waypoints,
    message: "帮我梳理这张画布，规划接下来的创作步骤",
  },
  {
    label: "灵感探索",
    hint: "围绕素材发散几个方向",
    icon: Lightbulb,
    message: "围绕当前素材，给我几个不同的创作方向",
  },
]
export function ProjectWelcome({ choose }: { choose: (text: string) => void }) {
  return (
    <section className="creative-canvas-welcome" aria-label="画布创作起点">
      <img
        className="creative-canvas-welcome__badge"
        src={publicAsset("brand/lingguang-bird-agent.webp")}
        width={52}
        height={52}
        alt=""
        draggable={false}
      />
      <h2>让灵光鸟陪你，把想法变成作品</h2>
      <p className="creative-canvas-welcome__lead">选一个起点，或直接告诉我你想做什么</p>
      <div className="creative-canvas-welcome__choices">
        {starters.map(({ label, hint, icon: Icon, message }) => (
          <button type="button" aria-label={label} key={label} onClick={() => choose(message)}>
            <span className="creative-canvas-welcome__icon">
              <Icon size={16} />
            </span>
            <span className="creative-canvas-welcome__copy">
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
const toolNames: Record<string, string> = {
  search_skills: "查找 Skill",
  load_skill: "读取 Skill",
  check_voiceover: "估算口播时长",
  generate_image: "图片方案",
  generate_video: "视频方案",
  write_artifact: "保存文稿",
  ask_user: "澄清需求",
  prepare_image_set: "套图方案",
}
export function CreationPlan({ trace }: { trace?: NonNullable<Job["result"]>["trace"] }) {
  if (!trace?.length) return null
  return (
    <details className="creative-plan">
      <summary>
        创作计划 · {trace.filter((step) => step.ok).length}/{trace.length}
      </summary>
      <ol>
        {trace.map((step, i) => (
          <li key={i}>
            {toolNames[step.tool] || step.tool} {step.title}
            <span>{step.ok ? "已完成" : "需调整"}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}
const referenceLimit = 50
const referenceLimitMessage = "一次最多引用 " + referenceLimit + " 份素材。"
const mediaKinds = ["image", "video", "audio"] as const
const mediaNames = { image: "图片", video: "视频", audio: "音频" }
function groupReferences(items: AssetItem[]): AgentReferences {
  const refs = (type: string) =>
    items.filter((a) => a.type === type).map((a) => ({ id: a.id, label: a.originalName || "参考素材" }))
  return { images: refs("image"), videos: refs("video"), audios: refs("audio") }
}
function mergeReferences(current: AssetItem[], refs: AgentReferences) {
  const byType = mediaKinds.map((type) => ({
    type,
    items: [...refs[type === "image" ? "images" : type === "video" ? "videos" : "audios"]],
  }))
  const known = new Map(current.map((f) => [f.id, f]))
  const result: AssetItem[] = []
  function put(slot: (typeof byType)[number]) {
    const row = slot.items.shift()
    if (!row) return
    result.push(
      known.get(row.id) ?? { id: row.id, type: slot.type, originalName: row.label, publicUrl: mediaPath(row.id) },
    )
  }
  // Preserve interleaved references and the order of first/last frames.
  for (const item of current) {
    const slot = byType.find((r) => r.type === item.type)
    if (slot) put(slot)
  }
  for (const slot of byType) while (slot.items.length) put(slot)
  return result
}

type ComposerProps = {
  scope: string
  input: RefObject<HTMLTextAreaElement | null>
  draft: Draft
  change: (draft: Draft) => void
  send: () => void
  pending: boolean
  stop?: () => void
  context?: AssetItem
  openNotes: () => void
  tools?: ReactNode
  placeholder: string
}
export function ProjectComposer({
  scope,
  input,
  draft,
  change,
  send,
  pending,
  stop,
  context,
  openNotes,
  tools,
  placeholder,
}: ComposerProps) {
  const [picker, show] = useState<"preferences" | "draft" | "skills" | "subjects">()
  const [uploading, wait] = useState(false)
  const [error, report] = useState("")
  const latest = useRef(draft)
  latest.current = draft
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const [revision, reload] = useState(0)
  const { value: recent } = useRead<{ items: AssetItem[] }>(
    draft.message.includes("@") ? "/assets?limit=128" : null,
    revision,
  )
  const { value: skills } = useRead<Skill[]>(draft.skillId ? "/skills" : null, revision)
  const chosen = skills?.find((s) => s.id === draft.skillId)
  const refs = useMemo(() => groupReferences(draft.assets), [draft.assets])
  const available = useMemo(() => {
    const seen = new Map<string, AssetItem>()
    for (const asset of [...draft.assets, ...(context ? [context] : []), ...(recent?.items ?? [])])
      if (!seen.has(asset.id)) seen.set(asset.id, asset)
    return seen
  }, [draft.assets, context, recent])
  function suggestion(asset: AssetItem): PromptMentionSuggestion {
    const kind = asset.type as AssetType
    const list = draft.assets.filter((a) => a.type === kind)
    const existing = list.findIndex((a) => a.id === asset.id)
    const value = "@" + mediaNames[kind] + (existing < 0 ? list.length + 1 : existing + 1)
    return {
      id: asset.id,
      value,
      label: asset.originalName || value,
      description: existing >= 0 ? value + " · " + asset.originalName : asset.originalName || value,
      mediaType: kind,
      previewUrl: mediaPath(asset.id),
      group: existing >= 0 || asset.id === context?.id ? "connected" : "assets",
    }
  }
  const setAssets = (items: AssetItem[]) => {
    if (items.length > referenceLimit) {
      report(referenceLimitMessage)
      return
    }
    report("")
    const next = withDraftAssets(latest.current, items)
    latest.current = next
    change(next)
  }
  async function upload(files: FileList) {
    if (!files.length || pending || uploading) return
    if (draft.assets.length + files.length > referenceLimit) {
      report(referenceLimitMessage)
      return
    }
    report("")
    wait(true)
    try {
      for (const source of Array.from(files)) {
        const { asset } = await uploadAssetFile(scope, source)
        if (!alive.current) return
        if (asset) setAssets([...latest.current.assets, asset])
      }
      reload((r) => r + 1)
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  const close = () => show(undefined)
  const sendable = !!draft.message.trim() && !pending && !uploading
  const mode = draft.mode ?? "agent"
  return (
    <div
      className="creative-composer-area"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!e.currentTarget.contains(e.target as Node)) return
        e.preventDefault()
        void upload(e.dataTransfer.files)
      }}
      onPaste={(e) => {
        if (e.currentTarget.contains(e.target as Node) && e.clipboardData.files.length) {
          e.preventDefault()
          void upload(e.clipboardData.files)
        }
      }}
    >
      <AgentComposer
        density="compact"
        inputRef={input}
        value={draft.message}
        placeholder={chosen?.hint || placeholder}
        sending={pending || uploading}
        sendDisabled={!sendable}
        onSubmit={() => {
          if (sendable) send()
        }}
        onChange={(message) => change({ ...draft, message })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.defaultPrevented) {
            e.preventDefault()
            if (sendable) send()
          }
        }}
        mentionScopeKey={scope}
        mentionDisabled={uploading}
        mentionSuggestions={[...available.values()].map(suggestion)}
        onMentionSelect={(option) => {
          if (option.action === "subject-library") {
            show("subjects")
            return null
          }
          const asset = available.get(option.id)
          if (!asset) return null
          return {
            commit: ({ value, query }) => {
              const prev = latest.current
              const items = prev.assets.some((a) => a.id === asset.id) ? prev.assets : [...prev.assets, asset]
              if (items.length > referenceLimit) return { error: referenceLimitMessage }
              const resolved = suggestion(asset)
              const update = applyPromptMentionSuggestion(value, query, resolved)
              change({ ...withDraftAssets(prev, items), message: update.nextValue })
              return { ...update, suggestion: resolved }
            },
          }
        }}
        leadingContent={
          <>
            {draft.skillId && (
              <div className="creative-selected-skill creative-skill-reference">
                <Blend size={14} />
                <span>{chosen?.title || "已选 Skill"}</span>
                <button
                  type="button"
                  aria-label="移除技能"
                  onClick={() => change({ ...draft, skillId: undefined })}
                >
                  <X size={13} />
                </button>
              </div>
            )}
            {mode !== "agent" && (
              <button
                type="button"
                className="creative-selected-skill creative-skill-reference"
                onClick={() => show("draft")}
                title="本次参数"
              >
                {modeLabel(mode)}
                {draft.output?.duration ? " · " + draft.output.duration + " 秒" : ""}
              </button>
            )}
            <AgentReferenceAttachments
              value={refs}
              onChange={(next) => setAssets(mergeReferences(latest.current.assets, next))}
              disabled={uploading}
              scopeKey={scope}
              token={scope}
              adapter={assetAdapter}
              maxImages={referenceLimit}
              maxVideos={referenceLimit}
              maxAudios={referenceLimit}
              maxTotal={referenceLimit}
            />
            {context && !draft.assets.some((a) => a.id === context.id) && (
              <button
                type="button"
                className="local-reference-selection"
                onClick={() => setAssets([...draft.assets, context])}
              >
                <Plus size={14} />
                引用选中节点 · {context.originalName}
              </button>
            )}
          </>
        }
        controls={
          <>
            {tools}
            {stop && (
              <button
                type="button"
                className="ui-composer-tool"
                onClick={stop}
                aria-label="停止当前执行"
                title="停止当前执行"
              >
                <Square size={15} />
              </button>
            )}
            <button
              type="button"
              className="ui-composer-tool"
              onClick={() => show("preferences")}
              aria-label="模型与偏好"
              title="模型与偏好"
            >
              <SlidersHorizontal size={16} />
              <span>模型与偏好</span>
            </button>
            <button
              type="button"
              className="ui-composer-tool"
              onClick={() => show("skills")}
              aria-label="技能"
              title="技能"
            >
              <Grid2X2 size={15} />
              <span>技能</span>
            </button>
            <button
              type="button"
              className="ui-composer-tool local-document-tool"
              onClick={openNotes}
              aria-label="项目文稿"
              title="项目文稿"
            >
              <FileText size={15} />
              <span>项目文稿</span>
            </button>
          </>
        }
      />
      <div className="creative-composer-meta">
        <span
          className="creative-composer-count"
          title="建议单次输入不超过 20,000 字，较长的内容也可以从项目文稿带入"
        >
          {Array.from(draft.message).length.toLocaleString()} / 20,000
        </span>
      </div>
      <Notice text={error} />
      {picker === "preferences" && <ComposerPreferences draft={draft} change={change} close={close} />}
      {picker === "draft" && <DraftOptions draft={draft} change={change} close={close} />}
      {picker === "skills" && (
        <Dialog wide title="选择创作方法" onClose={close}>
          <Skills
            scope={scope}
            choose={(skill, message) => {
              change({ ...draft, skillId: skill.id, message: message ?? draft.message, mode: "agent", output: {} })
              reload((r) => r + 1)
              close()
            }}
          />
        </Dialog>
      )}
      {picker === "subjects" && (
        <Dialog wide title="从主体库引用" onClose={close}>
          <Suspense fallback={<p role="status">正在打开主体库…</p>}>
            <SubjectLibrarySelector
              onSelect={(item) => {
                const asset = { id: item.assetId, type: item.type, originalName: item.title, publicUrl: item.url }
                const items = draft.assets.some((a) => a.id === asset.id) ? draft.assets : [...draft.assets, asset]
                if (items.length > referenceLimit) {
                  report(referenceLimitMessage)
                  close()
                  return
                }
                const pos = input.current?.selectionStart ?? draft.message.length
                const rangeStart = draft.message.lastIndexOf("@", pos)
                const query = { rangeStart: rangeStart < 0 ? pos : rangeStart, rangeEnd: pos, query: "" }
                const { nextValue } = applyPromptMentionSuggestion(draft.message, query, suggestion(asset))
                change({ ...withDraftAssets(draft, items), message: nextValue })
                close()
              }}
            />
          </Suspense>
        </Dialog>
      )}
    </div>
  )
}
