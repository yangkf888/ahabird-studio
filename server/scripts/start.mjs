// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { mkdirSync, lstatSync, readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { spawn } from "node:child_process"
import { createStudioServer } from "../src/local/http.js"

const args = process.argv.slice(2)
function flag(name, fallback) {
  const index = args.indexOf(name)
  if (index === -1) return fallback
  if (!args[index + 1] || args[index + 1].startsWith("--")) throw new Error(name + " 缺少参数。")
  return args[index + 1]
}
function openUrl(url) {
  console.log("AhaBird Studio  " + url)
  if (!args.includes("--open") || args.includes("--no-open")) return
  const [command, ...params] =
    process.platform === "darwin"
      ? ["/usr/bin/open", url]
      : process.platform === "win32"
        ? ["rundll32", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url]
  const child = spawn(command, params, { detached: true, stdio: "ignore" })
  child.on("error", () => console.info("请在浏览器中打开上方地址。"))
  child.unref()
}
function existing(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return
  if (!stat.isFile()) throw new Error("工作空间锁文件无效。")
  let lock
  try {
    lock = JSON.parse(readFileSync(path, "utf8"))
  } catch {
    throw new Error("工作空间状态不明，请先确认没有其他 Studio 进程。")
  }
  if (!Number.isInteger(lock.pid) || lock.pid < 1) throw new Error("工作空间状态无效。")
  try {
    process.kill(lock.pid, 0)
  } catch (e) {
    if (e.code !== "ESRCH") throw e
    unlinkSync(path)
    return
  }
  return lock
}
async function run() {
  const directory = resolve(flag("--data-dir", join(homedir(), ".ahabird-studio")))
  const port = Number(flag("--port", 17826))
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("端口号无效。")
  if (!existsSync(fileURLToPath(new URL("../../web/dist/index.html", import.meta.url))))
    throw new Error("首次运行请先执行 npm run build。")
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  if (!lstatSync(directory).isDirectory()) throw new Error("项目目录不可用。")
  const path = join(directory, ".studio-process")
  const live = existing(path)
  if (live) {
    if (Number.isInteger(live.port) && live.port > 0 && live.port <= 65535) {
      const url = "http://127.0.0.1:" + live.port
      const info = await fetch(url + "/api/info", {
        headers: { "X-Studio-Client": "local" },
        redirect: "error",
        signal: AbortSignal.timeout(3000),
      })
        .then((r) => r.json())
        .catch(() => null)
      if (info?.workspaceId && info?.instance === live.id) {
        console.log("此工作空间正在运行。")
        openUrl(url)
        return
      }
    }
    throw new Error("本工作空间正在使用中。请先关闭已有进程。")
  }
  const id = randomUUID()
  writeFileSync(path, JSON.stringify({ id, pid: process.pid, port: 0 }), { flag: "wx", mode: 0o600 })
  function unlock() {
    try {
      if (JSON.parse(readFileSync(path, "utf8")).id === id) unlinkSync(path)
    } catch {
      /* ignore externally removed locks */
    }
  }
  process.once("exit", unlock)
  const server = createStudioServer({ directory, instance: id })
  server.once("error", (error) => {
    console.error(
      error.code === "EADDRINUSE" ? "端口正在使用中，请指定其他 --port 或关闭占用端口的进程。" : error.message,
    )
    process.exitCode = 1
    server.close()
  })
  server.listen(port, "127.0.0.1", () => {
    const actual = server.address().port
    writeFileSync(path, JSON.stringify({ id, pid: process.pid, port: actual }))
    openUrl("http://127.0.0.1:" + actual)
    console.log("本机工作目录  " + directory + "\n请保留这个窗口。按 Ctrl+C 可停止本地服务。")
  })
  let stopping = false
  for (const event of ["SIGINT", "SIGTERM"])
    process.on(event, () => {
      if (stopping) return
      stopping = true
      server.close()
      server.closeIdleConnections()
      setTimeout(() => server.closeAllConnections(), 5000).unref()
    })
}
run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
