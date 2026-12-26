import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
import { join, resolve } from "node:path"
import { agentCommand, agentEntry } from "./agent-command.js"
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { problem, validate } from "./errors.js"
import { createToolSession } from "./external-tools.js"
import { describeTools, handleMcp } from "./agent-protocol.js"

const invalid = () => problem("此连接未启用或已失效，请在个人版的 Agent 配置中重新连接。", 401, "AGENT_DISABLED")
const match = (a, b) => {
  if (typeof a !== "string" || a.length !== b.length) return false
  const bytes = Buffer.from(a),
    expected = Buffer.from(b)
  return bytes.length === expected.length && timingSafeEqual(bytes, expected)
}

export function createAgentBridge(studio, directory, container) {
  const root = resolve(directory)
  const file = join(root, ".studio-agent.json")
  let version = randomUUID(),
    active = null,
    serial = 0
  const changes = new Map()
  function changed(id) {
    changes.set(id, ++serial)
    if (changes.size > 80) changes.delete(changes.keys().next().value)
  }
  function close() {
    const session = active
    active = null
    version = randomUUID()
    if (!session) return
    try {
      if (lstatSync(file).isFile() && JSON.parse(readFileSync(file, "utf8")).version === session.version)
        unlinkSync(file)
    } catch {
      /* The in-memory credential is already invalid. */
    }
  }
  function assertVersion(body) {
    if (body.version !== version) problem("Agent 连接已变化，请刷新状态后重试。", 409)
  }
  function enable(body, origin) {
    validate(["read", "edit"].includes(body.access) && typeof body.images === "boolean", "请选择访问范围。")
    const projectId = body.projectId ?? null
    if (projectId !== null) studio.work.project(projectId)
    else validate(body.allProjects === true, "请指定项目，或明确允许访问整个工作空间。")
    const grant = { access: body.access, projectId, images: body.images }
    const next = {
      grant,
      version: randomUUID(),
      token: randomBytes(32).toString("base64url"),
      lastUse: null,
      requests: 0,
    }
    const persisted = {
      type: "ahabird-studio-session",
      workspace: studio.workspaceId,
      origin,
      version: next.version,
      token: next.token,
      grant,
    }
    const tmp = file + "." + randomUUID() + ".tmp"
    const prior = lstatSync(file, { throwIfNoEntry: false })
    if (prior)
      validate(
        prior.isFile() && prior.size < 8192 && JSON.parse(readFileSync(file, "utf8")).type === persisted.type,
        "已有同名文件，请先检查数据目录。",
      )
    try {
      writeFileSync(tmp, JSON.stringify(persisted), { flag: "wx", mode: 0o600 })
      renameSync(tmp, file)
    } catch {
      try {
        unlinkSync(tmp)
      } catch {}
      problem("无法保存本次连接信息，请检查工作目录权限。", 500)
    }
    next.session = createToolSession(
      studio,
      grant,
      () => {
        if (active !== next) invalid()
      },
      changed,
    )
    version = next.version
    active = next
  }
  function status() {
    if (active?.grant.projectId) {
      try {
        studio.work.project(active.grant.projectId)
      } catch {
        close()
      }
    }
    return {
      enabled: !!active,
      version,
      grant: active?.grant ?? null,
      lastUse: active?.lastUse ?? null,
      requests: active?.requests ?? 0,
      pending: active?.session.pending().length ?? 0,
      changes: Object.fromEntries(changes),
    }
  }
  function connection(origin) {
    const grant = active?.grant ?? { access: "read", projectId: null, images: false }
    let project = null
    if (grant.projectId) {
      try {
        project = studio.work.project(grant.projectId)
      } catch {
        close()
        return connection(origin)
      }
    }
    return {
      ...status(),
      ...agentCommand(root, studio.workspaceId, container),
      origin,
      entry: agentEntry,
      directory: root,
      tools: describeTools(grant).map((t) => ({
        name: t.name,
        readOnly: t.annotations.readOnlyHint,
        description: t.description,
      })),
      project,
    }
  }
  function authenticate(req) {
    if (active?.grant.projectId) status()
    if (!active || !match(req.headers.authorization, "Bearer " + active.token)) invalid()
    return active
  }
  async function invoke(session, name, input, signal) {
    if (session !== active) invalid()
    try {
      const value = await session.session.invoke(name, input, signal)
      if (active !== session) invalid()
      session.lastUse = new Date().toISOString()
      session.requests++
      return value
    } catch (error) {
      if (error.name === "StudioError") throw error
      if (error.code === "CANVAS_DOCUMENT_CONFLICT") problem("项目已被编辑，请重新获取画布状态。", 409)
      if (error.code === "CANVAS_DOCUMENT_NOT_FOUND") problem("找不到该项目。", 404)
      problem("无法完成该操作，请检查参数、引用和项目版本。", 400)
    }
  }
  async function external(req, res, path, readBody, json) {
    const session = authenticate(req)
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST")
      problem("仅支持 POST。", 405)
    }
    let body
    const raw = await readBody(req, 1024 * 1024)
    try {
      body = JSON.parse(raw.toString())
    } catch {
      problem("请求不是有效的 JSON。")
    }
    validate(body && typeof body === "object" && !Array.isArray(body))
    if (path === "/mcp") {
      return handleMcp(req, res, body, session.grant, (name, args, signal) => invoke(session, name, args, signal))
    }
    return json(res, await invoke(session, body.name, body.arguments ?? {}))
  }
  function local({ path, method, origin, body }) {
    if (method === "GET" && path === "/api/agent/status") return status()
    if (method === "GET" && path === "/api/agent/connection") return connection(origin)
    if (method === "GET" && path === "/api/agent/reviews")
      return { version, items: active?.session.pending() ?? [] }
    if (method === "POST") {
      assertVersion(body)
      if (path === "/api/agent/connection") {
        if (body.action === "disconnect") close()
        else {
          validate(body.action === "connect")
          enable(body, origin)
        }
        return connection(origin)
      }
      if (!active) invalid()
      if (path === "/api/agent/http-config")
        return { url: origin + "/mcp", headers: { Authorization: "Bearer " + active.token } }
      if (path === "/api/agent/review") {
        validate(typeof body.approve === "boolean")
        return active.session.review(body.taskId, body.approve)
      }
    }
    problem("接口不存在。", 404)
  }
  return { local, external, close }
}
