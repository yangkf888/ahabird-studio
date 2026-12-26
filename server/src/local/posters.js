import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { validate } from "./errors.js"

const placeholder = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#293243"/><path d="M147 68l34 22-34 22z" fill="#fff"/></svg>',
)
const extract = promisify(execFile)
// Cache only bounded, derived pixels. The original local video remains the
// source for playback, model references and downloads.
export function createPosters() {
  const inFlight = new Map(),
    pending = [],
    cache = new Map()
  let active = 0,
    size = 0
  const save = (id, value) => {
    size += value.bytes.length
    cache.set(id, value)
    while (cache.size > 160 || size > 20 * 1024 * 1024) {
      const oldest = cache.keys().next().value
      size -= cache.get(oldest).bytes.length
      cache.delete(oldest)
    }
    return value
  }
  async function generate(file) {
    if (active >= 2) await new Promise((resolve) => pending.push(resolve))
    active++
    try {
      const { stdout } = await extract(
        "ffmpeg",
        [
          "-nostdin",
          "-v",
          "error",
          "-protocol_whitelist",
          "file,pipe",
          "-format_whitelist",
          "mov,matroska,webm,mp4",
          "-threads",
          "1",
          "-i",
          file.path,
          "-an",
          "-frames:v",
          "1",
          "-vf",
          "scale=640:640:force_original_aspect_ratio=decrease",
          "-q:v",
          "4",
          "-vcodec",
          "mjpeg",
          "-f",
          "image2pipe",
          "pipe:1",
        ],
        { encoding: "buffer", maxBuffer: 2 * 1024 * 1024, timeout: 20000 },
      )
      if (stdout.length) return save(file.id, { bytes: stdout, mime: "image/jpeg" })
    } catch {
      /* A missing decoder does not block ordinary playback. */
    } finally {
      active--
      pending.shift()?.()
    }
    return save(file.id, { bytes: placeholder, mime: "image/svg+xml" })
  }
  return async (file, res, head = false) => {
    validate(file.type === "video")
    if (!cache.has(file.id) && !inFlight.has(file.id))
      inFlight.set(
        file.id,
        generate(file).finally(() => inFlight.delete(file.id)),
      )
    const value = cache.get(file.id) ?? (await inFlight.get(file.id))
    res.writeHead(200, {
      "Content-Type": value.mime,
      "Content-Length": value.bytes.length,
      "Cache-Control": "private, max-age=60",
    })
    res.end(head ? undefined : value.bytes)
  }
}
