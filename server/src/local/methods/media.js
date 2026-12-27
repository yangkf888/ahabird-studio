// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { problem } from "../errors.js"
import { imageSides, videoShortSides } from "../creation-defaults.js"

const pixelMethods = new Set(["ahabird-image", "openai-image", "openai-responses-image"])

// A custom build hook may replace size, so only promise exact pixels for
// adapters whose payload is determined by the built-in request builder.
export const usesPixelSize = (method) => pixelMethods.has(method.base) && !method.script

export function imageSize({ ratio, resolution, imageValues }, base) {
  if (imageValues?.width && imageValues?.height) return imageValues.width + "x" + imageValues.height
  if (ratio === "auto") return "auto"
  const [x, y] = (ratio || "1:1").split(":").map(Number)
  const longEdge = imageSides[resolution || "1K"]
  if (!Number.isFinite(longEdge) || !(x > 0 && y > 0)) return undefined
  // Retain the standard portrait and landscape presets on OpenAI adapters.
  if (longEdge === 1024 && (base === "openai-image" || base === "openai-responses-image")) {
    if (x / y === 1.5) return "1536x1024"
    if (y / x === 1.5) return "1024x1536"
  }
  // K specifies the long edge. Align only the short edge; keeping a square
  // pixel budget would silently request a larger tier for wide images.
  const shortEdge = Math.round((longEdge * Math.min(x, y)) / Math.max(x, y) / 16) * 16
  return x >= y ? longEdge + "x" + shortEdge : shortEdge + "x" + longEdge
}

export function mediaBody(method, model, plan, refs, form, boundVoice) {
  switch (method.type) {
    case "image":
      return imageBody(method, model, plan, refs, form)
    case "video":
      return videoBody(model, plan, refs, form)
    case "audio":
      return speechBody(method, model, plan, boundVoice || plan.voice || "alloy")
    case "music":
      return { model, prompt: plan.prompt, instrumental: plan.instrumental }
    default:
      problem("请选择有效的媒体调用方式。")
  }
}

function imageBody(method, model, plan, refs, form) {
  const { prompt, ratio, resolution, outputSettings: settings, imageValues } = plan
  const size = plan.imageSize ?? imageSize(plan, method.base),
    n = settings?.imageCount || 1
  const quality = settings?.imageQuality || imageValues?.quality
  const common = {
    size,
    ...(quality && quality !== "auto" ? { quality } : {}),
    ...(settings?.imageTransparentBackground ? { background: "transparent" } : {}),
  }
  const images = refs.map((r) => r.value)
  const aspect = ratio && ratio !== "auto" ? ratio : undefined
  switch (method.base) {
    case "openai-chat-image":
      return {
        model,
        stream: false,
        modalities: ["text", "image"],
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((url) => ({ type: "image_url", image_url: { url } })),
            ],
          },
        ],
        image_config: { aspect_ratio: aspect, image_size: resolution },
      }
    case "openai-responses-image":
      return {
        model,
        stream: false,
        store: false,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              ...images.map((image_url) => ({ type: "input_image", image_url })),
            ],
          },
        ],
        tools: [{ type: "image_generation", ...common }],
        tool_choice: { type: "image_generation" },
      }
    case "gemini-image":
      return {
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              ...refs.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.base64 } })),
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio: aspect, imageSize: resolution },
        },
      }
    case "extra-body-image":
      return {
        model,
        prompt,
        size: resolution || size,
        ratio: aspect,
        ...(images.length
          ? { extra_body: { image: images, response_format: "b64_json" } }
          : { return_base64: true }),
      }
    case "grok-image": {
      const inputs = images.map((url) => ({ type: "image_url", url }))
      return {
        model,
        prompt,
        n,
        response_format: "url",
        aspect_ratio: aspect,
        resolution: resolution?.toLowerCase(),
        ...(common.quality ? { quality: common.quality } : {}),
        ...(inputs.length === 1 ? { image: inputs[0] } : inputs.length ? { images: inputs } : {}),
      }
    }
    default: {
      const body = { model, prompt, n, ...common }
      if (images.length) {
        if (form) body[images.length > 1 ? "image[]" : "image"] = images
        else body.images = method.base === "ahabird-image" ? images.map((image_url) => ({ image_url })) : images
      }
      return body
    }
  }
}

