// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { validate } from "../errors.js"
import { normalizeResolution } from "../creation-defaults.js"
import { checkRequest } from "./catalog.js"
import { mediaBody } from "./media.js"
import { initialMessages, textAdapter } from "./text.js"
import { prepareReferences } from "./references.js"
import { transform } from "./scripts.js"

// Exercise the same request templates as generation. This module has neither
// a transport nor a workspace. A preview never resolves or uploads a file.
export async function previewMethod(method, example) {
  const {
    phase = "create",
    taskId = "demo-task",
    model = "demo-model",
    prompt = "示例输入",
    response = {},
    options = {},
  } = example
  validate(["create", "edit", "poll"].includes(phase) && method.paths[phase], "此模板不支持所选测试阶段。")
  validate(
    typeof model === "string" &&
      model.trim() &&
      typeof prompt === "string" &&
      options &&
      typeof options === "object" &&
      !Array.isArray(options),
    "请检查测试模型、文字和 options。",
  )
  const kind = method.type
  const shared = { phase, model, kind, taskId: phase === "poll" ? taskId : undefined }
  const preview = {}
  if (phase !== "poll") {
    const plan = {
      kind,
      prompt,
      history: [],
      system: "示例指令",
      ratio: options.ratio === "adaptive" ? "auto" : (options.ratio ?? (kind === "video" ? "16:9" : "1:1")),
      resolution:
        kind === "image" || kind === "video"
          ? (normalizeResolution(kind, options.resolution) ?? (kind === "video" ? "720p" : "1K"))
          : (options.resolution ?? "1K"),
      duration: options.seconds ?? 5,
      referenceMode: options.mode ?? "none",
      generateAudio: options.generateAudio,
      watermark: options.watermark,
      voice: options.voice ?? "alloy",
      rate: options.speed,
      instruction: options.instructions,
      instrumental: options.instrumental,
      outputSettings: {
        imageCount: options.count ?? 1,
        imageQuality: options.quality,
        imageTransparentBackground: options.transparent,
      },
    }
    validate(typeof plan.ratio === "string" && typeof plan.resolution === "string", "示例比例和分辨率应为文字。")
    const files = phase === "edit" ? [{ type: "image", mimeType: "image/png" }] : []
    const { refs, form, scriptContext } = prepareReferences(plan, files, method)
    const body =
      example.body ??
      (kind === "text"
        ? textAdapter(method, model, refs).build(initialMessages(plan, refs))
        : mediaBody(method, model, plan, refs, form))
    const ctx = scriptContext(model, body, phase)
    ctx.options = { ...ctx.options, ...options }
    if (kind === "image" || kind === "video") {
      ctx.options.ratio = plan.ratio
      ctx.options.resolution = plan.resolution
    }
    preview.body = (await transform(method, "build", ctx)) ?? body
    checkRequest(method, preview.body, model, ctx.options.count)
  }
  preview.parsed = await transform(method, "parse", { ...shared, response })
  validate(Buffer.byteLength(JSON.stringify(preview)) < 128 * 1024, "测试输出过大，请使用更小的示例。")
  return preview
}
