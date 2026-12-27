import test from "node:test"
import assert from "node:assert/strict"
import { boot } from "./helpers/studio-fixture.js"
import { runAgent } from "../src/local/agent.js"
test("an Agent reads a Skill and prepares distinct image slots before a separate, idempotent batch approval", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create("commerce")
  const agent = await f.generate({ kind: "agent", documentId: id, prompt: "测试套图：一张主图一张详情图" })
  assert.deepEqual(
    agent.result.trace.map((step) => step.tool),
    ["search_skills", "load_skill", "prepare_image_set"],
  )
  assert.ok(agent.result.trace.every((step) => step.ok))
  assert.equal(agent.result.proposals.length, 2)
  assert.equal(f.mock.calls.length, 3)
  const written = await f.api("/work/" + id + "/proposals", { jobId: agent.id, idempotencyKey: "proposals" })
  assert.equal(written.nodeCount, 2)
  const snapshot = (await f.api("/projects/" + id)).item.snapshot
  assert.equal(snapshot.nodes.length, 2)
  assert.deepEqual(
    snapshot.nodes.map((n) => n.data.prompt),
    ["纯色背景的陶杯", "展示陶杯细腻釉色"],
  )
  const other = await f.create()
  assert.equal(
    (await f.call("/jobs/prepare", { kind: "proposal", jobId: agent.id, documentId: other.id })).status,
    400,
  )
  const approval = await f.api("/jobs/prepare", { kind: "proposal", jobId: agent.id, documentId: id })
  assert.deepEqual(approval.details, ["2 张图片", "最多 2 次图片生成"])
  assert.equal(f.mock.calls.length, 3)
  const first = await f.api("/jobs/submit", { key: approval.key })
  const again = await f.api("/jobs/submit", { key: approval.key })
  assert.deepEqual(first.batchIds, again.batchIds)
  for (const id of first.batchIds) assert.equal((await f.done(id)).status, "success")
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/images/generations").length, 2)
  const delivered = (await f.api("/projects/" + id)).item
  assert.equal(delivered.snapshot.nodes.length, 2)
  assert.ok(delivered.snapshot.nodes.every((n) => n.data.assetId && n.data.mediaId && n.data.taskId))
  assert.deepEqual(
    delivered.snapshot.nodes.map((n) => n.data.taskId),
    first.batchIds,
  )
  assert.ok(delivered.coverAssetId)
  const againPlaced = await f.api("/work/" + id + "/proposals", {
    jobId: agent.id,
    idempotencyKey: "proposals-again",
  })
  assert.equal(againPlaced.nodeCount, 0)
})

test("an invented video duration never creates a media request", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create()
  const missing = await f.generate({ kind: "agent", documentId: id, prompt: "请生成视频" })
  assert.equal(missing.result.question, true)
  assert.ok(!missing.result.proposals && !missing.result.revisionId)
  const one = await f.generate({ kind: "agent", documentId: id, prompt: "请制作 5 秒视频" })
  assert.equal(one.result.proposals[0].duration, 5)
  const plan = await f.api("/jobs/prepare", { kind: "proposal", documentId: id, jobId: one.id, index: 0 })
  assert.ok(plan.details.includes("5 秒"))
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/videos").length, 0)
})

test("Agent proposal dimensions survive a canvas handoff and a separate approval", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id: documentId } = await f.create()
  const task = await f.generate({ documentId, kind: "agent", prompt: "请制作自适应画幅的 2K 视频，时长 5 秒" })
  const tools = f.mock.calls[0].data.tools.map((t) => t.function)
  const image = tools.find((t) => t.name === "generate_image").parameters
  assert.deepEqual(image.properties.resolution.enum, ["1K", "2K", "3K", "4K", "8K"])
  assert.ok(!image.required.includes("resolution"))
  const proposal = task.result.proposals[0]
  assert.equal(proposal.ratio, "auto")
  assert.equal(proposal.resolution, "2K")
  await f.api("/work/" + documentId + "/proposals", { jobId: task.id, idempotencyKey: "adaptive" })
  const { nodes } = (await f.api("/projects/" + documentId)).item.snapshot
  assert.equal(nodes[0].data.aspectRatio, "auto")
  assert.equal(nodes[0].data.resolution, "2K")
  const preview = await f.api("/jobs/prepare", { kind: "proposal", jobId: task.id, documentId })
  assert.ok(preview.details.includes("2K") && preview.details.includes("自适应画幅"))
  assert.equal(f.mock.calls.length, 1)
  const job = await f.api("/jobs/submit", { key: preview.key })
  assert.equal((await f.done(job.id)).status, "success")
  const videos = f.mock.calls.filter((c) => c.url === "/v1/videos")
  assert.equal(videos.length, 1)
  assert.equal(videos[0].data.resolution, "2K")
  assert.ok(!Object.hasOwn(videos[0].data, "ratio"))
})

