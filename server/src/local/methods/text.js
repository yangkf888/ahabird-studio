// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { randomUUID } from "node:crypto"
import { problem } from "../errors.js"
import { isAhaBirdRelay } from "../official-channel.js"

export function initialMessages(plan, refs, connection, method) {
  // The AhaBird Chat-to-Gemini converter reads a scalar video_url. Other
  // compatible providers and custom request scripts keep their own wire shape.
  const scalarVideo = method?.id === "openai-chat-text" && isAhaBirdRelay(connection)
  const content = [{ type: "text", text: plan.prompt }]
  for (const f of refs) {
    if (f.type === "image") content.push({ type: "image_url", image_url: { url: f.value } })
    else if (f.type === "audio")
      content.push({
        type: "input_audio",
        input_audio: { data: f.base64, format: f.mimeType === "audio/mpeg" ? "mp3" : f.mimeType.split("/")[1] },
      })
    else content.push({ type: "video_url", video_url: scalarVideo ? f.value : { url: f.value } })
  }
  return [
    { role: "system", content: plan.system },
    ...plan.history,
    { role: "user", content: refs.length ? content : plan.prompt },
  ]
}
const contentText = (parts) =>
  parts
    .filter((p) => typeof p?.text === "string")
    .map((p) => p.text)
    .join("")
const call = (id, name, args) => ({
  id: id || randomUUID(),
  type: "function",
  function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}) },
})
function readArguments(value) {
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}
function asResponses(model, messages, tools, effort) {
  const input = messages.flatMap((m) => {
    if (m.role === "tool") return [{ type: "function_call_output", call_id: m.tool_call_id, output: m.content }]
    if (m.tool_calls)
      return m.tool_calls.map((t) => ({
        type: "function_call",
        call_id: t.id,
        name: t.function.name,
        arguments: t.function.arguments,
      }))
    if (m.role === "system") return []
    return [
      {
        role: m.role,
        content:
          typeof m.content === "string"
            ? m.content
            : m.content.map((p) =>
                p.type === "text"
                  ? { type: "input_text", text: p.text }
                  : { type: "input_image", image_url: p.image_url.url },
              ),
      },
    ]
  })
  return {
    model,
    stream: false,
    store: false,
    instructions: messages[0].content,
    input,
    ...(effort ? { reasoning: { effort } } : {}),
    ...(tools ? { tools: tools.map((t) => ({ type: "function", ...t.function, strict: false })) } : {}),
  }
}

function asClaude(model, messages, tools, refs) {
  const history = []
  for (const m of messages.slice(1)) {
    if (m.role === "tool") {
      const result = { type: "tool_result", tool_use_id: m.tool_call_id, content: m.content }
      const prev = history.at(-1)
      if (prev?.role === "user" && Array.isArray(prev.content) && prev.content[0]?.type === "tool_result")
        prev.content.push(result)
      else history.push({ role: "user", content: [result] })
    } else if (m.tool_calls)
      history.push({
        role: "assistant",
        content: m.tool_calls.map((t) => ({
          type: "tool_use",
          id: t.id,
          name: t.function.name,
          input: readArguments(t.function.arguments),
        })),
      })
    else
      history.push({
        role: m.role,
        content:
          typeof m.content === "string"
            ? m.content
            : m.content.map((p, i) =>
                p.type === "text"
                  ? p
                  : {
                      type: "image",
                      source: { type: "base64", media_type: refs[i - 1].mimeType, data: refs[i - 1].base64 },
                    },
              ),
      })
  }
  return {
    model,
    stream: false,
    max_tokens: 16384,
    system: messages[0].content,
    messages: history,
    ...(tools
      ? {
          tools: tools.map(({ function: fn }) => ({
            name: fn.name,
            description: fn.description,
            input_schema: fn.parameters,
          })),
        }
      : {}),
  }
}
const geminiSchema = (schema) =>
  Array.isArray(schema)
    ? schema.map(geminiSchema)
    : schema && typeof schema === "object"
      ? Object.fromEntries(
          Object.entries(schema)
            .filter(([key]) => !["additionalProperties", "$schema", "uniqueItems"].includes(key))
            .map(([k, v]) => [k, geminiSchema(v)]),
        )
      : schema
