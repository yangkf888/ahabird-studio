// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { Worker } from "node:worker_threads"
import { randomUUID } from "node:crypto"
import { problem, validate } from "../errors.js"

const maxBytes = 8 * 1024 * 1024
let active = 0
async function invoke(scripts, hook = "", input = "", signal) {
  if (active >= 6) problem("同时运行的调用脚本过多，请稍后重试。", 429)
  active++
  try {
    return await run(scripts, hook, input, signal)
  } finally {
    active--
  }
}
function run(scripts, hook, input, signal) {
  signal?.throwIfAborted()
  validate(Buffer.byteLength(input) <= maxBytes, "传入调用脚本的数据过大。")
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.js", import.meta.url), {
      execArgv: [],
      env: {},
      workerData: { type: "studio-method", scripts, hook, input },
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
    })
    let settled = false
    function finish(result) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener("abort", abort)
      void worker.terminate()
      if (signal?.aborted) reject(signal.reason)
      else resolve(result)
    }
    const abort = () => finish({ error: "aborted" })
    signal?.addEventListener("abort", abort, { once: true })
    const timer = setTimeout(() => finish({ error: "timeout" }), 3000)
    worker.once("message", finish)
    worker.once("error", () => finish({ error: "script" }))
    worker.once("exit", () => finish({ error: "script" }))
  })
}
function checked(result) {
  if (result.error === "timeout") problem("调用脚本运行超时，已终止。请检查循环或输入。", 422)
  if (result.error === "syntax")
    problem(
      "第 " +
        (result.index + 1) +
        " 份调用脚本语法无效" +
        (result.line ? "，请检查第 " + result.line + " 行附近。" : "，请检查 JavaScript。"),
    )
  if (result.error) problem("调用脚本执行失败。请检查同步转换函数和返回格式。", 422)
}
export async function checkScripts(methods) {
  const scripts = [...new Set(methods.map((m) => m.script).filter(Boolean))]
  if (!scripts.length) return
  for (const script of scripts) {
    validate(
      /\b(?:function\s+(?:build|parse)\s*\(|(?:const|let|var)\s+(?:build|parse)\s*=)/u.test(script),
      "转换脚本应声明 build 或 parse 函数。仅修改接口路径时可留空。",
    )
    validate(
      !/\b(?:async\s+function\s+(?:build|parse)\b|(?:build|parse)\s*=\s*async\b)/u.test(script),
      "请使用同步的 build 和 parse 函数。",
    )
  }
  checked(await invoke(scripts))
}

export async function transform(method, hook, ctx, signal) {
  if (!method.script) return null
  validate(hook === "build" || hook === "parse")
  // Treat large media payloads as opaque references. A parser can return one
  // verbatim without making multiple copies of it inside the VM.
  const originals = new Map()
  const input = JSON.stringify(ctx, (_k, v) => {
    if (hook !== "parse" || typeof v !== "string" || v.length < 65536) return v
    const key = "studio-value:" + randomUUID()
    originals.set(key, v)
    return key
  })
  const out = await invoke([method.script], hook, input, signal)
  checked(out)
  validate(typeof out.output === "string" && Buffer.byteLength(out.output) <= maxBytes, "脚本输出过大或格式无效。")
  let data
  try {
    data = JSON.parse(out.output, (_k, v) => {
      if (typeof v !== "string" || !originals.has(v)) return v
      const raw = originals.get(v)
      originals.delete(v)
      return raw
    })
  } catch {
    problem("调用脚本须返回可以转换为 JSON 的数据。")
  }
  validate(!!data && Object.hasOwn(data, "value"), "请检查调用脚本的返回值，使用 null 可沿用内置解析。")
  return data.value
}
