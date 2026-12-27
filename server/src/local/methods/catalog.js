// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { createHash } from "node:crypto"
import { validate, text } from "../errors.js"
import { inheritedTextMethod } from "../../shared/text-protocol.js"

export const callType = (lane) =>
  ["vision", "understanding", "audioUnderstanding"].includes(lane) ? "text" : lane
const make = (id, type, name, description, create, options = {}) => {
  const { edit, poll, content, auth = "bearer", references = "inline", defaults = [] } = options
  return Object.freeze({
    id,
    type,
    name,
    description,
    base: id,
    source: "builtin",
    auth,
    references,
    defaults,
    paths: { create, ...(edit && { edit }), ...(poll && { poll }), ...(content && { content }) },
  })
}
const both = ["ahabird", "openai"]
const images = "/v1/images/generations"
const edit = "/v1/images/edits"
const chat = "/v1/chat/completions"
const responses = "/v1/responses"
const gemini = "/v1beta/models/{model}:generateContent"
const fileAPI = { poll: "/v1/videos/{id}", content: "/v1/videos/{id}/content" }

export const builtins = Object.freeze([
  make("ahabird-image", "image", "AhaBird 统一生图协议", "参考图使用已确认的上传通道，按图片外链提交。", images, {
    edit,
    references: "ahabird",
    defaults: ["ahabird"],
  }),
  make(
    "openai-image",
    "image",
    "Images 协议生图",
    "标准图片接口。编辑使用文件表单，或按上传设置发送 JSON。",
    images,
    { edit, references: "auto", defaults: ["openai"] },
  ),
  make(
    "openai-chat-image",
    "image",
    "Chat Completions 协议生图",
    "适合通过对话接口返回图片或 Markdown 图片的中转站。",
    chat,
  ),
  make(
    "openai-responses-image",
    "image",
    "Responses 协议生图",
    "需要主模型支持 image_generation 工具。",
    responses,
  ),
  make("gemini-image", "image", "Gemini 协议生图", "使用原生多模态接口，参考图随请求内联。", gemini, {
    auth: "x-goog-api-key",
  }),
  make(
    "extra-body-image",
    "image",
    "Images 扩展生图（extra_body）",
    "文生图和参考图都使用 generations，参考图放在 extra_body。",
    images,
  ),
  make("grok-image", "image", "Grok 协议生图", "使用 JSON 提交单图或多图编辑，支持自动、低和中画质。", images, {
    edit,
  }),
  make("ahabird-video", "video", "AhaBird 统一视频协议", "JSON 提交，支持首尾帧及多模态参考。", "/v1/videos", {
    ...fileAPI,
    references: "ahabird",
    defaults: ["ahabird"],
  }),
  make(
    "openai-video",
    "video",
    "Videos 协议视频",
    "标准文件表单支持单张参考图。可另存修改创建和轮询逻辑。",
    "/v1/videos",
    { ...fileAPI, references: "auto", defaults: ["openai"] },
  ),
  make("openai-chat-text", "text", "Chat Completions 协议文本", "对话、写作、素材理解和 Agent 工具调用。", chat, {
    references: "channel",
    defaults: both,
  }),
  make("openai-text", "text", "Responses 协议文本", "使用 input 和 function_call，支持文本与图片。", responses),
  make("gemini-text", "text", "Gemini 协议文本", "原生 generateContent，媒体作为 inlineData 发送。", gemini, {
    auth: "x-goog-api-key",
  }),
  make(
    "anthropic-text",
    "text",
    "Messages 协议文本",
    "Anthropic 原生消息接口，支持文本、图片和工具调用。",
    "/v1/messages",
    { auth: "x-api-key" },
  ),
  make("inline-chat-text", "text", "Chat Completions 文本（内联素材）", "通过对话接口提交文本、内联素材和工具请求。", chat),
  make("openai-audio", "audio", "Speech 协议语音", "语音合成，接收音频文件。", "/v1/audio/speech", {
    defaults: both,
  }),
  make("openai-chat-audio", "audio", "Chat Completions 协议语音", "从对话回复中读取音频数据或地址。", chat),
  make("openai-music", "music", "音乐生成接口", "接收音频文件、音频地址或 Base64。", "/v1/music/generations", {
    defaults: both,
  }),
])
// Two v0.2.2 template IDs were renamed. Match only those persisted IDs when
// reading settings or script packs. Always emit the current, protocol-based ID.
const previousTemplateIds = new Map([
  ["40268bf9963d8dd1d43d7e36269d35e1366add854463dceda01c52c8816cf7e5", "extra-body-image"],
  ["a090d30f27463ba61d99fbcc6ee4216f86956a37ba38d4c891dd5b3420a22d5b", "inline-chat-text"],
])
const byId = new Map(builtins.map((m) => [m.id, m]))
export const builtin = (id) => byId.get(id)
export function savedTemplate(id) {
  const current = builtin(id)
  if (current || typeof id !== "string" || id.length > 64 || id.startsWith("cm_")) return current
  return builtin(previousTemplateIds.get(createHash("sha256").update(id).digest("hex")))
}
export const channelMethod = (protocol, lane) =>
  builtins.find((item) => item.type === callType(lane) && item.defaults.includes(protocol))