test("the voiceover tool uses local estimates, and a plain compatible client can turn off tools", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create("commerce")
  const draft = { kind: "agent", documentId: p.id, prompt: "工具测试：计算时间" }
  const result = await f.generate(draft)
  assert.deepEqual(
    result.result.trace.map((s) => s.tool),
    ["check_voiceover", "write_artifact"],
  )
  assert.equal(JSON.parse(result.result.text).durationSeconds, 5)
  await f.setup({ agentTools: false })
  const single = await f.generate(draft)
  assert.equal(single.result.turns, 1)
  assert.equal(f.mock.calls.at(-1).data.tools, undefined)
})

const toolReply = (id, name, args) => ({
  tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }],
})

test("voiceover feedback names missing and extra fields before a valid correction within the same budget", async () => {
  const text = "檐下的雨停了。"
  const prompt = "检查这句台词能否在 4 秒内说完：" + text
  const result = await runAgent(
    { system: "test", toolRounds: 3, prompt },
    [],
    [{ role: "system", content: "test" }, { role: "user", content: prompt }],
    async (history, tools) => {
      const last = history.at(-1)
      if (last.role === "user") return toolReply("first", "check_voiceover", { text, language: "多余的参数值" })
      const feedback = JSON.parse(last.content)
      if (last.tool_call_id === "first") {
        assert.match(feedback.error, /缺少必填字段 durationSeconds/)
        assert.match(feedback.error, /未确定时先询问用户/)
        assert.match(feedback.error, /未定义的字段 language/)
        assert.match(feedback.error, /text、durationSeconds、pace/)
        assert.doesNotMatch(feedback.error, /\$|檐下|多余的参数值/)
        return toolReply("second", "check_voiceover", { text, durationSeconds: 4 })
      }
      assert.equal(last.tool_call_id, "second")
      assert.equal(feedback.durationSeconds, 4)
      assert.equal(tools, undefined)
      return { content: "已完成粗估。" }
    },
  )
  assert.equal(result.turns, 3)
  assert.deepEqual(
    result.trace.map((row) => row.ok),
    [false, true],
  )
  assert.doesNotMatch(JSON.stringify(result.trace), /檐下|多余的参数值/)
})

test("image set feedback distinguishes fields within the same item without creating a proposal", async () => {
  const item = { title: "示例", prompt: "白底", aspectRatio: "1:1", referenceAssetIds: [], role: "main" }
  const result = await runAgent(
    { system: "test", toolRounds: 2, prompt: "准备两张商品图" },
    [],
    [{ role: "system", content: "test" }],
    async (history, tools) => {
      if (tools)
        return toolReply("set", "prepare_image_set", {
          mainCount: 1,
          detailCount: 1,
          items: [item, { role: "detail" }],
        })
      const { error } = JSON.parse(history.at(-1).content)
      assert.match(error, /items\[1\].*缺少必填字段 prompt/)
      assert.match(error, /items\[1\].*缺少必填字段 referenceAssetIds/)
      assert.doesNotMatch(error, /items\[0\]|白底/)
      return { content: "请补充详情图要求。" }
    },
  )
  assert.equal(result.trace[0].ok, false)
  assert.equal(result.proposals, undefined)
})

test("a model cannot select non-attached assets or call an unsupported execution tool", async () => {
  let n = 0
  const result = await runAgent(
    { system: "test", toolRounds: 4, prompt: "create" },
    [],
    [{ role: "system", content: "test" }],
    async () => {
      if (n++ < 3)
        return {
          tool_calls: [
            {
              type: "function",
              id: "i",
              function: {
                name: n === 1 ? "run_script" : "generate_image",
                arguments: JSON.stringify({
                  title: "doc",
                  prompt: "test",
                  aspectRatio: "1:1",
                  referenceAssetIds: ["unknown"],
                }),
              },
            },
          ],
        }
      return { content: "请补充图片。" }
    },
  )
  assert.equal(result.turns, 4)
  assert.equal(
    result.trace.every((row) => !row.ok),
    true,
  )
  assert.equal(result.proposals, undefined)
})

