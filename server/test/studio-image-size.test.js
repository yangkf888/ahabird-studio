import test from "node:test"
import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { boot } from "./helpers/studio-fixture.js"
import { ratios, imageSides } from "../src/local/creation-defaults.js"
import { imageSize, mediaBody } from "../src/local/methods/media.js"
import { builtin } from "../src/local/methods/catalog.js"
import { createProvider } from "../src/local/provider.js"

const model = "gpt-image-2.5-sunburst"
const base = { kind: "image", prompt: "海港日出", resolution: "2K", ratio: "16:9" }
const cases = {
  "16:9": "2048x1152",
  "9:16": "1152x2048",
  "21:9": "2048x880",
  "1:1": "2048x2048",
  "3:2": "2048x1360",
  "2:3": "1360x2048",
  "4:3": "2048x1536",
  "3:4": "1536x2048",
}

test("the long edge stays inside the selected size for every fixed AhaBird preset", () => {
  const fixed = ratios.filter((r) => r !== "auto")
  assert.deepEqual(fixed.sort(), Object.keys(cases).sort())
  for (const [resolution, edge] of Object.entries(imageSides)) {
    for (const ratio of fixed) {
      const size = imageSize({ ratio, resolution }, "ahabird-image")
      const [w, h] = size.split("x").map(Number),
        [x, y] = ratio.split(":").map(Number)
      assert.equal(Math.max(w, h), edge)
      assert.equal(w % 16, 0)
      assert.equal(h % 16, 0)
      assert.ok(Math.abs(Math.min(w, h) - (edge * Math.min(x, y)) / Math.max(x, y)) <= 8)
      assert.equal(Math.sign(w - h), Math.sign(x - y))
      if (resolution === "2K") assert.equal(size, cases[ratio])
    }
  }
  assert.equal(imageSize({ ratio: "3:2", resolution: "1K" }, "ahabird-image"), "1024x688")
  assert.equal(imageSize({ ratio: "2:3", resolution: "1K" }, "openai-image"), "1024x1536")
})

async function canvasImage(f, ratio) {
  const { id } = await f.create()
  const node = {
    id: "landscape",
    type: "image",
    position: { x: 0, y: 0 },
    data: {
      kind: "image",
      title: "海港",
      canvasRole: "task",
      prompt: base.prompt,
      aspectRatio: ratio,
      resolution: "2K",
    },
  }
  await f.api(
    "/projects/" + id,
    {
      idempotencyKey: randomUUID(),
      expectedStateVersion: 0,
      operations: { version: 1, commands: [{ type: "createNode", node }] },
    },
    "PATCH",
  )
  return { documentId: id, nodeId: node.id, kind: "image", ratio, resolution: "2K" }
}

test("image nodes preview the exact dimensions submitted to the provider and retained in job history", async (t) => {
  const f = await boot(t)
  await f.setup({ image: [model] })
  for (const [ratio, expected] of Object.entries(cases)) {
    const request = await canvasImage(f, ratio)
    const count = f.mock.calls.length
    const approval = await f.api("/jobs/prepare", { ...request, imageSize: "4096x2304" })
    assert.equal(f.mock.calls.length, count)
    assert.ok(approval.details.includes(ratio))
    assert.ok(approval.details.includes("2K"))
    assert.ok(approval.details.includes("请求尺寸 " + expected.replace("x", " × ") + " px"))
    const task = await f.api("/jobs/submit", { key: approval.key })
    const result = await f.done(task.id)
    assert.equal(result.status, "success", result.error)
    assert.equal(result.imageSize, expected)
    assert.equal(result.resolution, "2K")
    assert.equal(f.mock.calls.length, count + 1)
    assert.equal(f.mock.calls.at(-1).url, "/v1/images/generations")
    assert.deepEqual(f.mock.calls.at(-1).data, { model, prompt: base.prompt, n: 1, size: expected })
    assert.equal((await f.api("/jobs/submit", { key: approval.key })).id, task.id)
    assert.equal(f.mock.calls.length, count + 1)
  }
})

