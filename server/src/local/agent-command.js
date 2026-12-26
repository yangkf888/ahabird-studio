// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { fileURLToPath } from "node:url"

export const agentEntry = fileURLToPath(new URL("../../scripts/studio.mjs", import.meta.url))

// The client runs on the host. In Compose only Docker needs to be installed there.
// Keep the workspace pin so an old client cannot silently target a replacement volume.
export function agentCommand(directory, workspace, container) {
  const args = [agentEntry, "mcp", "--data-dir", directory, "--workspace", workspace]
  if (!container) return { command: process.execPath, args }
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(container)) throw new Error("Docker 项目名称无效。")
  return { command: "docker", args: ["exec", "-i", container, "node", ...args] }
}
