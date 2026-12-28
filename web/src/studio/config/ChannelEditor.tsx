import { useEffect, useMemo, useRef, useState } from "react"
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Circle,
  CircleDot,
  ListFilter,
  Plug,
  SquarePen,
  Boxes,
  ChevronRight,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Layers,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react"
import { ChoiceSelect } from "../../components/ui/choice-select"
import { ProtocolLogo } from "./ProtocolLogo"
import { apiRequest, normalizeRequestErrorMessage } from "../../lib/api"
import { CallPicker, MethodButton } from "./CallPicker"
import { initialMethod, withLane } from "./methods"
import { Dialog, Notice } from "../common"
import {
  badges,
  fields,
  inferLane,
  lanes,
  newChannel,
  lockedChannel,
  channelAddress,
  newGroup,
  type ChangeSettings,
  type KeyGroup,
  type Channel,
  type Lane,
  type Model,
  type Settings,
  type FetchedModel,
} from "./channels"

type Confirm = (message: string, action: () => void) => void
type Props = {
  s: Settings
  selected: string
  select: (id: string) => void
  groupId: string
  choose: (id: string) => void
  change: (channels: Channel[]) => void
  update: ChangeSettings
  confirm: Confirm
}
const pageSize = 40
const modelTypes = lanes.map((value) => ({ value, label: fields[value] }))
function addName(names: string[], base: string) {
  let n = names.length + 1
  while (names.includes(base + " " + n)) n++
  return base + " " + n
}
function ScopeHeading<T extends Channel | KeyGroup>({
  items,
  active,
  title,
  add,
  select,
  remove,
  scope,
}: {
  items: T[]
  active: T
  title: string
  scope: "渠道" | "分组"
  add: () => void
  select: (item: T) => void
  remove: () => void
}) {
  const channel = scope === "渠道"
  const Icon = channel ? Plug : KeyRound
  return (
    <>
      <div className="cfg-scope-title">
        <h3>
          <Icon size={17} />
          {title}
        </h3>
        <button
          type="button"
          className="cfg-link"
          aria-label={"新增" + scope}
          disabled={items.length >= (channel ? 32 : 64)}
          onClick={add}
        >
          <Plus size={15} />
          新增{scope}
        </button>
      </div>
      {items.length > 1 && (
        <div className="cfg-scope-selector">
          {items.length <= 4 ? (
            <div className="cfg-scope-options" role="group" aria-label={"切换" + scope}>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.name || "未命名" + scope}
                  aria-pressed={item.id === active.id}
                  title={item.name + (item.enabled ? "" : "（已停用）")}
                  onClick={() => select(item)}
                >
                  <span>{item.name || "未命名" + scope}</span>
                  {!item.enabled && <small>停用</small>}
                </button>
              ))}
            </div>
          ) : (
            <ChoiceSelect
              label={"切换" + scope}
              searchable
              value={active.id}
              options={items.map((item) => ({
                value: item.id,
                label: (item.name || "未命名" + scope) + (item.enabled ? "" : "（已停用）"),
              }))}
              onChange={(id) => {
                const item = items.find((item) => item.id === id)
                if (item) select(item)
              }}
            />
          )}
          <button
            type="button"
            className="cfg-icon cfg-delete"
            title={"删除当前" + scope}
            aria-label={"删除" + scope + " " + active.name}
            onClick={remove}
          >
            <Trash2 />
          </button>
        </div>
      )}
    </>
  )
}
function CheckToggle({ value, set, label }: { value: boolean; set: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      title={label}
      aria-checked={value}
      className="cfg-switch"
      onClick={() => set(!value)}
    >
      <span />
    </button>
  )
}
export function ChannelEditor({ s, selected, select, groupId, choose, change, confirm, update }: Props) {
  const channel = s.channels.find((c) => c.id === selected) ?? s.channels[0]
  const group = channel.groups.find((g) => g.id === groupId) ?? channel.groups[0]
  const [connectionOpen, setConnectionOpen] = useState(() => !group.models.length || !channel.baseUrl)
  const setChannel = (patch: Partial<Channel>) =>
    change(s.channels.map((c) => (c.id === channel.id ? { ...c, ...patch } : c)))
  const setGroup = (patch: Partial<KeyGroup>) =>
    setChannel({ groups: channel.groups.map((g) => (g.id === group.id ? { ...g, ...patch } : g)) })
  const selectChannel = (c: Channel) => {
    select(c.id)
    choose(c.groups[0].id)
  }
  function createChannel() {
    const c = newChannel(s.channels.length + 1)
    c.name = addName(
      s.channels.map((c) => c.name),
      "渠道",
    )
    change([...s.channels, c])
    selectChannel(c)
  }
  function createGroup() {
    const g = newGroup(channel.groups.length + 1)
    g.name = addName(
      channel.groups.map((g) => g.name),
      "分组",
    )
    setChannel({ groups: [...channel.groups, g] })
    choose(g.id)
  }
  const fixed = lockedChannel(channel)
  function addressChange(baseUrl: string) {
    if (fixed) return
    // Never carry a draft key to a different provider, even before the next save.
    setChannel({
      baseUrl,
      groups: channel.groups.map((g) =>
        g.apiKey || g.hasKey ? { ...g, apiKey: "", clearKey: true, hasKey: false } : g,
      ),
    })
  }
  const removeChannel = () =>
    confirm("删除渠道「" + channel.name + "」及其所有密钥分组？保存后会移除对应的本机设置，不会删除作品。", () => {
      const rest = s.channels.filter((c) => c.id !== channel.id)
      change(rest)
      selectChannel(rest[0])
    })
  const removeGroup = () =>
    confirm("删除「" + group.name + "」及该分组的模型？其他分组不受影响。", () => {
      const rest = channel.groups.filter((g) => g.id !== group.id)
      setChannel({ groups: rest })
      choose(rest[0].id)
    })
  return (
    <div className="cfg-channels">
      <button
        type="button"
        className="cfg-connection-toggle"
        aria-controls="cfg-connect"
        aria-expanded={connectionOpen}
        onClick={() => setConnectionOpen(!connectionOpen)}
      >
        <Plug size={16} />
        <span>
          {channel.name || "未命名渠道"} / {group.name || "未命名分组"}
        </span>
        <small>
          {connectionOpen
            ? "收起配置"
            : !channel.enabled || !group.enabled
              ? "已停用"
              : group.apiKey || (group.hasKey && !group.clearKey)
                ? "编辑配置"
                : "配置密钥"}
        </small>
        <ChevronDown size={15} />
      </button>
      <div className="cfg-connection" id="cfg-connect" key={channel.id}>
        <section className="cfg-scope" aria-label="服务渠道">
          <ScopeHeading
            scope="渠道"
            title="服务渠道"
            items={s.channels}
            active={channel}
            select={selectChannel}
            add={createChannel}
            remove={removeChannel}
          />
          <NameField scope="渠道" item={channel} update={setChannel} />
          <div className="cfg-service-address">
            <div className="cfg-field-line">
              <label htmlFor="cfg-service-url">服务地址</label>
              {fixed && (
                <small id="cfg-address-note" title="接入其他服务请新增渠道">
                  <LockKeyhole size={12} />
                  官方地址 · 只读
                </small>
              )}
            </div>
            <input
              id="cfg-service-url"
              className="st-field"
              type="url"
              autoComplete="off"
              spellCheck={false}
              readOnly={fixed}
              aria-describedby={fixed ? "cfg-address-note cfg-origin-help" : "cfg-address-help"}
              placeholder="https://api.example.com"
              value={channel.baseUrl}
              onChange={(e) => addressChange(e.target.value)}
              onBlur={() => {
                if (!fixed && channelAddress(channel.baseUrl) !== channel.baseUrl)
                  setChannel({ baseUrl: channelAddress(channel.baseUrl) })
              }}
            />
            {fixed ? (
              <small id="cfg-origin-help">
                内置地址无需添加 /v1。
                <a href="https://api.ahabird.com/docs" target="_blank" rel="noopener noreferrer">官方接入文档</a>
              </small>
            ) : (
              <small id="cfg-address-help">填写域名即可，接口自动补齐版本路径。自定义前缀请完整填写。</small>
            )}
          </div>
          <div className="cfg-protocol">
            <div className="cfg-field-line">
              <span>默认协议</span>
              {channel.protocol === "ahabird" && (
                <a href="https://api.ahabird.com" target="_blank" rel="noopener noreferrer">
                  获取 API Key
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
            <div className="cfg-protocol-options" role="group" aria-label="默认协议">
              {(["ahabird", "openai"] as const).map((protocol) => {
                const selected = channel.protocol === protocol
                const Indicator = selected ? CircleDot : Circle
                return (
                  <button
                    type="button"
                    key={protocol}
                    aria-pressed={selected}
                    onClick={() => setChannel({ protocol })}
                  >
                    <Indicator size={15} />
                    {protocol === "ahabird" ? "AhaBird API" : "自定义兼容接口"}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="cfg-model-format">
            <span>模型列表格式</span>
            <ChoiceSelect
              label="模型列表格式"
              value={channel.format}
              menuWidth={210}
              options={[
                { value: "openai", label: "/v1/models" },
                { value: "gemini", label: "Gemini · /v1beta/models" },
              ]}
              onChange={(v) => setChannel({ format: v as Channel["format"] })}
            />
          </div>
        </section>
        <section className="cfg-scope" key={group.id} aria-label="密钥分组">
          <ScopeHeading
            title="密钥分组"
            scope="分组"
            active={group}
            items={channel.groups}
            select={(g) => choose(g.id)}
            remove={removeGroup}
            add={createGroup}
          />
          <NameField scope="分组" item={group} update={setGroup} />
          <GroupSecret key={channel.baseUrl + String(connectionOpen)} group={group} setGroup={setGroup} />
        </section>
      </div>
      <GroupEditor
        key={group.id}
        version={s.version}
        settings={s}
        update={update}
        channel={channel}
        group={group}
        setGroup={setGroup}
        confirm={confirm}
      />
    </div>
  )
}

function NameField({
  scope,
  item,
  update,
}: {
  scope: "渠道" | "分组"
  item: Channel | KeyGroup
  update: (value: { name?: string; enabled?: boolean }) => void
}) {
  const id = "cfg-" + (scope === "渠道" ? "channel" : "group") + "-name"
  return (
    <div className="cfg-name-field">
      <div className="cfg-field-line">
        <label htmlFor={id}>{scope}名称</label>
        <div className="cfg-activation">
          <span>{item.enabled ? "已启用" : "已停用"}</span>
          <CheckToggle label={"启用" + scope} value={item.enabled} set={(enabled) => update({ enabled })} />
        </div>
      </div>
      <input
        className="st-field"
        id={id}
        maxLength={60}
        value={item.name}
        placeholder={"输入" + scope + "名称"}
        onChange={(e) => update({ name: e.target.value })}
      />
    </div>
  )
}

function GroupSecret({ group, setGroup }: { group: KeyGroup; setGroup: (value: Partial<KeyGroup>) => void }) {
  const [visible, reveal] = useState(false)
  const ready = !!(group.apiKey || (group.hasKey && !group.clearKey))
  return (
    <div className="cfg-secret">
      <div className="cfg-field-line">
        <label htmlFor="channel-secret">API Key</label>
        {ready && (
          <button
            type="button"
            className="cfg-link"
            onClick={() => {
              setGroup({ clearKey: true, apiKey: "" })
              reveal(false)
            }}
          >
            清除密钥
          </button>
        )}
      </div>
      <div className="cfg-key-input">
        <input
          id="channel-secret"
          className="st-field"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          spellCheck={false}
          maxLength={4096}
          value={group.apiKey ?? ""}
          placeholder={group.hasKey && !group.clearKey ? "已载入，留空沿用" : "输入当前分组的密钥"}
          onChange={(e) => {
            setGroup({ apiKey: e.target.value })
            if (!e.target.value) reveal(false)
          }}
        />
        <button
          type="button"
          aria-label={visible ? "隐藏密钥" : "显示密钥"}
          className="cfg-icon"
          disabled={!group.apiKey}
          onClick={() => reveal(!visible)}
        >
          {visible ? <Eye /> : <EyeOff />}
        </button>
      </div>
      <small className="cfg-key-hint" data-ready={ready}>
        {ready && <CircleCheck size={14} />}
        {group.apiKey
          ? "已输入新密钥，仅本次运行有效"
          : ready
            ? "本次运行已载入"
            : group.clearKey
              ? "原密钥已清除，可重新填写"
              : "密钥仅限本次运行，本机服务可留空"}
      </small>
    </div>
  )
}

function GroupEditor({
  settings,
  update,
  version,
  channel,
  group,
  setGroup,
  confirm,
}: {
  settings: Settings
  update: ChangeSettings
  version: string
  channel: Channel
  group: KeyGroup
  setGroup: (patch: Partial<KeyGroup>) => void
  confirm: Confirm
}) {
  const [picker, pick] = useState<{ model?: Model; lane: Lane }>()
  const [adding, showAdd] = useState(!group.models.length)
  const [purpose, filterBy] = useState<Lane | "all">("all")
  const manualField = useRef<HTMLInputElement>(null)
  const [manual, write] = useState("")
  const [mode, setMode] = useState<Lane | "auto">("auto")
  const [filter, find] = useState("")
  const [page, setPage] = useState(0)
  const [selected, mark] = useState<string[]>([])
  const [expanded, expand] = useState("")
  const [error, report] = useState("")
  const [note, notify] = useState("")
  const [busy, wait] = useState(false)
  const [found, show] = useState<FetchedModel[]>()
  const controller = useRef<AbortController | null>(null)
  const existing = useMemo(() => new Set(group.models.map((m) => m.name)), [group.models])
  const query = filter.trim().toLocaleLowerCase()
  const filtered = group.models.filter(
    (m) => (purpose === "all" || m.kinds.includes(purpose)) && m.name.toLocaleLowerCase().includes(query),
  )
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(pages - 1, page)
  const models = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const rail = useRef<HTMLDivElement>(null)
  function jump(next: number) {
    setPage(next)
    mark([])
    expand("")
    if (rail.current) rail.current.scrollTop = 0
  }
  function turnPage(index: number) {
    jump(index)
    if (window.matchMedia?.("(max-width:840px)").matches)
      window.requestAnimationFrame?.(() => rail.current?.scrollIntoView?.({ block: "start" }))
  }
  const checked = models.filter((m) => selected.includes(m.name))
  useEffect(() => {
    show(undefined)
    report("")
    notify("")
    wait(false)
    return () => controller.current?.abort()
  }, [channel.baseUrl, channel.format, group.clearKey, group.apiKey])
  function add(entries: FetchedModel[], kind: Lane | "auto") {
    report("")
    notify("")
    const additions = entries
      .filter((m) => !existing.has(m.name))
      .map((m) => initialMethod(settings, channel, m, kind === "auto" ? inferLane(m) : kind))
    if (!additions.length) {
      report("该分组中已有这些模型。")
      return
    }
    if (
      additions.some(
        (m) =>
          m.name.length > 180 || /[\x00-\x1f\x7f]/.test(m.name) || (group.apiKey && m.name.includes(group.apiKey)),
      )
    ) {
      report("请只填写模型 ID，名称不能超过 180 个字符。")
      return
    }
    if (group.models.length + additions.length > 2000) {
      show(undefined)
      report("单组最多可添加 2000 个模型，请缩小选择范围。")
      return
    }
    setGroup({ models: [...group.models, ...additions] })
    find("")
    filterBy("all")
    showAdd(false)
    jump(Math.floor((group.models.length + additions.length - 1) / pageSize))
    write("")
    show(undefined)
    notify("已添加 " + additions.length + " 个模型。" + (kind === "auto" ? "请核对自动识别的用途。" : ""))
  }
  function addManual() {
    const ids = [
      ...new Set(
        manual
          .split(/[\n,，]+/)
          .map((n) => n.trim())
          .filter(Boolean),
      ),
    ]
    if (ids.length)
      add(
        ids.map((name) => ({ name, types: [] })),
        mode,
      )
  }
  const blocked = busy || !channel.baseUrl.trim()
  async function fetchList() {
    controller.current?.abort()
    const request = new AbortController()
    controller.current = request
    wait(true)
    report("")
    notify("")
    try {
      const items = await apiRequest<FetchedModel[]>("/settings/discover", {
        signal: request.signal,
        body: {
          version,
          channelId: channel.id,
          groupId: group.id,
          baseUrl: channel.baseUrl,
          format: channel.format,
          apiKey: group.apiKey,
          clearKey: group.clearKey,
        },
      })
      if (request.signal.aborted) return
      if (!items.length) {
        report("这个分组没有返回可用模型，请核对密钥与列表格式。")
        return
      }
      show(items)
    } catch (e) {
      if (!request.signal.aborted) report(normalizeRequestErrorMessage(e))
    } finally {
      if (!request.signal.aborted) wait(false)
    }
  }
  function remove(names: string[]) {
    confirm("从当前分组移除 " + names.length + " 个模型？保存后生效，已生成的作品会保留。", () => {
      setGroup({ models: group.models.filter((m) => !names.includes(m.name)) })
      mark(selected.filter((n) => !names.includes(n)))
      notify("")
    })
  }
  function toggle(model: Model, kind: Lane) {
    const has = model.kinds.includes(kind)
    if (has && model.kinds.length === 1) return
    setGroup({
      models: group.models.map((m) => (m !== model ? m : withLane(m, kind))),
    })
  }
  const all = checked.length > 0 && checked.length === models.length
  const narrowing = purpose !== "all" || !!query
  const pageLabel = pages > 1 ? "全选本页" : "全选当前列表"
  const methods = !!settings.builtinMethods
  function toggleAdd() {
    showAdd(!adding)
    if (!adding) window.requestAnimationFrame?.(() => manualField.current?.focus())
  }
  return (
    <section className="cfg-catalog" aria-label="分组模型">
      <div className="cfg-toolbar">
        <h3>
          分组模型<span>{group.models.length}</span>
        </h3>
        <div className="cfg-catalog-actions">
          {methods && (
            <button
              type="button"
              className="cfg-link cfg-calls-manage"
              title="管理调用方式和脚本包"
              aria-label="管理调用方式"
              onClick={() => pick({ lane: "image" })}
            >
              <Layers size={15} />
              调用方式
            </button>
          )}
          <button type="button" onClick={toggleAdd} className="cfg-outline" aria-expanded={adding}>
            {adding ? <X size={15} /> : <Plus size={16} />}
            {adding ? "收起输入" : "手动添加"}
          </button>
          <button type="button" className="cfg-action" onClick={() => void fetchList()} disabled={blocked}>
            {busy ? <LoaderCircle className="animate-spin" size={15} /> : <RefreshCw size={15} />}
            {busy ? "正在拉取…" : "拉取模型列表"}
          </button>
        </div>
      </div>
      {adding && (
        <div className="cfg-manual">
          <input
            className="st-field"
            ref={manualField}
            aria-label="输入模型 ID"
            placeholder="输入模型 ID，多个用逗号分隔"
            autoComplete="off"
            spellCheck={false}
            value={manual}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault()
                addManual()
              }
            }}
          />
          <ChoiceSelect
            label="新增模型用途"
            menuWidth={185}
            value={mode}
            options={[{ value: "auto", label: "自动识别" }, ...modelTypes]}
            onChange={(v) => setMode(v as typeof mode)}
          />
          <button type="button" className="cfg-link" onClick={addManual} disabled={!manual.trim()}>
            增加模型
          </button>
        </div>
      )}
      <div className="cfg-tools-row">
        <label className="cfg-search">
          <Search size={16} />
          <input
            type="search"
            aria-label="搜索分组模型"
            value={filter}
            onChange={(e) => {
              find(e.target.value)
              jump(0)
            }}
            placeholder="搜索模型 ID"
          />
        </label>
        <ChoiceSelect
          label="按用途筛选模型"
          menuWidth={186}
          value={purpose}
          className="cfg-purpose-filter"
          showIcon
          options={[
            { value: "all", label: "全部用途", icon: ListFilter },
            ...modelTypes.map((m) => ({ ...m, icon: ListFilter })),
          ]}
          onChange={(v) => {
            filterBy(v as Lane | "all")
            jump(0)
          }}
        />
      </div>
      <Notice text={error} />
      {note && (
        <p role="status" className="cfg-good">
          {note}
        </p>
      )}
      <div className="cfg-models" ref={rail}>
        <div className="cfg-table" role="table" aria-label="当前分组模型" data-has-methods={methods}>
          <div className="cfg-model-head" role="row" data-selected={!!checked.length}>
            <div role="columnheader" className="cfg-select-box">
              <input
                type="checkbox"
                aria-label={pageLabel}
                title={pageLabel}
                ref={(el) => {
                  if (el) el.indeterminate = !all && !!checked.length
                }}
                checked={all}
                disabled={!models.length}
                onChange={() => mark(all ? [] : models.map((m) => m.name))}
              />
            </div>
            {checked.length ? (
              <div className="cfg-bulk" role="columnheader">
                <span>已选 {checked.length} 项</span>
                <button type="button" className="cfg-link" onClick={() => mark([])}>
                  取消选择
                </button>
                <button
                  type="button"
                  className="cfg-link cfg-danger"
                  onClick={() => remove(checked.map((m) => m.name))}
                >
                  <Trash2 size={14} />
                  批量移除
                </button>
              </div>
            ) : (
              <>
                <div role="columnheader">模型 ID</div>
                <div role="columnheader">用途</div>
                {methods && <div role="columnheader">调用方式</div>}
                <div role="columnheader" aria-label="操作" />
              </>
            )}
          </div>
          {models.map((m) => {
            const open = expanded === m.name
            const toggleRow = () => expand(open ? "" : m.name)
            return (
              <div role="rowgroup" className="cfg-model" key={m.name} data-open={open}>
                <div role="row" className="cfg-model-row" data-selected={selected.includes(m.name)}>
                  <div role="cell" className="cfg-select-box">
                    <input
                      type="checkbox"
                      aria-label={"选择模型 " + m.name}
                      checked={selected.includes(m.name)}
                      onChange={(e) =>
                        mark(e.target.checked ? [...selected, m.name] : selected.filter((n) => n !== m.name))
                      }
                    />
                  </div>
                  <div role="cell" className="cfg-model-id">
                    <button
                      type="button"
                      title={m.name}
                      className="cfg-model-title"
                      aria-label={"展开模型 " + m.name}
                      aria-expanded={open}
                      onClick={toggleRow}
                    >
                      <ProtocolLogo model={m.name} size={18} />
                      <strong>{m.name}</strong>
                      <ChevronDown size={14} className="cfg-expander" />
                    </button>
                  </div>
                  <div role="cell" className="cfg-model-kinds">
                    <button
                      type="button"
                      aria-label={"修改用途 " + m.name}
                      className="cfg-kinds"
                      aria-expanded={open}
                      title={m.kinds.map((k) => fields[k]).join("、") + " · 点击修改用途"}
                      onClick={toggleRow}
                    >
                      {m.kinds.slice(0, 2).map((kind) => (
                        <span key={kind} className="cfg-kind" data-lane={kind}>
                          {badges[kind]}
                        </span>
                      ))}
                      {m.kinds.length > 2 && <small>+{m.kinds.length - 2}</small>}
                      <SquarePen size={13} className="cfg-use-edit" />
                    </button>
                  </div>
                  {methods && (
                    <div role="cell" className="cfg-row-protocol">
                      <MethodButton
                        settings={settings}
                        channel={channel}
                        model={m}
                        open={(lane) => pick({ model: m, lane })}
                      />
                    </div>
                  )}
                  <div role="cell" className="cfg-removal">
                    <button
                      type="button"
                      className="cfg-icon cfg-delete"
                      aria-label={"移除模型 " + m.name}
                      title="移除模型"
                      onClick={() => remove([m.name])}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
                {open && (
                  <div role="row">
                    <div role="cell" className="cfg-expanded" aria-colspan={methods ? 5 : 4}>
                      <strong>{m.name}</strong>
                      <div className="cfg-lane-options" role="group" aria-label={m.name + " 模型用途"}>
                        {modelTypes.map(({ value, label }) => (
                          <label key={value} className="cfg-check">
                            <input
                              type="checkbox"
                              disabled={m.kinds.length === 1 && m.kinds.includes(value)}
                              checked={m.kinds.includes(value)}
                              onChange={() => toggle(m, value)}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                      {methods && (
                        <div className="cfg-model-methods">
                          {m.kinds.map((lane) => (
                            <MethodButton
                              key={lane}
                              settings={settings}
                              channel={channel}
                              model={m}
                              lane={lane}
                              open={(kind) => pick({ model: m, lane: kind })}
                            />
                          ))}
                        </div>
                      )}
                      <small>可选择多种用途，每种用途可单独设置调用方式。</small>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {!models.length && (
          <div className="cfg-empty">
            {narrowing ? <Search size={26} /> : <Boxes size={28} />}
            <b>{narrowing ? "没有匹配的模型" : "这个分组还没有模型"}</b>
            {narrowing ? (
              <button
                className="cfg-link"
                onClick={() => {
                  find("")
                  filterBy("all")
                  jump(0)
                }}
              >
                清除筛选
              </button>
            ) : (
              <span>可从服务商拉取模型列表，也可手动添加模型 ID。</span>
            )}
          </div>
        )}
      </div>
      {!!filtered.length && (
        <div className="cfg-paging">
          <small>
            共 {filtered.length} 项
            {pages > 1 && " · 显示 " + (current * pageSize + 1) + "–" + (current * pageSize + models.length)}
          </small>
          {pages > 1 && (
            <div>
              <button
                type="button"
                aria-label="上一页"
                className="cfg-icon"
                disabled={!current}
                onClick={() => turnPage(current - 1)}
              >
                <ChevronLeft />
              </button>
              <span>
                {current + 1} / {pages}
              </span>
              <button
                type="button"
                aria-label="下一页"
                className="cfg-icon"
                disabled={current >= pages - 1}
                onClick={() => turnPage(current + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      )}
      {picker && (
        <CallPicker
          settings={settings}
          channel={channel}
          group={group}
          model={picker.model}
          initialLane={picker.lane}
          update={update}
          close={() => pick(undefined)}
        />
      )}
      {found && <ModelList entries={found} existing={existing} add={add} close={() => show(undefined)} />}
    </section>
  )
}

function ModelList({
  entries,
  existing,
  add,
  close,
}: {
  entries: FetchedModel[]
  existing: Set<string>
  add: (items: FetchedModel[], kind: Lane | "auto") => void
  close: () => void
}) {
  const [q, find] = useState("")
  const [chosen, check] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<Lane | "auto">("auto")
  const shown = entries.filter((m) => m.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
  const [size, increase] = useState(80)
  const selectable = shown.filter((m) => !existing.has(m.name))
  const all = selectable.length > 0 && selectable.every((m) => chosen.has(m.name))
  return (
    <Dialog title="从渠道添加模型" onClose={close}>
      <div className="cfg-discovery">
        <p>读取到 {entries.length} 个模型。已添加的模型会保留原有用途。</p>
        <div className="cfg-row">
          <input
            type="search"
            className="st-field"
            placeholder="搜索模型 ID"
            aria-label="搜索拉取结果"
            value={q}
            onChange={(e) => {
              find(e.target.value)
              increase(80)
            }}
          />
          <ChoiceSelect
            label="批量添加用途"
            value={mode}
            options={[{ value: "auto", label: "自动识别" }, ...modelTypes]}
            onChange={(v) => setMode(v as typeof mode)}
          />
        </div>
        <label className="cfg-check">
          <input
            type="checkbox"
            checked={all}
            disabled={!selectable.length}
            onChange={() => {
              const next = new Set(chosen)
              for (const m of selectable)
                if (all) next.delete(m.name)
                else next.add(m.name)
              check(next)
            }}
          />
          全选当前列表（{selectable.length}）
        </label>
        <div className="cfg-discovery-list">
          {shown.slice(0, size).map((m) => (
            <label className="cfg-check" key={m.name}>
              <input
                type="checkbox"
                disabled={existing.has(m.name)}
                checked={existing.has(m.name) || chosen.has(m.name)}
                onChange={(e) => {
                  const next = new Set(chosen)
                  if (e.target.checked) next.add(m.name)
                  else next.delete(m.name)
                  check(next)
                }}
              />
              <span>{m.name}</span>
              <small>{existing.has(m.name) ? "已添加" : badges[mode === "auto" ? inferLane(m) : mode]}</small>
            </label>
          ))}
          {shown.length > size && (
            <button className="st-soft" onClick={() => increase((n) => n + 80)}>
              显示更多（剩余 {shown.length - size}）
            </button>
          )}
          {!shown.length && <p>没有匹配的模型</p>}
        </div>
        {chosen.size + existing.size > 2000 && <Notice text="单个分组最多保留 2000 个模型，请减少选择。" />}
        <div className="cfg-row cfg-right">
          <button className="st-soft" onClick={close}>
            <X size={15} />
            取消
          </button>
          <button
            className="st-primary"
            disabled={!chosen.size || chosen.size + existing.size > 2000}
            onClick={() =>
              add(
                entries.filter((m) => chosen.has(m.name)),
                mode,
              )
            }
          >
            <Check size={15} />
            添加已选（{chosen.size}）
          </button>
        </div>
      </div>
    </Dialog>
  )
}
