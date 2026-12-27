import { runAgent } from "./agent.js"
import { authHeaders, channelMethod, requestUrl, checkRequest } from "./methods/catalog.js"
import { prepareReferences } from "./methods/references.js"
import { initialMessages, textAdapter } from "./methods/text.js"
import { mediaBody, imageItems, audioItem } from "./methods/media.js"
import { transform } from "./methods/scripts.js"
import { setTimeout as wait } from "node:timers/promises"
import { isLocal } from "./models.js"
import { problem, validate } from "./errors.js"
import { uploadLimit } from "./library.js"

function checkMediaLink(raw, base) {
  let url
  try {
    url = new URL(raw)
  } catch {
    problem("服务未返回可用的媒体地址。", 502)
  }
  const own = new URL(base)
  const external =
    url.protocol === "https:" &&
    !isLocal(url.href) &&
    !url.hostname.startsWith("[") &&
    !/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) &&
    !/(?:^|\.)(?:localhost|local|internal|home)$/i.test(url.hostname)
  if ((url.origin !== own.origin && !external) || url.username || url.password)
    problem("媒体地址无法安全使用。", 502)
  return url
}

async function bytes(response, maximum = uploadLimit) {
  if (!response.ok) problem("服务返回 HTTP " + response.status + "，请检查模型、参数或密钥。", 422)
  return readBoundedBody(response, maximum)
}
async function readBoundedBody(response, maximum) {
  if (Number(response.headers.get("content-length")) > maximum) problem("上游返回内容超过接收上限。", 413)
  let size = 0
  const buffers = []
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > maximum) problem("上游返回内容超过接收上限。", 413)
    buffers.push(chunk)
  }
  return Buffer.concat(buffers)
}
// Only a matching size and a known tier can affect the public message. Never
// pass a provider body (which can include request IDs or keys) to the canvas.
async function checkImageSizeRejection(response, requested) {
  if (![400, 422].includes(response.status) || !requested || requested === "auto") return
  let body
  try {
    body = (await readBoundedBody(response, 16 * 1024)).toString("utf8")
  } catch {
    return // Fall back to the normal HTTP error.
  }
  let message = body
  try {
    const value = JSON.parse(body)
    message = value?.error?.message ?? value?.message ?? value?.error ?? value
  } catch {
    // Some gateways return the rejection as plain text.
  }
  if (typeof message !== "string") return
  const match =
    /Image size ["']?(\d{2,4}x\d{2,4})["']? \(([12348]K) tier\) is not supported by any account in this group\b/i.exec(
      message,
    )
  if (match && match[1].toLowerCase() === requested)
    problem(
      "生成失败：当前分组不支持 " +
        requested.replace("x", " × ") +
        " px（服务商判为 " +
        match[2].toUpperCase() +
        "）。请调整图片分辨率或选择支持该尺寸的分组。",
      422,
      "STUDIO_IMAGE_SIZE_UNSUPPORTED",
    )
}
async function json(response, apiKey) {
  const buffer = await bytes(response, 128 * 1024 * 1024)
  try {
    const result = JSON.parse(buffer.toString("utf8"))
    if (apiKey?.length >= 8 && upstreamValue(result, apiKey)) problem("上游返回了敏感凭据，已中止处理。", 502)
    return result
  } catch (error) {
    if (error.name === "StudioError") throw error
    problem("服务返回了无法读取的数据。", 502)
  }
}
function decode(data) {
  validate(typeof data === "string" && data.length > 0 && data.length <= 174762668, "媒体内容无效或过大。")
  return Buffer.from(data.replace(/^data:[^,]+;base64,/, ""), "base64")
}

function upstreamValue(data, value) {
  if (typeof data === "string") return data === value || data.includes(value)
  if (!data || typeof data !== "object") return false
  return Object.values(data).some((part) => upstreamValue(part, value))
}
const failed = new Set(["error", "failed", "cancelled", "canceled", "expired", "rejected"])
const completed = new Set(["completed", "succeeded", "success", "done"])
function videoResult(data) {
  const value = data.result ?? data
  if (typeof value === "string") return { url: value }
  return {
    url: value.video_url || value.url || value.data?.url || value.output?.url || value.content?.video_url,
    b64_json: value.b64_json,
  }
}

