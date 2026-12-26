// Offline only. Copy verified, allowlisted media to a new folder for manual publication.
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { randomUUID } from "node:crypto"
import {
  catalogLimit,
  fileDescriptor,
  hashBytes,
  parseInspirationManifest,
} from "../src/local/inspiration-manifest.js"
import { detectFormat } from "../src/local/library.js"
import { validate } from "../src/local/errors.js"

const root = fileURLToPath(new URL("../../", import.meta.url))
const read = async (file, max) => {
  const stat = await lstat(file)
  validate(stat.isFile() && stat.size > 0 && stat.size <= max, "素材为空、文件类型或大小不受支持。")
  return readFile(file)
}
function posterSize(bytes) {
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") return {}
  const kind = bytes.toString("ascii", 12, 16)
  if (kind === "VP8 ") return { width: bytes.readUInt16LE(26) & 16383, height: bytes.readUInt16LE(28) & 16383 }
  if (kind === "VP8X") return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) }
  return {}
}
async function main() {
  const input = process.argv[2]
  validate(input && process.argv.length === 3, "用法：npm run prepare:inspiration -- 本机素材目录")
  const dir = resolve(input)
  const bytes = await read(join(dir, "manifest.json"), catalogLimit)
  const manifest = parseInspirationManifest(JSON.parse(bytes))
  const checks = await read(join(dir, "checksums.sha256"), 2 * 1024 * 1024).catch((e) => {
    if (e.code !== "ENOENT") throw e
  })
  const sums = new Map(
    checks
      ?.toString()
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const match = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line)
        validate(match, "校验文件格式有误。")
        return [match[2], match[1]]
      }),
  )
  if (checks) validate(sums.get("manifest.json") === hashBytes(bytes), "清单与 checksums.sha256 不一致。")
  const output = join(root, "output", "R2-灵感库")
  await mkdir(output, { recursive: true })
  const staging = join(output, ".preparing-" + randomUUID())
  const target = join(output, "待上传-" + new Date().toISOString().replace(/[:.]/g, "-"))
  await mkdir(staging)
  const written = new Set()
  try {
    for (const entry of manifest.entries) {
      for (const field of ["poster", "preview"]) {
        const { name, mimeType, limit, sha256 } = fileDescriptor(entry, field)
        const folder = name.split("/")[0]
        validate((await lstat(join(dir, folder))).isDirectory(), "素材目录不能是链接。")
        const bytes = await read(join(dir, name), limit)
        const digest = hashBytes(bytes)
        validate(detectFormat(bytes, mimeType) === mimeType, "素材实际类型与扩展名不一致。")
        if (checks) validate(sums.get(name) === digest, "素材与 checksums.sha256 不一致。")
        if (sha256) validate(sha256 === digest, "素材与清单校验值不符。")
        if (field === "poster") Object.assign(entry, posterSize(bytes))
        // Content-addressed keys let the owner upload artwork first without
        // invalidating the last published catalog while it is still in use.
        entry[field] = folder + "/" + digest + extname(name)
        entry[field + "Sha256"] = digest
        if (!written.has(entry[field])) {
          await mkdir(join(staging, folder), { recursive: true })
          await writeFile(join(staging, entry[field]), bytes, { flag: "wx" })
          written.add(entry[field])
        }
      }
    }
    const catalog = JSON.stringify(parseInspirationManifest(manifest), null, 2) + "\n"
    validate(Buffer.byteLength(catalog) <= catalogLimit, "灵感目录过大。")
    await writeFile(join(staging, "manifest.json"), catalog, { flag: "wx" })
    await rename(staging, target)
    console.log(
      "本机已整理 " + manifest.entries.length + " 条灵感、" + written.size + " 个媒体对象，未联网或上传。",
    )
    console.log(target)
    console.log("在 R2 桶根目录先上传素材文件夹，最后再上传 manifest.json。")
  } catch (e) {
    await rm(staging, { recursive: true, force: true })
    throw e
  }
}
main().catch((e) => {
  console.error(e.name === "StudioError" ? e.message : "请检查本机素材目录、清单和文件是否完整。")
  process.exitCode = 1
})
