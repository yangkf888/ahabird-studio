import { validSeconds, type CreationPreferences } from "../../app/ui/creation-defaults"
import type { CallMethod } from "./methods"
export const fields = {
  text: "对话与写作",
  vision: "图片理解",
  understanding: "视频理解",
  audioUnderstanding: "音频理解",
  image: "图片生成与编辑",
  video: "视频生成",
  audio: "语音合成",
  music: "音乐生成",
}
export type Lane = keyof typeof fields
export const lanes = Object.keys(fields) as Lane[]
export const badges: Record<Lane, string> = {
  image: "生图",
  video: "视频",
  text: "文本",
  audio: "语音",
  music: "音乐",
  vision: "识图",
  understanding: "视频理解",
  audioUnderstanding: "音频理解",
}
export type Model = { name: string; kinds: Lane[]; methods?: Partial<Record<Lane, string>> }
export type KeyGroup = {
  id: string
  name: string
  enabled: boolean
  models: Model[]
  hasKey?: boolean
  apiKey?: string
  clearKey?: boolean
}
export type Channel = {
  id: string
  name: string
  enabled: boolean
  baseUrl: string
  endpointLocked?: boolean
  protocol: "ahabird" | "openai"
  format: "openai" | "gemini"
  groups: KeyGroup[]
}
// Show a plain origin for standard endpoints, without shortening custom
// prefixes such as /proxy/v1 or native API roots such as /v1beta.
export function channelAddress(value: string) {
  return value.replace(/^(https?:\/\/[^/?#]+)\/v1\/*$/u, "$1")
}
export function lockedChannel(c: Channel) {
  return c.endpointLocked ?? (c.id === "default" && channelAddress(c.baseUrl) === "https://api.ahabird.com")
}
export type Binding = { groupId: string; model: string }
export type AgentConfig = { maxCalls: number; history: number; reasoningEffort: string; instructions: string }
export type Settings = {
  schemaVersion: 2 | 3
  version: string
  channels: Channel[]
  builtinMethods?: CallMethod[]
  callProfiles?: CallMethod[]
  hiddenMethods?: string[]
  defaults: Partial<Record<Lane, Binding>>
  voices: string[]
  creation?: CreationPreferences
  defaultSeconds: number
  agentTools: boolean
  cloneVoice: boolean
  agent: AgentConfig
}
export type FetchedModel = { name: string; types: string[] }
export type ChangeSettings = (patch: Partial<Settings>) => void
export const newGroup = (index: number): KeyGroup => ({
  id: crypto.randomUUID(),
  name: index === 1 ? "默认分组" : "分组 " + index,
  enabled: true,
  models: [],
})
export const newChannel = (index: number): Channel => ({
  id: crypto.randomUUID(),
  name: "渠道 " + index,
  enabled: true,
  baseUrl: "",
  protocol: "openai",
  format: "openai",
  groups: [newGroup(1)],
})
const isUnderstanding = (lane: Lane) =>
  lane === "understanding" || lane === "vision" || lane === "audioUnderstanding"
export function selectedRoutes(settings: Settings, lane: Lane) {
  // Discovery APIs often label multimodal models as plain chat models.
  // Offer them here, but don't assign a capability until the user chooses it.
  const rows = settings.channels.flatMap((channel) =>
    channel.enabled
      ? channel.groups.flatMap((group) =>
          group.enabled
            ? group.models
                .filter((m) => m.kinds.includes(lane) || isUnderstanding(lane))
                .map((m) => ({
                  assigned: m.kinds.includes(lane),
                  id: JSON.stringify([group.id, m.name]),
                  label: m.name + " · " + channel.name + " / " + group.name,
                  value: { groupId: group.id, model: m.name },
                }))
            : [],
        )
      : [],
  )
  return rows.sort((a, b) => Number(b.assigned) - Number(a.assigned))
}
export function assignDefault(s: Settings, lane: Lane, binding: Binding): Partial<Settings> {
  const defaults = { ...s.defaults, [lane]: binding }
  if (!isUnderstanding(lane)) return { defaults }
  const channels = s.channels.map((c) => ({
    ...c,
    groups: c.groups.map((g) =>
      g.id !== binding.groupId
        ? g
        : {
            ...g,
            models: g.models.map((m) =>
              m.name !== binding.model || m.kinds.includes(lane) ? m : { ...m, kinds: [...m.kinds, lane] },
            ),
          },
    ),
  }))
  return { channels, defaults }
}
export function validDefaults(settings: Settings) {
  const defaults = { ...settings.defaults }
  for (const lane of lanes) {
    const ref = defaults[lane]
    if (
      ref &&
      !settings.channels.some(
        (c) =>
          c.enabled &&
          c.groups.some(
            (g) =>
              g.id === ref.groupId &&
              g.enabled &&
              g.models.some((m) => m.name === ref.model && m.kinds.includes(lane)),
          ),
      )
    )
      delete defaults[lane]
  }
  return defaults
}
export function counts(channels: Channel[]) {
  const groups = channels.flatMap((c) => c.groups)
  return (
    channels.length +
    " 个渠道 · " +
    groups.length +
    " 个分组 · " +
    groups.reduce((sum, g) => sum + g.models.length, 0) +
    " 个模型"
  )
}
export function inferLane({ name, types }: FetchedModel): Lane {
  const probe = [...types, name].join(" ").toLowerCase()
  if (/(?:video[-_. ]?(?:understanding|analysis|caption|qa)|视频理解)/.test(probe)) return "understanding"
  if (/(?:audio[-_. ]?(?:understanding|analysis|caption)|音频理解)/.test(probe)) return "audioUnderstanding"
  if (/video|seedance|sora|kling|veo[-_.]?\d|hailuo|wanx?[-._]?\d.*t2v/.test(probe)) return "video"
  if (/music|suno|lyria/.test(probe)) return "music"
  if (/tts|speech|voice|(?:^|[-_ ])audio(?:$|[-_ ])/.test(probe)) return "audio"
  if (/image|dall[-_]?e|flux|seedream|banana|midjourney|imagen/.test(probe)) return "image"
  if (/vision|multimodal/.test(probe)) return "vision"
  return "text"
}
export function validateDraft(s: Settings) {
  if (!validSeconds(s.defaultSeconds)) return "默认视频时长应为 1 至 60 秒的整数。"
  for (const c of s.channels) {
    if (!c.name.trim()) return "请填写渠道名称。"
    if (!c.baseUrl.trim()) return "请填写「" + c.name + "」的服务地址。"
    if (c.groups.some((g) => !g.name.trim())) return "请填写「" + c.name + "」的分组名称。"
    if (new Set(c.groups.map((g) => g.name.trim())).size !== c.groups.length)
      return "同一渠道内的分组请使用不同名称。"
  }
  if (new Set(s.channels.map((c) => c.name.trim())).size !== s.channels.length)
    return "请使用不同的渠道名称，方便确认模型来源。"
  return ""
}
