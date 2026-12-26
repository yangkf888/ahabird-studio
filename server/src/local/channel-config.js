import { methodFor, modelMethods, normalizeLibrary } from "./methods/catalog.js"
import { creationDefaults } from "./creation-defaults.js"
import { problem, text, validate } from "./errors.js"

export const lanes = ["text", "vision", "understanding", "audioUnderstanding", "image", "video", "audio", "music"]
const defaultAgent = { maxCalls: 4, history: 12, reasoningEffort: "auto", instructions: "" }
const protocols = ["ahabird", "openai"]
const noControl = (value) => !/[\x00-\x1f\x7f]/.test(value)
function title(value, limit = 60) {
  const cleaned = text(value, limit)
  validate(noControl(cleaned), "名称或模型 ID 不能带控制字符。")
  return cleaned
}
function identity(value) {
  validate(typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value), "渠道或分组标识无效。")
  return value
}
function agentSettings(data = {}) {
  validate(data && typeof data === "object" && !Array.isArray(data))
  const { maxCalls, history, reasoningEffort, instructions } = { ...defaultAgent, ...data }
  validate(Number.isSafeInteger(maxCalls) && maxCalls >= 1 && maxCalls <= 8, "Agent 每轮模型调用上限为 1 至 8 次。")
  validate(Number.isSafeInteger(history) && history >= 0 && history <= 40, "历史消息数量应为 0 至 40。")
  validate(["auto", "low", "medium", "high", "xhigh"].includes(reasoningEffort), "请选择支持的思考强度。")
  validate(typeof instructions === "string" && instructions.length <= 4000, "Agent 指令最多 4000 个字符。")
  return { maxCalls, history, reasoningEffort, instructions: instructions.trim() }
}

export const officialOrigin = "https://api.ahabird.com"
// A legacy installation may have repurposed its initial channel as a relay.
// Never redirect it, or its credentials, to the official service.
export const officialChannel = (c) => c?.id === "default" && c.baseUrl === officialOrigin + "/v1"
export function checkChannelEndpoint(current, next) {
  if (officialChannel(current) && next && !officialChannel(next))
    problem("内置 AhaBird 渠道的服务地址不可修改。请新增渠道接入其他服务。")
}

