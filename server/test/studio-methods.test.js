import test from "node:test"
import { zipSync, unzipSync, strToU8 } from "fflate"
import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { boot, image } from "./helpers/studio-fixture.js"
import { createProvider } from "../src/local/provider.js"
import { inheritedTextMethod } from "../src/shared/text-protocol.js"
import { builtins, builtin, normalizeMethod, requestUrl } from "../src/local/methods/catalog.js"
import { checkScripts, transform } from "../src/local/methods/scripts.js"

const pack = readFileSync(new URL("../../docs/examples/call-methods/video-demo.json", import.meta.url))
const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
const sampleImage = image.toString("base64")
const secret = "method-fixture-only"
const imageFile = {
  id: "a",
  type: "image",
  mimeType: "image/png",
  size: image.length,
  originalName: "studio.png",
  path: new URL("../../web/public/brand/lingguang-bird-icon.png", import.meta.url),
}
const model = "example-model"
function channel(baseUrl, models, protocol = "openai") {
  return {
    id: "local",
    baseUrl,
    name: "方案测试",
    protocol,
    groups: [{ id: "a", name: "共享分组", models, apiKey: secret }],
  }
}
async function gateway(t, handler) {
  const received = []
  const server = createServer(async (req, res) => {
    let parts = []
    for await (const part of req) parts.push(part)
    const raw = Buffer.concat(parts)
    const data = req.headers["content-type"]?.includes("application/json") ? JSON.parse(raw) : null
    const row = { url: req.url, method: req.method, headers: req.headers, raw, data }
    received.push(row)
    const reply = handler(row, res)
    if (reply === undefined) return
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify(reply))
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return { url: "http://127.0.0.1:" + server.address().port, received }
}
const apply = (f, input) => f.api("/settings", input, "PUT")
const exchange = (f, state, args) => f.api("/settings/methods", { version: state.version, ...args })

test("image and chat bindings coexist on a single model; changing an adapter invalidates prior approval", async (t) => {
  const f = await boot(t)
  const site = await gateway(t, ({ url }) =>
    url.endsWith(":generateContent")
      ? { candidates: [{ content: { parts: [{ inlineData: { data: sampleImage, mimeType: "image/png" } }] } }] }
      : { data: [{ b64_json: sampleImage }] },
  )
  const state = await f.api("/settings")
  const c = channel(
    site.url + "/gateway/v1",
    [{ name: model, kinds: ["image", "text"], methods: { image: "gemini-image", text: "openai-text" } }],
    "ahabird",
  )
  const other = structuredClone(c.groups[0])
  other.id = "b"
  other.name = "第二分组"
  other.apiKey = "group-two-fixture"
  other.models[0].methods.image = "openai-image"
  c.groups.push(other)
  const s = await apply(f, { ...state, channels: [c] })
  const doc = await f.create(),
    file = await f.upload()
  const input = { documentId: doc.id, kind: "image", assetIds: [file.id], prompt: "一片树叶" }
  const first = await f.api("/jobs/prepare", input)
  assert.equal(first.methodName, "Gemini 协议生图")
  assert.equal(first.requestUrl, site.url + "/gateway/v1beta/models/" + model + ":generateContent")
  assert.equal(first.referenceUpload, undefined)
  assert.equal(site.received.length, 0)
  const a = await f.api("/jobs/submit", { key: first.key })
  assert.equal((await f.done(a.id)).status, "success")
  assert.equal(site.received.length, 1)
  assert.equal(site.received[0].headers["x-goog-api-key"], secret)
  assert.equal(site.received[0].headers.authorization, undefined)
  assert.equal(site.received[0].data.contents[0].parts[1].inlineData.data, sampleImage)
  const second = (await f.api("/models")).scenes["canvas.image"].options[1]
  await f.generate({ ...input, routeKey: second.routeKey })
  assert.equal(site.received[1].url, "/gateway/v1/images/edits")
  assert.equal(site.received[1].headers.authorization, "Bearer group-two-fixture")
  assert.match(site.received[1].headers["content-type"], /^multipart/)
  const old = await f.api("/jobs/prepare", input)
  s.channels[0].groups[0].models[0].methods.image = "openai-chat-image"
  await apply(f, s)
  assert.equal((await f.call("/jobs/submit", { key: old.key })).status, 409)
  assert.equal(site.received.length, 2)
  await f.restart()
  const current = await f.api("/settings")
  assert.deepEqual(current.channels[0].groups[0].models[0].methods, {
    image: "openai-chat-image",
    text: "openai-text",
  })
  assert.ok(!JSON.stringify(current).includes(secret))
})

test("imported video adapter runs with host credentials and resumes after a script replacement without a second POST", async (t) => {
  const f = await boot(t)
  let failed = false
  const site = await gateway(t, ({ url, method }, res) => {
    if (method === "POST") return { job: { number: "demo/id" } }
    if (url === "/v1/demo/tasks/demo%2Fid") {
      if (!failed) {
        failed = true
        res.writeHead(503).end()
        return
      }
      return { job: { state: "ready", file: site.url + "/file.mp4" } }
    }
    if (url === "/file.mp4") {
      res.writeHead(200, { "Content-Type": "video/mp4" }).end(clip)
      return
    }
    res.writeHead(404).end()
  })
  const state = await f.api("/settings")
  const { methods } = await exchange(f, state, { action: "import", file: pack.toString("base64") })
  assert.equal(methods.length, 1)
  const method = methods[0]
  const binding = { name: model, kinds: ["video"], methods: { video: method.id } }
  const s = await apply(f, { ...state, channels: [channel(site.url, [binding])], callProfiles: methods })
  const doc = await f.create()
  const input = {
    kind: "video",
    documentId: doc.id,
    prompt: "银杏",
    duration: 7,
    assetIds: [(await f.upload()).id],
  }
  const confirmation = await f.api("/jobs/prepare", input)
  assert.equal(site.received.length, 0)
  assert.equal(confirmation.methodSource, "plugin")
  const created = await f.api("/jobs/submit", { key: confirmation.key })
  const incomplete = await f.done(created.id)
  assert.equal(incomplete.resumable, true, incomplete.error)
  assert.equal(site.received[0].data.duration, 7)
  assert.equal(site.received[0].data.input.text, "银杏")
  assert.match(site.received[0].data.input.images[0], /^data:image\/png;base64,/)
  assert.equal(site.received[0].headers["x-api-key"], secret)
  assert.ok(!JSON.stringify(incomplete).includes("function parse"))
  s.callProfiles[0].paths.poll = "/v1/wrong/{id}"
  await apply(f, s)
  await f.restart()
  const fresh = await f.api("/settings")
  fresh.channels[0].groups[0].apiKey = secret
  await apply(f, fresh)
  await f.api("/jobs/" + created.id + "/resume", {})
  const job = await f.done(created.id)
  assert.equal(job.status, "success", job.error)
  assert.deepEqual(
    site.received.map((r) => [r.method, r.url]),
    [
      ["POST", "/v1/demo/tasks"],
      ["GET", "/v1/demo/tasks/demo%2Fid"],
      ["GET", "/v1/demo/tasks/demo%2Fid"],
      ["GET", "/file.mp4"],
    ],
  )
  assert.equal(site.received.at(-1).headers["x-api-key"], undefined)
  assert.equal((await f.api("/jobs/submit", { key: confirmation.key })).id, created.id)
  assert.equal(site.received.length, 4)
})

const baseUrl = "https://relay.example.com/proxy/v1"
const connection = (callMethod) => ({ baseUrl, protocol: "openai", apiKey: secret, model, callMethod })
const custom = (base = "openai-image", script = "", overrides = {}) =>
  normalizeMethod({ ...builtin(base), id: "cm_preview", source: "custom", script, ...overrides })
function fake(responses) {
  const calls = []
  const provider = createProvider(
    async (url, init) => {
      const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body
      calls.push({ url: String(url), headers: init.headers, method: init.method, redirect: init.redirect, body })
      const next = responses.shift()
      if (!next) throw Error("unexpected extra request")
      return next instanceof Response ? next : Response.json(next)
    },
    { pollMs: 0 },
  )
  return {
    calls,
    run: (plan, method, files = [], options) =>
      provider.execute(plan, connection(typeof method === "string" ? builtin(method) : method), files, options),
  }
}
const draw = { kind: "image", prompt: "一朵花", ratio: "1:1", resolution: "1K", outputSettings: { imageCount: 1 } }
test("image sizes keep the requested tier, respect explicit pixels and never force a square for auto", async () => {
  for (const [resolution, ratio, size] of [
    ["1K", "3:2", "1536x1024"],
    ["2K", "1:1", "2048x2048"],
    ["3K", "1:1", "3072x3072"],
    ["4K", "1:1", "4096x4096"],
    ["8K", "1:1", "8192x8192"],
    ["8K", "9:16", "4608x8192"],
    ["8K", "auto", "auto"],
  ]) {
    const site = fake([{ data: [{ b64_json: sampleImage }] }])
    await site.run({ ...draw, resolution, ratio }, "openai-image")
    assert.equal(site.calls[0].body.size, size)
  }
  const edit = fake([{ data: [{ b64_json: sampleImage }] }])
  await edit.run(
    { ...draw, resolution: "8K", ratio: "auto", imageValues: { width: 864, height: 1536 } },
    "openai-image",
    [imageFile],
  )
  assert.equal(edit.calls[0].body.get("size"), "864x1536")
  const native = fake([{ candidates: [{ content: { parts: [{ inlineData: { data: sampleImage } }] } }] }])
  await native.run({ ...draw, resolution: "8K", ratio: "auto" }, "gemini-image")
  assert.deepEqual(native.calls[0].body.generationConfig.imageConfig, { imageSize: "8K" })
})

test("video form sizes use the selected short edge, JSON accepts adaptive without a hard-coded ratio", async () => {
  for (const [resolution, ratio, size] of [
    ["720p", "16:9", "1280x720"],
    ["768p", "4:3", "1024x768"],
    ["2K", "9:16", "1440x2560"],
    ["4K", "16:9", "3840x2160"],
    ["4K", "auto", null],
  ]) {
    const site = fake([new Response(clip, { headers: { "content-type": "video/mp4" } })])
    await site.run({ kind: "video", prompt: "花开", duration: 6, ratio, resolution }, "openai-video")
    assert.equal(site.calls[0].body.get("size"), size)
    assert.equal(site.calls[0].body.get("seconds"), "6")
  }
  for (const resolution of ["768p", "2K", "4K"]) {
    const site = fake([new Response(clip, { headers: { "content-type": "video/mp4" } })])
    await site.run({ kind: "video", prompt: "花开", duration: 6, ratio: "auto", resolution }, "ahabird-video")
    assert.deepEqual(site.calls[0].body, { model, prompt: "花开", seconds: 6, resolution })
  }
})

const textPlan = { kind: "agent", system: "只用文字回答。", history: [], prompt: "请给一份建议。", toolRounds: 2 }
test("the shipped catalog offers no per-vendor async video implementations", () => {
  assert.deepEqual(
    builtins.filter((m) => m.type === "video").map((m) => m.id),
    ["ahabird-video", "openai-video"],
  )
  assert.equal(new Set(builtins.map((m) => m.id)).size, builtins.length)
  for (const type of ["text", "image", "video", "audio", "music"])
    for (const channel of ["openai", "ahabird"]) {
      assert.equal(builtins.filter((m) => m.type === type && m.defaults.includes(channel)).length, 1)
    }
})
test("all built-in templates stay on the selected channel at every request phase", () => {
  for (const baseUrl of ["https://api.ahabird.com/v1", "https://relay.example.com/proxy/v1"]) {
    for (const template of builtins) {
      for (const phase of Object.keys(template.paths)) {
        const url = new URL(requestUrl({ baseUrl, model }, template, phase, "item"))
        assert.equal(url.origin, new URL(baseUrl).origin)
        if (baseUrl.includes("/proxy/")) assert.ok(url.pathname.startsWith("/proxy/"))
      }
    }
  }
})
test("custom text channels use supported endpoints and list format regardless of host", () => {
  for (const baseUrl of ["https://relay.example.com/v1", "https://models.example.org/proxy/v1"]) {
    const channel = { baseUrl, protocol: "openai", format: "openai" }
    assert.equal(inheritedTextMethod(channel, "gpt-5-demo", "text"), undefined)
    assert.equal(inheritedTextMethod(channel, model, "text", ["responses"]), "openai-text")
    assert.equal(inheritedTextMethod(channel, model, "vision", ["messages"]), "anthropic-text")
    assert.equal(inheritedTextMethod(channel, model, "text", ["chat_completions"]), "openai-chat-text")
    assert.equal(inheritedTextMethod({ ...channel, format: "gemini" }, model, "understanding"), "gemini-text")
  }
})
test("each image protocol serializes its actual references and reads its own result format", async () => {
  const uri = "data:image/png;base64," + sampleImage
  const cases = [
    [
      "openai-chat-image",
      "/chat/completions",
      { choices: [{ message: { content: "完成 ![作品](" + uri + ")" } }] },
      (b) => assert.equal(b.messages[0].content[1].image_url.url, uri),
    ],
    [
      "openai-responses-image",
      "/responses",
      { output: [{ type: "image_generation_call", result: sampleImage }] },
      (b) => {
        assert.equal(b.input[0].content[1].image_url, uri)
        assert.equal(b.tools[0].type, "image_generation")
        assert.equal(b.tools[0].size, "1024x1024")
        assert.equal(b.store, false)
      },
    ],
    [
      "extra-body-image",
      "/images/generations",
      { data: [{ b64_json: sampleImage }] },
      (b) => assert.deepEqual(b.extra_body, { image: [uri], response_format: "b64_json" }),
    ],
    ["grok-image", "/images/edits", { data: [{ url: uri }] }, (b) => assert.equal(b.image.url, uri)],
    [
      "openai-image",
      "/images/edits",
      { data: [{ b64_json: sampleImage }] },
      (b) => assert.equal(b.get("image").size, image.length),
    ],
  ]
  for (const [method, endpoint, response, check] of cases) {
    const { run, calls } = fake([response])
    const result = await run(draw, method, [imageFile])
    assert.equal(calls.length, 1, method)
    assert.equal(calls[0].url, baseUrl + endpoint)
    assert.equal(calls[0].headers.Authorization, "Bearer " + secret)
    assert.equal(calls[0].redirect, "manual")
    check(calls[0].body)
    assert.ok(image.equals(result.media[0].buffer))
  }
  const { run, calls } = fake([{ data: [{ b64_json: sampleImage }] }])
  await run(draw, "grok-image", [imageFile, { ...imageFile, id: "b" }])
  assert.deepEqual(
    calls[0].body.images.map((i) => i.url),
    [uri, uri],
  )
})
test("text protocols retain native tool and multimodal state across agent turns", async () => {
  const name = "check_voiceover",
    id = "turn-1",
    args = { text: "一二三", durationSeconds: 5 }
  const call = { id, type: "function", function: { name, arguments: JSON.stringify(args) } }
  const native = { functionCall: { id, name, args }, thoughtSignature: "sample-signature" }
  const value = "可以开始。"
  const cases = [
    [
      "gemini-text",
      [
        { candidates: [{ content: { parts: [native] } }] },
        { candidates: [{ content: { parts: [{ text: "隐藏", thought: true }, { text: value }] } }] },
      ],
      ([a, b]) => {
        assert.equal(a.url, baseUrl.slice(0, -3) + "/v1beta/models/" + model + ":generateContent")
        assert.equal(a.headers["x-goog-api-key"], secret)
        assert.ok(a.body.tools[0].functionDeclarations.length > 0)
        assert.equal(a.body.contents[0].parts[1].inlineData.data, sampleImage)
        assert.deepEqual(b.body.contents.at(-2).parts[0], native)
        assert.equal(b.body.contents.at(-1).parts[0].functionResponse.id, id)
      },
    ],
    [
      "anthropic-text",
      [{ content: [{ type: "tool_use", id, name, input: args }] }, { content: [{ type: "text", text: value }] }],
      ([a, b]) => {
        assert.equal(a.url, baseUrl + "/messages")
        assert.equal(a.headers["x-api-key"], secret)
        assert.equal(a.headers["anthropic-version"], "2023-06-01")
        assert.equal(a.body.messages[0].content[1].source.data, sampleImage)
        assert.equal(b.body.messages.at(-1).content[0].tool_use_id, id)
      },
    ],
    [
      "openai-text",
      [
        { output: [{ type: "function_call", call_id: id, name, arguments: call.function.arguments }] },
        { output: [{ type: "message", content: [{ type: "output_text", text: value }] }] },
      ],
      ([a, b]) => {
        assert.equal(a.url, baseUrl + "/responses")
        assert.equal(a.body.store, false)
        assert.equal(a.body.input[0].content[1].type, "input_image")
        assert.equal(b.body.input.at(-1).type, "function_call_output")
        assert.equal(b.body.input.at(-1).call_id, id)
      },
    ],
    ...["openai-chat-text", "inline-chat-text"].map((base) => [
      base,
      [{ choices: [{ message: { tool_calls: [call] } }] }, { choices: [{ message: { content: value } }] }],
      ([a, b]) => {
        assert.equal(a.url, baseUrl + "/chat/completions")
        assert.equal(b.body.messages.at(-1).tool_call_id, id)
      },
    ]),
  ]
  for (const [method, responses, check] of cases) {
    const { calls, run } = fake(responses)
    const result = await run(textPlan, method, [imageFile])
    assert.equal(result.text, value)
    assert.equal(result.trace[0].ok, true, method)
    assert.equal(calls.length, 2)
    check(calls)
    assert.ok(calls[0].body.tools)
    assert.equal(calls[1].body.tools, undefined)
  }
})
test("speech, Chat audio and music accept binary or JSON results and stay on the chosen endpoint", async () => {
  const file = Buffer.from("example bytes for transcoding")
  for (const [kind, call, reply, endpoint] of [
    [
      "audio",
      "openai-chat-audio",
      { choices: [{ message: { audio: { data: file.toString("base64") } } }] },
      "/chat/completions",
    ],
    ["audio", "openai-audio", new Response(file, { headers: { "content-type": "audio/mpeg" } }), "/audio/speech"],
    ["music", "openai-music", { data: [{ b64_json: file.toString("base64") }] }, "/music/generations"],
  ]) {
    const { calls, run } = fake([reply])
    const result = await run({ kind, prompt: "一二三", voice: "alloy", rate: 1 }, call)
    assert.equal(calls[0].url, baseUrl + endpoint)
    assert.equal(calls.length, 1)
    assert.ok(file.equals(result.media[0].buffer))
  }
})
test("scripts receive opaque media handles, never a path, API key or Node host", async () => {
  const adapter = custom(
    "openai-image",
    [
      "function build(ctx) {",
      " if ([typeof process,typeof fetch,typeof require,typeof XMLHttpRequest,typeof WebAssembly].some(s=>s!=='undefined')) throw Error('host')",
      " if (!ctx.files[0].value.startsWith('studio-ref:') || ctx.files[0].path || ctx.apiKey) throw Error('metadata')",
      " return { model:ctx.model, ref:ctx.images[0], input:ctx.prompt, flags:[ctx.options.ratio,ctx.options.count] }",
      "}",
      "function parse(ctx) { return {b64_json:ctx.response.output.pixels} }",
    ].join("\n"),
    { auth: "api-key", references: "inline", paths: { create: "/v1/art", edit: "/v1/art/{model}:transform" } },
  )
  const { calls, run } = fake([{ output: { pixels: sampleImage } }])
  const result = await run(draw, adapter, [imageFile])
  assert.equal(calls[0].headers["api-key"], secret)
  assert.equal(calls[0].url, baseUrl + "/art/" + model + ":transform")
  assert.deepEqual(calls[0].body, {
    model,
    ref: "data:image/png;base64," + sampleImage,
    input: draw.prompt,
    flags: ["1:1", 1],
  })
  assert.ok(image.equals(result.media[0].buffer))
  const many = "A".repeat(200000)
  assert.equal((await transform(adapter, "parse", { response: { output: { pixels: many } } })).b64_json, many)
})
test("host validates custom uploads, credentials, result URLs, and file representation before use", async () => {
  for (const [script, references, why] of [
    ["return {}", "inline", /没有包含所有/],
    ["return {n:99,image:ctx.images}", "inline", /超过本次确认/],
    ["return {model:'another',image:ctx.images}", "inline", /替换/],
    ["return {image:ctx.images,other:ctx.images}", "inline", /重复引用/],
    ["return {data:{image:ctx.images}}", "file", /顶层/],
    ["return {data:ctx.images}", "url", /上传通道/],
  ]) {
    const { calls, run } = fake([])
    const method = custom("openai-image", "function build(ctx){" + script + "}", { references })
    await assert.rejects(run(draw, method, [imageFile]), why)
    assert.equal(calls.length, 0)
  }
  const { calls, run } = fake([{ status: "fake" }, { status: secret }])
  const method = custom("openai-image", "function parse(){return {url:'https://unrelated.example.com/file.png'}}")
  await assert.rejects(run(draw, method), /实际提供/)
  await assert.rejects(run(draw, method), /敏感凭据/)
  assert.equal(calls.length, 2)
})
test("a missing or incompatible model method fails at save and protocol limits fail before submission", async (t) => {
  const f = await boot(t)
  const init = await f.api("/settings")
  const site = await gateway(t, () => ({}))
  const save = (id, extra = {}) =>
    f.call(
      "/settings",
      {
        ...init,
        ...extra,
        channels: [channel(site.url, [{ name: model, kinds: ["image"], methods: { image: id } }])],
      },
      "PUT",
    )
  for (const bad of ["missing", "ahabird-video", null, "", "cm_empty"]) assert.equal((await save(bad)).status, 400)
  assert.equal((await save("gemini-image", { hiddenMethods: ["gemini-image"] })).status, 400)
  assert.equal((await save("gemini-image")).status, 200)
  const doc = await f.create()
  const option = (await f.api("/models")).scenes["canvas.image"].options[0]
  assert.equal(option.modelCapability.schema.fields.find((x) => x.path === "outputCount").max, 1)
  for (const outputSettings of [
    { imageCount: 2 },
    { imageQuality: "high" },
    { imageTransparentBackground: true },
  ]) {
    const res = await f.call("/jobs/prepare", {
      kind: "image",
      documentId: doc.id,
      prompt: "一片树叶",
      outputSettings,
    })
    assert.equal(res.status, 400)
  }
  assert.equal(site.received.length, 0)
})

test("paths encode tokens inside a single channel and reject other origins, credential parameters and invalid IDs", () => {
  const method = custom("openai-video", "", {
    paths: { create: "/v1/tasks/{model}", poll: "/api/check?task={id}&version={model}" },
  })
  const c = { baseUrl, model: "series/a b" }
  assert.equal(requestUrl(c, method, "create"), baseUrl + "/tasks/series%2Fa%20b")
  assert.equal(
    requestUrl(c, method, "poll", "id/1?job=a"),
    "https://relay.example.com/proxy/api/check?task=id%2F1%3Fjob%3Da&version=series%2Fa%20b",
  )
  assert.throws(() => requestUrl(c, method, "poll", ".."), /标识/)
  for (const path of [
    "https://outside.example.com/create",
    "//outside.example.com",
    "/v1/a/../b",
    "/v1/a//new",
    "/invalid#frag",
    "/test?key=fixture",
    "/bad%2Fvalue",
    "/v1/{id}",
    "/test/{other}",
    "/path\\x",
    " /v1/\ninvalid",
  ]) {
    assert.throws(
      () => custom("openai-image", "", { paths: { create: path, edit: "/x" } }),
      { name: "StudioError" },
      path,
    )
  }
  assert.throws(() => custom("openai-video", "", { paths: { create: "/v1/a", poll: "/check" } }), /id/)
  assert.throws(() => custom("openai-video", "", { type: "text" }), /不匹配/)
  assert.throws(() => custom("openai-video", "", { auth: "custom-unknown" }), /鉴权/)
})
test("untrusted JS is not executed at import; deadlines, syntax, return type and abort are enforced", async () => {
  const code = "throw new Error('private-input');function parse(ctx){return ctx.response}"
  await checkScripts([{ script: code }])
  await assert.rejects(
    transform({ script: code }, "parse", {}),
    (e) => e.name === "StudioError" && !e.message.includes("private-input"),
  )
  await assert.rejects(checkScripts([{ script: "function parse(ctx) { return } }" }]), /语法无效/)
  await assert.rejects(checkScripts([{ script: "function transform() {}" }]), /build/)
  await assert.rejects(checkScripts([{ script: "async function build(ctx){return ctx.body}" }]), /同步/)
  await assert.rejects(transform({ script: "function build(){while(true){}}" }, "build", {}), /超时/)
  await assert.rejects(transform({ script: "function parse(){}" }, "parse", {}), /返回值/)
  const controller = new AbortController()
  const pending = transform({ script: "function parse(){while(true){}}" }, "parse", {}, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: "AbortError" })
  const script = "let value=0; function parse(){return ++value}"
  for (let i = 0; i < 2; i++) assert.equal(await transform({ script }, "parse", {}), 1)
})
test("ZIP export and JSON import preserve optional content and never include group keys, channels or original IDs", async (t) => {
  const f = await boot(t)
  const c = channel("https://private.example.com/v1", [{ name: model, kinds: ["video"] }])
  const state = await apply(f, { ...(await f.api("/settings")), channels: [c] })
  const send = (input) => exchange(f, state, input)
  const {
    methods: [plugin],
  } = await send({ action: "import", file: pack.toString("base64") })
  assert.equal(plugin.paths.content, undefined)
  const { file } = await send({ action: "export", callProfiles: [plugin], builtins: builtins.map((m) => m.id) })
  const files = unzipSync(Buffer.from(file, "base64"))
  const raw = Object.values(files)
    .map((bytes) => Buffer.from(bytes).toString())
    .join("\n")
  for (const part of [secret, "private.example.com", plugin.id, model]) assert.ok(!raw.includes(part))
  const withDirectory = Buffer.from(zipSync({ ...files, "scripts/": new Uint8Array() })).toString("base64")
  const { methods: fromFolder } = await send({ action: "import", file: withDirectory })
  assert.equal(fromFolder.length, builtins.length + 1)
  const { methods } = await send({ action: "import", file })
  assert.equal(methods.length, builtins.length + 1)
  assert.ok(methods.every((m) => m.source === "plugin"))
  assert.notEqual(methods.at(-1).id, plugin.id)
  assert.deepEqual({ ...methods.at(-1), id: plugin.id }, plugin)
  assert.equal((await f.api("/settings")).callProfiles, undefined)
  const response = await f.call("/settings/methods", {
    version: state.version,
    action: "export",
    callProfiles: [{ ...plugin, description: secret }],
  })
  assert.equal(response.status, 400)
  assert.ok(!(await response.text()).includes(secret))
  const active = await apply(f, {
    ...state,
    callProfiles: [plugin],
    hiddenMethods: ["grok-image"],
    channels: [channel(c.baseUrl, [{ name: model, kinds: ["video"], methods: { video: plugin.id } }])],
  })
  const exported = await f.api("/settings/transfer", { action: "export", version: active.version })
  assert.deepEqual(exported.config.callProfiles, [plugin])
  assert.ok(!JSON.stringify(exported).includes(secret))
  const encrypted = await f.api("/settings/transfer", {
    version: active.version,
    action: "export",
    includeKeys: true,
    passphrase: "sample-passphrase",
  })
  const recipient = await boot(t)
  const target = await recipient.api("/settings")
  const preview = await recipient.api("/settings/transfer", {
    version: target.version,
    action: "preview",
    file: encrypted,
    passphrase: "sample-passphrase",
  })
  assert.equal(preview.keyCount, 1)
  assert.ok(!JSON.stringify(preview).includes(secret))
  assert.equal((await recipient.api("/settings")).callProfiles, undefined)
  const saved = await apply(recipient, { version: target.version, importToken: preview.token })
  assert.deepEqual(saved.callProfiles, [plugin])
  assert.deepEqual(saved.hiddenMethods, ["grok-image"])
  assert.equal(saved.channels[0].groups[0].models[0].methods.video, plugin.id)
  assert.equal(saved.channels[0].groups[0].hasKey, true)
  assert.equal((await f.call("/settings/methods", { version: state.version, action: "import", file })).status, 409)
})
test("invalid import, broken override, orphan file, or script with a key leaves settings untouched", async (t) => {
  const f = await boot(t)
  const state = await f.api("/settings")
  const raw = JSON.parse(pack)
  const convert = (value) => Buffer.from(JSON.stringify(value)).toString("base64")
  const zip = (names) =>
    Buffer.from(
      zipSync({ "manifest.json": pack, ...Object.fromEntries(names.map((n) => [n, strToU8("invalid")])) }),
    ).toString("base64")
  const packWith = (patch) => convert({ ...raw, scripts: [{ ...raw.scripts[0], ...patch }] })
  for (const file of [
    "not base64",
    convert({ version: 1, scripts: [] }),
    convert({ ...raw, version: 3 }),
    packWith({ script: "function build( " }),
    packWith({ script: "function build(){return 'Bearer " + "x".repeat(24) + "'}" }),
    packWith({ script: "x".repeat(33000) }),
    packWith({ paths: { poll: "/missing" } }),
    zip(["ignored.js"]),
    zip(["scripts/../code.js"]),
    zip(["scripts/orphan.js"]),
  ]) {
    const result = await f.call("/settings/methods", { version: state.version, action: "import", file })
    assert.equal(result.status, 400)
  }
  const m = custom("openai-image", "function build() {}")
  const channels = [channel(baseUrl, [{ name: model, kinds: ["image"] }])]
  for (const list of [[m, m], [{ ...m, script: "function parse(){" }], [{ ...m, description: secret }]]) {
    const r = await f.call("/settings", { ...state, channels, callProfiles: list }, "PUT")
    assert.equal(r.status, 400)
  }
  assert.deepEqual(await f.api("/settings"), state)
})
test("offline previews use a real template, accept JSON overrides, and never make upstream requests", async (t) => {
  const f = await boot(t)
  const target = await gateway(t, () => ({}))
  const state = await apply(f, {
    ...(await f.api("/settings")),
    channels: [channel(target.url, [{ name: model, kinds: ["image"] }])],
  })
  const method = custom("openai-image", "function build(ctx){return {...ctx.body,changed:true}}")
  const sample = (example) => exchange(f, state, { action: "test", method, example })
  const draft = await sample({ model, prompt: "蓝天", options: { ratio: "1:1", count: 2 } })
  assert.deepEqual(draft.preview, {
    body: { model, prompt: "蓝天", n: 2, size: "1024x1024", changed: true },
    parsed: null,
  })
  const override = await sample({ body: { original: true } })
  assert.deepEqual(override.preview.body, { original: true, changed: true })
  const edit = await sample({ phase: "edit" })
  assert.match(edit.preview.body.image[0], /^studio-ref:/)
  const {
    methods: [demo],
  } = await exchange(f, state, { action: "import", file: pack.toString("base64") })
  const query = await exchange(f, state, {
    action: "test",
    method: demo,
    example: { phase: "poll", response: { job: { state: "waiting" } } },
  })
  assert.deepEqual(query.preview, { parsed: { status: "pending" } })
  assert.equal(target.received.length, 0)
  assert.equal((await f.api("/settings")).version, state.version)
})
test("a generic video plug-in polls an escaped task ID and downloads a supplied result without further creation", async () => {
  const method = custom(
    "openai-video",
    "function parse(ctx){return ctx.phase==='create'?{id:ctx.response.job}:{status:ctx.response.state,url:ctx.response.link}}",
    { paths: { create: "/v1/submit", poll: "/v1/status?job={id}" }, references: "inline", auth: "token" },
  )
  const url = "https://cdn.example.com/done.mp4"
  const { calls, run } = fake([
    { job: 321 },
    { state: "pending" },
    { state: "completed", link: url },
    new Response(clip),
  ])
  const ids = []
  const result = await run(
    { kind: "video", prompt: "落叶", duration: 8, ratio: "16:9", resolution: "720p" },
    method,
    [],
    { onSubmitted: (id) => ids.push(id) },
  )
  assert.ok(clip.equals(result.media[0].buffer))
  assert.deepEqual(ids, ["321"])
  assert.deepEqual(
    calls.map((c) => [c.method ?? "GET", c.url]),
    [
      ["POST", baseUrl + "/submit"],
      ["GET", baseUrl + "/status?job=321"],
      ["GET", baseUrl + "/status?job=321"],
      ["GET", url],
    ],
  )
  assert.equal(calls[1].headers.Authorization, "Token " + secret)
  assert.equal(calls.at(-1).headers, undefined)
})
