import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { boot } from "./helpers/studio-fixture.js"
import { createProvider } from "../src/local/provider.js"
import { methodFor, builtin } from "../src/local/methods/catalog.js"

const picture = readFileSync(new URL("../../web/public/brand/lingguang-bird-icon.png", import.meta.url))
const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
const api = { id: "default", baseUrl: "https://api.ahabird.com/v1", protocol: "ahabird", format: "openai" }
const request = "商品外观用图里的，按参考短片的镜头和节奏做出几种拍法。"
const slots = {
  A: { title: "日常开箱", prompt: "@图片1 在窗边的桌上，沿桌面推进。" },
  B: { title: "细节展示", prompt: "@图片1 从近景切到局部，聚焦材质。" },
  C: { title: "互动演示", prompt: "镜头环绕 @图片1 展示商品外观。" },
}
const response = (args, tool = "finish") => ({
  choices: [
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "one", type: "function", function: { name: tool, arguments: JSON.stringify(args) } },
        ],
      },
    },
  ],
})
const finish = (args = {}) => response({ skillId: "viral_remake_ugc", candidates: slots, ...args })

async function scenario(
  t,
  { reply = () => finish(), type = "canvas", prompt = request, tools = true, skillId } = {},
) {
  const f = await boot(t, { writingResponse: reply })
  await f.setup({ understanding: ["demo-watch"], agentTools: tools })
  const { id } = await f.create(type)
  const photo = await f.upload()
  const video = (await f.api("/assets", clip, "POST", { "Content-Type": "video/mp4" })).asset
  const req = { kind: "agent", documentId: id, prompt, assetIds: [photo.id, video.id], skillId }
  const current = () => f.api("/work/" + id)
  return { ...f, id, req, photo, video, current }
}
test("text and understanding methods inherit a native protocol on the built-in service only when not pinned", () => {
  for (const [name, id] of [
    ["gemini-4-hydrogen", "gemini-text"],
    ["models/gemini-demo", "gemini-text"],
    ["google/gemini-demo", "gemini-text"],
    ["claude-opus-test", "anthropic-text"],
    ["anthropic/claude-chat", "anthropic-text"],
    ["gpt-5-demo", "openai-text"],
    ["o3-mini", "openai-text"],
    ["openai/gpt-4.1", "openai-text"],
    ["compatible-model-test", "openai-chat-text"],
    ["reader", "openai-chat-text"],
  ]) {
    for (const lane of ["text", "vision", "understanding", "audioUnderstanding"]) {
      assert.equal(methodFor({}, api, { name }, lane).id, id)
      assert.equal(
        methodFor({}, api, { name, methods: { [lane]: "openai-chat-text" } }, lane).id,
        "openai-chat-text",
      )
    }
    assert.equal(methodFor({}, api, { name }, "video").id, "ahabird-video")
    assert.equal(methodFor({}, api, { name }, "image").id, "ahabird-image")
  }
  const custom = { id: "x", protocol: "openai", baseUrl: "https://relay.example/v1", format: "openai" }
  assert.equal(methodFor({}, custom, { name: "gemini-example" }, "text").id, "openai-chat-text")
  assert.equal(
    methodFor({}, { ...api, baseUrl: custom.baseUrl }, { name: "claude-test" }, "text").id,
    "openai-chat-text",
  )
  assert.equal(
    methodFor({}, api, { name: "gemini-a", methods: { text: "openai-text" } }, "understanding").id,
    "gemini-text",
  )
  assert.equal(
    methodFor({ hiddenMethods: ["gemini-text"] }, api, { name: "gemini-a" }, "text").id,
    "openai-chat-text",
  )
  const plugin = { ...builtin("openai-chat-text"), id: "cm_demo", source: "custom" }
  assert.equal(
    methodFor(
      { callProfiles: [plugin] },
      api,
      { name: "gemini-a", methods: { understanding: plugin.id } },
      "understanding",
    ),
    plugin,
  )
})

