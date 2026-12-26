// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { randomUUID } from "node:crypto"
import { strToU8, unzipSync, zipSync } from "fflate"
import { validate, problem } from "../errors.js"
import { builtin, normalizeMethod, normalizeLibrary, savedTemplate } from "./catalog.js"
import { previewMethod } from "./preview.js"
import { checkScripts } from "./scripts.js"

const format = "ahabird-studio-call-scripts"
const maxSize = 3 * 1024 * 1024
const maxMethods = 150
const guarded = async (methods, models) => {
  models.checkUploadFields(
    methods.map((method) => JSON.stringify(method)),
    "脚本中不能包含 API Key。",
  )
  await checkScripts(methods)
}
function encode(methods) {
  const files = {}
  const scripts = methods.map((m, i) => {
    const file = "scripts/" + i + ".js"
    files[file] = strToU8(
      m.script ?? "function build(ctx) { return ctx.body }\nfunction parse(ctx) { return null }\n",
    )
    const { base, name, description, type, paths, auth, references } = m
    return {
      base,
      name,
      description,
      type,
      paths: type === "video" ? { ...paths, content: paths.content ?? null } : paths,
      auth,
      references,
      file,
    }
  })
  files["manifest.json"] = strToU8(JSON.stringify({ format, version: 1, scripts }, null, 2))
  return Buffer.from(zipSync(files)).toString("base64")
}

function unpack(value) {
  validate(typeof value === "string" && value.length <= maxSize * 1.4, "请选择不超过 3 MiB 的脚本包。")
  const bytes = Buffer.from(value, "base64")
  validate(bytes.length > 0 && bytes.length <= maxSize && bytes.toString("base64") === value, "脚本包无法读取。")
  const decoder = new TextDecoder("utf-8", { fatal: true })
  try {
    if (bytes[0] !== 0x50) return { manifest: JSON.parse(decoder.decode(bytes)) }
    let size = 0,
      count = 0
    const seen = new Set()
    const files = unzipSync(bytes, {
      filter(entry) {
        const { name, originalSize } = entry
        // Archive tools often add a directory entry for scripts/.
        if (name === "scripts/" && !originalSize && !seen.has(name)) {
          seen.add(name)
          return false
        }
        validate(
          ++count <= maxMethods + 1 &&
            !seen.has(name) &&
            /^(?:manifest\.json|scripts\/[a-zA-Z0-9_-]{1,80}\.js)$/u.test(name) &&
            originalSize <= (name === "manifest.json" ? 512 * 1024 : 32768) &&
            (size += originalSize) <= maxSize,
          "脚本 ZIP 只允许 manifest.json 和 scripts/ 下的脚本文件，请检查大小和格式。",
        )
        seen.add(name)
        return true
      },
    })
    return { manifest: JSON.parse(decoder.decode(files["manifest.json"])), files }
  } catch (e) {
    if (e.name === "StudioError") throw e
    problem("无法读取脚本包，请使用 Studio 的 ZIP 脚本包或 JSON 插件。")
  }
}

function imported(value) {
  const { manifest, files } = unpack(value)
  validate(
    manifest?.format === format &&
      manifest.version === 1 &&
      Array.isArray(manifest.scripts) &&
      manifest.scripts.length > 0 &&
      manifest.scripts.length <= maxMethods,
    "不兼容的插件格式，请使用灵光鸟调用脚本 v1。其他项目的网络脚本需要改为 build 和 parse 接口。",
  )
  const used = new Set()
  const methods = manifest.scripts.map((raw) => {
    const base = savedTemplate(raw?.base)
    validate(base, "插件模板不存在。")
    let script = raw.script
    if (files) {
      validate(
        typeof raw.file === "string" &&
          raw.file.startsWith("scripts/") &&
          !used.has(raw.file) &&
          Object.hasOwn(files, raw.file) &&
          raw.script == null,
        "脚本文件缺失或重复。",
      )
      used.add(raw.file)
      try {
        script = new TextDecoder("utf-8", { fatal: true }).decode(files[raw.file])
      } catch {
        problem("请使用 UTF-8 脚本。")
      }
    } else validate(raw.file == null, "单个 JSON 插件需要内嵌 script 文字。")
    return normalizeMethod({
      ...raw,
      id: "cm_" + randomUUID(),
      type: raw.type ?? base.type,
      paths: { ...base.paths, ...raw.paths },
      script,
      source: "plugin",
    })
  })
  validate(!files || Object.keys(files).length === used.size + 1, "脚本包包含未登记的文件。")
  return methods
}

export async function exchangeMethods(models, input) {
  models.checkVersion(input.version)
  let result
  if (input.action === "import") {
    const methods = imported(input.file)
    await guarded(methods, models)
    result = { methods }
  } else if (input.action === "export") {
    const { callProfiles } = normalizeLibrary(input)
    const ids = input.builtins ?? []
    validate(
      Array.isArray(ids) && ids.every((id) => builtin(id)) && new Set(ids).size === ids.length,
      "请选择可用的内置调用方式。",
    )
    const methods = [...ids.map(builtin), ...callProfiles]
    validate(methods.length && methods.length <= maxMethods, "请先选择要导出的调用方式。")
    await guarded(methods, models)
    result = { file: encode(methods) }
  } else {
    validate(["validate", "test"].includes(input.action), "不支持的调用方式操作。")
    const method = normalizeMethod(input.method)
    await guarded([method], models)
    result = { method }
    if (input.action === "test") {
      const example = input.example
      validate(
        example &&
          typeof example === "object" &&
          !Array.isArray(example) &&
          Buffer.byteLength(JSON.stringify(example)) <= 65536,
        "测试数据应为不大于 64 KiB 的 JSON 对象。",
      )
      models.checkUploadFields([JSON.stringify(example)], "测试数据不能包含 API Key。")
      result.preview = await previewMethod(method, example)
    }
  }
  models.checkVersion(input.version)
  return result
}