test("one explicit sequence only adopts the approved range and never runs paid media tools", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create("comic")
  const base = "/work/" + id
  const choices = await f.api("/jobs/writing-options")
  assert.ok(choices.genre.length >= 46 && choices.preset.length >= 12)
  const item = await f.api(base + "/save", { stage: "source", chapter: 1, body: "林间传来钟声。" })
  const input = {
    kind: "sequence",
    documentId: id,
    chapter: 1,
    from: "script",
    to: "subjects",
    duration: 7,
    ratio: "16:9",
  }
  assert.equal((await f.call("/jobs/prepare", input)).status, 409)
  await f.api(base + "/adopt", { id: item.id })
  const ready = await f.api("/jobs/prepare", input)
  assert.match(ready.details[0], /2 次/)
  assert.equal(f.mock.calls.length, 0)
  const result = await f.api("/jobs/submit", { key: ready.key })
  const done = await f.done(result.id)
  assert.equal(done.status, "success", done.error)
  assert.equal(done.result.completed.length, 2)
  const after = await f.api(base)
  assert.deepEqual(
    after.revisions.filter((r) => r.adopted).map((r) => r.stage),
    ["subjects", "script", "source"],
  )
  assert.equal(f.mock.calls.length, 2)
  assert.ok(f.mock.calls.every((call) => call.url === "/v1/chat/completions" && call.data.tools === undefined))
  assert.equal((await f.call("/jobs/prepare", input)).status, 409)
})

test("editing a source while auto-writing stops adoption and all following steps", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create("novel"),
    base = "/work/" + id
  const first = await f.api(base + "/save", { stage: "brief", body: "等待停止" })
  await f.api(base + "/adopt", { id: first.id })
  const plan = await f.api("/jobs/prepare", {
    kind: "sequence",
    documentId: id,
    chapter: 1,
    from: "bible",
    to: "memory",
  })
  const job = await f.api("/jobs/submit", { key: plan.key })
  await f.api(base + "/save", { stage: "brief", body: "第二稿", parentId: first.id })
  const done = await f.done(job.id)
  assert.equal(done.status, "failed")
  assert.match(done.error, /创作进度/)
  assert.equal(f.mock.calls.length, 1)
  assert.equal((await f.api(base)).revisions.filter((row) => row.adopted).length, 1)
})

test("custom voice sample has a separate consent boundary, with no key or sample forwarded on a model change", async (t) => {
  const f = await boot(t)
  const { id } = await f.create()
  const settings = await f.setup({ cloneVoice: true, music: ["demo-music"], voices: ["alloy"] })
  const music = await f.generate({ documentId: id, kind: "music", prompt: "测试用静音" })
  const body = { name: "测试", assetId: music.result.assetId, version: settings.version }
  const headers = { "idempotency-key": "my-clone" }
  assert.equal((await f.call("/voice-clones", body, "POST", headers)).status, 400)
  const create = () => f.api("/voice-clones", { ...body, consent: true }, "POST", headers)
  const first = await create()
  assert.equal(first.item.status, "ready")
  assert.equal((await create()).item.id, first.item.id)
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/audio/voices").length, 1)
  await f.generate({ kind: "audio", documentId: id, prompt: "测试", voice: first.item.voiceRef })
  assert.equal(f.mock.calls.at(-1).data.voice, "my-test-voice")
  await f.setup({ cloneVoice: true, audio: ["second"] })
  assert.equal((await f.api("/voice-clones")).items.length, 0)
  const plan = await f.api("/jobs/prepare", {
    kind: "audio",
    documentId: id,
    prompt: "测试",
    voice: first.item.voiceRef,
  })
  const job = await f.api("/jobs/submit", { key: plan.key })
  assert.equal((await f.done(job.id)).status, "failed")
  assert.equal(f.mock.calls.filter((c) => c.url === "/v1/audio/speech").length, 1)
})
test("personal Skill import reads Markdown only, cannot replace a builtin, and pins the chosen version for confirmation", async (t) => {
  const f = await boot(t)
  await f.setup()
  const p = await f.create()
  const parsed = await f.api("/skills/preview", {
    content: "---\nname: river-test\ndescription: 把话写短\n---\n倾听节奏，精简句子。",
  })
  assert.equal(parsed.title, "river-test")
  const skill = await f.api("/skills", parsed)
  assert.ok(skill.id.startsWith("local_"))
  const body = { kind: "agent", prompt: "沿街小巷", documentId: p.id, skillId: skill.id }
  const plan = await f.api("/jobs/prepare", body)
  const next = await f.api(
    "/skills/" + skill.id,
    { ...parsed, instruction: "句子结尾停在雨声。", revision: skill.revision },
    "PUT",
  )
  assert.equal((await f.call("/jobs/submit", { key: plan.key })).status, 409)
  assert.equal(f.mock.calls.length, 0)
  await f.generate(body)
  assert.match(f.mock.calls[0].data.messages[0].content, /句子结尾停在雨声/)
  assert.equal((await f.api("/skills")).length, 492)
  assert.equal((await f.call("/skills/ads_ugc", { revision: skill.revision }, "DELETE")).status, 404)
  assert.equal((await f.call("/skills/" + skill.id, { revision: skill.revision }, "DELETE")).status, 409)
  await f.api("/skills/" + skill.id, { revision: next.revision }, "DELETE")
  assert.equal((await f.api("/skills")).length, 491)
  assert.equal((await f.call("/jobs/prepare", body)).status, 400)
})
