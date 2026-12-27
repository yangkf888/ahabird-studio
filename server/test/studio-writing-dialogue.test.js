import test from "node:test"
import assert from "node:assert/strict"
import { boot } from "./helpers/studio-fixture.js"
import { storyReply, sampleStory } from "./helpers/writing-response.js"

const goal = (n, stopAfter = "prose") => ({
  version: 1,
  operation: "write",
  chapterRange: { startChapter: n, endChapter: n },
  reviewPolicy: "none",
  stopAfter,
})
const operation = (quote, fields) => ({
  source: "current_request",
  intent: "execute",
  summary: "继续创作下一章。",
  evidence: [quote],
  action: "continue",
  novelGoal: goal(2),
  ...fields,
})
const tool = (args, name = "prepare_agent_operation") => ({
  choices: [
    {
      message: {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "operation", type: "function", function: { name, arguments: JSON.stringify(args) } },
        ],
      },
    },
  ],
})
async function submit(f, request) {
  const preview = await f.api("/jobs/prepare", request)
  const job = await f.api("/jobs/submit", { key: preview.key })
  return f.done(job.id)
}
async function novel(t, config = {}) {
  const answers = []
  const f = await boot(t, { writingResponse: (p) => (answers.length ? answers.shift() : storyReply(p)) })
  await f.setup(config)
  const { id } = await f.create("novel", {
    draft: { message: "写一章海港来信的小故事，每章220字。", assetIds: [] },
  })
  const url = "/work/" + id,
    get = () => f.api(url)
  const brief = await f.api(url + "/novel-input", {
    body: "写一章海港来信的小故事，每章220字。",
    targetChapters: 1,
    targetWordsPerChapter: 220,
  })
  const writing = await submit(f, {
    kind: "sequence",
    documentId: id,
    novelGoal: goal(1, "memory"),
    inputRevisionId: brief.id,
    autoComplete: true,
  })
  assert.equal(writing.status, "success", writing.error)
  const card = (await get()).revisions.find((r) => r.stage === "plan")
  let viewedId = card.id
  // Reproduce the two unadopted replacement versions in the old editor.
  for (let i = 0; i < 2; i++)
    viewedId = (
      await f.api(url + "/save", {
        stage: "plan",
        chapter: 1,
        parentId: viewedId,
        body: "旧候选 " + i,
        sources: card.sources,
      })
    ).id
  const chat = (message, answer, extra = {}) => {
    answers.push(answer)
    return submit(f, { kind: "writing_chat", documentId: id, message, viewedId, ...extra })
  }
  const authorize = (job, more = {}) => ({ kind: "writing_action", documentId: id, jobId: job.id, ...more })
  return { ...f, id, url, get, viewedId, chat, authorize }
}
test("a free message uses the operation model, preserving the first chapter and unrelated pending cards", async (t) => {
  const f = await novel(t)
  const before = (await f.get()).revisions
  const msg = "续写一下第二章"
  const job = await f.chat(msg, tool(operation(msg)))
  assert.equal(job.status, "success", job.error)
  assert.equal(job.result.operation?.status, "ready")
  assert.ok(job.result.writingAction, job.result.text)
  assert.match(job.result.text, /扩至 2 章/)
  assert.deepEqual(job.result.writingAction.steps, [
    "第 2 章 · 章节卡",
    "第 2 章 · 制作卡",
    "第 2 章 · 章节正文",
  ])
  const request = f.mock.calls.at(-1).data
  assert.equal(request.messages.at(-1).content, msg)
  assert.match(request.messages[1].content, /"targetChapters":1/)
  assert.match(request.messages[1].content, /雾散之前/)
  assert.deepEqual(
    request.tools.map((c) => c.function.name),
    ["prepare_agent_operation"],
  )
  const action = f.authorize(job)
  const preview = await f.api("/jobs/prepare", action)
  assert.match(preview.label, /扩至 2 章/)
  assert.match(preview.prompt, /全书目标 2 章/)
  assert.match(preview.prompt, new RegExp(sampleStory))
  assert.doesNotMatch(preview.prompt, /旧候选/)
  assert.equal((await f.get()).novel.input.targetChapters, 1)
  assert.deepEqual((await f.get()).revisions, before)
  const task = await f.api("/jobs/submit", { key: preview.key })
  const next = await f.done(task.id)
  assert.equal(next.status, "awaiting_adoption", next.error)
  assert.equal(next.result.waiting.chapter, 2)
  assert.equal(next.result.waiting.stage, "outline")
  assert.equal((await f.get()).novel.input.targetChapters, 2)
  assert.equal((await f.call("/jobs/prepare", action)).status, 409)
  await f.api("/jobs/" + task.id + "/continue-writing", {
    documentId: f.id,
    revisionId: next.result.waiting.id,
    autoComplete: true,
  })
  const completed = await f.done(task.id)
  assert.equal(completed.status, "success", completed.error)
  assert.deepEqual(
    completed.result.completed.map((x) => [x.chapter, x.stage]),
    [
      [2, "outline"],
      [2, "plan"],
      [2, "draft"],
    ],
  )
  const work = await f.get()
  assert.deepEqual(
    work.revisions.filter((r) => r.chapter < 2),
    before,
  )
  assert.equal(work.messages.filter((m) => m.role === "user" && m.body === msg).length, 1)
  assert.equal(f.mock.calls.length, 10)
})