export function checkEndpoint(raw) {
  let url
  try {
    url = new URL(text(raw, 1024))
  } catch {
    problem("请填写完整的 API 地址。")
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  validate(
    (url.protocol === "https:" || (url.protocol === "http:" && loopback)) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !/[?#\\]/.test(raw),
    "API 地址需使用 HTTPS。本机可用 HTTP，地址中请勿包含密钥或查询参数。",
  )
  return url.origin + (url.pathname.replace(/\/+$/, "") || "/v1")
}

function preferences(data) {
  const defaultSeconds = data.defaultSeconds ?? 5
  validate(
    Number.isSafeInteger(defaultSeconds) && defaultSeconds >= 1 && defaultSeconds <= 60,
    "默认时长应为 1 至 60 秒。",
  )
  const voices = data.voices ?? []
  validate(
    Array.isArray(voices) &&
      voices.length <= 100 &&
      voices.every((v) => typeof v === "string" && /^[a-zA-Z0-9_.-]{1,128}$/.test(v)),
    "最多 100 个音色 ID，仅支持英文、数字、横线、点和下划线。",
  )
  return {
    defaultSeconds,
    creation: creationDefaults(data.creation),
    voices: [...new Set(voices)],
    cloneVoice: data.cloneVoice === true,
    agentTools: data.agentTools !== false,
    agent: agentSettings(data.agent),
  }
}

// Existing installations retain their route identities, including separate endpoints
// with identical URLs. This conversion runs in memory until a settings save.
export function convertLegacy(data) {
  const legacy = (id, name, entry) => ({
    id,
    name,
    baseUrl: entry.baseUrl,
    protocol: entry.protocol,
    groups: [{ id: "key-" + id, name: "默认分组", models: [], apiKey: entry.apiKey, clearKey: entry.clearKey }],
  })
  const primary = legacy("default", data.protocol === "ahabird" ? "AhaBird" : "默认服务", data)
  const channels = [primary]
  const overrideNames = {
    text: "对话",
    image: "图片",
    video: "视频",
    audio: "语音",
    music: "音乐",
    vision: "图片理解",
    understanding: "视频理解",
    audioUnderstanding: "音频理解",
  }
  for (const k of Object.keys(data.overrides ?? {})) validate(lanes.includes(k), "不支持的模型用途。")
  for (const lane of lanes) {
    let channel = primary
    if (data.overrides?.[lane]) {
      channel = legacy("override-" + lane, "独立" + overrideNames[lane], data.overrides[lane])
      channels.push(channel)
    }
    const names = data[lane] ?? []
    validate(Array.isArray(names) && names.length <= 120, "每类最多可配置 120 个选项。")
    const models = channel.groups[0].models
    for (const name of new Set(names.map((x) => title(x, 180)))) {
      const existing = models.find((m) => m.name === name)
      if (existing) existing.kinds.push(lane)
      else models.push({ name, kinds: [lane] })
    }
  }
  return {
    schemaVersion: data.audioUnderstanding === undefined ? 2 : 3,
    ...preferences(data),
    channels,
    defaults: Object.fromEntries(
      lanes.flatMap((lane) => {
        if (!data[lane]?.length) return []
        const channel = channels.find((c) => c.id === "override-" + lane) ?? primary
        return [[lane, { groupId: channel.groups[0].id, model: data[lane][0].trim() }]]
      }),
    ),
  }
}

// Only this allow-list enters SQLite. Credentials, incoming UI flags and
// unrecognised provider metadata are deliberately never spread into it.
export function normalizeConfig(data) {
  validate(
    Array.isArray(data.channels) && data.channels.length > 0 && data.channels.length <= 32,
    "请保留至少一个渠道，最多支持 32 个。",
  )
  // Version 2 used a single explicit group for both video and audio.
  // Migrate its tags and default together; do not invent a video route
  // from a former implicit fallback to a chat model.
  const library = normalizeLibrary(data)
  const combined = data.schemaVersion === 2
  const ids = new Set(),
    groups = new Set()
  let total = 0
  const channels = data.channels.map((channel) => {
    validate(channel && typeof channel === "object")
    const id = identity(channel.id)
    validate(!ids.has(id), "渠道标识重复，请重新添加。")
    ids.add(id)
    validate(protocols.includes(channel.protocol), "请选择支持的模型协议。")
    const format = channel.format ?? "openai"
    validate(["openai", "gemini"].includes(format), "请选择正确的模型列表格式。")
    validate(
      Array.isArray(channel.groups) && channel.groups.length >= 1 && channel.groups.length <= 64,
      "每个渠道需保留 1 至 64 个 Key 分组。",
    )
    return {
      id,
      name: title(channel.name),
      baseUrl: checkEndpoint(channel.baseUrl),
      protocol: channel.protocol,
      format,
      enabled: channel.enabled !== false,
      groups: channel.groups.map((group) => {
        validate(group && typeof group === "object")
        const groupId = identity(group.id)
        validate(!groups.has(groupId), "分组标识重复，请重新添加。")
        groups.add(groupId)
        validate(
          Array.isArray(group.models) && group.models.length <= 2000 && (total += group.models.length) <= 5000,
          "单组最多 2000 个模型，工作空间最多 5000 个模型。",
        )
        const names = new Set()
        return {
          id: groupId,
          name: title(group.name),
          enabled: group.enabled !== false,
          models: group.models.map((model) => {
            validate(model && typeof model === "object")
            const name = title(model.name, 180)
            validate(!names.has(name), "同一个 Key 分组中不要重复添加模型，可为同一模型勾选多种用途。")
            names.add(name)
            validate(
              Array.isArray(model.kinds) && model.kinds.length > 0 && model.kinds.every((k) => lanes.includes(k)),
              "请为每个模型选择至少一种用途。",
            )
            const kinds = new Set(model.kinds)
            if (combined && kinds.has("understanding")) kinds.add("audioUnderstanding")
            return { name, kinds: [...kinds], ...modelMethods(model, kinds, library) }
          }),
        }
      }),
    }
  })
  const defaults = {}
  for (const [kind, ref] of Object.entries(data.defaults ?? {})) {
    validate(lanes.includes(kind) && ref && typeof ref === "object", "默认模型配置不正确。")
    const groupId = identity(ref.groupId),
      model = title(ref.model, 180)
    validate(
      channels.some(
        (c) =>
          c.enabled &&
          c.groups.some(
            (g) =>
              g.enabled && g.id === groupId && g.models.some((m) => m.name === model && m.kinds.includes(kind)),
          ),
      ),
      "默认模型已被禁用或移除，请重新选择。",
    )
    defaults[kind] = { groupId, model }
  }
  if (combined && defaults.understanding && !defaults.audioUnderstanding)
    defaults.audioUnderstanding = { ...defaults.understanding }
  return {
    schemaVersion: 3,
    channels,
    defaults,
    ...preferences(data),
    ...(library.callProfiles.length ? { callProfiles: library.callProfiles } : {}),
    ...(library.hiddenMethods.length ? { hiddenMethods: library.hiddenMethods } : {}),
  }
}

export function activeRoutes(config) {
  const routes = Object.fromEntries(lanes.map((kind) => [kind, []]))
  for (const channel of config.channels)
    if (channel.enabled) {
      for (const group of channel.groups)
        if (group.enabled) {
          for (const m of group.models)
            for (const lane of m.kinds)
              routes[lane].push({ channel, group, model: m.name, callMethod: methodFor(config, channel, m, lane) })
        }
    }
  for (const lane of lanes) {
    const ref = config.defaults[lane]
    if (!ref) continue
    const list = routes[lane]
    const index = list.findIndex((entry) => entry.group.id === ref.groupId && entry.model === ref.model)
    if (index > 0) list.unshift(...list.splice(index, 1))
  }
  if (!routes.vision.length) routes.vision = routes.text
  if (!routes.audioUnderstanding.length) routes.audioUnderstanding = routes.text
  return routes
}

export function readKey(value) {
  const secret = text(value, 4096)
  validate(noControl(secret) && /^[\x21-\x7e]+$/.test(secret), "API Key 中不能包含空白或特殊控制字符。")
  return secret
}

export function incomingKeys(raw, next, old, secrets) {
  const changes = new Map()
  for (const [i, channel] of next.channels.entries()) {
    const prior = old?.channels.find((c) => c.id === channel.id && c.baseUrl === channel.baseUrl)
    for (const [j, group] of channel.groups.entries()) {
      const input = raw.channels[i].groups[j]
      if (input.apiKey) changes.set(group.id, readKey(input.apiKey))
      else if (!input.clearKey && prior?.groups.some((g) => g.id === group.id) && secrets.has(group.id))
        changes.set(group.id, secrets.get(group.id))
    }
  }
  return changes
}