const authModes = ["bearer", "x-api-key", "x-goog-api-key", "api-key", "token"]
const plain = (v) =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
// Validate the fields with a known meaning in Studio templates. A custom
// upstream may use other names, so only trusted transformations should be used.
export function checkRequest(method, body, model, count) {
  validate(body && typeof body === "object" && !Array.isArray(body), "调用脚本的 build 应返回请求对象。")
  if (body.model != null) validate(body.model === model, "脚本不能替换本次已确认的模型。")
  if (method.type === "image" && body.n != null) {
    const n = Number(body.n)
    validate(Number.isSafeInteger(n) && n >= 1 && n <= (count ?? 1), "脚本不能请求超过本次确认数量的图片。")
  }
}

const clean = (v, max) => {
  const s = text(v, max)
  validate(!/[\x00-\x1f\x7f]/u.test(s), "调用方式名称含有控制字符。")
  return s
}

function pathTemplate(value, phase) {
  const s = clean(value, 380)
  const [path, query, ...rest] = s.split("?")
  // Only relative API paths. Neither an origin nor unreviewed query values
  // (notably embedded keys) can come from a script.
  validate(
    !rest.length &&
      /^\/[a-zA-Z0-9._:{}~-]+(?:\/[a-zA-Z0-9._:{}~-]+)*$/u.test(path) &&
      !path.split("/").some((part) => part === "." || part === "..") &&
      !/[{}]/.test(s.replaceAll("{model}", "").replaceAll("{id}", "")) &&
      (query === undefined || query.split("&").every((part) => /^[a-zA-Z][\w.-]*=\{(?:id|model)\}$/u.test(part))),
    "调用路径应以 / 开头，仅支持同一渠道的路径及 {model}、{id} 占位符。",
  )
  const remote = phase === "poll" || phase === "content"
  validate(remote === s.includes("{id}"), remote ? "查询和结果路径需包含 {id}。" : "提交路径不能包含 {id}。")
  return s
}
export function normalizeMethod(raw) {
  validate(plain(raw), "无法读取调用方式。")
  const base = savedTemplate(raw.base)
  validate(base && raw.type === base.type, "调用方式的模板与模型用途不匹配。")
  validate(typeof raw.id === "string" && /^cm_[a-zA-Z0-9_-]{1,72}$/u.test(raw.id), "调用方式标识无效。")
  const paths = {}
  validate(
    plain(raw.paths) && raw.paths.create && Object.keys(raw.paths).every((k) => Object.hasOwn(base.paths, k)),
    "请检查提交与查询路径。",
  )
  for (const key of Object.keys(base.paths)) {
    if (key === "content" && !raw.paths[key]) continue
    paths[key] = pathTemplate(raw.paths[key], key)
  }
  const auth = raw.auth ?? base.auth
  const references = raw.references ?? base.references
  validate(authModes.includes(auth), "请选择支持的鉴权方式。")
  const media = base.type === "image" || base.type === "video"
  validate(
    references === base.references || (media && ["file", "url", "inline"].includes(references)),
    "参考素材的传输方式不受支持。",
  )
  const script = raw.script ?? ""
  validate(
    typeof script === "string" && Buffer.byteLength(script) <= 32768 && !script.includes("\0"),
    "每份调用脚本最多 32 KiB。",
  )
  const description = raw.description ?? ""
  validate(typeof description === "string" && description.length <= 400, "调用说明最多 400 字。")
  const name = clean(raw.name, 60)
  // An exported built-in can retain its old default label. Keep user names.
  const oldLabel = raw.base !== base.id &&
    name.toLowerCase() === raw.base.split("-")[0] + (base.type === "image" ? " 协议生图" : " 协议文本")
  const source = raw.source === "plugin" ? "plugin" : "custom"
  const result = {
    id: raw.id,
    name: oldLabel ? base.name : name,
    description: description.trim(),
    source,
    base: base.id,
    type: base.type,
    paths,
    auth,
    references,
    script: script.trim(),
  }
  validate(
    !/(?:\bsk-[a-zA-Z0-9_-]{16,}|\bBearer\s+\S{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/iu.test(
      [raw.id, name, description, ...Object.values(paths), script].join("\n"),
    ),
    "请勿在脚本中保存凭据，请使用分组的 API Key。",
  )
  return result
}

export function normalizeLibrary(data) {
  const list = data.callProfiles ?? []
  validate(Array.isArray(list) && list.length <= 128, "最多可保留 128 份插件与自定义脚本。")
  const callProfiles = list.map(normalizeMethod)
  validate(new Set(callProfiles.map((m) => m.id)).size === list.length, "检测到重复的调用方式标识。")
  validate(Buffer.byteLength(JSON.stringify(callProfiles)) <= 2 * 1024 * 1024, "调用脚本合计不能超过 2 MiB。")
  const hidden = data.hiddenMethods ?? []
  validate(Array.isArray(hidden), "隐藏的调用方式无效。")
  const hiddenIds = hidden.map((id) => {
    const method = savedTemplate(id)
    validate(method, "隐藏的调用方式无效。")
    return method.id
  })
  return { callProfiles, hiddenMethods: [...new Set(hiddenIds)] }
}
export function modelMethods(model, kinds, library) {
  if (model.methods == null) return {}
  validate(plain(model.methods), "模型调用方式格式不正确。")
  const methods = {}
  for (const [lane, id] of Object.entries(model.methods)) {
    const entry = savedTemplate(id) ?? library.callProfiles.find((m) => m.id === id)
    validate(
      kinds.has(lane) && entry && entry.type === callType(lane) && !library.hiddenMethods.includes(entry.id),
      "模型绑定的调用方式不可用或与用途不匹配，请重新选择。",
    )
    methods[lane] = entry.id
  }
  return Object.keys(methods).length ? { methods } : {}
}
export function methodFor(config, channel, model, lane) {
  const id = model.methods?.[lane]
  if (!id) {
    const inherited = inheritedTextMethod(channel, model.name, lane)
    return inherited && !config.hiddenMethods?.includes(inherited)
      ? builtin(inherited)
      : channelMethod(channel.protocol, lane)
  }
  const method = builtin(id) ?? config.callProfiles?.find((m) => m.id === id)
  validate(method && method.type === callType(lane), "请选择有效的调用方式。")
  return method
}
export function requestUrl(connection, method, phase, id) {
  const path = method.paths[phase]
  validate(path, "当前调用方式没有配置该请求路径。")
  const model = method.base.startsWith("gemini-") ? connection.model.replace(/^models\//u, "") : connection.model
  const esc = (value) => {
    validate(typeof value === "string" && !!value && value !== "." && value !== "..", "模型或任务标识无效。")
    return encodeURIComponent(value)
  }
  const value = path.replace(/\{(model|id)\}/gu, (_, key) => esc(key === "id" ? id : model))
  const base = connection.baseUrl.replace(/\/+$/u, "")
  // /v1 denotes the configured compatible base, which can be a proxy subpath.
  // Native protocols replace only the terminal API version.
  const url = value.startsWith("/v1/")
    ? base + value.slice(3)
    : base.replace(/\/v1(?:beta(?:\/openai)?)?$/u, "") + value
  validate(new URL(url).origin === new URL(base).origin, "调用方式不可更改渠道地址。")
  return url
}
export const authHeaders = (key, method) => {
  const h = method.base === "anthropic-text" ? { "anthropic-version": "2023-06-01" } : {}
  if (!key) return h
  if (method.auth === "bearer" || method.auth === "token")
    return { ...h, Authorization: (method.auth === "bearer" ? "Bearer " : "Token ") + key }
  validate(authModes.includes(method.auth))
  return { ...h, [method.auth]: key }
}

export function imageOptions({ base }) {
  const single = ["openai-chat-image", "openai-responses-image", "gemini-image", "extra-body-image"].includes(base)
  const full = ["ahabird-image", "openai-image", "openai-responses-image"].includes(base)
  return {
    count: single ? 1 : 8,
    quality: full
      ? ["auto", "low", "medium", "high"]
      : base === "grok-image"
        ? ["auto", "low", "medium"]
        : ["auto"],
    transparent: full,
  }
}

// Fail known incompatibilities before any upload or billable request.
export function validateInvocation(method, plan, files) {
  const { base, type } = method
  if (type === "text" && ["openai-text", "anthropic-text"].includes(base))
    validate(
      files.every((f) => f.type === "image"),
      "此文本协议只接收文字和图片，请为视频或音频理解选择其他调用方式。",
    )
  if (type === "image") {
    const { imageCount, imageQuality, imageTransparentBackground } = plan.outputSettings
    const supported = imageOptions(method)
    validate(imageCount <= supported.count, "此调用方式每次只提交一张图片，请将数量改为 1。")
    const quality = imageQuality || plan.imageValues?.quality
    if (!supported.transparent) {
      validate(!imageTransparentBackground, "此调用方式不支持指定透明背景。")
      validate(
        !quality || supported.quality.includes(quality),
        base === "grok-image" ? "Grok 生图仅支持自动、低和中画质。" : "此调用方式仅支持自动画质。",
      )
    }
  }
  if (base === "openai-chat-audio") validate(!plan.voice.startsWith("cloned:"), "聊天语音不支持自定义音色。")
}
