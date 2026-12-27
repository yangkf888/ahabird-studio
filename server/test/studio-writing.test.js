import test from "node:test"
import assert from "node:assert/strict"
import { boot } from "./helpers/studio-fixture.js"
import { storyReply, script, review, shot, sampleStory } from "./helpers/writing-response.js"
import { novelIntake } from "../src/local/novel-input.js"
import { readableArticle } from "../src/local/novel-result.js"

const goal = (endChapter = 1, stopAfter = "memory") => ({
  version: 1,
  operation: "write",
  chapterRange: { startChapter: 1, endChapter },
  reviewPolicy: "none",
  stopAfter,
})
async function story(t, opts = {}) {
  const f = await boot(t, { writingResponse: opts.reply ?? storyReply })
  await f.setup()
  const body = "写一篇海港夜航的小故事"
  const { id } = await f.create("novel", { draft: { message: body, assetIds: [] } })
  const url = "/work/" + id
  const target = await f.api(url + "/novel-input", {
    body,
    targetChapters: opts.n ?? 1,
    targetWordsPerChapter: opts.length ?? 220,
  })
  const request = {
    kind: "sequence",
    documentId: id,
    inputRevisionId: target.id,
    novelGoal: goal(opts.n),
    autoComplete: opts.auto ?? true,
  }
  return { ...f, id, url, request, get: () => f.api(url) }
}
async function send(f, input = f.request) {
  const plan = await f.api("/jobs/prepare", input)
  const job = await f.api("/jobs/submit", { key: plan.key })
  return f.done(job.id)
}
const continueRun = (f, j, autoComplete = false) =>
  f.api("/jobs/" + j.id + "/continue-writing", {
    documentId: f.id,
    revisionId: j.result?.waiting?.id,
    autoComplete,
  })