export function createProvider(request = fetch, { pollMs = 3000, objectStorage } = {}) {
  async function execute(plan, connection, files, options = {}) {
    const { baseUrl, protocol, apiKey, model } = connection
    const method = connection.callMethod ?? channelMethod(protocol, plan.lane ?? plan.kind)
    const { signal, onSubmitted, remoteId } = options
    const timeout = AbortSignal.timeout(30 * 60 * 1000)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    const send = (url, init = {}) => request(url, { ...init, redirect: "manual", signal: combined })
    const transfer = plan.referenceUpload
    const { refs, form, scriptContext, scrub, encode } = prepareReferences(
      plan,
      files,
      method,
      objectStorage,
      combined,
    )
    const phase = files.length && method.paths.edit ? "edit" : "create"
    async function call(step, body, taskId, onSend) {
      const url = requestUrl(connection, method, step, taskId)
      const submitting = body !== undefined
      let payload
      if (submitting) {
        const custom = await transform(method, "build", scriptContext(model, body, step), combined)
        checkRequest(method, custom ?? body, model, plan.outputSettings?.imageCount)
        payload = await encode(custom ?? body)
        if (transfer) objectStorage.checkVersion(transfer.version, transfer.modelsVersion)
      }
      combined.throwIfAborted()
      onSend?.()
      return send(url, {
        method: submitting ? "POST" : "GET",
        headers: {
          ...authHeaders(apiKey, method),
          ...(submitting && !form ? { "Content-Type": "application/json" } : {}),
        },
        body: payload,
      })
    }
    async function parse(response, step = phase, taskId) {
      const raw = await json(response, apiKey)
      const parsed = await transform(
        method,
        "parse",
        { phase: step, model, kind: method.type, taskId, response: raw },
        combined,
      )
      return { raw, parsed }
    }
    async function download(raw, depth = 0) {
      if (depth > 4) problem("媒体地址重定向次数过多。", 502)
      if (raw.startsWith("data:")) return decode(raw)
      const url = checkMediaLink(raw, baseUrl)
      // Downloads, including redirects, never receive the model credential.
      const response = await send(url)
      if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
        return download(new URL(response.headers.get("location"), url).href, depth + 1)
      }
      return bytes(response)
    }
    async function mediaBuffer(item, raw, custom) {
      const data = typeof item === "string" ? { url: item } : item
      if (data?.b64_json) return decode(data.b64_json)
      const url = data?.url
      if (typeof url !== "string" || !url) return null
      if (custom && !url.startsWith("data:"))
        validate(upstreamValue(raw, url), "脚本只能返回服务实际提供的媒体地址。")
      return download(url)
    }
    async function chat() {
      const adapter = textAdapter(method, model, refs)
      let turn = 0
      return runAgent(
        plan,
        files,
        initialMessages(plan, refs, connection, method),
        async (history, tools) => {
          const index = ++turn
          options.onModelStep?.(index, "preparing")
          const payload = adapter.build(history, tools, plan.reasoningEffort)
          const { raw, parsed } = await parse(
            await call(phase, payload, undefined, () => options.onModelStep?.(index, "running")),
          )
          if (plan.kind === "stage" || plan.kind === "writing_chat") {
            const reason =
              raw?.choices?.[0]?.finish_reason ??
              raw?.stop_reason ??
              raw?.candidates?.[0]?.finishReason ??
              raw?.incomplete_details?.reason
            if (
              raw?.status === "incomplete" ||
              [
                "length",
                "max_tokens",
                "max_output_tokens",
                "MAX_TOKENS",
                "model_context_window_exceeded",
              ].includes(reason)
            )
              problem(
                "模型在完成文稿前达到输出上限。本步未采用，已保留之前的成果。请缩小范围或换用支持更长输出的模型。",
                422,
                "STUDIO_WRITING_TRUNCATED",
              )
          }
          const reply = scrub(
            typeof parsed === "string" ? { content: parsed } : (parsed ?? adapter.parse(raw)),
          )
          options.onModelStep?.(index, "returned")
          return reply
        },
        options.onProgress,
        options.jobId,
      )
    }
    const payload = () => mediaBody(method, model, plan, refs, form, options.boundVoice)
    async function image() {
      const response = await call(phase, payload())
      if (!response.ok) await checkImageSizeRejection(response, plan.imageSize)
      const { raw, parsed } = await parse(response)
      const items =
        parsed === null ? imageItems(method, raw) : Array.isArray(parsed) ? parsed : (parsed?.data ?? [parsed])
      if (!Array.isArray(items) || !items.length) problem("服务没有返回图片，请核对模型和调用方式。", 502)
      const media = []
      for (const item of items.slice(0, plan.outputSettings?.imageCount ?? 1)) {
        const buffer = await mediaBuffer(item, raw, parsed !== null)
        validate(buffer, "未收到可用的图片文件。")
        media.push({ buffer, mime: "image/png" })
      }
      return { media }
    }
    async function video() {
      let task = remoteId
      const result = (buffer) => ({ media: [{ buffer, mime: "video/mp4" }] })
      async function finish(data, raw, custom) {
        const buffer = await mediaBuffer(videoResult(data), raw, custom)
        if (buffer) return result(buffer)
        validate(method.paths.content && task, "任务已结束，但未返回视频地址或配置下载路径。")
        const response = await call("content", undefined, task)
        if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
          const location = new URL(
            response.headers.get("location"),
            requestUrl(connection, method, "content", task),
          ).href
          return result(await download(location))
        }
        return result(await bytes(response))
      }
      if (!task) {
        const response = await call(phase, payload())
        if (response.headers.get("content-type")?.startsWith("video/")) return result(await bytes(response))
        const { raw, parsed } = await parse(response)
        const start = parsed ?? raw
        const status = String(start.status ?? "").toLowerCase()
        if (failed.has(status)) problem("上游未能创建视频任务，请核对模型和参数。", 422)
        task = start.id ?? start.task_id ?? start.taskId
        if (typeof task === "number" && Number.isSafeInteger(task)) task = String(task)
        if (task != null) {
          validate(
            typeof task === "string" &&
              task.trim() &&
              task.length <= 600 &&
              !/[\x00-\x1f\x7f]/.test(task) &&
              (!apiKey || !task.includes(apiKey)),
            "视频服务返回的任务标识无效，请先核对服务商记录。",
          )
          onSubmitted?.(task)
        }
        if (completed.has(status) || (!task && videoResult(start).url)) return finish(start, raw, parsed !== null)
        if (!task) problem("视频服务未提供任务 ID，请先核对上游记录，避免重复提交。", 502)
      }
      for (let i = 0; i < 600; i++) {
        const { raw, parsed } = await parse(await call("poll", undefined, task), "poll", task)
        const data = parsed ?? raw
        const status = String(data.status ?? "").toLowerCase()
        if (failed.has(status)) problem("上游视频任务未完成，请检查输入和服务商记录。", 422)
        if (completed.has(status)) return finish(data, raw, parsed !== null)
        if (
          !status ||
          (parsed !== null && !["pending", "queued", "running", "processing", "in_progress"].includes(status))
        )
          problem("无法识别上游任务状态，请核对查询接口或脚本。可按原任务继续查询。", 502)
        await wait(pollMs, null, { signal: combined })
      }
      problem("视频查询超时，可按原任务继续查询，无需重复生成。", 504)
    }
    async function audio() {
      const response = await call(phase, payload())
      const mime = response.headers.get("content-type") || ""
      if (
        mime.startsWith("audio/") ||
        mime.startsWith("application/octet-stream") ||
        (plan.kind === "audio" && method.base === "openai-audio" && !/json/.test(mime))
      )
        return { media: [{ buffer: await bytes(response), mime: "audio/mpeg" }] }
      const { raw, parsed } = await parse(response)
      const buffer = await mediaBuffer(parsed ?? audioItem(method, raw), raw, parsed !== null)
      validate(buffer, "该接口未交付可用的音频，请检查音频协议。")
      return { media: [{ buffer, mime: "audio/mpeg" }] }
    }
    try {
      if (plan.kind === "image") return await image()
      if (plan.kind === "video") return await video()
      if (plan.kind === "audio" || plan.kind === "music") return await audio()
      return await chat()
    } catch (e) {
      if (e.name === "StudioError") throw e
      if (combined.aborted) problem("连接已停止，请先核对服务商任务状态。", 408)
      problem("模型服务连接中断。请先核对上游任务，避免重复生成。", 502)
    }
  }
  return { execute }
}
