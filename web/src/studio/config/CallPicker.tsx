// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react"
import {
  Check,
  CopyPlus,
  ChevronDown,
  Cable,
  EyeOff,
  ListFilter,
  RadioTower,
  KeyRound,
  Paperclip,
  ArrowRight,
  MessageSquare,
  FileImage,
  ScanEye,
  AudioLines,
  Music2,
  Film,
  ScanLine,
  Headphones,
  CodeXml,
  Download,
  FileUp,
  Pencil,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  Server,
  Trash2,
} from "lucide-react"
import { ProtocolLogo } from "./ProtocolLogo"
import { ChoiceSelect } from "../../components/ui/choice-select"
import { normalizeRequestErrorMessage } from "../../lib/api"
import { Dialog, Notice } from "../common"
import { BRAND_LOGO_PATH } from "../../lib/brand"
import { publicAsset } from "../../lib/assets"
import {
  badges,
  fields,
  type ChangeSettings,
  type Channel,
  type KeyGroup,
  type Lane,
  type Model,
  type Settings,
} from "./channels"
import {
  copyMethod,
  defaultMethod,
  exportPack,
  getMethod,
  importPack,
  methodList,
  methodAuth,
  referenceLabels,
  newVideoExample,
  methodSources,
  methodType,
  methodTypes,
  paths,
  withMethod,
  type CallMethod,
  type MethodSource,
  type MethodType,
} from "./methods"
import { MethodEditor } from "./MethodEditor"
import "./methods.css"

type Scope = { settings: Settings; channel: Channel }
type Props = Scope & {
  model?: Model
  group: KeyGroup
  initialLane: Lane
  update: ChangeSettings
  close: () => void
}
type Filter = "all" | MethodSource
const types: Record<MethodType, Lane> = {
  image: "image",
  video: "video",
  text: "text",
  audio: "audio",
  music: "music",
}
const icons = {
  text: MessageSquare,
  vision: ScanEye,
  understanding: ScanLine,
  audioUnderstanding: Headphones,
  image: FileImage,
  video: Film,
  audio: AudioLines,
  music: Music2,
}
const filters: Record<Filter, string> = { all: "全部来源", ...methodSources }
const browseLanes: Lane[] = [
  "text",
  "vision",
  "understanding",
  "audioUnderstanding",
  "image",
  "video",
  "audio",
  "music",
]
const displayName = (method: CallMethod) =>
  method.source === "builtin"
    ? method.name.replace(/ 协议(?:文本|生图|视频|语音)$/u, "").replace(/统一(生图|视频)协议$/u, "统一$1")
    : method.name
function Logo({ method, size = 25 }: { method?: CallMethod; size?: number }) {
  if (!method) return <Server size={size} />
  if (method.source === "plugin") return <Puzzle size={size} />
  if (method.source === "custom") return <CodeXml size={size} />
  if (method.base.startsWith("ahabird-"))
    return <img width={size} height={size} src={publicAsset(BRAND_LOGO_PATH)} alt="" />
  const brand = method.base.startsWith("anthropic-") ? "claude" : method.base.split("-")[0]
  return <ProtocolLogo model={brand} size={size} />
}

