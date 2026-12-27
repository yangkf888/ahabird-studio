// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { apiRequest } from "../../lib/api"
import demo from "../../../../docs/examples/call-methods/video-demo.json"
import type { Channel, FetchedModel, Lane, Model, Settings } from "./channels"
import { inheritedTextMethod } from "../../../../server/src/shared/text-protocol.js"

export type MethodType = "image" | "text" | "video" | "audio" | "music"
export type MethodSource = "builtin" | "plugin" | "custom"
export type CallMethod = {
  id: string
  type: MethodType
  name: string
  description: string
  base: string
  source: MethodSource
  auth: "bearer" | "x-api-key" | "api-key" | "x-goog-api-key" | "token"
  paths: { create: string; edit?: string; poll?: string; content?: string }
  references: "inline" | "ahabird" | "auto" | "channel" | "url" | "file"
  defaults?: Channel["protocol"][]
  script?: string
}
export const methodType = (kind: Lane): MethodType =>
  kind === "vision" || kind === "understanding" || kind === "audioUnderstanding" ? "text" : kind
export const methodAuth = {
  bearer: "Authorization · Bearer",
  token: "Authorization · Token",
  "x-api-key": "x-api-key",
  "api-key": "api-key",
  "x-goog-api-key": "x-goog-api-key",
}
export const referenceLabels = {
  ahabird: "使用 AhaBird 上传通道",
  auto: "按上传设置自动选择",
  inline: "内联数据 · JSON",
  url: "上传后使用外链 · JSON",
  file: "文件表单 · multipart",
  channel: "沿用渠道设置",
}
export const methodSources = { builtin: "内置", plugin: "插件", custom: "自定义" }
export const methodTypes = { image: "生图", video: "视频", text: "文本", audio: "音频", music: "音乐" }
export const methodList = (s: Settings) => [...(s.builtinMethods ?? []), ...(s.callProfiles ?? [])]
export const defaultMethod = (s: Settings, c: Channel, lane: Lane, model?: Model) => {
  const automatic = inheritedTextMethod(c, model?.name, lane)
  if (automatic && !s.hiddenMethods?.includes(automatic)) {
    const method = s.builtinMethods?.find((m) => m.id === automatic)
    if (method) return method
  }
  return s.builtinMethods?.find((m) => m.type === methodType(lane) && m.defaults?.includes(c.protocol))
}
export const getMethod = (s: Settings, c: Channel, m: Model, lane: Lane) => {
  const id = m.methods?.[lane]
  return id ? methodList(s).find((t) => t.id === id) : defaultMethod(s, c, lane, m)
}
export function withMethod(m: Model, lane: Lane, id?: string): Model {
  const methods = { ...m.methods }
  if (id) methods[lane] = id
  else delete methods[lane]
  return {
    name: m.name,
    kinds: m.kinds.includes(lane) ? m.kinds : [...m.kinds, lane],
    ...(Object.keys(methods).length ? { methods } : {}),
  }
}
export function withLane(m: Model, lane: Lane) {
  if (!m.kinds.includes(lane)) return { ...m, kinds: [...m.kinds, lane] }
  if (m.kinds.length === 1) return m
  return { ...withMethod(m, lane), kinds: m.kinds.filter((k) => k !== lane) }
}
// Only explicit discovery signals can opt a new compatible model into a
// different wire format. A model name alone never changes a saved binding.
export function initialMethod(s: Settings, c: Channel, entry: FetchedModel, kind: Lane): Model {
  const model = { name: entry.name, kinds: [kind] }
  const tags = entry.types.map((t) => t.toLowerCase().replaceAll("_", "-"))
  const type = methodType(kind)
  const native = c.format === "gemini" || tags.includes("gemini") || tags.includes("google-gemini")
  const match =
    type === "text"
      ? inheritedTextMethod(c, entry.name, kind, tags)
      : type === "image" && c.protocol !== "ahabird"
        ? native
          ? "gemini-image"
          : tags.includes("openai-chat-image")
            ? "openai-chat-image"
            : tags.includes("openai-responses-image")
              ? "openai-responses-image"
              : undefined
        : undefined
  if (type === "text" && match === defaultMethod(s, c, kind, model)?.id && c.format !== "gemini") return model
  return match && s.builtinMethods?.some((m) => m.id === match) && !s.hiddenMethods?.includes(match)
    ? withMethod(model, kind, match)
    : model
}
export const expressions =
  "function build(ctx) {\n  // 返回本次提交的请求体。地址与鉴权由工作台负责。\n  return ctx.body\n}\n\nfunction parse(ctx) {\n  // 读取 ctx.response。返回 null 沿用内置解析。\n  return null\n}"
export const copyMethod = (m: CallMethod, name: string): CallMethod => ({
  ...m,
  id: "cm_" + crypto.randomUUID(),
  source: "custom",
  defaults: undefined,
  paths: { ...m.paths },
  name,
  script: m.script || expressions,
})
export const videoDemo = demo.scripts[0]
export function newVideoExample(template: CallMethod) {
  const { name, description, script, paths, auth, references } = videoDemo
  return {
    ...copyMethod(template, name),
    description,
    script,
    paths: { create: paths.create, poll: paths.poll },
    auth: auth as CallMethod["auth"],
    references: references as CallMethod["references"],
  }
}
export const paths = (m: CallMethod) =>
  Object.entries(m.paths)
    .filter(([, path]) => path)
    .map(([name, path]) => ({
      key: name,
      title: ({ create: "提交", edit: "编辑", poll: "查询", content: "下载" } as Record<string, string>)[name],
      label: (name === "create" || name === "edit" ? "POST " : "GET ") + path,
    }))

export async function exchange<T>(s: Settings, body: Record<string, unknown>) {
  const content = JSON.stringify(body)
  for (const channel of s.channels)
    for (const group of channel.groups) {
      if (group.apiKey && group.apiKey.length >= 8 && content.includes(group.apiKey))
        throw new Error("请勿在调用脚本中填写 API Key。")
    }
  return apiRequest<T>("/settings/methods", { body: { ...body, version: s.version } })
}
export async function importPack(s: Settings, file: File) {
  if (file.size > 3 * 1024 * 1024) throw new Error("脚本包不可超过 3 MiB。")
  const data = new Uint8Array(await file.arrayBuffer())
  const pieces = []
  for (let i = 0; i < data.length; i += 8192) pieces.push(String.fromCharCode(...data.subarray(i, i + 8192)))
  return (await exchange<{ methods: CallMethod[] }>(s, { action: "import", file: btoa(pieces.join("")) })).methods
}
export async function exportPack(s: Settings, items: CallMethod[]) {
  const { file } = await exchange<{ file: string }>(s, {
    action: "export",
    builtins: items.filter((m) => m.source === "builtin").map((m) => m.id),
    callProfiles: items.filter((m) => m.source !== "builtin"),
  })
  const blob = new Blob([Uint8Array.from(atob(file), (c) => c.charCodeAt(0))], { type: "application/zip" })
  const url = URL.createObjectURL(blob),
    a = document.createElement("a")
  a.download = "studio-call-" + (items.length === 1 ? items[0].id : "methods") + ".zip"
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
