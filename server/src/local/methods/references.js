// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { validate, problem } from "../errors.js"
import { imageSize } from "./media.js"

export function usesFileForm(plan, fileCount, method) {
  return (
    method.references === "file" ||
    (method.references === "auto" &&
      !plan.referenceUpload &&
      (plan.kind === "video" || (plan.kind === "image" && fileCount > 0)))
  )
}

// Scripts can move opaque handles, never local paths, binary data or signed links.
// Resolve them only after the request has been checked. Cache only for this call.
export function prepareReferences(plan, files, method, storage, signal) {
  const transfer = plan.referenceUpload
  const form = usesFileForm(plan, files.length, method)
  const links = new Map(),
    issued = new Set()
  const handles = new Map()
  const refs = files.map((file, index) => {
    const value = "studio-ref:" + randomUUID()
    const base64 = "studio-ref:" + randomUUID()
    handles.set(value, { index, raw: false })
    handles.set(base64, { index, raw: true })
    return { type: file.type, mimeType: file.mimeType, value, base64 }
  })
  async function read(index, raw) {
    const f = files[index]
    if (!raw && transfer?.assetIds.includes(f.id)) {
      if (!links.has(index)) {
        const result = await storage.link(f, transfer, signal)
        if (transfer.source || result.expiresAt) issued.add(result.url)
        links.set(index, result.url)
      }
      return links.get(index)
    }
    if (form && !raw) return new Blob([readFileSync(f.path)], { type: f.mimeType })
    if (!raw) validate(!["ahabird", "url"].includes(method.references), "缺少已确认的参考素材上传通道。")
    if (f.size > 80 * 1024 * 1024) problem("参考文件超过 80 MiB，请压缩后再发送。", 413)
    const data = readFileSync(f.path).toString("base64")
    return raw ? data : "data:" + f.mimeType + ";base64," + data
  }
  function scrub(reply) {
    if (!reply || !issued.size) return reply
    return JSON.parse(JSON.stringify(reply), (_key, value) => {
      if (typeof value !== "string") return value
      for (const url of issued) value = value.replaceAll(url, "[临时参考素材]")
      return value
    })
  }
  function scriptContext(model, body, phase) {
    const byKind = (type) => refs.filter((f) => f.type === type).map((f) => f.value)
    return {
      phase,
      kind: method.type,
      model,
      prompt: plan.prompt,
      body,
      images: byKind("image"),
      videos: byKind("video"),
      audios: byKind("audio"),
      files: refs,
      options: {
        ratio: plan.ratio,
        resolution: plan.resolution,
        size: plan.kind === "image" ? (plan.imageSize ?? imageSize(plan, method.base)) : undefined,
        count: plan.outputSettings?.imageCount,
        quality: plan.outputSettings?.imageQuality,
        transparent: plan.outputSettings?.imageTransparentBackground,
        seconds: plan.duration,
        mode: plan.referenceMode,
        generateAudio: plan.generateAudio,
        watermark: plan.watermark,
        voice: plan.voice,
        speed: plan.rate,
        instructions: plan.instruction,
        instrumental: plan.instrumental,
      },
    }
  }
  async function encode(body) {
    const seen = new Map()
    let count = 0
    function verify(v, depth = 0, fieldArray = false) {
      validate(++count <= 50000 && depth <= 32, "调用参数嵌套过深或字段过多。")
      if (typeof v === "string") {
        const ref = handles.get(v)
        if (ref) {
          validate(
            !form || depth === 1 || (fieldArray && depth === 2),
            "文件表单中的参考素材须放在顶层字段或顶层数组中。",
          )
          validate(!seen.has(ref.index), "同一素材在请求中重复引用。")
          validate(!ref.raw || !transfer?.assetIds.includes(files[ref.index].id), "已选择外链的素材不能改为内联。")
          seen.set(ref.index, ref.raw)
        } else validate(!/^studio-ref:[a-f0-9-]{36}$/u.test(v), "无效的素材标识。")
      } else if (v && typeof v === "object")
        for (const item of Object.values(v)) verify(item, depth + 1, Array.isArray(v))
    }
    verify(body)
    validate(seen.size === files.length, "调用方式没有包含所有参考素材，请调整脚本或移除不需要的素材。")
    if (form) {
      const data = new FormData()
      for (const [key, entries] of Object.entries(body)) {
        validate(/^[\w.\[\]-]{1,128}$/u.test(key), "表单字段名称不正确。")
        for (const part of Array.isArray(entries) ? entries : [entries]) {
          if (part == null) continue
          const ref = handles.get(part)
          if (ref && !ref.raw) data.append(key, await read(ref.index, false), files[ref.index].originalName)
          else
            data.append(
              key,
              ref ? await read(ref.index, true) : typeof part === "object" ? JSON.stringify(part) : String(part),
            )
        }
      }
      return data
    }
    const values = new Map()
    for (const [index, raw] of seen) values.set(index, await read(index, raw))
    return JSON.stringify(body, (_key, v) => (handles.has(v) ? values.get(handles.get(v).index) : v))
  }
  return { refs, form, scriptContext, scrub, encode }
}
