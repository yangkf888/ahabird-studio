import { ratios, resolutions, speechRates, visualDefaults } from "./creation-defaults.js"
import { builtins, imageOptions } from "./methods/catalog.js"
import { connectedChannel } from "./channel-launch.js"
import { createSettingsTransfer } from "./settings-transfer.js"
import { readFileSync } from "node:fs"
const voices31 = JSON.parse(readFileSync(new URL("../shared/qwen-tts-voice-ids-3.1.json", import.meta.url), "utf8"))
import { createHash, randomUUID } from "node:crypto"
import { problem, validate } from "./errors.js"
import {
  activeRoutes,
  officialOrigin,
  officialChannel,
  checkChannelEndpoint,
  checkEndpoint,
  convertLegacy,
  incomingKeys,
  lanes,
  normalizeConfig,
  readKey,
} from "./channel-config.js"
export { checkEndpoint }

const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 24)
const route = (kind, { model, channel, group }) => {
  // Preserve the previous route keys for migrated rows. New groups are stable
  // across reordering and renaming, but never cross an endpoint or protocol.
  const legacy =
    group.id === "key-" + channel.id &&
    (channel.id === "default" ||
      channel.id === "override-" + kind ||
      (["vision", "understanding", "audioUnderstanding"].includes(kind) && channel.id === "override-text"))
  return (
    "msr_" +
    hash(
      legacy
        ? [kind, model, channel.baseUrl]
        : [kind, model, channel.baseUrl, channel.protocol, channel.id, group.id],
    )
  )
}
const ui = (control, label) => ({ control, label })
const prompt = (path = "prompt", label = "提示词") => ({
  path,
  type: "string",
  required: true,
  min: 1,
  max: 20000,
  ui: ui("prompt", label),
})
const select = (path, label, values, value = values[0]) => ({
  path,
  type: "enum",
  required: true,
  default: value,
  enum: values,
  ui: ui("select", label),
})
const toggle = (path, label, value) => ({
  path,
  type: "boolean",
  required: true,
  default: value,
  ui: ui("toggle", label),
})
const assets = (type, max) => ({
  path: "references." + type + "s",
  type: "asset_list",
  required: true,
  default: [],
  min: 0,
  max,
  itemKind: type,
  unique: true,
  ui: ui("asset_picker", { image: "参考图", audio: "参考音频", video: "参考视频" }[type]),
})
function capability(inputContractVersion, fields, constraints = []) {
  const schema = { schemaVersion: "model-capability.v1", inputContractVersion, fields, constraints }
  return { contractVersion: "mcv1." + hash(schema), schema }
}
function capabilityFor(kind, model, config, method) {
  if (kind === "image") {
    const supported = imageOptions(method)
    const initial = visualDefaults(config.creation, "image", { ratio: "16:9", resolution: "2K" })
    return capability("image.v1", [
      prompt(),
      select("aspectRatio", "比例", ratios, initial.ratio),
      select("resolution", "分辨率", resolutions.image, initial.resolution),
      select("outputFormat", "格式", ["png"]),
      {
        path: "outputCount",
        type: "integer",
        required: true,
        default: 1,
        min: 1,
        max: supported.count,
        step: 1,
        ui: ui("number", "图片数量"),
      },
      select("quality", "画质", supported.quality),
      ...(supported.transparent ? [select("background", "背景", ["opaque", "transparent"])] : []),
      assets("image", 16),
    ])
  }
  if (kind === "video") {
    const initial = visualDefaults(config.creation, "video", { ratio: "16:9", resolution: "720p" })
    return capability(
      "video.v1",
      [
        prompt(),
        select("aspectRatio", "比例", ratios, initial.ratio),
        select("resolution", "分辨率", resolutions.video, initial.resolution),
        {
          path: "durationSeconds",
          type: "integer",
          required: true,
          default: config.defaultSeconds,
          min: 1,
          max: 60,
          step: 1,
          ui: ui("number", "时长"),
        },
        select("referenceMode", "参考模式", [
          "none",
          "first_frame",
          "first_last_frame",
          "multimodal",
          "video_reference",
        ]),
        toggle("generateAudio", "音频", true),
        toggle("watermark", "水印", false),
        assets("image", 9),
        assets("video", 3),
        assets("audio", 3),
      ],
      [
        { kind: "sum_max", paths: ["references.images", "references.videos", "references.audios"], max: 15 },
        { kind: "requires_non_empty", ifPath: "references.audios", thenPath: "references.images" },
        {
          kind: "forbid_non_empty_when",
          when: { path: "referenceMode", op: "eq", value: "none" },
          paths: ["references.images", "references.videos", "references.audios"],
        },
        {
          kind: "count_when",
          when: { path: "referenceMode", op: "eq", value: "first_last_frame" },
          path: "references.images",
          min: 2,
          max: 2,
        },
      ],
    )
  }
  if (kind === "audio") {
    const voices = config.voices.length
      ? config.voices
      : /qwen/i.test(model)
        ? voices31
        : ["alloy", "ash", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer"]
    return capability("speech.v1", [
      prompt("text", "合成文本"),
      {
        ...select("voice", "音色", voices),
        allowCustomVoices: config.cloneVoice === true,
      },
      select("rate", "语速", speechRates, config.creation.speechRate),
      {
        path: "instruction",
        type: "string",
        required: false,
        min: 0,
        max: 1000,
        ui: ui("prompt", "表达指令"),
      },
    ])
  }
}
const labels = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "语音",
  music: "音乐",
  vision: "图片理解",
  understanding: "视频理解",
  audioUnderstanding: "音频理解",
}
export const defaultSettings = {
  baseUrl: officialOrigin,
  protocol: "ahabird",
  text: [],
  image: [],
  video: [],
  audio: [],
  music: [],
  vision: [],
  cloneVoice: false,
  understanding: [],
  voices: [],
  defaultSeconds: 5,
  agentTools: true,
}
const sceneKinds = {
  "agent.text": "text",
  "agent.vision": "vision",
  "agent.video": "understanding",
  "agent.audio": "audioUnderstanding",
  "canvas.image": "image",
  "canvas.video": "video",
  "canvas.audio": "audio",
  "canvas.music": "music",
}
function buildRoutes(config) {
  const entries = activeRoutes(config)
  return Object.fromEntries(
    lanes.map((kind) => [kind, entries[kind].map((entry) => ({ ...entry, routeKey: route(kind, entry) }))]),
  )
}
function modelLabel({ channel, group }) {
  return channel.name + " / " + group.name
}
function catalogFor(config, routes) {
  const scenes = {}
  for (const [sceneKey, kind] of Object.entries(sceneKinds)) {
    const entries = routes[kind]
    if (!entries.length) continue
    const textLane = sceneKey.startsWith("agent.")
    const identities = new Set(entries.map((r) => r.group.id))
    const names = new Set()
    const options = entries.map((entry, index) => {
      const { model, routeKey } = entry
      const full =
        identities.size > 1 || config.channels.length > 1 || config.channels[0].groups.length > 1
          ? model + " · " + modelLabel(entry)
          : model
      const label = names.has(full) ? full + " · " + (index + 1) : full
      names.add(label)
      const metadata = {
        image: { generationTool: "wbt_19", modelProfile: "ip_configured_image_v1" },
        video: { generationTool: "wbt_04", modelProfile: "vp_configured_video_v1" },
        audio: { generationTool: "wbt_22", modelProfile: "ap_speech_31_v1" },
        music: { generationTool: "wbt_23", modelProfile: "ap_music_v1" },
      }
      return {
        bindingId: routeKey,
        routeKey,
        model: routeKey,
        label,
        generationLabel: label,
        providerId: "",
        providerLabel: "",
        credentialLabel: "",
        badgeText: null,
        capabilityTags: [],
        description: entry.callMethod.name,
        isDefault: index === 0,
        ...metadata[kind],
        modelCapability: capabilityFor(
          kind,
          model,
          {
            ...config,
            cloneVoice: config.cloneVoice && index === 0,
          },
          entry.callMethod,
        ),
      }
    })
    const first = options[0]
    scenes[sceneKey] = {
      sceneKey,
      sceneName: labels[kind],
      sceneGroup: sceneKey.split(".")[0],
      sceneType: textLane ? "fixed" : "selectable",
      visibleToUser: !textLane,
      allowUserSelection: !textLane,
      capability: textLane ? "prompt" : kind === "music" ? "audio" : kind,
      defaultRouteKey: first.routeKey,
      defaultBindingId: first.routeKey,
      defaultOption: first,
      options,
    }
  }
  return { catalogVersion: "v1." + hash(config), scenes }
}
export function modelCatalog(input) {
  const config = normalizeConfig(input.channels ? input : convertLegacy(input))
  return catalogFor(config, buildRoutes(config))
}
const normalizeKey = (raw) => (raw ? readKey(raw) : "")
export const isLocal = (base) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname)
export const headers = (apiKey) => (apiKey ? { Authorization: "Bearer " + apiKey } : {})