test("an existing discovery binding to Gemini sends both PNG and MP4 bytes on the first native call", async (t) => {
  const f = await scenario(t)
  const method = methodFor({}, api, { name: "gemini-multimodal" }, "understanding")
  const media = [f.photo, f.video].map((asset, i) => ({
    id: asset.id,
    type: asset.type,
    mimeType: asset.mimeType,
    path: new URL(
      i ? "../../web/public/home/hero/sunrise.mp4" : "../../web/public/brand/lingguang-bird-icon.png",
      import.meta.url,
    ),
    size: asset.size,
    originalName: asset.originalName,
  }))
  const bodies = []
  const provider = createProvider(async (url, init) => {
    assert.equal(url, api.baseUrl.slice(0, -3) + "/v1beta/models/gemini-multimodal:generateContent")
    assert.equal(init.redirect, "manual")
    bodies.push(JSON.parse(init.body))
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "观察完毕" }] } }] })
  })
  const result = await provider.execute(
    {
      kind: "text",
      lane: "understanding",
      system: "检查素材",
      history: [],
      prompt: "分析",
      assetIds: media.map((f) => f.id),
    },
    { ...api, callMethod: method, model: "gemini-multimodal", apiKey: "" },
    media,
  )
  assert.equal(result.text, "观察完毕")
  assert.equal(bodies.length, 1)
  const parts = bodies[0].contents[0].parts
  assert.deepEqual(
    parts.slice(1).map((p) => p.inlineData.mimeType),
    ["image/png", "video/mp4"],
  )
  assert.ok(Buffer.from(parts[1].inlineData.data, "base64").equals(picture))
  assert.ok(Buffer.from(parts[2].inlineData.data, "base64").equals(clip))
  assert.ok(!JSON.stringify(bodies[0]).includes("studio-ref:"))
})

test("Chat conversion on AhaBird can read a scalar video URL; unrelated endpoints and custom scripts keep the object", async () => {
  const toGemini = (parts) =>
    parts.flatMap((p) =>
      p.type === "image_url"
        ? [p.image_url.url]
        : p.type === "video_url" && typeof p.video_url === "string"
          ? [p.video_url]
          : [],
    )
  const media = ["image", "video"].map((type, i) => ({
    id: randomUUID(),
    type,
    mimeType: i ? "video/mp4" : "image/png",
    path: new URL(
      i ? "../../web/public/home/hero/sunrise.mp4" : "../../web/public/brand/lingguang-bird-icon.png",
      import.meta.url,
    ),
    size: i ? clip.length : picture.length,
  }))
  for (const [connection, custom, expectCount] of [
    [api, false, 2],
    [{ ...api, baseUrl: "https://other.example/v1" }, false, 1],
    [api, true, 1],
  ]) {
    let parts
    const provider = createProvider(async (_url, init) => {
      parts = JSON.parse(init.body).messages.at(-1).content
      return Response.json({ choices: [{ message: { role: "assistant", content: "ok" } }] })
    })
    const method = builtin("openai-chat-text")
    await provider.execute(
      {
        kind: "text",
        lane: "understanding",
        system: "检查",
        prompt: "本地验证",
        history: [],
        assetIds: media.map((f) => f.id),
      },
      {
        ...connection,
        callMethod: custom ? { ...method, id: "cm_test" } : method,
        model: "demo",
        apiKey: "",
      },
      media,
    )
    assert.equal(toGemini(parts).length, expectCount)
    const uri = expectCount === 2 ? parts[2].video_url : parts[2].video_url.url
    assert.ok(Buffer.from(uri.split(",")[1], "base64").equals(clip))
  }
})
test("video-first plans offer both current methods, preserve ordering and record one actual call with three canvas manuscripts", async (t) => {
  const f = await scenario(t)
  const preview = await f.api("/jobs/prepare", f.req)
  assert.equal(f.mock.calls.length, 0)
  assert.match(preview.details.join(" "), /1 次模型调用/)
  assert.equal(preview.model, "demo-watch")
  const sent = await f.api("/jobs/submit", { key: preview.key })
  const job = await f.done(sent.id)
  assert.equal(job.status, "success", job.error)
  const chats = f.mock.calls.filter((c) => c.url === "/v1/chat/completions")
  assert.equal(chats.length, 1)
  const data = chats[0].data
  assert.ok(data.tools.some((t) => t.function.name === "finish"))
  assert.ok(!data.tools.some((t) => t.function.name === "search_skills"))
  assert.deepEqual(data.tools[0].function.parameters.properties.skillId.enum, [
    "viral_remake_ugc",
    "skill_9a846e9ae725",
  ])
  assert.deepEqual(
    data.messages.at(-1).content.map((p) => p.type),
    ["text", "image_url", "video_url"],
  )
  const work = await f.current()
  const result = work.messages.at(-1).output.result
  assert.deepEqual(
    result.remake.candidates.map((c) => c.key),
    ["A", "B", "C"],
  )
  assert.deepEqual(
    result.activity.map((r) => r.name),
    [
      "读取参考素材",
      "匹配生成模型",
      "加载复刻方法",
      "视频理解",
      "选择复刻方法",
      "核对候选版本",
      "保存提示词候选",
      "更新画布",
    ],
  )
  assert.equal(result.activity.find((r) => r.name === "视频理解").status, "returned")
  assert.equal(work.revisions.length, 3)
  assert.equal(new Set(work.revisions.map((r) => r.id)).size, 3)
  assert.ok(!JSON.stringify(result).includes("data:video/"))
  const snapshot = (await f.api("/projects/" + f.id)).item.snapshot
  assert.equal(snapshot.nodes.filter((n) => n.type === "text").length, 3)
  assert.equal(snapshot.edges.length, 6)
  assert.equal(snapshot.nodes.filter((n) => n.type === "video").length, 1)
  assert.ok(snapshot.nodes.filter((n) => n.type === "video").every((n) => n.data.canvasRole === "reference"))
  assert.ok(!f.mock.calls.some((c) => c.url === "/v1/videos"))
  const selected = {
    kind: "remake_selection",
    documentId: f.id,
    jobId: sent.id,
    revisionId: result.remake.candidates[1].revisionId,
    ratio: "9:16",
  }
  assert.equal((await f.call("/jobs/prepare", selected)).status, 400)
  const ready = await f.api("/jobs/prepare", {
    ...selected,
    duration: 6,
    assetIds: [f.video.id],
    prompt: "换成其他版本",
  })
  assert.equal(ready.files.length, 1)
  assert.match(ready.prompt, /细节展示/)
  assert.doesNotMatch(ready.prompt, /日常开箱|换成其他版本/)
  assert.equal(
    (await f.call("/jobs/prepare", { ...selected, duration: 6, conversationId: randomUUID() })).status,
    400,
  )
  const { id: other } = await f.create("canvas")
  assert.equal((await f.call("/jobs/prepare", { ...selected, duration: 6, documentId: other })).status, 400)
  const source = work.revisions.find((r) => r.id === selected.revisionId)
  await f.api("/work/" + f.id + "/save", {
    stage: source.stage,
    chapter: 0,
    parentId: source.id,
    body: "改过的版本",
  })
  assert.equal((await f.call("/jobs/submit", { key: ready.key })).status, 409)
  assert.ok(!f.mock.calls.some((c) => c.url === "/v1/videos"))
})