export function MethodButton({
  settings,
  channel,
  model,
  open,
  lane,
}: Scope & { model: Model; lane?: Lane; open: (lane: Lane) => void }) {
  const selected = lane ?? model.kinds[0]
  const method = getMethod(settings, channel, model, selected)
  const label = method ? displayName(method) : "选择调用方式"
  const assigned = model.kinds.map((k) => ({ lane: k, method: getMethod(settings, channel, model, k) }))
  const all = assigned.map((item) => badges[item.lane] + " · " + (item.method?.name ?? "未选择")).join("\n")
  const methodCount = new Set(assigned.map((item) => item.method?.id)).size
  return (
    <button
      type="button"
      className="cfg-call-trigger"
      title={all}
      aria-label={(lane ? fields[lane] + " · " : "") + "选择调用方式 " + model.name}
      onClick={() => open(selected)}
    >
      <span>
        {lane ? badges[lane] + " · " : ""}
        {label}
      </span>
      {!lane && methodCount > 1 && <small>+{methodCount - 1}</small>}
      <ChevronDown size={14} />
    </button>
  )
}
function Endpoints({ method }: { method: CallMethod }) {
  return (
    <div className="method-endpoints">
      {paths(method).map((p) => (
        <div key={p.key}>
          <small>{p.title}</small>
          <span className="method-verb" data-read={p.label.startsWith("GET")}>
            {p.label.split(" ")[0]}
          </span>
          <code>{p.label.slice(p.label.indexOf(" ") + 1)}</code>
        </div>
      ))}
    </div>
  )
}

function ProtocolDetails({
  method: m,
  active,
  bound,
  used,
  edit,
  remove,
  download,
  example,
}: {
  method: CallMethod
  active: boolean
  bound: boolean
  used: number
  edit: () => void
  remove: () => void
  download: () => void
  example?: () => void
}) {
  const builtin = m.source === "builtin"
  const editable = m.source === "custom"
  const removeAction = builtin ? "隐藏" : "删除"
  const block = used ? "已有 " + used + " 处使用，请先更换调用方式" : removeAction
  const editAction = editable ? "编辑脚本" : "创建副本"
  return (
    <>
      <div className="method-summary">
        <div className="method-symbol">
          <Logo method={m} size={31} />
        </div>
        <div>
          <h3>{displayName(m)}</h3>
          <div className="method-caption">
            <span>{methodSources[m.source]}</span>
            <span>{methodTypes[m.type]}协议</span>
            {active && (
              <span className="method-current">
                <Check size={14} />
                {bound ? "当前使用" : "渠道默认"}
              </span>
            )}
          </div>
        </div>
      </div>
      {m.description && <p className="method-description">{m.description}</p>}
      <div className="method-api">
        <h4>请求路径</h4>
        <Endpoints method={m} />
      </div>
      <dl className="method-info">
        <div>
          <dt>
            <KeyRound size={14} />
            鉴权方式
          </dt>
          <dd>{methodAuth[m.auth]}</dd>
        </div>
        {["video", "image", "text"].includes(m.type) && (
          <div>
            <dt>
              <Paperclip size={14} />
              素材传输
            </dt>
            <dd>{referenceLabels[m.references]}</dd>
          </div>
        )}
        <div>
          <dt>
            <RadioTower size={14} />
            使用情况
          </dt>
          <dd>{used ? "已绑定 " + used + " 处" : "暂无绑定"}</dd>
        </div>
      </dl>
      {m.script && (
        <details className="method-read">
          <summary>查看转换脚本</summary>
          <pre>{m.script}</pre>
        </details>
      )}
      <div className="method-detail-actions">
        <button type="button" className="cfg-link" aria-label={editAction + " " + m.name} onClick={edit}>
          {editable ? <Pencil size={14} /> : <CopyPlus size={15} />}
          {editAction}
        </button>
        <button type="button" className="cfg-link" aria-label={"导出 " + m.name} onClick={download}>
          <Download size={15} />
          导出
        </button>
        <button
          type="button"
          className={"cfg-link " + (builtin ? "" : "cfg-danger")}
          aria-label={block + " " + m.name}
          title={block}
          disabled={!!used}
          onClick={remove}
        >
          {builtin ? <EyeOff size={15} /> : <Trash2 size={15} />}
          {removeAction}
        </button>
        {example && (
          <button type="button" className="cfg-link method-demo" onClick={example}>
            <CodeXml size={16} />
            异步脚本示例
          </button>
        )}
      </div>
    </>
  )
}

