import test from "node:test"
import assert from "node:assert/strict"
import { readNovelRunGoal, inferNovelRunGoal, resolveNovelRunGoal } from "../src/modules/narrative/novel-run-goal.js"

const write = (startChapter = 13, endChapter = startChapter, stopAfter = "prose", reviewPolicy = "none") => ({
  version: 1, operation: "write", chapterRange: { startChapter, endChapter }, reviewPolicy, stopAfter
})
const review = (startChapter = 13, endChapter = startChapter) => ({ ...write(startChapter, endChapter), operation: "review", reviewPolicy: "report_only", stopAfter: "review" })

test("a direct new-book request begins only the setting stage without manufacturing a whole-book range", () => {
  for (const message of ["写一本小说", "我想写一本小说。", "帮我创作一部小说", "写小说"]) {
    assert.deepEqual(inferNovelRunGoal(message), { version: 1, operation: "write", chapterRange: null, reviewPolicy: "none", stopAfter: "bible" })
  }
  for (const message of ["如何写一本小说？", "原文：他说我想写一本小说", "写一本小说，只讨论不要生成", "写第13章小说", "请读这段话：\n写一本小说"]) assert.equal(inferNovelRunGoal(message), null)
})

test("a detailed new-novel brief honors its explicit first-chapter count, not the planned book length", () => {
  const message = "我想写一个小说大致意思是：2060年的天才数理化博士生，因一场实验意外，穿越到了修仙界，没有系统，没有金手指，但是他觉醒了神技，任何法术在眼里都是由各种数学公式、物理公式、化学公式、分支等组成的，然后发生了一系列奇妙的事情。规划10章。先写3章，每章字数3000字左右"
  const expected = write(1, 3, "memory")
  assert.deepEqual(inferNovelRunGoal(message), expected)
  assert.deepEqual(resolveNovelRunGoal({ message }), expected)
})

test("a descriptive new-novel brief without a bounded writing request authorizes only the setting stage", () => {
  const message = "我想写一个小说大致意思是：2060年的博士生意外穿越到修仙界。规划10章，每章3000字左右"
  assert.deepEqual(inferNovelRunGoal(message), { version: 1, operation: "write", chapterRange: null, reviewPolicy: "none", stopAfter: "bible" })
})

test("the initial novel brief keeps an explicitly numbered chapter interval and honors cancellation", () => {
  const prefix = "我想写一本小说，规划10章。"
  assert.deepEqual(inferNovelRunGoal(`${prefix}先写第2到3章`), write(2, 3, "memory"))
  assert.deepEqual(inferNovelRunGoal(`${prefix}先写第3章`), write(3, 3, "prose"))
  assert.deepEqual(inferNovelRunGoal(`${prefix}先写前三章`), write(1, 3, "memory"))
  assert.equal(inferNovelRunGoal(`${prefix}先写3章，先暂停本轮`), null)
  assert.equal(inferNovelRunGoal(`${prefix}只分析人物设定，先写3章`), null)
  assert.equal(inferNovelRunGoal(`${prefix}请分析原文“先写3章”`), null)
})