function asGemini(messages, tools, refs, previous) {
  const contents = []
  for (const m of messages.slice(1)) {
    if (m.role === "tool") {
      const part = previous.get(m.tool_call_id)
      const fn = part?.functionCall
      const response = {
        functionResponse: {
          ...(fn?.id ? { id: fn.id } : {}),
          name: fn?.name ?? m.tool_call_id,
          response: { result: readArguments(m.content) },
        },
      }
      if (contents.at(-1)?.parts?.[0]?.functionResponse) contents.at(-1).parts.push(response)
      else contents.push({ role: "user", parts: [response] })
    } else if (m.tool_calls) {
      contents.push({
        role: "model",
        parts: m.tool_calls.map(
          (c) =>
            previous.get(c.id) ?? {
              functionCall: { name: c.function.name, args: readArguments(c.function.arguments) },
            },
        ),
      })
    } else
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts:
          typeof m.content === "string"
            ? [{ text: m.content }]
            : m.content.map((p, i) =>
                p.type === "text"
                  ? { text: p.text }
                  : { inlineData: { mimeType: refs[i - 1].mimeType, data: refs[i - 1].base64 } },
              ),
      })
  }
  return {
    systemInstruction: { parts: [{ text: messages[0].content }] },
    contents,
    ...(tools
      ? {
          tools: [
            {
              functionDeclarations: tools.map(({ function: fn }) => {
                // The operation tools have nested conditional JSON schemas.
                // Keep these out of Gemini's smaller OpenAPI Schema field.
                const { parameters, ...definition } = fn
                return JSON.stringify(parameters).includes('"oneOf"')
                  ? { ...definition, parametersJsonSchema: parameters }
                  : { ...definition, parameters: geminiSchema(parameters) }
              }),
            },
          ],
        }
      : {}),
  }
}

// Keep provider-native tool state (including Gemini signatures) for this turn only.
export function textAdapter(method, model, refs) {
  const previous = new Map()
  function build(messages, tools, effort) {
    switch (method.base) {
      case "openai-text":
        return asResponses(model, messages, tools, effort)
      case "anthropic-text":
        return asClaude(model, messages, tools, refs)
      case "gemini-text":
        return asGemini(messages, tools, refs, previous)
      default:
        return {
          model,
          stream: false,
          messages,
          ...(effort ? { reasoning_effort: effort } : {}),
          ...(tools ? { tools } : {}),
        }
    }
  }
  function parse(data) {
    if (data?.error) problem("模型服务拒绝了本轮请求，请核对调用方式和输入。", 422)
    switch (method.base) {
      case "openai-text": {
        const output = data?.output ?? []
        const tools = output
          .filter((p) => p.type === "function_call")
          .map((t) => call(t.call_id ?? t.id, t.name, t.arguments))
        return {
          content: data?.output_text ?? contentText(output.flatMap((p) => (p.type === "message" ? p.content : []))),
          tool_calls: tools,
        }
      }
      case "anthropic-text": {
        const parts = data.content ?? []
        return {
          content: contentText(parts.filter((p) => p.type === "text")),
          tool_calls: parts.filter((p) => p.type === "tool_use").map((t) => call(t.id, t.name, t.input)),
        }
      }
      case "gemini-text": {
        const parts = data?.candidates?.[0]?.content?.parts ?? []
        const calls = []
        for (const raw of parts) {
          const fn = raw.functionCall ?? raw.function_call
          if (!fn) continue
          const item = call(fn.id, fn.name, fn.args)
          previous.set(
            item.id,
            raw.functionCall
              ? raw
              : { functionCall: fn, ...(raw.thought_signature ? { thoughtSignature: raw.thought_signature } : {}) },
          )
          calls.push(item)
        }
        return { content: contentText(parts.filter((p) => !p.thought)), tool_calls: calls }
      }
      default:
        return data?.choices?.[0]?.message
    }
  }
  return { build, parse }
}
