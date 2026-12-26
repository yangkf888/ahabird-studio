import { DatabaseSync } from "node:sqlite"
import { createHash, randomUUID } from "node:crypto"
import { createReadStream, constants } from "node:fs"
import { mkdir, lstat, writeFile, copyFile, readFile, chmod } from "node:fs/promises"
import { join, resolve } from "node:path"
import { validate, problem } from "./errors.js"

async function digest(file) {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest("hex")
}
async function checkFolder(folder) {
  validate((await lstat(folder)).isDirectory(), "备份目录必须是本地目录。")
}
async function countDocuments(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec("PRAGMA trusted_schema=OFF")
    validate(db.prepare("PRAGMA quick_check").get().quick_check === "ok", "备份数据库不完整。")
    validate(db.prepare("SELECT COUNT(*) AS count FROM studio_workspace").get().count === 1)
    const projects = db.prepare("SELECT COUNT(*) AS count FROM projects WHERE deleted_at IS NULL").get().count
    const files = db.prepare("SELECT id,size FROM assets ORDER BY id").all()
    return { projects, files }
  } finally {
    db.close()
  }
}
async function copy(source, dest) {
  const stat = await lstat(source)
  validate(stat.isFile(), "备份仅接收普通文件。")
  await copyFile(source, dest, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
  await chmod(dest, 0o600)
  return { size: stat.size, sha256: await digest(dest) }
}
const fileMatch = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[a-z0-9]{1,8}$/
export async function backupWorkspace(directory, root = join(directory, "backups")) {
  const { readdir } = await import("node:fs/promises")
  const folder = join(root, new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8))
  await checkFolder(directory)
  await checkFolder(join(directory, "media"))
  await mkdir(root, { recursive: true, mode: 0o700 })
  await checkFolder(root)
  await mkdir(folder, { mode: 0o700 })
  await mkdir(join(folder, "media"), { mode: 0o700 })
  const target = join(folder, "studio.sqlite")
  const source = join(directory, "studio.sqlite")
  validate((await lstat(source)).isFile())
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    db.prepare("VACUUM INTO ?").run(target)
  } finally {
    db.close()
  }
  await chmod(target, 0o600)
  const snapshot = await countDocuments(target)
  const index = new Map(
    (await readdir(join(directory, "media")))
      .filter((n) => fileMatch.test(n))
      .map((name) => [name.slice(0, 36), name]),
  )
  const media = []
  for (const item of snapshot.files) {
    const name = index.get(item.id)
    validate(name, "有素材文件丢失，无法创建完整的备份。")
    const saved = await copy(join(directory, "media", name), join(folder, "media", name))
    validate(item.size === saved.size, "素材文件大小不符。")
    media.push({ name, ...saved })
  }
  const manifest = {
    version: 1,
    created: new Date().toISOString(),
    projects: snapshot.projects,
    sqlite: await digest(target),
    media,
  }
  await writeFile(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600, flag: "wx" })
  return { folder, projects: snapshot.projects, assets: media.length }
}
export async function restoreWorkspace(source, target) {
  const folder = resolve(source),
    directory = resolve(target)
  await checkFolder(folder)
  await checkFolder(join(folder, "media"))
  const manifestPath = join(folder, "manifest.json")
  validate((await lstat(manifestPath)).isFile(), "缺少备份清单。")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"))
  validate(manifest.version === 1 && Array.isArray(manifest.media), "备份版本不匹配。")
  const sqlite = join(folder, "studio.sqlite")
  validate((await lstat(sqlite)).isFile() && (await digest(sqlite)) === manifest.sqlite, "数据库校验失败。")
  const snapshot = await countDocuments(sqlite)
  validate(
    snapshot.files.length === manifest.media.length && snapshot.projects === manifest.projects,
    "备份清单不一致。",
  )
  for (const [i, item] of manifest.media.entries()) {
    validate(
      typeof item.name === "string" &&
        fileMatch.test(item.name) &&
        item.name.startsWith(snapshot.files[i].id + ".") &&
        item.size === snapshot.files[i].size,
    )
    const path = join(folder, "media", item.name)
    const stat = await lstat(path)
    validate(
      stat.isFile() && stat.size === item.size && (await digest(path)) === item.sha256,
      "素材校验失败，未恢复任何文件。",
    )
  }
  try {
    await mkdir(directory, { mode: 0o700 })
  } catch (error) {
    if (error.code === "EEXIST") problem("恢复目标已存在，请指定一个全新的目录。", 409)
    throw error
  }
  await mkdir(join(directory, "media"), { mode: 0o700 })
  for (const item of manifest.media) {
    const result = await copy(join(folder, "media", item.name), join(directory, "media", item.name))
    validate(result.sha256 === item.sha256, "复制后素材校验失败。")
  }
  const result = await copy(sqlite, join(directory, "studio.sqlite"))
  validate(result.sha256 === manifest.sqlite, "复制后数据库校验失败。")
  return { directory, projects: snapshot.projects, assets: snapshot.files.length }
}
