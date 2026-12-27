export function inheritedTextMethod(
  channel: { baseUrl: string; protocol: string; format?: string },
  name: string | undefined,
  lane: string,
  types?: string[],
): "gemini-text" | "anthropic-text" | "openai-text" | "openai-chat-text" | undefined