function libraryWarning(methods: CallMethod[]) {
  if (methods.length > 128) return "最多可保留 128 份插件和自定义脚本，请先减少数量。"
  if (new TextEncoder().encode(JSON.stringify(methods)).length > 2 * 1024 * 1024)
    return "脚本库不可超过 2 MiB，请减少数量或缩短脚本。"
  return ""
}
function ImportReview({
  methods,
  profiles,
  cancel,
  apply,
}: {
  methods: CallMethod[]
  profiles: CallMethod[]
  cancel: () => void
  apply: (selected: CallMethod[]) => void
}) {
  const [selected, choose] = useState(methods)
  const all = selected.length === methods.length
  const warning = libraryWarning([...profiles, ...selected])
  return (
    <>
      <p className="method-note method-import-intro">
        请核对来源、路径和源码。导入不会执行脚本、绑定模型或更改已有配置。
      </p>
      <label className="cfg-check">
        <input type="checkbox" checked={all} onChange={() => choose(all ? [] : methods)} />
        全选 · 已选 {selected.length} / {methods.length}
      </label>
      <div className="method-scroll">
        {methods.map((m) => (
          <div className="method-import" key={m.id}>
            <input
              type="checkbox"
              checked={selected.includes(m)}
              aria-label={"导入 " + m.name}
              onChange={() =>
                choose(selected.includes(m) ? selected.filter((item) => item !== m) : [...selected, m])
              }
            />
            <details>
              <summary>
                {m.name} · {methodTypes[m.type]} · {m.auth}
              </summary>
              <small>
                {m.base} · {m.references}
              </small>
              <p>{m.description}</p>
              <Endpoints method={m} />
              <pre>{m.script || "沿用内置转换"}</pre>
            </details>
          </div>
        ))}
      </div>
      <Notice text={warning} />
      <div className="st-row st-end">
        <button className="st-soft" onClick={cancel}>
          取消
        </button>
        <button className="st-primary" disabled={!selected.length || !!warning} onClick={() => apply(selected)}>
          导入到插件
        </button>
      </div>
    </>
  )
}

