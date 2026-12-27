// One selector for settings, authorization previews and actual calls.
// Explicit per-purpose bindings are resolved by the caller before this.
const chat = "openai-chat-text"
const gemini = "gemini-text"
const messages = "anthropic-text"
const responses = "openai-text"
const endpoints = new Map([
  ["openai", chat],
  ["openai-chat", chat],
  ["chat-completions", chat],
  ["openai-response", responses],
  ["openai-responses", responses],
  ["responses", responses],
  ["gemini", gemini],
  ["google-gemini", gemini],
  ["generatecontent", gemini],
  ["anthropic", messages],
  ["claude", messages],
  ["anthropic-messages", messages],
  ["messages", messages],
])

export function inheritedTextMethod(channel, name, lane, types = []) {
  if (!["text", "vision", "understanding", "audioUnderstanding"].includes(lane)) return undefined
  const base = channel.baseUrl
    ?.trim()
    .replace(/\/+$/u, "")
    .replace(/\/v1(?:beta(?:\/openai)?)?$/u, "")
  const official = channel.protocol === "ahabird" && base === "https://api.ahabird.com"
  const id = (name ?? "")
    .trim()
    .toLowerCase()
    .replace(/^models\//u, "")
  const family = /^(?:google\/)?gemini(?:[.\-_/]|$)/u.test(id)
    ? gemini
    : /^(?:anthropic\/)?claude(?:[.\-_/]|$)/u.test(id)
      ? messages
      : /^(?:openai\/)?(?:gpt-(?:[4-9]|[1-9]\d)|o[1-9](?:[.\-_/]|$)|codex(?:[.\-_/]|$))/u.test(id)
        ? responses
        : undefined
  if (official && family) return family
  const supported = new Set(
    types.map((t) => endpoints.get(t.toLowerCase().replaceAll("_", "-"))).filter(Boolean),
  )
  if (supported.size) {
    if (family && supported.has(family)) return family
    if (supported.size === 1) return [...supported][0]
    if (supported.has(chat)) return chat
  }
  // Custom channels advertise capabilities or use the selected list format.
  // A model name on its own doesn't imply native transport on a relay.
  if (channel.format === "gemini" && !official) return gemini
  return undefined
}
