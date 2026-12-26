import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { backupWorkspace, restoreWorkspace } from "../src/local/backup.js"
const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
try {
  if (args.includes("--restore")) {
    if (!option("--restore") || !option("--data-dir"))
      throw new Error("恢复需要 --restore 备份目录 和 --data-dir 新目录。")
    const result = await restoreWorkspace(option("--restore"), option("--data-dir"))
    console.log(`已恢复 ${result.projects} 个项目、${result.assets} 个素材文件。\n工作目录  ${result.directory}`)
  } else {
    const result = await backupWorkspace(
      resolve(option("--data-dir") || join(homedir(), ".ahabird-studio")),
      option("--output") || undefined,
    )
    console.log(`已备份 ${result.projects} 个项目、${result.assets} 个素材文件。\n备份位置  ${result.folder}`)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
