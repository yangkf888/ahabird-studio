import { useCallback, useEffect, useState } from "react"
import { Bot, Check, ChevronRight, Copy, LockKeyhole, PlugZap, Unplug } from "lucide-react"
import { ChoiceSelect } from "../../components/ui/choice-select"
import { apiRequest, normalizeRequestErrorMessage } from "../../lib/api"
import { Notice, type Project } from "../common"

export type Grant = { access: "read" | "edit"; images: boolean; projectId: string | null }
export type ConnectionStatus = {
  enabled: boolean
  version: string
  grant: Grant | null
  requests: number
  lastUse: string | null
  pending: number
  changes: Record<string, number>
}
type Connection = ConnectionStatus & {
  project: { title: string; id: string } | null
  origin: string
  command: string
  args: string[]
  entry: string
  directory: string
  tools: { name: string; description: string; readOnly: boolean }[]
}
export const connectionChanged = "studio:agent-connection"
export function signalConnection() {
  window.dispatchEvent(new Event(connectionChanged))
  try {
    localStorage.setItem(connectionChanged, crypto.randomUUID())
  } catch {
    /* the active page already received the event */
  }
}
export function registration({ command, args }: Pick<Connection, "command" | "args">) {
  return {
    json: JSON.stringify({ mcpServers: { "ahabird-studio": { command, args } } }, null, 2),
    toml: "[mcp_servers.ahabird-studio]\ncommand = " + JSON.stringify(command) + "\nargs = " + JSON.stringify(args),
  }
}
function shellCommand(values: string[]) {
  if (values[0] === "docker" && values.every((value) => /^[a-zA-Z0-9._/-]+$/.test(value))) return values.join(" ")
  const windows = /^[A-Za-z]:/.test(values[0])
  const quote = (value: string) => "'" + value.replaceAll("'", windows ? "''" : "'\\''") + "'"
  return (windows ? "& " : "") + values.map(quote).join(" ")
}
export function cliCommands({ command, args, entry }: Pick<Connection, "command" | "args" | "entry">) {
  const subcommand = args.indexOf(entry) + 1
  return ["status", "projects", "models", "tools"]
    .map((name) => shellCommand([command, ...args.map((value, index) => (index === subcommand ? name : value))]))
    .join("\n")
}
export function AgentAccess() {
  const [state, setState] = useState<Connection>()
  const [target, choose] = useState(
    () => location.pathname.match(/^\/(?:canvas|comic|commerce|novel)\/([\w-]+)/)?.[1] ?? "",
  )
  const [projects, setProjects] = useState<Project[]>([])
  const [access, permit] = useState<Grant["access"]>("read")
  const [images, include] = useState(false)
  const [busy, wait] = useState(false)
  const [error, report] = useState("")
  const [copied, note] = useState("")
  const [format, select] = useState<"json" | "toml" | "cli" | "http">("json")
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const info = await apiRequest<Connection>("/agent/connection", { signal })
      if (signal?.aborted) return
      setState(info)
      if (info.grant) {
        choose(info.grant.projectId ?? "*")
        permit(info.grant.access)
        include(info.grant.images)
      }
    } catch (e) {
      if (!signal?.aborted) report(normalizeRequestErrorMessage(e))
    }
  }, [])
  useEffect(() => {
    const stop = new AbortController()
    void load(stop.signal)
    async function read() {
      let cursor: string | null = null
      const items: Project[] = []
      do {
        const result: { items: Project[]; nextCursor: string | null } = await apiRequest(
          "/projects?limit=100" + (cursor ? "&cursor=" + cursor : ""),
          { signal: stop.signal },
        )
        items.push(...result.items)
        cursor = result.nextCursor
      } while (cursor && !stop.signal.aborted)
      if (!stop.signal.aborted) setProjects(items)
    }
    void read().catch((e) => {
      if (!stop.signal.aborted) report(normalizeRequestErrorMessage(e))
    })
    return () => stop.abort()
  }, [load])
  useEffect(() => {
    if (!state?.enabled) return
    const stop = new AbortController()
    const timer = setInterval(() => {
      if (!document.hidden) void load(stop.signal)
    }, 4000)
    return () => {
      clearInterval(timer)
      stop.abort()
    }
  }, [state?.enabled, load])
  async function connect() {
    if (!state || busy) return
    wait(true)
    report("")
    note("")
    try {
      const info = await apiRequest<Connection>("/agent/connection", {
        body: {
          version: state.version,
          action: state.enabled ? "disconnect" : "connect",
          access,
          images,
          allProjects: target === "*",
          projectId: target === "*" ? null : target,
        },
      })
      setState(info)
      signalConnection()
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
      await load()
    } finally {
      wait(false)
    }
  }
  if (!state) return error ? <Notice text={error} /> : <p>正在读取本机连接信息…</p>
  const { json, toml } = registration(state)
  const cli = cliCommands(state)
  const instruction =
    "请在现有客户端中新增 ahabird-studio 的 stdio MCP 配置，保留其他连接。工作台在 " +
    state.origin +
    " 运行。请使用下面的配置，重新加载后先调用 studio_status 和 projects_list 核对项目。写入前读取画布版本，模型调用须在个人版中确认。\n" +
    json
  const preview = { json, toml, cli, http: state.origin + "/mcp" }[format]
  async function copy(text: string, message: string) {
    report("")
    note("")
    try {
      await navigator.clipboard.writeText(text)
      note(message)
    } catch {
      report("剪贴板不可用，请手动选择下方内容复制。")
    }
  }
  async function copyHttp() {
    if (!state?.enabled) return
    try {
      const http = await apiRequest<{ url: string; headers: Record<string, string> }>("/agent/http-config", {
        body: { version: state.version },
      })
      await copy(
        JSON.stringify({ mcpServers: { "ahabird-studio": { type: "http", ...http } } }, null, 2),
        "已复制含临时令牌的 HTTP 配置，请勿分享。",
      )
    } catch (e) {
      report(normalizeRequestErrorMessage(e))
    }
  }
  return (
    <div className="cfg-agent">
      <div className="cfg-row cfg-between">
        <div className="cfg-row">
          <Bot size={20} />
          <h3>外部 Agent</h3>
          <span className="cfg-state" data-live={state.enabled}>
            <i />
            {state.enabled ? (state.requests ? "已连接" : "已启用，等待调用") : "未启用"}
          </span>
        </div>
        <button
          className={state.enabled ? "st-soft st-danger" : "st-primary"}
          disabled={busy || (!state.enabled && !target)}
          onClick={() => void connect()}
        >
          {state.enabled ? <Unplug size={16} /> : <PlugZap size={16} />}
          {state.enabled ? "断开连接" : "启用本次连接"}
        </button>
      </div>
      <p className="cfg-muted">
        让 Codex、Claude Code 等本机客户端读取或编辑已保存的作品。外部连接单独生效，重启工作台后默认关闭。
      </p>
      {state.enabled ? (
        <div className="cfg-callout">
          <b>{state.project?.title ?? "整个个人工作空间"}</b> ·{" "}
          {state.grant?.access === "edit" ? "允许编辑" : "只读"} ·{" "}
          {state.grant?.images ? "允许读取原图" : "不提供图片原件"}
          <p>
            成功调用 {state.requests} 次
            {state.lastUse ? "，最近一次 " + new Date(state.lastUse).toLocaleString() : ""}。
            {state.pending ? "关闭设置后可查看 " + state.pending + " 个待确认请求。" : ""}
          </p>
        </div>
      ) : (
        <>
          <div className="cfg-grid">
            <label>
              允许访问
              <ChoiceSelect
                label="允许访问"
                value={target}
                onChange={choose}
                placeholder="请选择项目"
                options={[
                  { value: "*", label: "整个个人工作空间" },
                  ...projects.map((p) => ({ value: p.id, label: p.title + " · " + p.id.slice(0, 8) })),
                ]}
              />
            </label>
            <label>
              权限
              <ChoiceSelect
                label="外部 Agent 权限"
                value={access}
                onChange={(v) => permit(v as Grant["access"])}
                options={[
                  { value: "read", label: "只读" },
                  { value: "edit", label: "可编辑画布、申请生成" },
                ]}
              />
            </label>
          </div>
          <label className="cfg-check">
            <input type="checkbox" checked={images} onChange={(e) => include(e.target.checked)} />
            允许读取范围内的图片原件（最大 4 MiB）
          </label>
        </>
      )}
      <div className="cfg-warning">
        <LockKeyhole size={16} />
        <span>
          仅连接可信客户端。{access === "edit" ? "编辑权限允许直接增删画布节点和连线。" : ""}
          读取的内容可能传给外部模型。外部助手不能获取模型密钥，所有生成需要在工作台另行确认。
        </span>
      </div>
      <div className="cfg-row cfg-between">
        <h3>接入方式</h3>
        <button className="cfg-link" onClick={() => void copy(instruction, "配置说明已复制")}>
          <Copy size={14} />
          复制配置说明
        </button>
      </div>
      <div className="cfg-segments cfg-formats">
        {(["json", "toml", "cli", "http"] as const).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={format === key}
            onClick={() => {
              select(key)
              note("")
            }}
          >
            {{ json: "MCP JSON", toml: "Codex TOML", cli: "CLI", http: "HTTP" }[key]}
          </button>
        ))}
      </div>
      <p className="cfg-muted">
        {format === "cli"
          ? state.command === "docker"
            ? "将任意一行复制到运行 Docker 的电脑上执行。无需在宿主机安装 Node.js。"
            : "将任意一行复制到本机终端。也可用 call 和 --stdin 传入工具参数。"
          : format === "http"
            ? "适用于支持 Streamable HTTP 的本机客户端。完整配置含本次连接的访问令牌，断开后失效。"
            : "复制到客户端的 MCP 设置中。先启用连接，保持个人版运行，再重新加载客户端。"}
      </p>
      <div className="cfg-code">
        <pre>{preview}</pre>
        <button
          className="st-soft"
          disabled={format === "http" && !state.enabled}
          onClick={() => void (format === "http" ? copyHttp() : copy(preview, "已复制"))}
        >
          <Copy size={14} />
          {format === "http" ? "复制含令牌配置" : "复制"}
        </button>
      </div>
      {copied && (
        <p className="cfg-good" role="status">
          <Check size={14} />
          {copied}
        </p>
      )}
      <Notice text={error} />
      <details className="cfg-tools">
        <summary>
          <ChevronRight size={15} />
          {state.enabled ? "已开放" : "只读模式可用"}的工具（{state.tools.length}）
        </summary>
        {state.tools.map((tool) => (
          <div key={tool.name}>
            <code>{tool.name}</code>
            <small>{tool.description}</small>
          </div>
        ))}
      </details>
    </div>
  )
}
