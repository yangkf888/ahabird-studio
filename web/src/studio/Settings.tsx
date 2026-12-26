import { validSeconds } from "../app/ui/creation-defaults"
import { onModelChange, signalModelChange } from "../app/ui/model-changes"
import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bot,
  Check,
  ArrowUpRight,
  Database,
  FolderArchive,
  HardDrive,
  Layers3,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
} from "lucide-react"
import { ChoiceSelect } from "../components/ui/choice-select"
import { apiRequest, normalizeRequestErrorMessage } from "../lib/api"
import { Dialog, Notice } from "./common"
import { BRAND_LOGO_PATH } from "../lib/brand"
import { publicAsset } from "../lib/assets"
import { editObjectStorage } from "./ObjectStorage"
import { AgentAccess } from "./config/AgentAccess"
import { Preferences, RouteField } from "./config/Preferences"
import { ChannelEditor } from "./config/ChannelEditor"
import { Transfer } from "./config/Transfer"
import {
  channelAddress,
  lockedChannel,
  counts,
  lanes,
  validDefaults,
  validateDraft,
  type ChangeSettings,
  type Settings,
} from "./config/channels"
import "./config/settings.css"
import "./config/channels.css"
export type { Settings } from "./config/channels"

const tabs = [
  ["channels", "渠道", SlidersHorizontal],
  ["agent", "Agent 配置", Bot],
  ["defaults", "默认模型", Layers3],
  ["storage", "上传通道", Database],
  ["preferences", "偏好设置", Settings2],
  ["backup", "本地备份", HardDrive],
] as const
type Tab = (typeof tabs)[number][0]
type SettingsEntry = {
  initialTab?: Tab
  composer?: { media: "image" | "video"; action: (dirty: boolean) => ReactNode }
}
type PanelProps = SettingsEntry & { onSaved?: () => void; onState?: (dirty: boolean, busy: boolean) => void }

// Deep links can open a tab beyond the right edge of the mobile navigation.
function revealActiveTab(button: HTMLButtonElement | null) {
  const nav = button?.parentElement
  if (!button || !nav) return
  const reveal = () => {
    if (nav.scrollWidth > nav.clientWidth) button.scrollIntoView?.({ block: "nearest", inline: "center" })
  }
  reveal()
  if (typeof ResizeObserver === "undefined") return
  const observer = new ResizeObserver(reveal)
  observer.observe(nav)
  return () => observer.disconnect()
}

