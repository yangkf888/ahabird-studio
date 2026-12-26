import { createReadStream, readFileSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { pipeline } from "node:stream/promises"
import { validate, problem } from "./errors.js"

export async function streamFile(req, res, { path, size, mimeType, originalName }, download = false) {
  res.setHeader("Content-Type", mimeType)
  res.setHeader("Accept-Ranges", "bytes")
  if (download)
    res.setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(originalName))
  let start = 0,
    end = size - 1
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if (range?.[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
    } else if (range?.[2]) start = Math.max(0, size - Number(range[2]))
    else start = size
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": "bytes */" + size })
      res.end()
      return
    }
    res.statusCode = 206
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`)
  }
  res.setHeader("Content-Length", end - start + 1)
  if (req.method === "HEAD") {
    res.end()
    return
  }
  await pipeline(createReadStream(path, { start, end }), res)
}

export async function transformVideo(studio, documentId, { operation, sourceNodeId }) {
  validate(operation === "extract_frames" || operation === "separate_audio")
  const { item } = await studio.get({ documentId })
  const source = item.snapshot.nodes.find((n) => n.id === sourceNodeId)
  validate(source?.data.assetId && source.type === "video", "请选择保存完成的视频。")
  const input = studio.library.file(source.data.assetId)
  validate(input.type === "video")
  const directory = mkdtempSync(join(tmpdir(), "studio-media-"))
  const op = randomUUID()
  const run = async (name, options) => {
    const output = join(directory, name)
    try {
      await promisify(execFile)(
        "ffmpeg",
        [
          "-v",
          "error",
          "-nostdin",
          "-protocol_whitelist",
          "file",
          "-format_whitelist",
          "mov,matroska,webm,mp4",
          "-i",
          input.path,
          ...options,
          output,
        ],
        { timeout: 240000, maxBuffer: 512000 },
      )
    } catch (error) {
      problem(
        error.code === "ENOENT"
          ? "请先安装 FFmpeg 以使用本地视频工具。"
          : operation === "separate_audio"
            ? "无法分离音频，请确认视频含音轨。"
            : "视频无法解码，请确认文件完整。",
        422,
      )
    }
    return readFileSync(output)
  }
  try {
    const frames = operation === "extract_frames"
    const results = frames
      ? await Promise.all([
          run("first.jpg", ["-frames:v", "1", "-q:v", "2"]),
          run("last.jpg", ["-update", "1", "-q:v", "2"]),
        ])
      : [await run("sound.m4a", ["-vn", "-c:a", "aac", "-b:a", "192k"])]
    const current = (await studio.get({ documentId })).item.snapshot.nodes.find((n) => n.id === sourceNodeId)
    if (current?.data.assetId !== source.data.assetId) problem("视频已经变更，请重试。", 409)
    const media = results.map((bytes, i) => {
      const kind = frames ? (i ? "last" : "first") : "audio"
      const asset = studio.library.add(bytes, kind, frames ? "image/jpeg" : "audio/mp4", { documentId })
      return {
        nodeId: "transform-" + op + "-" + kind,
        kind,
        assetId: asset.id,
        url: asset.publicUrl,
        mimeType: asset.mimeType,
      }
    })
    return { operationId: op, ...(frames ? { frames: media } : { audio: media[0] }) }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}
