// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
// Only this container entry point listens on the bridge. Compose publishes it on host loopback.
import { randomUUID } from "node:crypto"
import { homedir } from "node:os"
import { join } from "node:path"
import { createStudioServer } from "../server/src/local/http.js"

const port = Number(process.env.AHABIRD_STUDIO_PORT)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("请使用 1024 至 65535 之间的端口。")

const directory = join(homedir(), ".ahabird-studio")
const server = createStudioServer({
  directory,
  instance: randomUUID(),
  container: process.env.AHABIRD_STUDIO_CONTAINER,
})
server.on("error", (error) => {
  console.error("Studio 无法启动。", error.code)
  process.exitCode = 1
  server.close()
})
server.listen(port, "0.0.0.0", () => console.log("AhaBird Studio  http://127.0.0.1:" + port))

function stop() {
  server.close()
  server.closeIdleConnections()
  setTimeout(() => server.closeAllConnections(), 5000).unref()
}
process.once("SIGTERM", stop)
process.once("SIGINT", stop)