const links = (text) =>
  typeof text === "string"
    ? Array.from(text.matchAll(/!\[[^\]\n]*\]\(\s*<?((?:https?:\/\/|data:image\/)[^\s)>]+)>?/giu), (m) => ({
        url: m[1],
      }))
    : []
export function imageItems(method, data) {
  if (data?.error) problem("模型拒绝了图片请求，请核对所选调用方式和模型能力。", 422)
  switch (method.base) {
    case "gemini-image":
      return data?.candidates?.flatMap((c) =>
        (c.content?.parts ?? []).flatMap((p) => {
          const b = p.inlineData ?? p.inline_data,
            url = p.fileData?.fileUri ?? p.file_data?.file_uri
          if (b?.data && (!b.mimeType || b.mimeType.startsWith("image/"))) return [{ b64_json: b.data }]
          return url ? [{ url }] : []
        }),
      )
    case "openai-responses-image":
      return data?.output
        ?.filter((o) => o.type === "image_generation_call" && (!o.status || o.status === "completed") && o.result)
        .map((o) => ({ b64_json: o.result }))
    case "openai-chat-image":
      return data?.choices?.flatMap((choice) => {
        const message = choice.message
        if (!message || message.refusal || ["length", "content_filter"].includes(choice.finish_reason)) return []
        const content = Array.isArray(message.content) ? message.content : [{ text: message.content }]
        return [...(message.images ?? []), ...content].flatMap((p) => {
          const url = typeof p.image_url === "string" ? p.image_url : (p.image_url?.url ?? p.url)
          if (url) return [{ url }]
          if (p.b64_json) return [p]
          if (typeof p.text === "string" && /^(?:data:image\/|https?:\/\/)\S+$/iu.test(p.text.trim()))
            return [{ url: p.text.trim() }]
          return links(p.text)
        })
      })
    default:
      return data?.data
  }
}

function videoSize(ratio, resolution) {
  if (ratio === "auto") return undefined
  const short = videoShortSides[resolution]
  const [x, y] = ratio.split(":").map(Number)
  if (!Number.isFinite(short) || !(x > 0 && y > 0)) return undefined
  const long = Math.round((short * Math.max(x, y)) / Math.min(x, y) / 2) * 2
  return x > y ? long + "x" + short : short + "x" + long
}

function videoBody(model, plan, refs, form) {
  const { prompt, duration, ratio, resolution, generateAudio, watermark, referenceMode } = plan
  if (form) {
    const size = videoSize(ratio, resolution)
    return {
      model,
      prompt,
      seconds: String(duration),
      ...(size ? { size } : {}),
      ...(refs.length ? { input_reference: refs.map((r) => r.value) } : {}),
    }
  }
  const body = {
    model,
    prompt,
    seconds: duration,
    ...(ratio === "auto" ? {} : { ratio }),
    resolution,
    generate_audio: generateAudio,
    watermark,
  }
  for (const ref of refs) {
    if (referenceMode === "first_frame" || referenceMode === "first_last_frame")
      body[body.first_frame ? "last_frame" : "first_frame"] = ref.value
    else (body[ref.type + "s"] ??= []).push(ref.value)
  }
  return body
}

function speechBody(method, model, plan, voice) {
  const input = plan.prompt,
    speed = Number(plan.rate || 1)
  if (method.base !== "openai-chat-audio")
    return {
      model,
      input,
      voice,
      speed,
      ...(plan.instruction ? { instructions: plan.instruction } : {}),
      response_format: "mp3",
    }
  return {
    model,
    modalities: ["text", "audio"],
    audio: { voice, format: "mp3" },
    stream: false,
    messages: [
      {
        role: "system",
        content: ["请逐字朗读用户的文字，不作解释。", "语速 " + speed + " 倍。", plan.instruction]
          .filter(Boolean)
          .join("\n"),
      },
      { role: "user", content: input },
    ],
  }
}
export function audioItem(method, data) {
  if (method.base === "openai-chat-audio") {
    const reply = data?.choices?.[0]?.message
    if (reply?.audio?.data) return { b64_json: reply.audio.data }
    const url = reply?.audio?.url ?? reply?.content?.match?.(/https?:\/\/[^\s)]+/iu)?.[0]
    if (url) return { url }
  }
  return data?.data?.[0] ?? data
}