test("the same words can be discussed, paused, or clarified with no writing authority", async (t) => {
  const f = await novel(t)
  const before = await f.get(),
    message = "续写一下第二章"
  for (const decision of [
    { intent: "discuss", summary: "可以讨论第二章的走向。" },
    { intent: "stop", summary: "好的，暂时停下。" },
    {
      intent: "clarify",
      summary: "先确认你希望的形式。",
      questions: [{ title: "需要正文还是只聊构思？", options: ["只聊构思", "写出正文"] }],
    },
  ]) {
    const job = await f.chat(message, tool({ source: "current_request", evidence: [message], ...decision }))
    assert.equal(job.status, "success", job.error)
    assert.equal(job.result.writingAction, undefined)
    assert.ok(job.result.text.includes(decision.summary))
    assert.equal((await f.call("/jobs/prepare", f.authorize(job))).status, 409)
  }
  const answer = "只聊构思"
  const reply = await f.chat(
    answer,
    tool({
      source: "continuation",
      intent: "discuss",
      evidence: [message, answer],
      summary: "开头先写潮钟，再露出旧船票。",
    }),
  )
  assert.equal(reply.status, "success", reply.error)
  assert.ok(reply.result.operation.continuationFromExecutionId)
  assert.equal(reply.result.writingAction, undefined)
  const context = f.mock.calls.at(-1).data.messages
  assert.ok(context.some((m) => m.role === "assistant" && m.content.includes("需要正文还是只聊构思")))
  assert.equal(context.at(-1).content, answer)
  const after = await f.get()
  assert.deepEqual(after.revisions, before.revisions)
  assert.deepEqual(after.novel.input, before.novel.input)
  assert.equal(f.mock.calls.length, 10)
})
test("an indirect request can reach the requested chapter with tools disabled; plain replies never edit", async (t) => {
  const f = await novel(t, { agentTools: false })
  const message = "雾散后那封信呢？让阿澄带我看看后来的事，还是照前面的篇幅。"
  const discussion = await f.chat("先打个招呼", "你好，我们可以一起聊这本书。")
  assert.equal(discussion.status, "success")
  assert.equal(discussion.result.writingAction, undefined)
  const chat = await f.chat(message, JSON.stringify(operation(message)))
  assert.equal(chat.status, "success", chat.error)
  assert.ok(chat.result.writingAction)
  const call = f.mock.calls.at(-1).data
  assert.equal(call.tools, undefined)
  assert.ok(call.messages[0].content.includes("prepare_agent_operation"))
  assert.equal(chat.result.operation.novelGoal.chapterRange.startChapter, 2)
  assert.equal((await f.get()).revisions.length, 9)
  const done = await submit(
    f,
    f.authorize(chat, { autoComplete: true, chapter: 1, stage: "plan", novelGoal: goal(1), model: "other" }),
  )
  assert.equal(done.status, "success", done.error)
  assert.deepEqual(
    done.result.completed.map((r) => r.chapter),
    [2, 2, 2],
  )
})
test("unsupported or ungrounded decisions cannot fall back to an edit, a different project or a media task", async (t) => {
  const f = await novel(t)
  const before = await f.get()
  for (const answer of [
    tool(operation("并不存在的要求")),
    tool(operation("请继续", { workflow: "comic" })),
    tool({
      source: "current_request",
      intent: "execute",
      action: "modify",
      summary: "不清楚要修改的内容",
      evidence: ["请继续"],
    }),
    tool(operation("请继续", { novelGoal: goal(220) })),
    tool({}, "generate_video"),
    '{"intent":"execute","summary":"未完成"',
  ]) {
    const job = await f.chat("请继续", answer)
    assert.equal(job.status, "failed", job.result?.text)
    assert.equal((await f.call("/jobs/prepare", f.authorize(job))).status, 409)
  }
  const after = await f.get()
  assert.deepEqual(after.revisions, before.revisions)
  assert.equal(after.novel.input.targetChapters, 1)
  assert.ok(f.mock.calls.every((r) => r.url === "/v1/chat/completions"))
})
test("newer chat, thread, project, or manuscript invalidates proposal execution; all previews are read-only", async (t) => {
  const f = await novel(t)
  const message = "接着那封信往下讲吧"
  const chat = await f.chat(message, tool(operation(message)))
  const { id: other } = await f.create("novel")
  assert.equal((await f.call("/jobs/prepare", f.authorize(chat, { documentId: other }))).status, 409)
  assert.equal(
    (await f.call("/jobs/prepare", f.authorize(chat, { conversationId: crypto.randomUUID() }))).status,
    409,
  )
  const prepared = await f.api("/jobs/prepare", f.authorize(chat))
  const thread = crypto.randomUUID()
  const different = await f.chat("另一条线", "只聊这个版本。", { conversationId: thread })
  assert.equal(different.status, "success")
  assert.ok(!f.mock.calls.at(-1).data.messages.some((r) => r.content === message))
  const earlier = await f.api("/jobs/prepare", f.authorize(chat))
  assert.ok(earlier.key)
  await f.chat("换个想法", "我们先听听新想法。")
  assert.equal((await f.call("/jobs/submit", { key: prepared.key })).status, 409)
  const last = await f.chat(message, tool(operation(message)))
  const choice = await f.api("/jobs/prepare", f.authorize(last))
  await f.api(f.url + "/save", {
    stage: "plan",
    chapter: 1,
    parentId: f.viewedId,
    body: "另一个编辑中的版本",
  })
  assert.equal((await f.call("/jobs/submit", { key: choice.key })).status, 409)
  const view = await f.get()
  assert.equal(view.novel.input.targetChapters, 1)
  assert.ok(view.revisions.every((r) => r.chapter < 2))
})
test("a specific edit uses the requested artifact and saves only a pending revision, not the selected tab", async (t) => {
  const f = await novel(t)
  const msg = "我想把第一章正文的开头改得慢一拍。"
  const chat = await f.chat(
    msg,
    tool(operation(msg, { action: "modify", summary: "调整开头的叙述节奏", novelGoal: goal(1) })),
  )
  assert.equal(chat.status, "success", chat.error)
  assert.equal(chat.result.writingAction.manualOnly, true)
  const task = await submit(f, f.authorize(chat, { autoComplete: true }))
  assert.equal(task.status, "success", task.error)
  const latest = (await f.get()).revisions[0]
  assert.equal(latest.stage, "draft")
  assert.equal(latest.adopted, false)
  assert.equal(latest.id, task.result.revisionId)
})
test("comic discussion and continuation use the same intent preparation and the bound episode", async (t) => {
  const answers = []
  const f = await boot(t, { writingResponse: (p) => answers.shift() ?? storyReply(p) })
  await f.setup()
  const { id } = await f.create("comic")
  const url = "/work/" + id
  const chapter = await f.api(url + "/comic-input", {
    chapter: 1,
    body: "灯塔守护者在雾中迎接夜船。",
    episodeCount: 2,
    sourceMode: "novel",
    episodeDurationMinutes: 1,
    duration: 30,
    ratio: "9:16",
  })
  const chat = async (message, decision) => {
    answers.push(tool({ source: "current_request", evidence: [message], ...decision }))
    return submit(f, { kind: "writing_chat", documentId: id, viewedId: chapter.id, message })
  }
  const discussed = await chat("这种天气里的光线怎么表现？", {
    intent: "discuss",
    summary: "可用背光交代雾。",
  })
  assert.equal(discussed.status, "success", discussed.error)
  assert.equal(discussed.result.writingAction, undefined)
  const comicGoal = {
    version: 1,
    stopAfter: "script",
    scope: { kind: "episode", episodeId: chapter.id, expectedEpisodeRevisionId: chapter.id },
  }
  const prepared = await chat("先把这一集写成可以拍的样子，别做后面的。", {
    intent: "execute",
    action: "continue",
    summary: "先完成正式剧本。",
    comicGoal,
  })
  assert.equal(prepared.status, "success", prepared.error)
  assert.deepEqual(prepared.result.writingAction.steps, ["第 1 集 · 正式剧本"])
  const task = await submit(f, { kind: "writing_action", documentId: id, jobId: prepared.id })
  assert.equal(task.status, "awaiting_adoption", task.error)
  assert.equal(task.result.waiting.stage, "script")
  assert.equal(f.mock.calls.length, 3)
  assert.ok((await f.api(url)).revisions.every((row) => ["source", "script"].includes(row.stage)))
})