test("native video and image arrive together, with the same execution visible before and after restart", async (t) => {
  let allow, arrive
  const arrived = new Promise((resolve) => (arrive = resolve))
  const gate = new Promise((resolve) => (allow = resolve))
  const f = await scenario(t, {
    reply: async (data) => {
      arrive(data)
      await gate
      return {
        candidates: [
          {
            content: {
              role: "model",
              parts: [
                { text: "internal", thought: true },
                {
                  functionCall: { name: "finish", args: { skillId: "viral_remake_ugc", candidates: slots } },
                },
              ],
            },
          },
        ],
      }
    },
  })
  try {
    const settings = await f.api("/settings")
    await f.api(
      "/settings",
      {
        channels: [
          {
            id: "mock",
            name: "回环服务",
            baseUrl: f.mock.origin + "/v1",
            protocol: "openai",
            format: "openai",
            groups: [
              {
                id: "g",
                name: "本机",
                models: [
                  {
                    name: "gemini-example",
                    kinds: ["understanding"],
                    methods: { understanding: "gemini-text" },
                  },
                ],
              },
            ],
          },
        ],
        version: settings.version,
      },
      "PUT",
    )
    const preview = await f.api("/jobs/prepare", f.req)
    assert.ok(preview.requestUrl.endsWith("/v1beta/models/gemini-example:generateContent"))
    assert.equal(preview.referenceUpload, undefined)
    const received = await f.api("/jobs/submit", { key: preview.key })
    const payload = await arrived
    assert.ok(payload.tools[0].functionDeclarations.some((fn) => fn.name === "finish"))
    const parts = payload.contents.at(-1).parts
    assert.deepEqual(
      parts.map((r) => r.inlineData?.mimeType ?? "text"),
      ["text", "image/png", "video/mp4"],
    )
    assert.ok(Buffer.from(parts[2].inlineData.data, "base64").equals(clip))
    assert.equal(f.mock.calls.length, 1)
    const live = await f.current()
    assert.equal(live.active.length, 1)
    const last = live.active[0].activity.at(-1)
    assert.equal(last.status, "running")
    assert.match(last.detail, /视频理解模型.*gemini-example.*Gemini/)
    assert.match(last.detail, /1 张图片、1 段视频/)
    assert.doesNotMatch(JSON.stringify(live.active), /data:video|studio-ref|inlineData/)
    allow()
    const done = await f.done(received.id)
    assert.equal(done.status, "success", done.error)
    assert.equal(done.result.remake.candidates.length, 3)
    assert.equal(done.result.activity.find((a) => a.name === "视频理解").status, "returned")
    assert.doesNotMatch(done.result.text, /internal/)
    await f.restart()
    const history = await f.current()
    assert.deepEqual(history.messages.at(-1).output.result.remake, done.result.remake)
    assert.deepEqual(history.messages.at(-1).output.result.activity, done.result.activity)
    assert.equal(f.mock.calls.length, 1)
  } finally {
    allow()
  }
})
test("a question about an uploaded video is not itself remake or production authority", async (t) => {
  const f = await scenario(t, {
    prompt: "画面里是什么时间？",
    reply: () => response({ message: "可以看到日出。" }),
  })
  const result = await f.generate(f.req)
  assert.equal(result.result.text, "可以看到日出。")
  assert.equal(result.result.remake, undefined)
  assert.equal(result.result.activity.at(-1).name, "回复完成")
  assert.equal((await f.current()).revisions.length, 0)
  assert.equal(f.mock.calls.filter((c) => c.url.endsWith("/chat/completions")).length, 1)
})
test("clarification is shown as waiting and no ad hoc skill lookup or production occurs", async (t) => {
  const f = await scenario(t, {
    reply: () => response({ question: "视频中的两个物品，您希望替换哪一个？" }, "ask_user"),
  })
  const result = await f.generate(f.req)
  assert.equal(result.result.activity.at(-1).status, "question")
  assert.equal(result.result.activity.at(-1).tool, "ask_user")
  assert.equal(result.result.remake, undefined)
  assert.equal((await f.current()).revisions.length, 0)
  assert.ok(!f.mock.calls.some((r) => r.url === "/v1/videos"))
})
test("incomplete, repeated, or analysis-dependent drafts are preserved without selectable candidates", async (t) => {
  const inputs = [
    { A: slots.A },
    { ...slots, C: { title: "重复稿", prompt: slots.A.prompt } },
    { ...slots, B: { title: "不能发送", prompt: "请复用 @视频1 中的演员" } },
  ]
  for (const candidates of inputs) {
    const f = await scenario(t, { reply: () => finish({ candidates }) })
    const job = await f.generate(f.req)
    assert.equal(job.result.remake, undefined)
    assert.equal(job.result.incompleteRemake, true)
    assert.ok(job.result.revisionId)
    assert.equal(
      job.result.activity.some((step) => step.status === "failed"),
      true,
    )
    assert.equal((await f.current()).revisions.length, 1)
    assert.equal((await f.api("/projects/" + f.id)).item.snapshot.nodes.length, 0)
  }
})
test("the requested number must have verbatim evidence and a pinned method cannot be changed", async (t) => {
  const input = { variantCount: 1, countEvidence: "只给我一版", candidates: { A: slots.A } }
  const f = await scenario(t, {
    prompt: "只给我一版，口播用中文。",
    type: "commerce",
    tools: false,
    reply: () => JSON.stringify({ ...input, skillId: "viral_remake_ugc", action: null }),
  })
  const requested = await f.generate(f.req)
  assert.equal(requested.result.remake.candidates.length, 1)
  assert.equal(f.mock.calls.find((c) => c.url.endsWith("/chat/completions")).data.tools, undefined)
  for (const [skillId, reply] of [
    ["skill_9a846e9ae725", () => finish()],
    [undefined, () => finish(input)],
  ]) {
    const f = await scenario(t, { skillId, reply })
    const approval = await f.api("/jobs/prepare", f.req)
    const id = (await f.api("/jobs/submit", { key: approval.key })).id
    const job = await f.done(id)
    assert.equal(job.status, "failed")
    assert.equal(job.result?.remake, undefined)
    assert.equal((await f.current()).revisions.length, 0)
    assert.equal(f.mock.calls.filter((c) => c.url.endsWith("/chat/completions")).length, 1)
  }
})
