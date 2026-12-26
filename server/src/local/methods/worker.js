// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { parentPort, workerData } from "node:worker_threads"
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core"
import RELEASE_SYNC from "@jitl/quickjs-wasmfile-release-sync"

// No handles to the host, module loader or network are installed in the guest.
// Each transform has its own VM. The parent also terminates stuck workers.
async function execute({ scripts, input, hook }) {
  const quickjs = await newQuickJSWASMModuleFromVariant(RELEASE_SYNC)
  const vm = quickjs.newContext()
  try {
    vm.runtime.setMemoryLimit(32 * 1024 * 1024)
    vm.runtime.setMaxStackSize(512 * 1024)
    const deadline = Date.now() + 400
    vm.runtime.setInterruptHandler(() => Date.now() > deadline)
    if (hook) {
      const encoded = vm.newString(input)
      vm.setProp(vm.global, "__payload", encoded)
      encoded.dispose()
    }
    for (let i = 0; i < scripts.length; i++) {
      const handler = hook === "parse" ? "parse" : "build"
      // Compile the same strict program during import without evaluating
      // its top level. Each execution uses a fresh global context.
      const program =
        '"use strict";\n' +
        scripts[i] +
        '\n;if(typeof build!=="function"&&typeof parse!=="function")throw Error("hooks");' +
        'JSON.stringify({value:(function(v){if(v && typeof v.then==="function")throw Error("sync"); return v})(' +
        "typeof " +
        handler +
        '==="function"?' +
        handler +
        "(JSON.parse(__payload)):null)})"
      const result = vm.evalCode(program, "method.js", { type: "global", compileOnly: !hook })
      if (result.error) {
        // Only the compiler's line number is public. Never expose runtime
        // exception messages, which may contain part of a prompt or response.
        const line = hook ? 0 : Number(vm.dump(result.error)?.stack?.match(/method\.js:(\d+)/u)?.[1]) - 1
        result.error.dispose()
        return {
          error: Date.now() > deadline ? "timeout" : hook ? "script" : "syntax",
          index: i,
          line: line > 0 ? line : 0,
        }
      }
      try {
        if (hook) return { output: vm.getString(result.value) }
      } finally {
        result.value.dispose()
      }
    }
    return { ok: true }
  } finally {
    vm.dispose()
  }
}
if (parentPort && workerData?.type === "studio-method") {
  execute(workerData)
    .then((output) => parentPort.postMessage(output))
    .catch(() => parentPort.postMessage({ error: "script" }))
}