test("reference editing, adaptive size, explicit pixels and native resolution fields retain their own formats", async (t) => {
  const f = await boot(t)
  await f.setup({ image: [model] })
  const { id: documentId } = await f.create()
  const ref = await f.upload()
  const edited = await f.generate({ ...base, documentId, assetIds: [ref.id] })
  assert.equal(edited.imageSize, "2048x1152")
  const call = f.mock.calls.find((c) => c.url === "/v1/images/edits")
  assert.equal(call.data.size, "2048x1152")
  const auto = { ...base, documentId, ratio: "auto" }
  const confirmation = await f.api("/jobs/prepare", auto)
  assert.match(confirmation.details.join(" "), /分辨率由模型决定/)
  assert.doesNotMatch(confirmation.details.join(" "), /请求尺寸/)
  assert.equal((await f.generate(auto)).imageSize, "auto")
  assert.equal(f.mock.calls.at(-1).data.size, "auto")
  const explicit = { ...auto, imageValues: { width: 832, height: 1216 } }
  const pixels = await f.api("/jobs/prepare", explicit)
  assert.ok(pixels.details.includes("832 × 1216 px"))
  assert.doesNotMatch(pixels.details.join(" "), /2K/)
  const custom = await f.generate(explicit)
  assert.equal(custom.imageSize, "832x1216")
  assert.equal(custom.explicitImageSize, true)
  assert.equal(f.mock.calls.at(-1).data.size, "832x1216")
  const body = (method) => mediaBody(builtin(method), model, base, [], false)
  assert.equal(body("openai-image").size, "2048x1152")
  assert.equal(body("openai-responses-image").tools[0].size, "2048x1152")
  assert.deepEqual(body("gemini-image").generationConfig.imageConfig, {
    aspectRatio: "16:9",
    imageSize: "2K",
  })
  assert.deepEqual(body("openai-chat-image").image_config, { aspect_ratio: "16:9", image_size: "2K" })
  assert.equal(body("extra-body-image").size, "2K")
  assert.equal(body("grok-image").resolution, "2k")
})

const rejected = (size) => 'Image size "' + size + '" (2K tier) is not supported by any account in this group'

test("an unsupported size is actionable on the canvas without disclosing diagnostics or trying another size", async (t) => {
  const received = []
  const service = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    received.push(body.size)
    res.writeHead(400, { "Content-Type": "application/json" })
    res.end(
      JSON.stringify({
        error: { message: rejected(body.size) + " (private diagnostic)", internal: "never show this" },
      }),
    )
  })
  service.listen(0, "127.0.0.1")
  await once(service, "listening")
  t.after(() => {
    service.close()
    service.closeAllConnections()
  })
  const f = await boot(t)
  await f.setup({ baseUrl: "http://127.0.0.1:" + service.address().port + "/v1", image: [model] })
  const request = await canvasImage(f, "16:9")
  const approval = await f.api("/jobs/prepare", request)
  const sent = await f.api("/jobs/submit", { key: approval.key })
  const job = await f.done(sent.id)
  assert.equal(job.status, "failed")
  assert.match(job.error, /^生成失败：当前分组不支持 2048 × 1152 px（服务商判为 2K）/)
  assert.doesNotMatch(job.error, /private|never show|密钥/)
  const current = await f.api("/generations/" + sent.id)
  assert.deepEqual(current.failure, { code: "PROVIDER_REJECTED", message: job.error })
  assert.deepEqual(received, ["2048x1152"])
})

test("an unrelated error or a size mismatch cannot manufacture a size diagnosis", async () => {
  const request = { ...base, imageSize: "2048x1152" }
  const connection = { model, apiKey: "", protocol: "ahabird", baseUrl: "https://example.invalid/v1" }
  for (const text of ["untrusted body", rejected("2736x1536"), rejected("2048x1152") + "a".repeat(17000)]) {
    const provider = createProvider(async () => Response.json({ error: { message: text } }, { status: 400 }))
    await assert.rejects(
      provider.execute(request, connection, []),
      (e) => e.message === "服务返回 HTTP 400，请检查模型、参数或密钥。",
    )
  }
})
