#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { lstatSync, readFileSync } from "node:fs"
import { agentCommand } from "../src/local/agent-command.js"
import { parseArgs } from "node:util"
import { problem } from "../src/local/errors.js"

const help = [
  "AhaBird Studio · 灵光鸟   https://ahabird.com/",
  "© 2026 AhaBird Studio contributors · AGPL-3.0-only",
  "可依照 LICENSE 与 NOTICE 修改、再分发。本软件依法不提供担保。",
  "当前版本源码见 web/dist/legal/AhaBird-Studio-source.zip。",
  "  studio serve [--data-dir 目录] [--port 17826] [--open]    启动个人版",
  "  studio mcp [--data-dir 目录]                            标准输入输出 MCP",
  "  studio config [--format json|toml]                     输出 MCP 客户端配置",
  "  studio status | projects | models | assets | skills [关键字]",
  "  studio state [项目ID]                                  读取已保存画布",
  "  studio tools                                           列出工具与参数",
  "  studio call 工具名 [JSON] [--stdin]                     调用已授权工具",
  "命令支持 --data-dir 指定工作目录。先在「模型设置 → Agent 配置」启用本次连接。",
  "脚本运行方式为 node server/scripts/studio.mjs <命令>。不在命令行输入模型密钥。",
].join("\n")
function connection(directory, workspace) {
  const file = join(directory, ".studio-agent.json")
  let cfg
  try {
    const stat = lstatSync(file)
    if (!stat.isFile() || stat.size > 8192 || (process.platform !== "win32" && stat.mode & 0o077)) throw Error()
    cfg = JSON.parse(readFileSync(file, "utf8"))
    if (
      cfg.type !== "ahabird-studio-session" ||
      !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(cfg.origin) ||
      !/^[\w-]{43}$/.test(cfg.token) ||
      !cfg.grant ||
      (workspace && cfg.workspace !== workspace)
    )
      throw Error()
  } catch {
    problem("找不到有效的本机连接。请启动 Studio，在 Agent 配置中启用连接并核对工作目录。")
  }
  return cfg
}
const print = (data) => process.stdout.write(JSON.stringify(data, null, 2) + "\n")
async function main() {
  const [command, ...rest] = process.argv.slice(2)
  if (!command || ["help", "-h", "--help"].includes(command) || rest.includes("--help")) {
    console.log(help)
    return
  }
  if (command === "serve") {
    await import("./start.mjs")
    return
  }
  const { positionals, values } = parseArgs({
    args: rest,
    strict: true,
    allowPositionals: true,
    options: {
      "data-dir": { type: "string" },
      workspace: { type: "string" },
      format: { type: "string" },
      stdin: { type: "boolean" },
    },
  })
  const directory = resolve(values["data-dir"] || join(homedir(), ".ahabird-studio"))
  const cfg = connection(directory, values.workspace)
  async function invoke(name, args, signal) {
    let r
    try {
      r = await fetch(cfg.origin + "/api/agent/invoke", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.token },
        body: JSON.stringify({ name, arguments: args }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
      })
    } catch {
      problem("无法连接本机 Studio，请检查个人版是否已启动。")
    }
    const data = await r.json()
    if (!r.ok) problem(data.message || "调用失败。", r.status, data.code)
    return data
  }
  if (command === "config") {
    const { command, args } = agentCommand(directory, cfg.workspace, process.env.AHABIRD_STUDIO_CONTAINER)
    if (values.format === "toml")
      console.log(
        "[mcp_servers.ahabird-studio]\ncommand = " + JSON.stringify(command) + "\nargs = " + JSON.stringify(args),
      )
    else print({ mcpServers: { "ahabird-studio": { command, args } } })
    return
  }
  if (command === "mcp") {
    const { startStdio } = await import("../src/local/agent-protocol.js")
    await startStdio(cfg.grant, invoke)
    return
  }
  if (command === "tools") {
    const { describeTools } = await import("../src/local/agent-protocol.js")
    print({ tools: describeTools(cfg.grant) })
    return
  }
  const [first, second] = positionals
  const names = {
    status: "studio_status",
    projects: "projects_list",
    models: "canvas_list_models",
    assets: "assets_list",
    skills: "skills_search",
    state: "canvas_get_state",
  }
  if (Object.hasOwn(names, command))
    return print(
      await invoke(names[command], first ? (command === "state" ? { projectId: first } : { keyword: first }) : {}),
    )
  if (command !== "call" || !first || positionals.length > 2 || (values.stdin && second))
    problem("参数不正确，请用 --help 查看用法。")
  let source = second || "{}"
  if (values.stdin) {
    const chunks = []
    let size = 0
    for await (const b of process.stdin) {
      if ((size += b.length) > 900000) problem("工具参数过长。")
      chunks.push(b)
    }
    source = Buffer.concat(chunks).toString()
  }
  let args
  try {
    args = JSON.parse(source)
  } catch {
    problem("请输入合法 JSON，或使用 --stdin 从标准输入读取。")
  }
  print(await invoke(first, args))
}
main().catch((error) => {
  console.error(
    error.name === "StudioError" ? error.message : "命令未完成，请检查参数和本机连接。使用 --help 查看用法。",
  )
  process.exitCode = 1
})
