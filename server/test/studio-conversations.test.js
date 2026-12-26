import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { boot } from "./helpers/studio-fixture.js"

test("project conversations keep their own context and history across reloads and never mix projects", async (t) => {
  const f = await boot(t)
  await f.setup()
  const a = await f.create()
  const b = await f.create()
  const second = randomUUID()
  const ask = (documentId, prompt, conversationId) =>
    f.generate({ kind: "agent", documentId, prompt, conversationId })
  await ask(a.id, "最早的一轮")
  await ask(a.id, "新的独立需求", second)
  const sent = () => JSON.stringify(f.mock.calls.at(-1).data.messages)
  assert.ok(!sent().includes("最早的一轮"))
  await ask(b.id, "另一个项目", second)
  assert.ok(!sent().includes("新的独立需求"))
  await ask(a.id, "在新对话里继续", second)
  assert.ok(sent().includes("新的独立需求") && !sent().includes("另一个项目"))
  await ask(a.id, "回到原对话", "main")
  assert.ok(sent().includes("最早的一轮") && !sent().includes("新的独立需求"))
  await f.restart()
  const root = "/work/" + a.id
  const summary = await f.api(root)
  assert.deepEqual(
    summary.conversations.map((c) => [c.id, c.title, c.messages]),
    [
      ["main", "最早的一轮", 4],
      [second, "新的独立需求", 4],
    ],
  )
  const conversations = await f.api(root + "/messages?conversationId=" + second)
  assert.equal(conversations.length, 4)
  assert.equal(conversations[2].body, "在新对话里继续")
  assert.equal((await f.call(root + "/messages?conversationId=bad")).status, 400)
  assert.deepEqual(await f.api(root + "/messages?conversationId=" + randomUUID()), [])
})
test("an approved proposal belongs to the conversation that produced it", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create("commerce")
  const thread = randomUUID()
  const answer = await f.generate({
    kind: "agent",
    documentId: id,
    prompt: "测试套图：一张主图一张详情图",
    conversationId: thread,
  })
  await f.generate({ kind: "proposal", documentId: id, jobId: answer.id, index: 0, conversationId: randomUUID() })
  const summary = await f.api("/work/" + id)
  assert.deepEqual(
    summary.conversations.map((r) => r.id),
    [thread],
  )
  assert.equal(summary.messages.length, 4)
  assert.equal(summary.messages.at(-1).output.kind, "image")
  assert.equal(
    (
      await f.call("/jobs/prepare", {
        kind: "agent",
        documentId: id,
        prompt: "错误的会话编号",
        conversationId: "abc",
      })
    ).status,
    400,
  )
})

test("new writing conversations share only approved manuscripts and identify their own active task", async (t) => {
  const f = await boot(t)
  await f.setup()
  const { id } = await f.create("novel")
  const path = "/work/" + id
  const brief = await f.api(path + "/save", { stage: "brief", body: "已经确认的故事设定" })
  await f.api(path + "/adopt", { id: brief.id })
  await f.api(path + "/save", { stage: "bible", body: "草稿不应出现在对话中" })
  await f.generate({ kind: "agent", documentId: id, prompt: "旧对话里的临时要求" })
  const conversationId = randomUUID()
  const plan = await f.api("/jobs/prepare", { kind: "agent", documentId: id, prompt: "等待停止", conversationId })
  const current = await f.api("/jobs/submit", { key: plan.key })
  const result = await f.api(path)
  assert.equal(result.active.find((task) => task.id === current.id)?.conversationId, conversationId)
  const stopped = await f.api("/jobs/" + current.id + "/stop", {})
  assert.equal(stopped.status, "cancelled")
  await f.generate({ kind: "agent", documentId: id, prompt: "请整理故事线索", conversationId: randomUUID() })
  const sent = JSON.stringify(f.mock.calls.at(-1).data.messages)
  assert.match(sent, /已经确认的故事设定/)
  assert.doesNotMatch(sent, /草稿不应出现在对话中|旧对话里的临时要求|等待停止/)
})