test("a clarified writing request carries its actual previous instructions and stops if the model route changes", async (t) => {
  const f = await novel(t)
  const msg = "往下讲，信封里那张票要留到最后才出现。"
  const question = await f.chat(
    msg,
    tool({
      intent: "clarify",
      source: "current_request",
      evidence: [msg],
      summary: "需要确认这次要写多远。",
      questions: [{ title: "写到哪里停？", options: ["写出第二章正文", "只规划第二章"] }],
    }),
  )
  assert.equal(question.status, "success", question.error)
  const answer = "第一个"
  const job = await f.chat(
    answer,
    tool(operation(answer, { source: "continuation", evidence: [msg, answer] })),
  )
  assert.equal(job.status, "success", job.error)
  assert.equal(job.result.operation.continuationFromExecutionId, question.id)
  assert.ok(f.mock.calls.at(-1).data.messages.some((m) => m.content.includes("写出第二章正文")))
  const action = f.authorize(job)
  const preview = await f.api("/jobs/prepare", action)
  assert.ok(preview.prompt.includes(msg))
  assert.ok(preview.prompt.includes(answer))
  const settings = await f.api("/settings")
  await f.setup({ version: settings.version })
  assert.equal((await f.call("/jobs/submit", { key: preview.key })).status, 409)
  assert.equal((await f.get()).novel.input.targetChapters, 1)
})
test("an imported single-chapter brief can be extended without rewriting sources or adopting pending versions", async (t) => {
  const replies = []
  const f = await boot(t, { writingResponse: (p) => replies.shift() ?? storyReply(p) })
  await f.setup()
  const { id } = await f.create("novel")
  const base = "/work/" + id
  const ids = []
  for (const stage of [
    "brief",
    "bible",
    "macro",
    "outline",
    "plan",
    "draft",
    "review",
    "revision",
    "memory",
  ]) {
    const body =
      stage === "brief"
        ? "只写一章，3000字。"
        : stage === "revision"
          ? "已确认的上一章修订稿"
          : stage === "memory"
            ? "等待来信。"
            : "已有" + stage
    const { id: ref } = await f.api(base + "/save", {
      stage,
      chapter: ["brief", "bible", "macro"].includes(stage) ? 0 : 1,
      body,
      sources: [...ids],
    })
    await f.api(base + "/adopt", { id: ref })
    ids.push(ref)
  }
  const pending = await f.api(base + "/save", {
    stage: "plan",
    chapter: 1,
    body: "先保留在历史里",
    parentId: ids[4],
  })
  const before = await f.api(base)
  const message = "把故事再往前推一回，写到来信被拆开。"
  replies.push(tool(operation(message)))
  const job = await submit(f, { kind: "writing_chat", documentId: id, viewedId: pending.id, message })
  assert.equal(job.status, "success", job.error)
  const request = { kind: "writing_action", documentId: id, jobId: job.id }
  const preview = await f.api("/jobs/prepare", request)
  assert.match(preview.prompt, /已确认的上一章修订稿/)
  assert.doesNotMatch(preview.prompt, /先保留在历史里/)
  assert.match(preview.prompt, /3000 字/)
  const [a, b] = await Promise.all([
    f.api("/jobs/submit", { key: preview.key }),
    f.api("/jobs/submit", { key: preview.key }),
  ])
  assert.equal(a.id, b.id)
  const result = await f.done(a.id)
  assert.equal(result.status, "awaiting_adoption", result.error)
  const after = await f.api(base)
  assert.equal(after.novel.input.targetChapters, 2)
  assert.equal(after.novel.input.targetWordsPerChapter, 3000)
  assert.equal(after.revisions[0].stage, "outline")
  assert.equal(after.revisions[0].chapter, 2)
  assert.deepEqual(after.revisions.slice(1), before.revisions)
  assert.equal(f.mock.calls.length, 2)
})
test("a new chat with no confirmed brief asks for project input and never saves a reply as an artifact", async (t) => {
  const message = "想写一段海上来信的故事。"
  const f = await boot(t, {
    writingResponse: () => tool(operation(message, { action: "create", novelGoal: goal(1) })),
  })
  await f.setup()
  const { id } = await f.create("novel")
  const chat = await submit(f, { kind: "writing_chat", documentId: id, message })
  assert.equal(chat.result.inputStage, "brief")
  assert.equal(chat.result.writingAction, undefined)
  assert.equal((await f.api("/work/" + id)).revisions.length, 0)
  assert.equal((await f.call("/work/" + id + "/novel-intake", { message })).status, 409)
})