async function modelList(request, baseUrl, key, format) {
  const gemini = format === "gemini"
  const endpoint = gemini
    ? baseUrl.replace(/\/v1beta\/openai$/, "/v1beta").replace(/\/v1$/, "/v1beta") + "/models"
    : baseUrl + "/models"
  let response
  try {
    response = await request(endpoint, {
      headers: gemini && key ? { "x-goog-api-key": key } : headers(key),
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    problem("无法连接模型服务，请检查 API 地址。", 502)
  }
  if (!response.ok) problem("读取模型列表失败（HTTP " + response.status + "），请检查服务地址与密钥。", 422)
  const result = await response.json().catch(() => null)
  const rows = gemini ? result?.models : result?.data
  validate(Array.isArray(rows) && !result?.error, "服务没有返回兼容的模型列表，请检查列表格式或手动添加。")
  const entries = new Map()
  for (const item of rows) {
    const raw = gemini ? item?.name : item?.id
    if (typeof raw !== "string" || raw.length > 190 || /[\x00-\x1f\x7f]/.test(raw) || (key && raw.includes(key)))
      continue
    const name = (gemini ? raw.replace(/^models\//, "") : raw).trim()
    if (!name || name.length > 180) continue
    const types = Array.isArray(item?.supported_endpoint_types)
      ? item.supported_endpoint_types
          .filter((v) => typeof v === "string" && /^[\w.-]{1,64}$/.test(v) && (!key || !v.includes(key)))
          .slice(0, 12)
      : []
    if (!entries.has(name) || types.length) entries.set(name, { name, types })
  }
  return Array.from(entries.values()).sort((a, b) => a.name.localeCompare(b.name))
}

export function createModels(db, request = fetch) {
  db.exec("CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT")
  const row = db.prepare("SELECT value FROM settings WHERE id='models'").get()
  const old = row ? JSON.parse(row.value) : defaultSettings
  let pristine = !row
  let config = normalizeConfig(old.channels ? old : convertLegacy(old))
  let version = randomUUID(),
    revision = new AbortController(),
    secrets = new Map(),
    routes = buildRoutes(config),
    catalogCache
  function describe(kind, routeKey) {
    validate(lanes.includes(kind))
    return routeKey ? routes[kind].find((entry) => entry.routeKey === routeKey) : routes[kind][0]
  }
  function settings() {
    const primary = config.channels[0]
    const overrides = {},
      lists = {}
    for (const lane of lanes) {
      const first = routes[lane][0]
      lists[lane] = (
        first?.group.models.find((m) => m.name === first.model)?.kinds.includes(lane) ? routes[lane] : []
      ).map((entry) => entry.model)
      const channel = first?.channel ?? config.channels.find((c) => c.id === "override-" + lane)
      const group = first?.group ?? channel?.groups[0]
      if (channel && group && group.id !== primary.groups[0].id)
        overrides[lane] = {
          baseUrl: channel.baseUrl,
          protocol: channel.protocol,
          hasKey: secrets.has(group.id),
        }
    }
    return {
      ...config,
      ...lists,
      builtinMethods: builtins,
      baseUrl: primary.baseUrl,
      audioTarget: routes.audio.length ? destination("audio") : undefined,
      protocol: primary.protocol,
      hasKey: secrets.has(primary.groups[0].id),
      version,
      overrides,
      channels: config.channels.map((channel) => ({
        ...channel,
        // Service addresses are separate from the canonical, versioned
        // endpoints used by route hashes, uploads and generation.
        baseUrl: new URL(channel.baseUrl).pathname === "/v1" ? new URL(channel.baseUrl).origin : channel.baseUrl,
        ...(officialChannel(channel) ? { endpointLocked: true } : {}),
        groups: channel.groups.map((group) => ({ ...group, hasKey: secrets.has(group.id) })),
      })),
    }
  }
  function checkVersion(expected) {
    if (expected !== version) problem("设置已在另一个窗口更改，请重新打开后再操作。", 409, "SETTINGS_CHANGED")
  }
  const transfer = createSettingsTransfer(checkVersion)
  function save(data) {
    if (data.channels || data.version || data.importToken) checkVersion(data.version)
    if (
      !data.importToken &&
      !data.channels &&
      config.channels.some(
        (channel) =>
          channel.groups.length > 1 ||
          !["default", "legacy-service", ...lanes.map((k) => "override-" + k)].includes(channel.id),
      )
    )
      problem("当前已使用多渠道设置，请刷新工作台后再保存。", 409)
    const preview = data.importToken ? transfer.take(data.importToken) : null
    const raw = preview?.config ?? (data.channels ? data : convertLegacy(data))
    // A client opened before preferences were introduced must not silently
    // discard saved defaults when it only edits a channel.
    const next = normalizeConfig(
      !preview && data.creation === undefined ? { ...raw, creation: config.creation } : raw,
    )
    // Old single-service clients can initialise a fresh workspace. Keep
    // their custom channel separate from the reserved built-in identity.
    const current = config.channels.find((c) => c.id === "default")
    const replacement = next.channels.find((c) => c.id === "default")
    if (
      !preview &&
      !data.channels &&
      !data.version &&
      replacement &&
      !officialChannel(replacement) &&
      (pristine || config.channels[0]?.id === "legacy-service")
    )
      replacement.id = "legacy-service"
    if (replacement?.id === "default") checkChannelEndpoint(current, replacement)
    const changes = preview?.keys ?? incomingKeys(raw, next, config, secrets)
    const newRoutes = buildRoutes(next)
    // Keep keys out of exported profiles even when the old group is removed in this save.
    if (next.callProfiles) {
      const scripts = JSON.stringify(next.callProfiles)
      validate(
        ![...secrets.values(), ...changes.values()].some(
          (key) => key?.length >= 8 && scripts.includes(JSON.stringify(key).slice(1, -1)),
        ),
        "调用方式中不能包含分组密钥。",
      )
    }
    const json = JSON.stringify(next)
    validate(
      ![...changes.values()].some((key) => key.length >= 8 && json.includes(JSON.stringify(key).slice(1, -1))),
      "配置内容中含有密钥，请只在 API Key 栏填写。",
    )
    // Importing only session keys must not rewrite an otherwise untouched
    // legacy configuration just because its in-memory schema was upgraded.
    if (!preview || json !== JSON.stringify(config))
      db.prepare("INSERT INTO settings VALUES('models',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").run(
        json,
      )
    config = next
    pristine = false
    transfer.clear()
    secrets = changes
    routes = newRoutes
    catalogCache = undefined
    version = randomUUID()
    revision.abort()
    revision = new AbortController()
    return settings()
  }
  function connect(input) {
    checkVersion(input.version)
    const { channels, channel, group, added } = connectedChannel(config, secrets, input)
    // Reopening a bound launcher should not invalidate an in-flight upload.
    if (added || secrets.get(group.id) !== group.apiKey) save({ ...config, channels, version: input.version })
    return { version, channelName: channel.name, groupName: group.name, added }
  }
  function destination(kind, routeKey) {
    const entry = describe(kind, routeKey)
    if (!entry && kind === "understanding" && !routes.understanding.length)
      problem("请在「模型设置 → 默认模型」中单独选择支持视频输入的视频理解模型。", 409, "VIDEO_MODEL_REQUIRED")
    if (!entry)
      problem(
        routeKey ? "所选渠道、分组或模型已变更，请重新选择。" : "请先在模型设置中选择" + labels[kind] + "模型。",
        409,
        "STUDIO_UNCONFIGURED",
      )
    const { channel, group, model } = entry
    return {
      model,
      callMethod: entry.callMethod,
      baseUrl: channel.baseUrl,
      protocol: channel.protocol,
      version,
      routeKey: entry.routeKey,
      channelId: channel.id,
      groupId: group.id,
      channelName: channel.name,
      groupName: group.name,
      binding: hash([channel.id, group.id, channel.baseUrl, channel.protocol, model]),
    }
  }
  function resolve(kind, routeKey) {
    const target = destination(kind, routeKey)
    const apiKey = secrets.get(target.groupId) ?? ""
    if (!apiKey && !isLocal(target.baseUrl))
      problem(
        "请在模型设置中填写「" + target.channelName + " / " + target.groupName + "」的 API Key。",
        409,
        "STUDIO_UNCONFIGURED",
      )
    return { ...target, apiKey, agent: config.agent, agentTools: config.agentTools, creation: config.creation }
  }
  // Upload-only groups do not need any models. Expose destination metadata
  // to the picker, resolving the actual key only on the server.
  function uploadGroups() {
    return config.channels.flatMap((channel) =>
      !channel.enabled
        ? []
        : channel.groups
            .filter((group) => group.enabled)
            .map((group) => ({
              channelId: channel.id,
              channelName: channel.name,
              groupId: group.id,
              groupName: group.name,
              protocol: channel.protocol,
              baseUrl: channel.baseUrl,
              hasKey: secrets.has(group.id),
              local: isLocal(channel.baseUrl),
            })),
    )
  }
  function uploadTarget(groupId, expected, anonymous = false) {
    checkVersion(expected)
    const group = uploadGroups().find((g) => g.groupId === groupId)
    if (!group) problem("上传通道或 Key 分组已停用或移除，请重新选择。", 409, "UPLOAD_CHANGED")
    const apiKey = anonymous ? "" : (secrets.get(groupId) ?? "")
    if (!apiKey && !anonymous && !group.local)
      problem(
        "请在模型设置中填写上传通道「" + group.channelName + " / " + group.groupName + "」的 API Key。",
        409,
        "UPLOAD_UNCONFIGURED",
      )
    return { ...group, apiKey, signal: revision.signal }
  }
  async function discover(input) {
    const baseUrl = checkEndpoint(input.baseUrl)
    const scoped = input.channelId !== undefined || input.groupId !== undefined
    if (scoped) checkVersion(input.version)
    const lane = input.lane ?? "default"
    validate(lane === "default" || lanes.includes(lane))
    const legacy = lane === "default" ? "default" : "override-" + lane
    const channelId = scoped
      ? input.channelId
      : legacy === "default" && config.channels[0].id === "legacy-service"
        ? "legacy-service"
        : legacy
    const groupId = scoped ? input.groupId : "key-" + legacy
    checkChannelEndpoint(
      config.channels.find((c) => c.id === channelId),
      { id: channelId, baseUrl },
    )
    const current = config.channels.find(
      (c) => c.id === channelId && c.baseUrl === baseUrl && c.groups.some((g) => g.id === groupId),
    )
    const key = normalizeKey(input.apiKey) || (!input.clearKey && current ? secrets.get(groupId) : "")
    if (!key && !isLocal(baseUrl)) problem("请先填写当前分组的 API Key。")
    validate(!input.format || ["openai", "gemini"].includes(input.format))
    const entries = await modelList(request, baseUrl, key, input.format)
    if (scoped) checkVersion(input.version)
    return scoped ? entries : entries.map((entry) => entry.name)
  }
  return {
    settings,
    preferences: () => ({ ...config.creation, defaultSeconds: config.defaultSeconds }),
    save,
    discover,
    resolve,
    destination,
    checkVersion,
    uploadGroups,
    uploadTarget,
    checkUploadFields(values, message = "请勿在上传配置中填写密钥。") {
      for (const secret of secrets.values()) {
        if (secret.length >= 8 && values.some((value) => value?.includes(secret))) problem(message)
      }
    },
    connect,
    get version() {
      return version
    },
    transfer: (body) => transfer.handle(body, config, secrets),
    isCurrent: (expected) => version === expected,
    catalog: () => (catalogCache ??= catalogFor(config, routes)),
  }
}
