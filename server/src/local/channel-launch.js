import { randomUUID } from "node:crypto"
import { checkEndpoint, readKey } from "./channel-config.js"
import { validate, text } from "./errors.js"

function distinctName(items, name) {
  if (!items.some((item) => item.name === name)) return name
  let n = 2
  while (items.some((item) => item.name === name.slice(0, 52) + " " + n)) n++
  return name.slice(0, 52) + " " + n
}

// Build a normal settings draft. Only the confirmed, incoming group gets a
// key; all other groups retain their existing in-memory key through save().
export function connectedChannel(config, keys, input) {
  const baseUrl = checkEndpoint(input.baseUrl)
  const apiKey = readKey(input.apiKey)
  const name = text(input.channelName, 60)
  const groupName = text(input.groupName, 60)
  validate(Array.isArray(input.models) && input.models.length <= 2000, "同步的模型过多，请单独配置模型。")
  const channels = structuredClone(config.channels)
  const matches = channels.filter((c) => c.baseUrl === baseUrl && c.protocol === "ahabird")
  const sameKey = matches.filter((c) => c.groups.some((g) => keys.get(g.id) === apiKey))
  const candidates = sameKey.length ? sameKey : matches
  let channel = candidates.find((c) => c.name === name)
  if (!channel) {
    validate(candidates.length <= 1, "有多个同地址渠道，请在模型设置中手动选择。")
    channel = candidates[0]
  }
  if (!channel) {
    channel = {
      id: randomUUID(),
      name: distinctName(channels, name),
      baseUrl,
      protocol: "ahabird",
      enabled: true,
      groups: [],
    }
    channels.push(channel)
  }
  validate(channel.enabled, "这个渠道已停用，请先在模型设置中启用。")
  const same = channel.groups.filter((g) => keys.get(g.id) === apiKey)
  let group = same.find((g) => g.name === groupName)
  if (!group) {
    validate(same.length <= 1, "此 Key 已在多个分组中使用，请在模型设置中选择分组。")
    group = same[0] ?? channel.groups.find((g) => g.name === groupName && !keys.has(g.id))
  }
  if (!group && channel.groups.length === 1) {
    const first = channel.groups[0]
    if (first.enabled && first.name === "默认分组" && !first.models.length && !keys.has(first.id)) {
      group = first
      group.name = groupName
    }
  }
  if (!group) {
    group = { id: randomUUID(), name: distinctName(channel.groups, groupName), enabled: true, models: [] }
    channel.groups.push(group)
  }
  validate(group.enabled, "对应的 Key 分组已停用，请先在模型设置中启用。")
  group.apiKey = apiKey
  const known = new Set(group.models.map((m) => m.name))
  // A launch link can add model names, never select a local plugin.
  const added = input.models.filter((m) => m && !known.has(m.name)).map(({ name, kinds }) => ({ name, kinds }))
  group.models.push(...added)
  return { channels, channel, group, added: added.length }
}