const done = (j) => assert.equal(j.status, "success", String(j.error) + " at " + j.result?.current)
test("novel intake understands Chinese chapters and words but never invents the missing target", () => {
  const basic = novelIntake("写一章奇幻短篇，3000字，发生在风雪中。")
  assert.equal(basic.targetChapters, 1)
  assert.equal(basic.targetWordsPerChapter, 3000)
  const serial = novelIntake("共十二章，每章三千字。")
  assert.equal(serial.targetChapters, 12)
  assert.equal(serial.targetWordsPerChapter, 3000)
  assert.equal(novelIntake("一共三章，合计6000字。").targetWordsPerChapter, null)
  assert.equal(novelIntake("写个故事。").targetChapters, null)
})
test("new writing request uses the commercial projection to stop at prose without extra quality calls", async (t) => {
  const f = await story(t, { length: 3000 })
  const request = { ...f.request, novelGoal: goal(1, "prose") }
  const approval = await f.api("/jobs/prepare", request)
  assert.match(approval.details[0], /5 次/)
  assert.equal(f.mock.calls.length, 0)
  const j = await send(f, request)
  done(j)
  assert.deepEqual(
    j.result.completed.map((c) => c.stage),
    ["bible", "macro", "outline", "plan", "draft"],
  )
  for (const call of f.mock.calls) {
    assert.match(call.data.messages.at(-1).content, /每章正文约 3000 字/u)
    assert.equal(call.data.tools, undefined)
  }
  assert.equal(f.mock.calls.length, 5)
  for (const r of j.result.completed) {
    const art = await f.api(f.url + "/" + r.id)
    assert.doesNotMatch(art.body, /^\s*[{[]/u)
    if (r.stage === "draft") assert.ok(art.body.startsWith(sampleStory))
  }
  assert.equal((await f.get()).novel.progress.nextAction.tool, "generate_novel_chapter_memory")
})
test("manual adoption uses the exact revision then opt-in continues only the stated range", async (t) => {
  const f = await story(t, { auto: false, n: 2 })
  const j = await send(f, { ...f.request, novelGoal: goal(1) })
  assert.equal(j.status, "awaiting_adoption")
  assert.equal(f.mock.calls.length, 1)
  const first = (await f.get()).novel
  assert.equal(first.run.waiting.id, j.result.waiting.id)
  assert.equal(first.progress.nextAction.kind, "adopt")
  assert.equal((await f.call("/jobs/prepare", f.request)).status, 409)
  assert.equal(
    (
      await f.call("/jobs/" + j.id + "/continue-writing", {
        documentId: f.id,
        revisionId: "wrong",
        autoComplete: true,
      })
    ).status,
    409,
  )
  await continueRun(f, j)
  const second = await f.done(j.id)
  assert.equal(second.status, "awaiting_adoption")
  assert.equal(second.result.waiting.stage, "macro")
  await continueRun(f, second, true)
  const last = await f.done(j.id)
  done(last)
  assert.equal(last.result.completed.length, 6)
  assert.equal(f.mock.calls.length, 6)
  assert.equal((await f.get()).novel.progress.chapterIndex, 2)
  assert.equal(
    (
      await f.call("/jobs/" + j.id + "/continue-writing", {
        documentId: f.id,
        revisionId: second.result.waiting.id,
        autoComplete: true,
      })
    ).status,
    409,
  )
})
test("two-chapter writing adopts the first chapter's memory before continuing and retains rendered results", async (t) => {
  const f = await story(t, { n: 2 })
  const j = await send(f)
  done(j)
  assert.deepEqual(
    j.result.completed.map((c) => c.stage),
    ["bible", "macro", "outline", "plan", "draft", "memory", "outline", "plan", "draft", "memory"],
  )
  assert.match(f.mock.calls[6].data.messages.at(-1).content, /灯已点亮/)
  assert.equal((await f.get()).novel.progress.status, "complete")
  const item = await f.api(f.url + "/" + j.result.revisionId)
  assert.match(item.body, /灯已点亮/)
  assert.equal((await f.call("/jobs/prepare", f.request)).status, 409)
})
test("stale input, cancelled reviews and a changed manuscript cannot authorize a continuation", async (t) => {
  const f = await story(t, { auto: false })
  const j = await send(f)
  const replacement = await f.api(f.url + "/save", {
    stage: "brief",
    body: "另一篇故事",
    parentId: f.request.inputRevisionId,
  })
  assert.ok(replacement.id)
  assert.equal((await f.get()).novel.run.stale, true)
  assert.equal(
    (
      await f.call("/jobs/" + j.id + "/continue-writing", {
        documentId: f.id,
        revisionId: j.result.waiting.id,
        autoComplete: true,
      })
    ).status,
    409,
  )
  assert.equal(f.mock.calls.length, 1)
  assert.equal((await f.get()).revisions.filter((r) => r.adopted).length, 1)
})
test("historical raw JSON is rendered without a save; normal pasted drafts stay literal", () => {
  const row = {
    stage: "macro",
    body: storyReply({ messages: [{ content: "本次只完成全书大纲" }] }),
    origin: "agent",
    sources: [],
  }
  const work = {
    project: () => ({ projectType: "novel" }),
    list: () => [],
    novelInput: () => ({ targetChapters: 1 }),
  }
  assert.match(readableArticle(work, "1", row).body, /归港/)
  assert.ok(readableArticle(work, "1", row).body.startsWith("#"))
  assert.ok(row.body.startsWith("{"))
  assert.equal(readableArticle(work, "1", { ...row, origin: "manual" }).body, row.body)
})
test("a separate quality cycle skips needless edits and permits at most one revision and one verification", async (t) => {
  for (const revise of [false, true]) {
    const f = await story(t, {
      reply: (p) => {
        const head = p.messages.at(-1).content.split("\n")[0]
        if (revise && head.endsWith("审稿"))
          return JSON.stringify(
            review([
              {
                dimension: "timeline",
                severity: "warning",
                location: "潮钟",
                description: "时间顺序",
                suggestion: "重排",
              },
            ]),
          )
        return storyReply(p)
      },
    })
    done(await send(f))
    const j = await send(f, {
      ...f.request,
      novelGoal: { ...goal(1, "verification"), operation: "review_revise", reviewPolicy: "revise_once" },
    })
    done(j)
    assert.deepEqual(
      j.result.completed.map((s) => s.stage),
      revise ? ["review", "revision", "verification"] : ["review"],
    )
    const desk = await f.get()
    assert.equal(desk.novel.progress.status, revise ? "ready" : "complete")
  }
})
async function comic(t, reply = storyReply) {
  const f = await boot(t, { writingResponse: reply })
  await f.setup()
  const { id } = await f.create("comic")
  const url = "/work/" + id
  const input = {
    body: "守灯人要接回末班船。",
    sourceMode: "novel",
    chapter: 1,
    episodeCount: 2,
    episodeDurationMinutes: 1,
    duration: 30,
    ratio: "9:16",
  }
  const confirm = async (data = input) => {
    const row = await f.api(url + "/comic-input", data)
    return {
      kind: "sequence",
      documentId: id,
      chapter: data.chapter,
      comicGoal: {
        version: 1,
        stopAfter: "shots",
        scope: {
          kind: "episode",
          episodeId: row.id,
          expectedEpisodeRevisionId: row.id,
        },
      },
      autoComplete: true,
    }
  }
  return { ...f, id, url, get: () => f.api(url), input, confirm }
}
test("episode scope pins the script and duration, generates shots one at a time and requires separate memory before next episode", async (t) => {
  const c = await comic(t)
  const request = await c.confirm()
  const preview = await c.api("/jobs/prepare", request)
  assert.match(preview.details[0], /4 次/)
  assert.equal(c.mock.calls.length, 0)
  const j = await send(c, request)
  done(j)
  assert.deepEqual(
    j.result.completed.map((r) => r.stage),
    ["script", "subjects", "shots"],
  )
  assert.equal(c.mock.calls.length, 4)
  for (const call of c.mock.calls) assert.doesNotMatch(call.data.messages[0].content, /不要输出传输 JSON/)
  assert.match(c.mock.calls[0].data.messages[0].content, /source.productionPlan/)
  assert.match(c.mock.calls[0].data.messages.at(-1).content, /"targetShotCount":2/)
  assert.match(c.mock.calls[2].data.messages[0].content, /仅生成第 1 镜/)
  assert.match(c.mock.calls[3].data.messages[0].content, /仅生成第 2 镜/)
  assert.match(c.mock.calls[3].data.messages[0].content, /举灯/)
  const shots = await c.api(c.url + "/" + j.result.revisionId)
  assert.match(shots.body, /### 镜头 01/)
  assert.match(shots.body, /### 镜头 02/)
  assert.equal((await c.get()).comic.episodes[1].progress.nextAction, null)
  const next = { ...c.input, chapter: 2, body: "阿澄明天启程。" }
  assert.equal((await c.call(c.url + "/comic-input", next)).status, 409)
  const memory = await send(c, { ...request, comicGoal: { ...request.comicGoal, stopAfter: "memory" } })
  done(memory)
  assert.deepEqual(
    memory.result.completed.map((r) => r.stage),
    ["memory"],
  )
  assert.match((await c.api(c.url + "/" + memory.result.revisionId)).body, /下集承接/)
  const second = await c.confirm(next)
  const secondPreview = await c.api("/jobs/prepare", second)
  assert.match(secondPreview.prompt, /小船靠岸/)
  assert.equal(c.mock.calls.length, 5)
  assert.equal((await c.api("/projects/" + c.id)).item.snapshot.nodes.length, 0)
})
test("existing screenplay starts at subjects, explicit adoption pauses and stale episode versions stop", async (t) => {
  const c = await comic(t)
  const input = await c.confirm({ ...c.input, sourceMode: "script", body: script })
  const bad = {
    ...input,
    comicGoal: { ...input.comicGoal, scope: { ...input.comicGoal.scope, expectedEpisodeRevisionId: c.id } },
  }
  assert.equal((await c.call("/jobs/prepare", bad)).status, 409)
  const j = await send(c, { ...input, autoComplete: false })
  assert.equal(j.status, "awaiting_adoption", j.error)
  assert.equal(j.result.waiting.stage, "subjects")
  await continueRun(c, j, true)
  done(await c.done(j.id))
  assert.equal(c.mock.calls.length, 3)
  const state = await c.get()
  assert.equal((await c.api(c.url + "/" + state.revisions.find((r) => r.stage === "script").id)).body, script)
})
test("a failed shot can resume from the saved prefix under a fresh confirmation", async (t) => {
  let fail = true
  const c = await comic(t, (p) => {
    if (fail && p.messages[0].content.includes("仅生成第 2 镜")) {
      fail = false
      return JSON.stringify(shot(2)).slice(0, -1)
    }
    return storyReply(p)
  })
  const input = await c.confirm()
  const j = await send(c, input)
  assert.equal(j.status, "failed")
  assert.equal(j.result.shots.completed, 1)
  assert.equal(c.mock.calls.length, 4)
  assert.equal(
    (await c.get()).revisions.some((r) => r.stage === "shots"),
    false,
  )
  const continuation = { ...input, resumeId: j.id }
  const p = await c.api("/jobs/prepare", continuation)
  assert.match(p.details[0], /1 次/)
  assert.equal(c.mock.calls.length, 4)
  done(await send(c, continuation))
  assert.equal(c.mock.calls.length, 5)
  assert.match(c.mock.calls.at(-1).data.messages[0].content, /仅生成第 2 镜/)
})

test("opt in during an active generation without starting another request or rewriting the goal", async (t) => {
  let unblock
  const wait = new Promise((resolve) => (unblock = resolve))
  const f = await story(t, {
    auto: false,
    reply: async (p) => {
      await wait
      return storyReply(p)
    },
  })
  try {
    const plan = await f.api("/jobs/prepare", { ...f.request, novelGoal: goal(1, "production") })
    const job = await f.api("/jobs/submit", { key: plan.key })
    const before = await f.get()
    assert.equal(before.novel.run.currentStep.stage, "bible")
    assert.equal(before.novel.run.autoComplete, false)
    const accepted = await continueRun(f, job, true)
    assert.equal(accepted.result.autoComplete, true)
    assert.equal((await f.get()).novel.run.goal.stopAfter, "production")
    unblock()
    const finished = await f.done(job.id)
    done(finished)
    assert.equal(f.mock.calls.length, 4)
    assert.equal(finished.result.completed.at(-1).stage, "plan")
    const next = await send(f)
    assert.equal(next.status, "awaiting_adoption")
    assert.equal(next.result.waiting.stage, "draft")
  } finally {
    unblock()
  }
})

test("a configuration change stops automatic continuation but not keeping a reviewed candidate", async (t) => {
  const f = await story(t, { auto: false })
  const job = await send(f)
  await f.setup()
  const payload = { documentId: f.id, revisionId: job.result.waiting.id, autoComplete: false }
  assert.equal((await f.call("/jobs/" + job.id + "/continue-writing", payload)).status, 409)
  assert.equal((await f.get()).revisions.filter((r) => r.adopted).length, 1)
  done(await f.api("/jobs/" + job.id + "/continue-writing", { ...payload, stop: true }))
  assert.equal((await f.get()).revisions.filter((r) => r.adopted).length, 2)
  assert.equal(f.mock.calls.length, 1)
})
test("does not adopt invalid transport JSON and preserves the prior source for an explicit retry", async (t) => {
  const f = await story(t, { reply: () => JSON.stringify({ bad: true }) })
  const result = await send(f)
  assert.equal(result.status, "failed")
  assert.match(result.error, /结构/)
  assert.equal((await f.get()).revisions.length, 1)
  assert.equal(f.mock.calls.length, 1)
})
test("published text and frozen chapter choices stay separate from the canvas and get exact episode bindings", async (t) => {
  const c = await comic(t)
  const data = await c.confirm()
  const run = await send(c, data)
  done(run)
  const view = await c.get()
  const subjects = await c.api(c.url + "/" + view.revisions.find((r) => r.stage === "subjects").id)
  assert.equal(subjects.cards.length, 2)
  assert.deepEqual(
    subjects.cards.map((card) => card.type),
    ["character", "scene"],
  )
  const shots = await c.api(c.url + "/" + run.result.revisionId)
  assert.deepEqual(
    shots.cards.map((card) => card.number),
    [1, 2],
  )
  const deploy = { id: shots.id, duration: 30, ratio: "9:16", idempotencyKey: crypto.randomUUID() }
  assert.equal((await c.call(c.url + "/deploy", { ...deploy, duration: 15 })).status, 409)
  const result = await c.api(c.url + "/deploy", deploy)
  assert.equal(result.nodeCount, 6)
  assert.equal((await c.get()).comic.episodes[1].progress.canvas.status, "canvas_ready")
  const reopened = await c.api(c.url + "/deploy", { ...deploy, idempotencyKey: crypto.randomUUID() })
  assert.deepEqual(reopened, { nodeCount: 0, existing: true })
  const snapshot = (await c.api("/projects/" + c.id)).item.snapshot
  assert.equal(snapshot.nodes.filter((n) => n.type === "image").length, 2)
  for (const v of snapshot.nodes.filter((n) => n.type === "video")) {
    assert.equal(v.data.duration, "30")
    assert.equal(snapshot.edges.filter((e) => e.target === v.id && e.data.sourceKind === "image").length, 2)
  }
  assert.equal(c.mock.calls.length, 4)
  assert.ok(c.mock.calls.every((v) => v.url === "/v1/chat/completions"))
})

test("an incomplete historical document only renders received content while a new length termination stops the run", async (t) => {
  const raw = '{"logline":"纸灯归港","characters":[{"name":"阿澄","want":'
  const row = { stage: "bible", origin: "agent", body: raw }
  const shown = readableArticle({}, "test", row)
  assert.equal(shown.incomplete, true)
  assert.match(shown.body, /纸灯归港/)
  assert.ok(!shown.body.includes('"logline"') && !shown.body.includes("null"))
  assert.equal(row.body, raw)
  const f = await story(t, {
    reply: () => ({
      choices: [{ finish_reason: "length", message: { role: "assistant", content: "一个未写完的故事" } }],
    }),
  })
  const end = await send(f)
  assert.equal(end.status, "failed")
  assert.match(end.error, /输出上限/)
  assert.equal(f.mock.calls.length, 1)
  assert.equal((await f.get()).revisions.length, 1)
})
test("a cancelled confirmation is not submitted, and an interrupted range cannot silently repeat", async (t) => {
  const f = await story(t, { n: 2, auto: false })
  const plan = await f.api("/jobs/prepare", f.request)
  assert.equal(f.mock.calls.length, 0)
  const wrong = { ...f.request, novelGoal: goal(3) }
  assert.equal((await f.call("/jobs/prepare", wrong)).status, 400)
  const j = await f.api("/jobs/submit", { key: plan.key })
  const candidate = await f.done(j.id)
  assert.equal(candidate.status, "awaiting_adoption")
  const repeated = await f.api("/jobs/submit", { key: plan.key })
  assert.equal(repeated.id, j.id)
  assert.equal(f.mock.calls.length, 1)
  const stop = await f.api("/jobs/" + j.id + "/stop", {})
  assert.equal(stop.status, "cancelled")
  assert.equal((await f.get()).novel.progress.status, "awaiting_adoption")
  assert.equal((await f.call("/jobs/prepare", f.request)).status, 409)
  assert.equal(f.mock.calls.length, 1)
})

test("truncated JSON fences cannot be adopted as prose and a complete fence renders normally", async (t) => {
  const interrupted = await story(t, { reply: () => '\x60\x60\x60json\n{"logline":"未完成"' })
  const failed = await send(interrupted)
  assert.equal(failed.status, "failed")
  assert.equal((await interrupted.get()).revisions.length, 1)
  assert.equal(interrupted.mock.calls.length, 1)
  const valid = await story(t, { reply: (p) => "\x60\x60\x60json\n" + storyReply(p) + "\n\x60\x60\x60" })
  const completed = await send(valid)
  done(completed)
  assert.equal(completed.result.completed.length, 6)
  const article = await valid.api(valid.url + "/" + completed.result.completed[0].id)
  assert.match(article.body, /守塔人/)
  assert.doesNotMatch(article.body, /logline|\x60{3}/)
})
test("episode planning checks exact script scene count before continuing with the subject and shot calls", async (t) => {
  const c = await comic(t, () =>
    JSON.stringify({ scriptMarkdown: "# 海港\n\n### 场次 01｜海港\n阿澄转身。" }),
  )
  const request = await c.confirm()
  const first = await send(c, request)
  assert.equal(first.status, "failed")
  assert.match(first.error, /需要 2 场/)
  assert.equal(c.mock.calls.length, 1)
  assert.deepEqual(
    (await c.get()).revisions.map((r) => r.stage),
    ["source"],
  )
  const existing = await comic(t)
  const invalid = await existing.confirm({ ...existing.input, body: "无场次的原剧本", sourceMode: "script" })
  assert.equal((await existing.call("/jobs/prepare", invalid)).status, 409)
  assert.equal(existing.mock.calls.length, 0)
})

test("changing an adopted script keeps old versions and bounds regeneration to the approved stage", async (t) => {
  const c = await comic(t)
  const original = await c.confirm()
  done(await send(c, original))
  const memory = { ...original, comicGoal: { ...original.comicGoal, stopAfter: "memory" } }
  done(await send(c, memory))
  const old = (await c.get()).revisions
  const scriptRow = old.find((r) => r.stage === "script")
  const saved = await c.api(c.url + "/save", {
    stage: "script",
    chapter: 1,
    body: script.replace("潮钟敲响", "信号响起"),
    parentId: scriptRow.id,
    sources: scriptRow.sources,
  })
  await c.api(c.url + "/adopt", { id: saved.id, expected: scriptRow.id })
  const changed = await c.get()
  const episode = changed.comic.episodes[1]
  assert.equal(episode.progress.nextAction.kind, "regenerate_stage")
  assert.equal(episode.progress.nextAction.stage, "subjects")
  assert.equal(episode.memory.nextAction.kind, "regenerate_stage")
  assert.equal((await c.call("/jobs/prepare", original)).status, 409)
  const regenerate = { ...original, autoComplete: false, comicGoal: episode.progress.nextAction.goal }
  const preview = await c.api("/jobs/prepare", regenerate)
  assert.match(preview.details[0], /1 次/)
  assert.doesNotMatch(preview.prompt, /当前候选/)
  const result = await send(c, regenerate)
  assert.equal(result.status, "awaiting_adoption")
  assert.equal(result.result.waiting.stage, "subjects")
  done(await continueRun(c, result))
  const after = await c.get()
  assert.equal(after.comic.episodes[1].progress.nextAction.stage, "shots")
  assert.equal(c.mock.calls.length, 6)
  assert.ok(old.every((r) => after.revisions.some((x) => x.id === r.id)))
})
test("a reconfirmed episode source cannot reuse the adopted script from a previous version", async (t) => {
  const c = await comic(t)
  const initial = await c.confirm()
  const original = await send(c, initial)
  done(original)
  const source = initial.comicGoal.scope.episodeId
  const changed = await c.api(c.url + "/comic-input", {
    ...c.input,
    body: "信号塔亮起一盏新灯。",
    parentId: source,
    expected: source,
  })
  const after = await c.get()
  assert.equal(after.comic.episodes[1].progress.stage, "script")
  assert.equal((await c.call("/jobs/prepare", initial)).status, 409)
  const next = {
    ...initial,
    comicGoal: {
      ...initial.comicGoal,
      scope: { ...initial.comicGoal.scope, expectedEpisodeRevisionId: changed.id },
    },
  }
  const preview = await c.api("/jobs/prepare", next)
  assert.match(preview.prompt, /信号塔/)
  assert.doesNotMatch(preview.prompt, /当前候选|潮钟敲响/)
  done(await send(c, next))
  assert.equal(c.mock.calls.length, 8)
})