test("explicit UI goals cannot erase multiline or long current-user restrictions or widen a numbered request", () => {
  const explicitGoal = { ...write(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" }
  for (const message of ["只审稿，不要改写\n重点检查人物动机。", `只审稿，不要改写。${"检查人物动机。".repeat(100)}`,
    "审稿并修订第13章\n不要再审稿"]) assert.throws(() => resolveNovelRunGoal({ message, explicitGoal }), { code: "VALIDATION_ERROR" })
  assert.throws(() => resolveNovelRunGoal({ message: "写第13章", explicitGoal: write(13, 15, "memory") }), { code: "VALIDATION_ERROR" })
})

test("quoted manuscript restrictions cannot replace the user's explicit bounded goal", () => {
  const explicitGoal = { ...write(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" }
  for (const manuscript of ["角色原台词是：“不要改写我的人生。”", "原文：\n> 只审稿，不要改写。", "原文：\n```text\n不要再审稿\n```", "台词是『只审稿，不要修订』。", "原话是\"只审稿，不要改写\"。"])
    assert.deepEqual(resolveNovelRunGoal({ message: `请审稿并修订第13章。${manuscript}`, explicitGoal }), explicitGoal)
  assert.throws(() => resolveNovelRunGoal({ message: "原文：\n> 人物说不要改写。\n\n我的要求：只审稿，不要改写。", explicitGoal }), { code: "VALIDATION_ERROR" })
})

test("global cancellation and discussion-only replies veto a carried goal while creative restrictions do not", () => {
  const goals = [write(), { ...write(), chapterRange: null, stopAfter: "bible" }]
  for (const explicitGoal of goals) {
    for (const message of ["取消本轮", "下一步：取消本轮", "不要生成", "本次要求：不要生成任何内容", "只讨论", "方向：只讨论人物性格", "先暂停本次任务"])
      assert.throws(() => resolveNovelRunGoal({ message, explicitGoal }), { code: "VALIDATION_ERROR" }, message)
    for (const message of ["不要杀主角，保持第三人称", "不要生成血腥内容", "不要取消本轮，继续原目标", "不要只讨论，按原目标继续", "角色说：“取消本轮，不要生成。”", "原文：\n> 只讨论，不要生成\n人物保持冷静。"])
      assert.deepEqual(resolveNovelRunGoal({ message, explicitGoal }), explicitGoal, message)
  }
})

test("standalone work-control replies veto every operation without treating story directions as cancellation", () => {
  const goals = [write(), { ...write(), chapterRange: null, stopAfter: "bible" }, review(),
    { ...review(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" },
    { ...write(), operation: "replan", stopAfter: "chapter_plan" }]
  for (const explicitGoal of goals) {
    for (const message of ["取消", "暂停", "停止", "结束", "本轮取消", "当前暂停", "取消任务", "本轮任务暂停", "下一步：请先暂停吧", "不要继续",
      "不继续", "先不生成", "不创作", "不执行", "要求：暂时不生成任何内容", "请不要继续。"])
      assert.throws(() => resolveNovelRunGoal({ message, explicitGoal }), { code: "VALIDATION_ERROR" }, `${explicitGoal.operation}: ${message}`)
    for (const message of ["不要生成新人物", "结束故事", "停止打斗", "不继续其他章节", "不要取消本轮", "不要暂停任务",
      "主角说：“取消，暂停，不要继续，先不生成。”", "台词：『结束』", "台词是\"本轮取消\"", "原文：\n> 取消\n保持当前视角。", "```text\n暂停\n先不生成\n```\n保持当前视角。"])
      assert.deepEqual(resolveNovelRunGoal({ message, explicitGoal }), explicitGoal, `${explicitGoal.operation}: ${message}`)
  }
})

test("review-only can prohibit a new manuscript while bare generation controls still veto it", () => {
  for (const message of ["只审稿，不生成新稿", "只审稿，不要生成新的稿件", "只审稿，先不创作新稿"])
    assert.deepEqual(resolveNovelRunGoal({ message, explicitGoal: review() }), review(), message)
  for (const message of ["只审稿，不生成", "只审稿，取消", "只审稿，不要继续"])
    assert.throws(() => resolveNovelRunGoal({ message, explicitGoal: review() }), { code: "VALIDATION_ERROR" }, message)
  for (const explicitGoal of [write(), { ...review(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" }])
    assert.throws(() => resolveNovelRunGoal({ message: "不生成新稿", explicitGoal }), { code: "VALIDATION_ERROR" })
})

test("goals have an exact bounded plain-object contract and compatible stage policies", () => {
  for (const value of [write(), write(1, 200, "memory"), review(1, 200),
    { ...write(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" },
    { ...write(), chapterRange: null, stopAfter: "bible" }, { ...write(), chapterRange: null, stopAfter: "outline" },
    write(1, 3, "memory", "report_only"), write(1, 3, "memory", "revise_once")]) {
    assert.deepEqual(readNovelRunGoal(value), value)
    assert.notEqual(readNovelRunGoal(value), value, "caller mutation cannot change the parsed snapshot")
  }
  for (const value of [null, [], { ...write(), version: 2 }, { ...write(), documentId: "foreign" },
    { ...write(), reviewPolicy: ["none"] }, { ...write(), stopAfter: ["prose"] },
    { ...write(), chapterRange: null }, { ...write(), stopAfter: "review" }, { ...review(), reviewPolicy: "revise_once" },
    { ...review(), stopAfter: "memory" }, { ...write(), chapterRange: { startChapter: 13, endChapter: 12 } },
    write(0), write(201), write(1.5), { ...write(), chapterRange: { startChapter: 1, endChapter: 2, extra: true } },
    { ...write(1, 2), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" },
    Object.assign(Object.create({ inherited: true }), write())]) {
    assert.throws(() => readNovelRunGoal(value), { code: "VALIDATION_ERROR" })
  }
})

test("inference recognizes only short explicit commands and never derives whole-book authorization", () => {
  const cases = [
    ["写第13章", write()], ["请写第十三章。", write()], ["写3章", write(1, 3, "memory")],
    ["写第13到15章", write(13, 15, "memory")], ["写第一百九十九至二百章", write(199, 200, "memory")],
    ["只审稿第13章，不要改写，不继续下一章", review()], ["审稿第13至15章", review(13, 15)],
    ["审稿并修订第13章", { ...review(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" }],
    ["只生成故事设定", { ...write(), chapterRange: null, stopAfter: "bible" }],
    ["生成宏观总纲", { ...write(), chapterRange: null, stopAfter: "outline" }]
  ]
  for (const [message, expected] of cases) assert.deepEqual(inferNovelRunGoal(message), expected, message)
  for (const message of ["继续", "写整本书", "接着写", "这本书共200章", "写第201章", "写第0章", "写3章，不继续下一章",
    "审稿并修订第13至15章", "写第13章，并发布", "不要写第13章", "他说：写第13章", "“写第13章”", "> 写第13章",
    "正文如下：\n写第13章", `写第13章${"正文".repeat(300)}`, "```\n写第13章\n```", "写第13章，不要写正文"]) {
    assert.equal(inferNovelRunGoal(message), null, message)
  }
})

test("current negative instructions veto broader structured goals without broadening legacy requests", () => {
  assert.equal(resolveNovelRunGoal({ message: "继续" }), null)
  assert.deepEqual(resolveNovelRunGoal({ message: "继续", explicitGoal: write() }), write())
  assert.deepEqual(resolveNovelRunGoal({ message: "只审稿第13章，不要改写", explicitGoal: review() }), review())
  for (const [message, explicitGoal] of [["只审稿，不要改写", write()], ["不要修订", write(13, 13, "memory", "revise_once")],
    ["审稿第13章，不要改写", write()], ["只写第13章", write(13, 15, "memory")],
    ["写第13章，不继续下一章", write(13, 15, "memory")], ["不要再审稿", review()],
    ["审稿并修订第13章，不要改写", { ...review(), operation: "review_revise", reviewPolicy: "revise_once", stopAfter: "verification" }]]) {
    assert.throws(() => resolveNovelRunGoal({ message, explicitGoal }), { code: "VALIDATION_ERROR" })
  }
  assert.equal(inferNovelRunGoal("审稿并修订第13章，不要改写"), null)
})
