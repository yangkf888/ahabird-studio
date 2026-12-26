import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { boot } from "./helpers/studio-fixture.js"
import { mockService, silentAudio } from "./helpers/studio-provider.js"
import { runAgent } from "../src/local/agent.js"

const clip = readFileSync(new URL("../../web/public/home/hero/sunrise.mp4", import.meta.url))
const add = async (f, bytes, type) => (await f.api("/assets", bytes, "POST", { "Content-Type": type })).asset.id
test("a plain capability question never binds a recommendation or sends a hidden Skill instruction", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create()
  const input = { documentId: id, kind: "agent", prompt: "你好，你能帮我做什么" }
  const preview = await f.api("/jobs/prepare", input)
  assert.equal(preview.skill, undefined)
  assert.equal(f.mock.calls.length, 0)
  const task = await f.api("/jobs/submit", { key: preview.key })
  const completed = await f.done(task.id)
  assert.equal(completed.status, "success")
  assert.equal(completed.skillId, undefined)
  assert.equal(completed.skill, undefined)
  const messages = f.mock.calls[0].data.messages
  assert.doesNotMatch(messages[0].content, /摆荡穿梭跟拍运镜|摆荡穿梭/)
  assert.equal(messages.at(-1).content, input.prompt)
  assert.equal((await f.api("/work/" + id)).messages[0].skillId, null)
  for (const prompt of ["你能帮我做什么", "帮我写个故事", "我想了解都有哪些功能", "帮我做一份商品详情页"]) {
    assert.equal((await f.api("/jobs/prepare", { ...input, prompt })).skill, undefined)
  }
  const chosen = await f.api("/jobs/prepare", { ...input, skillId: "ads_unboxing" })
  assert.ok(chosen.skill)
  assert.equal((await f.generate({ ...input, skillId: "ads_unboxing" })).skillId, "ads_unboxing")
})
test("video understanding requires its own route and never falls back to chat or video generation", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create()
  const video = await add(f, clip, "video/mp4")
  const res = await f.call("/jobs/prepare", {
    kind: "agent",
    prompt: "分析这段视频",
    assetIds: [video],
    documentId: id,
  })
  assert.equal(res.status, 409)
  assert.match((await res.json()).message, /视频理解/)
  const { scenes } = await f.api("/models")
  assert.equal(scenes["agent.video"], undefined)
  assert.ok(scenes["canvas.video"])
  assert.equal(f.mock.calls.length, 0)
})
test("mixed input follows video then audio then image, with independent channels, keys, and explicit route checks", async (t) => {
  const f = await boot(t)
  const relay = await mockService()
  t.after(() => relay.service.close())
  const captured = []
  relay.service.on("request", (r) => captured.push([r.url, r.headers.authorization]))
  const { version } = await f.api("/settings")
  const group = (id, apiKey, models) => ({ id, name: id, apiKey, models })
  const channels = [
    {
      name: "写作",
      id: "one",
      baseUrl: f.mock.origin,
      protocol: "ahabird",
      groups: [
        group("write", "test-write", [
          { name: "writer", kinds: ["text"] },
          { name: "painter", kinds: ["vision"] },
          { name: "film", kinds: ["video"] },
          { name: "speech", kinds: ["audio"] },
          { name: "listen", kinds: ["audioUnderstanding"] },
          { name: "watch", kinds: ["understanding"] },
        ]),
      ],
    },
    {
      name: "分析",
      id: "two",
      baseUrl: relay.origin,
      protocol: "ahabird",
      groups: [group("watch-key", "test-watch", [{ name: "watch", kinds: ["understanding"] }])],
    },
  ]
  await f.api(
    "/settings",
    { channels, version, defaults: { understanding: { groupId: "watch-key", model: "watch" } } },
    "PUT",
  )
  const { id } = await f.create()
  const picture = (await f.upload()).id
  const audio = await add(f, silentAudio(), "audio/wav")
  const video = await add(f, clip, "video/mp4")
  const input = { documentId: id, kind: "agent", prompt: "分析内容" }
  const { scenes } = await f.api("/models")
  assert.equal(scenes["agent.video"].options.length, 2)
  assert.match(scenes["agent.audio"].defaultOption.label, /listen/)
  assert.match(scenes["canvas.audio"].defaultOption.label, /speech/)
  assert.match(scenes["canvas.video"].defaultOption.label, /film/)
  for (const [assetIds, model] of [
    [[], "writer"],
    [[picture], "painter"],
    [[audio], "listen"],
    [[picture, audio], "listen"],
  ]) {
    const job = await f.generate({ ...input, assetIds })
    assert.equal(job.model, model)
    assert.equal(f.mock.calls.at(-1).data.model, model)
  }
  assert.equal(captured.length, 0)
  const mixed = { ...input, assetIds: [audio, picture, video] }
  for (const scene of ["agent.text", "agent.audio", "canvas.video"]) {
    assert.equal((await f.call("/jobs/prepare", { ...mixed, routeKey: scenes[scene].defaultRouteKey })).status, 409)
  }
  assert.equal(captured.length, 0)
  const job = await f.generate(mixed)
  assert.equal(job.groupName, "watch-key")
  assert.equal(job.model, "watch")
  assert.equal(relay.calls.at(-1).data.model, "watch")
  assert.deepEqual(
    relay.calls
      .at(-1)
      .data.messages.at(-1)
      .content.map((p) => p.type),
    ["text", "input_audio", "image_url", "video_url"],
  )
  assert.deepEqual(
    captured.filter(([url]) => url !== "/signed").map(([, key]) => key),
    Array(3).fill("Bearer test-watch"),
  )
  assert.equal(captured.find(([url]) => url === "/signed")[1], undefined)
  const other = await f.generate({ ...mixed, kind: "text", routeKey: scenes["agent.video"].options[1].routeKey })
  assert.equal(other.groupName, "write")
  await f.restart()
  const reopened = await f.api("/settings")
  assert.equal(reopened.defaults.understanding.groupId, "watch-key")
  assert.equal(
    (await f.api("/models")).scenes["agent.video"].defaultRouteKey,
    scenes["agent.video"].defaultRouteKey,
  )
})
test("v2 combined understanding assignments migrate once and stay independent on save and restart", async (t) => {
  const f = await boot(t)
  const old = {
    schemaVersion: 2,
    channels: [
      {
        id: "a",
        name: "旧渠道",
        protocol: "ahabird",
        baseUrl: f.mock.origin,
        groups: [
          {
            id: "b",
            name: "旧分组",
            models: [
              { name: "both", kinds: ["understanding"] },
              { name: "writer", kinds: ["text"] },
            ],
          },
        ],
      },
    ],
    defaults: { understanding: { groupId: "b", model: "both" } },
  }
  const version = (await f.api("/settings")).version
  const preview = await f.api("/settings/transfer", {
    action: "preview",
    version,
    file: { type: "ahabird-studio-settings-v1", encrypted: false, config: old },
  })
  const s = await f.api("/settings", { version, importToken: preview.token }, "PUT")
  assert.deepEqual(s.defaults.audioUnderstanding, s.defaults.understanding)
  const m = s.channels[0].groups[0].models[0]
  assert.ok(m.kinds.includes("audioUnderstanding"))
  m.kinds = ["understanding"]
  delete s.defaults.audioUnderstanding
  await f.api("/settings", s, "PUT")
  await f.restart()
  const { scenes } = await f.api("/models")
  assert.equal(scenes["agent.audio"].defaultOption.label, "writer")
  assert.equal(scenes["agent.video"].defaultOption.label, "both")
})

test("a remake source stays analysis-only even without an implicit Skill or after a tool finds the method", async () => {
  for (const lookup of [false, true]) {
    const prompt = lookup ? "帮我生成 5 秒视频" : "复刻这段视频，做成 5 秒"
    const tool = (name, args) => ({
      tool_calls: [{ id: name, type: "function", function: { name, arguments: JSON.stringify(args) } }],
    })
    const replies = [
      ...(lookup ? [tool("load_skill", { id: "skill_9a846e9ae725" })] : []),
      tool("generate_video", {
        durationSeconds: 5,
        title: "测试",
        prompt: "示例画面",
        aspectRatio: "16:9",
        referenceAssetIds: ["source"],
      }),
      { role: "assistant", content: "仅参考内容进行分析。" },
    ]
    const job = await runAgent(
      { prompt, system: "test", toolRounds: 4 },
      [{ id: "source", type: "video", originalName: "clip.mp4" }],
      [{ role: "system", content: "test" }],
      async () => replies.shift(),
    )
    assert.equal(job.proposals, undefined)
    assert.equal(job.trace.at(-1).ok, false)
    if (lookup) assert.equal(job.trace[0].ok, true)
  }
})
