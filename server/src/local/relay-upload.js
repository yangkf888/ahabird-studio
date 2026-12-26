import { setTimeout as wait } from "node:timers/promises"
import { isIP } from "node:net"
import { headers } from "./models.js"
import { problem, validate } from "./errors.js"

const limits = {
  "image/png": 20,
  "image/jpeg": 20,
  "image/webp": 20,
  "image/gif": 20,
  "audio/mpeg": 64,
  "audio/wav": 64,
  "video/mp4": 256,
}

export function checkRelayFile(target, file) {
  if (target.format !== "ahabird") return
  const limit = limits[file.mimeType]
  validate(limit, "AhaBird 上传支持 PNG、JPEG、WebP、GIF、MP4、MP3 和 WAV。请转换格式或改用其他上传通道。")
  validate(
    file.size > 0 && file.size <= limit * 1024 * 1024,
    "这份素材超出 AhaBird 上传限制，单个文件最大 " + limit + " MiB。",
  )
}

// Form uploads use only a path on the configured channel. A model key must
// never follow an arbitrary URL, a redirect or a storage write ticket.
export function relayOptions(input) {
  const { format, strategy, path, field, urlPath, auth } = input
  validate(["manual", "auto", "json"].includes(strategy), "请选择中转站外链的使用方式。")
  if (format === "ahabird") return { format, strategy }
  validate(format === "multipart", "请选择上传协议。")
  validate(
    typeof path === "string" &&
      /^\/[a-zA-Z0-9._~-]+(?:\/[a-zA-Z0-9._~-]+)*\/?$/.test(path) &&
      path.length <= 256 &&
      !path.split("/").some((v) => v === "." || v === ".."),
    "请填写同一站点的上传路径，例如 /v1/upload。",
  )
  validate(
    typeof field === "string" && /^[a-zA-Z_][a-zA-Z0-9_.-]{0,63}(?:\[\])?$/.test(field),
    "请检查文件字段名。",
  )
  validate(
    typeof urlPath === "string" && urlPath.length <= 128 && /^[\w-]+(?:\.[\w-]+){0,7}$/.test(urlPath),
    "外链字段应为 url、data.url 或 data.0.url 等路径。",
  )
  validate(["bearer", "x-api-key", "none"].includes(auth), "请选择上传鉴权方式。")
  return { format, strategy, path, field, urlPath, auth }
}