function Defaults({ s, change }: { s: Settings; change: ChangeSettings }) {
  return (
    <div className="cfg-page">
      <h3>默认模型</h3>
      <p>视频理解需单独选择。图片和音频理解默认沿用对话模型。可搜索已启用的模型，请确认它支持对应的输入。</p>
      <div className="cfg-grid">
        {lanes.map((lane) => (
          <RouteField key={lane} s={s} change={change} lane={lane} />
        ))}
      </div>
      <div className="cfg-callout">
        只会向确认页列出的服务提交。请求失败时不会自动切换分组，也不会自动重试付费生成。
      </div>
    </div>
  )
}
function AgentPanel({ s, change }: { s: Settings; change: ChangeSettings }) {
  const [external, showExternal] = useState(true)
  const update = (patch: Partial<Settings["agent"]>) => change({ agent: { ...s.agent, ...patch } })
  return (
    <div className="cfg-page">
      <div className="cfg-row cfg-between">
        <h3>Agent 配置</h3>
        <div className="cfg-segments">
          <button aria-pressed={external} onClick={() => showExternal(true)}>
            外部连接
          </button>
          <button aria-pressed={!external} onClick={() => showExternal(false)}>
            内置 Agent
          </button>
        </div>
      </div>
      {external ? (
        <AgentAccess />
      ) : (
        <>
          <div className="cfg-grid">
            {(["text", "vision", "understanding", "audioUnderstanding"] as const).map((lane) => (
              <RouteField key={lane} s={s} change={change} lane={lane} />
            ))}
            <label>
              思考强度
              <ChoiceSelect
                label="思考强度"
                value={s.agent.reasoningEffort}
                onChange={(reasoningEffort) => update({ reasoningEffort })}
                options={[
                  { value: "auto", label: "模型默认" },
                  { value: "low", label: "低" },
                  { value: "medium", label: "中" },
                  { value: "high", label: "高" },
                  { value: "xhigh", label: "极高" },
                ]}
              />
            </label>
          </div>
          <p>内置 Agent 复用默认模型。仅在服务支持 reasoning_effort 时指定思考强度，默认不会发送该参数。</p>
          <label className="cfg-check">
            <input
              type="checkbox"
              checked={s.agentTools}
              onChange={(e) => change({ agentTools: e.target.checked })}
            />
            允许 Agent 使用工作台内置工具
          </label>
          <div className="cfg-grid">
            <label>
              每轮最多调用模型（次）
              <input
                className="st-field"
                type="number"
                min="1"
                max="8"
                disabled={!s.agentTools}
                value={s.agent.maxCalls || ""}
                onChange={(e) => update({ maxCalls: Number(e.target.value) })}
              />
            </label>
            <label>
              携带最近对话（条）
              <input
                className="st-field"
                type="number"
                min="0"
                max="40"
                value={s.agent.history}
                onChange={(e) => update({ history: Number(e.target.value) })}
              />
            </label>
          </div>
          <p>
            调用上限为 1 至 8 次，关闭工具时只调用一次。历史消息可填 0 至 40 条，0
            表示不携带过去对话。采用的文稿和主动选择的素材另计。模型服务可能按调用收费。
          </p>
          <label>
            附加创作指令
            <textarea
              className="st-field"
              rows={5}
              maxLength={4000}
              placeholder="例如，回答使用简体中文，分镜按镜头编号排列。"
              value={s.agent.instructions}
              onChange={(e) => update({ instructions: e.target.value })}
            />
          </label>
          <p>仅用于 Agent 对话，会保存到本机并发送给所选模型。请勿填写密钥。</p>
        </>
      )}
    </div>
  )
}

type BackupResult = { folder: string; projects: number; assets: number; container?: string }
function Backup() {
  const [busy, wait] = useState(false),
    [error, report] = useState(""),
    [backup, show] = useState<BackupResult>()
  return (
    <div className="cfg-page">
      <h3>本地备份</h3>
      <p>备份已保存的作品、文稿、任务记录、素材与导演台场景。浏览器内草稿、API 密钥和外部连接凭据不在备份中。</p>
      <div>
        <button
          className="st-primary"
          disabled={busy}
          onClick={async () => {
            wait(true)
            report("")
            show(undefined)
            try {
              const value = await apiRequest<BackupResult>("/backup", {
                body: {},
                signal: AbortSignal.timeout(3600000),
              })
              show(value)
            } catch (e) {
              report(normalizeRequestErrorMessage(e))
            } finally {
              wait(false)
            }
          }}
        >
          <FolderArchive size={16} />
          {busy ? "正在备份…" : "备份到本机"}
        </button>
      </div>
      {backup && (
        <div className="cfg-callout cfg-code" role="status">
          已备份 {backup.projects} 个项目和 {backup.assets} 份素材。
          {backup.container ? (
            <>
              备份保存在 Docker 数据卷中。在电脑上打开终端，执行以下命令复制到当前目录。
              <pre>{"docker cp " + backup.container + ":" + backup.folder + " ."}</pre>
            </>
          ) : (
            "备份位置为 " + backup.folder
          )}
        </div>
      )}
      <Notice text={error} />
    </div>
  )
}