export function CallPicker({ settings: s, channel, group, model, initialLane, update, close }: Props) {
  const [lane, setLane] = useState<Lane>(initialLane)
  const [filter, setFilter] = useState<Filter>("all")
  const [query, search] = useState("")
  const [focused, preview] = useState<string>()
  const details = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const activeRow = useRef<HTMLButtonElement>(null)
  const [draft, edit] = useState<CallMethod>()
  const [dirty, mark] = useState(false)
  const [pending, ask] = useState<{ message: string; action: () => void }>()
  const [incoming, inspect] = useState<CallMethod[]>()
  const [error, report] = useState("")
  const [note, notify] = useState("")
  const [busy, wait] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const type = methodType(lane)
  const profiles = s.callProfiles ?? []
  const demoTemplate = s.builtinMethods?.find((m) => m.id === "openai-video")
  const all = methodList(s)
  const hidden = s.hiddenMethods ?? []
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of s.channels)
      for (const g of c.groups)
        for (const m of g.models)
          for (const k of m.kinds) {
            const id = m.methods?.[k] ?? defaultMethod(s, c, k)?.id
            if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
          }
    return counts
  }, [s])
  const available = all.filter((m) => !hidden.includes(m.id) || usage.has(m.id))
  const selected = model && model.kinds.includes(lane) ? getMethod(s, channel, model, lane) : undefined
  const inherited = defaultMethod(s, channel, lane)
  const visible = available.filter(
    (m) =>
      m.type === type &&
      (filter === "all" || filter === m.source) &&
      [m.name, m.description, m.id, m.base, m.auth, ...Object.values(m.paths)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const current = visible.find((m) => m.id === focused) ?? visible.find((m) => m.id === selected?.id) ?? visible[0]
  const adding = !!model && !model.kinds.includes(lane)
  const categoryOptions = model
    ? browseLanes.map((value) => ({ value, label: fields[value], icon: icons[value] }))
    : Object.entries(methodTypes).map(([key, label]) => {
        const value = types[key as MethodType]
        return { value, label, icon: icons[value] }
      })
  useEffect(() => {
    if (details.current) details.current.scrollTop = 0
    // Keep a bound or freshly imported item visible in long protocol libraries
    // without scrolling the outer settings view on a phone.
    const box = list.current,
      row = activeRow.current
    if (!box || !row) return
    const parent = box.getBoundingClientRect(),
      child = row.getBoundingClientRect()
    if (child.bottom > parent.bottom) box.scrollTop += child.bottom - parent.bottom
    if (child.top < parent.top) box.scrollTop -= parent.top - child.top
  }, [current?.id, lane, draft?.id, incoming])
  function navigateList(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) || !current) return
    event.preventDefault()
    const i = visible.indexOf(current)
    const target =
      event.key === "Home" ? 0 : event.key === "End" ? visible.length - 1 : i + (event.key === "ArrowDown" ? 1 : -1)
    if (visible[target]) {
      preview(visible[target].id)
      list.current?.querySelectorAll("button")[target]?.focus({ preventScroll: true })
    }
  }
  function showDetails(m: CallMethod) {
    preview(m.id)
    if (typeof window.matchMedia === "function" && window.matchMedia("(max-width:690px)").matches)
      window.requestAnimationFrame?.(() => details.current?.scrollIntoView?.({ block: "nearest" }))
  }
  function clear() {
    report("")
    notify("")
  }
  function reset() {
    preview(undefined)
    search("")
    setFilter("all")
    clear()
  }
  function choose(kind: Lane) {
    setLane(kind)
    reset()
  }
  function start(next?: CallMethod) {
    mark(false)
    edit(next)
    clear()
  }
  function leave() {
    if (busy) return
    if (draft) {
      if (dirty) ask({ message: "放弃本次脚本修改？", action: () => start() })
      else start()
    } else if (incoming) {
      inspect(undefined)
      clear()
    } else close()
  }
  function bind(method?: CallMethod, patch: Partial<Settings> = {}) {
    if (!model) return
    const next = withMethod(model, lane, method?.id)
    update({
      ...patch,
      // A hidden default can become active again when a new model is added.
      ...(method && hidden.includes(method.id) ? { hiddenMethods: hidden.filter((id) => id !== method.id) } : {}),
      channels: s.channels.map((c) =>
        c.id !== channel.id
          ? c
          : {
              ...c,
              groups: c.groups.map((g) =>
                g.id !== group.id
                  ? g
                  : {
                      ...g,
                      models: g.models.map((m) => (m.name === model.name ? next : m)),
                    },
              ),
            },
      ),
    })
    close()
  }
  function save(method: CallMethod) {
    const callProfiles = profiles.some((m) => m.id === method.id)
      ? profiles.map((m) => (m.id === method.id ? method : m))
      : [...profiles, method]
    const warning = libraryWarning(callProfiles)
    if (warning) throw new Error(warning)
    if (model) bind(method, { callProfiles })
    else {
      update({ callProfiles })
      start()
      reset()
      setFilter("custom")
      preview(method.id)
      notify("已加入设置草稿，保存设置后生效。")
    }
  }
  function remove(m: CallMethod) {
    const built = m.source === "builtin"
    if (usage.has(m.id)) return
    ask({
      message:
        (built ? "隐藏" : "删除") +
        "「" +
        m.name +
        "」？" +
        (built ? "可随时恢复内置调用方式。" : "保存设置后生效。"),
      action: () => {
        if (built) update({ hiddenMethods: [...hidden, m.id] })
        else update({ callProfiles: profiles.filter((x) => x.id !== m.id) })
        clear()
      },
    })
  }
  async function transfer(items?: CallMethod[], input?: ChangeEvent<HTMLInputElement>) {
    const selectedFile = input?.currentTarget.files?.[0]
    if (input) input.currentTarget.value = ""
    if (!items && !selectedFile) return
    clear()
    wait(true)
    try {
      if (items) await exportPack(s, items)
      else if (selectedFile) {
        inspect(await importPack(s, selectedFile))
      }
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    } finally {
      wait(false)
    }
  }
  function imported(selected: CallMethod[]) {
    update({ callProfiles: [...profiles, ...selected] })
    reset()
    setFilter("plugin")
    const first = selected.find((item) => item.type === type) ?? selected[0]
    if (first.type !== type) setLane(types[first.type])
    preview(first.id)
    notify("已导入 " + selected.length + " 份插件。选择调用方式后请保存设置。")
    inspect(undefined)
  }
  function blank() {
    const base = defaultMethod(s, { ...channel, protocol: "openai" }, lane)
    if (base) start(copyMethod(base, ""))
  }
  function filterList(q: string, source: Filter) {
    search(q)
    setFilter(source)
    preview(undefined)
    clear()
    if (list.current) list.current.scrollTop = 0
  }
  const sample = type === "video" && demoTemplate ? () => start(newVideoExample(demoTemplate)) : undefined
  const header = (
    <>
      <span className="method-mark">
        <Cable size={19} />
      </span>
      {model && (
        <span className="method-model" title={model.name}>
          {model.name}
        </span>
      )}
      {!draft && !incoming && (
        <div className="method-scope">
          <span>{model ? "模型用途" : "类型"}</span>
          <ChoiceSelect
            label={model ? "模型用途" : "调用类型"}
            showIcon
            value={lane}
            options={categoryOptions}
            onChange={(v) => choose(v as Lane)}
            menuWidth={200}
            disabled={busy}
          />
        </div>
      )}
    </>
  )
  return (
    <Dialog
      title={
        draft
          ? profiles.some((m) => m.id === draft.id)
            ? "编辑调用脚本"
            : "新增调用脚本"
          : incoming
            ? "核对导入内容"
            : model
              ? "选择调用方式"
              : "管理调用方式"
      }
      onClose={leave}
      headerContent={header}
    >
      <div className="method-picker">
        {draft ? (
          <MethodEditor
            settings={s}
            initial={draft}
            busy={busy}
            wait={wait}
            hasModel={!!model}
            used={usage.get(draft.id) ?? 0}
            dirty={() => mark(true)}
            onSave={save}
            leave={leave}
          />
        ) : incoming ? (
          <ImportReview methods={incoming} profiles={profiles} cancel={leave} apply={imported} />
        ) : (
          <>
            <div className="method-browser" inert={busy}>
              <aside className="method-rail">
                <div className="method-find">
                  <label className="cfg-search">
                    <Search size={16} />
                    <input
                      type="search"
                      aria-label="搜索调用方式"
                      placeholder="搜索协议或路径"
                      value={query}
                      onChange={(e) => filterList(e.target.value, filter)}
                    />
                  </label>
                </div>
                <div className="method-list-header">
                  <span>
                    协议列表 <b>{visible.length}</b>
                  </span>
                  <ChoiceSelect
                    label="调用方式来源"
                    showIcon
                    value={filter}
                    options={Object.entries(filters).map(([value, label]) => ({ value, label, icon: ListFilter }))}
                    onChange={(v) => filterList(query, v as Filter)}
                    menuWidth={148}
                  />
                </div>
                <div
                  className="method-list"
                  ref={list}
                  key={lane}
                  onKeyDown={navigateList}
                  role="group"
                  aria-label="协议列表"
                >
                  {visible.map((m) => {
                    const active = selected?.id === m.id
                    const chosen = current?.id === m.id
                    return (
                      <button
                        type="button"
                        className="method-item"
                        ref={chosen ? activeRow : undefined}
                        tabIndex={chosen ? 0 : -1}
                        aria-label={"查看 " + m.name}
                        key={m.id}
                        title={m.name}
                        aria-pressed={chosen}
                        aria-current={active ? "true" : undefined}
                        onClick={() => showDetails(m)}
                      >
                        <Logo method={m} size={19} />
                        <span className="method-item-name">{displayName(m)}</span>
                        {active ? (
                          <Check className="method-tick" aria-label="当前使用" size={16} />
                        ) : (
                          m.source !== "builtin" && <small>{methodSources[m.source]}</small>
                        )}
                      </button>
                    )
                  })}
                  {!visible.length && <div className="method-no-match">暂无匹配项</div>}
                </div>
                <div className="method-rail-footer">
                  <button className="cfg-link" onClick={blank}>
                    <Plus size={16} />
                    新增脚本
                  </button>
                  {hidden.length > 0 && (
                    <button
                      className="cfg-link"
                      aria-label="恢复已隐藏的内置方式"
                      title="恢复已隐藏的内置方式"
                      onClick={() => {
                        update({ hiddenMethods: [] })
                        reset()
                      }}
                    >
                      <RotateCcw size={14} />
                      恢复隐藏项
                    </button>
                  )}
                </div>
              </aside>
              <div className="method-detail" ref={details}>
                <Notice text={error} />
                {note && (
                  <p className="method-note" role="status">
                    {note}
                  </p>
                )}
                {current ? (
                  <ProtocolDetails
                    key={current.id}
                    method={current}
                    active={current.id === selected?.id}
                    bound={!!model?.methods?.[lane]}
                    used={usage.get(current.id) ?? 0}
                    edit={() =>
                      start(
                        current.source === "custom"
                          ? current
                          : copyMethod(current, (current.name + " 副本").slice(0, 60)),
                      )
                    }
                    remove={() => remove(current)}
                    download={() => void transfer([current])}
                    example={sample}
                  />
                ) : (
                  <div className="method-no-results">
                    <Search size={25} />
                    <h3>
                      {query
                        ? "没有匹配的调用方式"
                        : filter === "plugin"
                          ? "尚未导入此类插件"
                          : "当前分类还没有调用方式"}
                    </h3>
                    <button className="cfg-link" onClick={() => filterList("", "all")}>
                      查看全部来源
                    </button>
                    {sample && (
                      <button className="cfg-link" onClick={sample}>
                        <CodeXml size={16} />
                        异步脚本示例
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="method-browser-footer">
              <div className="method-files">
                <input
                  type="file"
                  hidden
                  ref={file}
                  accept=".zip,.json,application/json,application/zip"
                  onChange={(e) => void transfer(undefined, e)}
                />
                <button type="button" className="cfg-link" onClick={() => file.current?.click()} disabled={busy}>
                  <FileUp size={15} />
                  导入脚本包
                </button>
                <button
                  type="button"
                  className="cfg-link"
                  onClick={() => void transfer(available)}
                  disabled={busy || !available.length}
                >
                  <Download size={15} />
                  导出全部
                </button>
              </div>
              <div className="method-apply">
                <div className="method-bind">
                  {adding ? (
                    <span>将新增「{fields[lane]}」用途</span>
                  ) : model && inherited && model.methods?.[lane] ? (
                    <button className="cfg-link" onClick={() => bind()} title={inherited.name} disabled={busy}>
                      <RotateCcw size={14} />
                      沿用渠道默认
                    </button>
                  ) : (
                    <span title={model ? channel.name + " / " + group.name : ""}>
                      {model ? channel.name + " / " + group.name : "保存设置后生效"}
                    </span>
                  )}
                </div>
                <button type="button" className="cfg-outline" onClick={leave} disabled={busy}>
                  {model ? "取消" : "完成"}
                </button>
                {model && (
                  <button
                    type="button"
                    className="cfg-action"
                    disabled={busy || !current}
                    onClick={() => current && bind(current)}
                    aria-label={current ? "使用 " + current.name : "应用调用方式"}
                  >
                    应用到{lane === "text" ? "对话" : badges[lane]}
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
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
                pending.action()
                ask(undefined)
              }}
            >
              确认
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  )
}