function invalid(message) {
  problem(message, 422, "RELAY_UPLOAD_FAILED")
}
function linkUrl(raw, target) {
  if (
    typeof raw !== "string" ||
    raw.length > 16384 ||
    !/^https?:\/\/[^/]/i.test(raw) ||
    /[\s\\#]/.test(raw) ||
    !URL.canParse(raw)
  )
    invalid("中转站未返回有效外链，请检查上传协议和外链字段。")
  const url = new URL(raw)
  const local =
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.origin === new URL(target.baseUrl).origin
  if (
    url.username ||
    url.password ||
    (!local &&
      (url.protocol !== "https:" ||
        !url.hostname.includes(".") ||
        isIP(url.hostname.replace(/^\[|\]$/g, "")) ||
        /(?:^|\.)(localhost|local|lan|internal|home|invalid|test)\.?$/i.test(url.hostname))) ||
    (target.apiKey?.length >= 6 && (raw.includes(target.apiKey) || raw.includes(encodeURIComponent(target.apiKey))))
  ) {
    invalid("中转站返回的地址不可用。请检查公网 HTTPS 地址和鉴权方式。")
  }
  return url.href
}
function failure(stage, status) {
  const hint =
    status === 401 || status === 403
      ? "请检查所选分组的 Key、上传权限和签名有效期。"
      : status === 404 || status === 405
        ? "请检查上传路径及中转站是否支持所选协议。"
        : status === 413 || status === 400
          ? "请检查文件类型、大小和上传参数。"
          : status === 429
            ? "站点限流，请稍后重试。"
            : status >= 300 && status < 400
              ? "请使用最终地址，不跟随重定向。"
              : "请检查中转站状态与网络。"
  invalid(stage + "失败" + (status ? "（HTTP " + status + "）" : "") + "。" + hint)
}
async function responseJson(response) {
  const chunks = []
  let size = 0
  for await (const part of response.body ?? []) {
    size += part.byteLength
    if (size > 1024 * 1024) invalid("中转站上传响应过大，请检查接口路径。")
    chunks.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    return null
  }
}
function expiry(value) {
  if (value == null) return null
  const ms = Number(value) * 1000
  if (!Number.isSafeInteger(ms) || ms <= Date.now() || ms > 8640000000000000)
    invalid("中转站返回的链接已过期或时间无效，请检查本机时间后重试。")
  return new Date(ms).toISOString()
}

// Only retry a rate-limited ticket or a pending acknowledgement. Never replay
// a file upload or a generation request on an ambiguous network failure.
export async function uploadRelay(request, target, source, signal) {
  const { baseUrl, apiKey } = target
  async function send(stage, url, init) {
    signal.throwIfAborted()
    try {
      return await request(url, { ...init, redirect: "manual", credentials: "omit", signal })
    } catch {
      signal.throwIfAborted()
      failure(stage)
    }
  }
  async function post(path, data) {
    const stage = data ? "申请中转站上传地址" : "确认中转站上传"
    for (let i = 0; ; i++) {
      const reply = await send(stage, baseUrl + path, {
        method: "POST",
        headers: { ...headers(apiKey), ...(data ? { "Content-Type": "application/json" } : {}) },
        body: data ? JSON.stringify(data) : undefined,
      })
      const value = await responseJson(reply)
      if (reply.ok) return value
      const pending =
        !data &&
        (reply.status === 425 ||
          (reply.status === 409 && ["media_not_ready", "media_pending"].includes(value?.error?.code)))
      if (i >= 3 || (!pending && reply.status !== 429)) failure(stage, reply.status)
      const delay = Number(reply.headers.get("retry-after"))
      await wait(delay > 0 ? Math.min(10000, delay * 1000) : 500 * 2 ** i, null, { signal })
    }
  }
  if (target.format === "multipart") {
    const form = new FormData()
    const extension =
      {
        "image/jpeg": "jpg",
        "audio/mpeg": "mp3",
        "audio/mp4": "m4a",
        "video/quicktime": "mov",
        "video/x-matroska": "mkv",
      }[source.type] ?? source.type.split("/")[1]
    form.set(target.field, source, "reference." + extension)
    const response = await send("表单上传", new URL(baseUrl).origin + target.path, {
      method: "POST",
      body: form,
      headers:
        target.auth === "none" ? {} : target.auth === "x-api-key" ? { "x-api-key": apiKey } : headers(apiKey),
    })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      failure("表单上传", response.status)
    }
    const value = await responseJson(response)
    let result = value
    for (const key of target.urlPath.split(".")) {
      if (!result || typeof result !== "object" || !Object.hasOwn(result, key))
        invalid("找不到可用的外链字段，请核对中转站返回的 JSON。")
      result = result[key]
    }
    return { url: linkUrl(result, target), expiresAt: expiry(value?.url_expires_at) }
  }
  const ticket = await post("/media/uploads", { size: source.size, content_type: source.type })
  const upload = ticket?.upload
  if (
    typeof ticket?.media_id !== "string" ||
    !/^[\w-]{1,160}$/.test(ticket.media_id) ||
    !["PUT", "POST"].includes(upload?.method)
  )
    invalid("中转站未返回完整的临时上传凭证。")
  expiry(upload.expires_at)
  expiry(ticket.complete_by)
  const signed = new Headers()
  for (const [name, value] of Object.entries(upload.headers ?? {})) {
    if (
      !/^(?:content-type|content-md5|cache-control|if-none-match|x-amz-[\w-]+|x-oss-[\w-]+|x-cos-[\w-]+)$/i.test(
        name,
      )
    )
      continue
    if (typeof value !== "string" || (apiKey?.length >= 6 && value.includes(apiKey)))
      invalid("中转站返回的签名请求头无效。")
    signed.set(name, value)
  }
  if (!signed.has("content-type")) signed.set("content-type", source.type)
  const reply = await send("直传参考素材", linkUrl(upload.url, target), {
    method: upload.method,
    headers: signed,
    body: source,
  })
  await reply.body?.cancel().catch(() => {})
  if (!reply.ok) failure("直传参考素材", reply.status)
  expiry(ticket.complete_by)
  const result = await post("/media/" + ticket.media_id + "/complete")
  if (
    !result ||
    (result.media_id != null && result.media_id !== ticket.media_id) ||
    (result.size != null && result.size !== source.size) ||
    (result.mime_type && result.mime_type !== source.type)
  )
    invalid("中转站确认的文件与本次上传不一致，已停止发送。")
  const assetExpiresAt = expiry(result.expires_at)
  const expiresAt = expiry(result.url_expires_at)
  return { url: linkUrl(result.url, target), expiresAt, assetExpiresAt }
}