export function SettingsPanel({ onSaved, onState, initialTab = "channels", composer }: PanelProps) {
  const [s, set] = useState<Settings>()
  const [tab, view] = useState<Tab>(initialTab)
  const [selected, select] = useState(""),
    [groupId, choose] = useState("")
  const [voices, writeVoices] = useState("")
  const [dirty, touch] = useState(false),
    [busy, wait] = useState(false)
  const [note, notify] = useState(""),
    [error, report] = useState("")
  const [transfer, exchange] = useState<"export" | "import">()
  const [pending, ask] = useState<{ message: string; action: () => void }>()
  const [reload, retry] = useState(0)
  function apply(value: Settings) {
    if (!value.channels?.length) throw new Error("请重启本机个人版服务后重新打开设置。")
    set({
      ...value,
      channels: value.channels.map((c) => ({
        ...c,
        endpointLocked: lockedChannel(c),
        baseUrl: channelAddress(c.baseUrl),
      })),
    })
    select(value.channels[0].id)
    choose(value.channels[0].groups[0].id)
    writeVoices(value.voices.join(", "))
    touch(false)
    report("")
    notify("")
  }
  useEffect(() => {
    onState?.(dirty, busy)
  }, [dirty, busy, onState])
  useEffect(
    () =>
      onModelChange((external) => {
        if (!external) return
        if (dirty || busy || pending || transfer || (tab !== "preferences" && tab !== "defaults")) {
          notify("其他标签页已保存设置。请核对当前编辑后重载。")
          return
        }
        retry((v) => v + 1)
      }),
    [dirty, busy, pending, transfer, tab],
  )
  useEffect(() => {
    // A remote refresh must also yield to edits made while it was loading.
    if (dirty) return
    const controller = new AbortController()
    apiRequest<Settings>("/settings", { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) apply(value)
      })
      .catch((e) => {
        if (!controller.signal.aborted) report(normalizeRequestErrorMessage(e))
      })
    return () => controller.abort()
  }, [reload, dirty])
  function change(patch: Partial<Settings>) {
    if (!s) return
    const next = { ...s, ...patch }
    const defaults = validDefaults(next)
    const dropped = Object.keys(next.defaults).length !== Object.keys(defaults).length
    set({ ...next, defaults })
    touch(true)
    report("")
    if (dropped) notify("有默认模型已停用或移除，请在「默认模型」核对新的选择。")
  }
  function saved(value: Settings) {
    apply(value)
    exchange(undefined)
    signalModelChange()
    onSaved?.()
  }
  async function save(openUploads = false) {
    if (!s || busy) return
    const warning = validateDraft(s)
    if (warning) {
      report(warning)
      view(!validSeconds(s.defaultSeconds) ? "preferences" : "channels")
      return
    }
    wait(true)
    report("")
    try {
      const { channels, defaults, version, agentTools, agent, cloneVoice, defaultSeconds } = s
      saved(
        await apiRequest<Settings>("/settings", {
          method: "PUT",
          body: {
            schemaVersion: 3,
            creation: s.creation,
            callProfiles: s.callProfiles,
            hiddenMethods: s.hiddenMethods,
            channels,
            defaults,
            version,
            agentTools,
            agent,
            cloneVoice,
            defaultSeconds,
            voices: voices
              .split(/[,，\n]/)
              .map((v) => v.trim())
              .filter(Boolean),
          },
        }),
      )
      if (openUploads) editObjectStorage()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  const confirm = (message: string, action: () => void) => ask({ message, action })
  if (!s)
    return (
      <div className="cfg-loading">
        {error ? (
          <>
            <Notice text={error} />
            <button
              className="st-soft"
              onClick={() => {
                report("")
                retry((n) => n + 1)
              }}
            >
              重新载入
            </button>
          </>
        ) : (
          "正在载入配置…"
        )}
      </div>
    )
  return (
    <div className="cfg-center">
      <nav className="cfg-nav" aria-label="设置分类">
        {tabs.map(([id, title, Icon]) => (
          <button
            key={id}
            ref={id === tab ? revealActiveTab : undefined}
            type="button"
            aria-pressed={id === tab}
            onClick={() => {
              if (id !== "storage") return view(id)
              if (dirty)
                confirm("上传通道使用已保存的渠道与分组。要先保存当前设置并打开上传通道吗？", () => void save(true))
              else editObjectStorage()
            }}
          >
            <Icon size={18} />
            <span>{title}</span>
            {id === "storage" && <ArrowUpRight size={13} />}
          </button>
        ))}
      </nav>
      <div className="cfg-content">
        <div className="cfg-view" key={tab} inert={busy}>
          {tab === "channels" && (
            <ChannelEditor
              s={s}
              selected={selected}
              select={select}
              groupId={groupId}
              choose={choose}
              change={(channels) => change({ channels })}
              update={change}
              confirm={confirm}
            />
          )}
          {tab === "defaults" && <Defaults s={s} change={change} />}
          {tab === "agent" && <AgentPanel s={s} change={change} />}
          {tab === "backup" && <Backup />}
          {tab === "preferences" && (
            <Preferences
              initialMedia={composer?.media}
              s={s}
              change={change}
              voices={voices}
              writeVoices={(value) => {
                writeVoices(value)
                touch(true)
                report("")
              }}
            >
              {composer?.action(dirty)}
            </Preferences>
          )}
        </div>
        <div className="cfg-footer">
          <div className="cfg-files">
            <button
              onClick={() =>
                dirty
                  ? confirm("导入将替换未保存的编辑。继续预览配置？", () => exchange("import"))
                  : exchange("import")
              }
            >
              <ArrowUpFromLine size={16} />
              导入
            </button>
            <button
              onClick={() =>
                dirty ? confirm("只会导出已保存的配置。要继续吗？", () => exchange("export")) : exchange("export")
              }
            >
              <ArrowDownToLine size={16} />
              导出
            </button>
          </div>

          <div className="cfg-foot-copy">
            {error ? (
              <Notice text={error} />
            ) : note ? (
              <span role="status">{note}</span>
            ) : (
              <>
                {counts(s.channels)}
                {dirty ? " · 未保存" : ""}
              </>
            )}
          </div>
          <button
            className="cfg-link"
            title="重新载入"
            aria-label="重新载入"
            disabled={busy}
            onClick={() => {
              const reset = () => {
                set(undefined)
                touch(false)
                retry((v) => v + 1)
              }
              if (dirty) confirm("重新载入会丢弃未保存的更改。", reset)
              else reset()
            }}
          >
            <RefreshCw size={15} />
            <span>重载</span>
          </button>
          <button className="st-primary" disabled={busy || !dirty} onClick={() => void save()}>
            <Check size={16} />
            {busy ? "保存中…" : "保存设置"}
          </button>
        </div>
      </div>
      {pending && (
        <Dialog title="确认操作" onClose={() => ask(undefined)}>
          <p>{pending.message}</p>
          <div className="st-row st-end">
            <button className="st-soft" onClick={() => ask(undefined)}>
              取消
            </button>
            <button
              className="st-primary"
              onClick={() => {
                ask(undefined)
                pending.action()
              }}
            >
              确认
            </button>
          </div>
        </Dialog>
      )}
      {transfer && (
        <Transfer action={transfer} version={s.version} close={() => exchange(undefined)} imported={saved} />
      )}
    </div>
  )
}

export function SettingsDialog({ close, ...entry }: SettingsEntry & { close: () => void }) {
  const [dirty, mark] = useState(false),
    [busy, wait] = useState(false),
    [blocked, confirm] = useState(false)
  return (
    <Dialog
      title="设置"
      headerContent={<img className="cfg-brand" alt="" src={publicAsset(BRAND_LOGO_PATH)} />}
      onClose={() => {
        if (!busy) {
          if (dirty) confirm(true)
          else close()
        }
      }}
    >
      <SettingsPanel
        {...entry}
        onSaved={close}
        onState={(dirty, busy) => {
          mark(dirty)
          wait(busy)
        }}
      />
      {blocked && (
        <Dialog title="尚有未保存的更改" onClose={() => confirm(false)}>
          <p>退出后本次修改会丢失，已经保存的设置不会改变。</p>
          <div className="st-row st-end">
            <button className="st-soft" onClick={() => confirm(false)}>
              继续编辑
            </button>
            <button className="st-primary" onClick={close}>
              放弃更改
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  )
}
