import test from "node:test"
import assert from "node:assert/strict"
import { readComicRunGoal, resolveComicRunGoal } from "../src/modules/narrative/comic-run-goal.js"

const episodeId = "11111111-1111-4111-8111-111111111111"
const revisionId = "22222222-2222-4222-8222-222222222222"
const existing = { version: 1, scope: { kind: "episode", episodeId, expectedEpisodeRevisionId: revisionId }, stopAfter: "shots" }
const firstSource = { sourceKind: "novel_prose", chapterIndex: 1, proseConfirmationId: "33333333-3333-4333-8333-333333333333",
  artifactId: "44444444-4444-4444-8444-444444444444", artifactRevisionId: "55555555-5555-4555-8555-555555555555" }
const plan = { sources: [firstSource], firstEpisodeSources: [firstSource], episodeCount: 6, episodeDurationMinutes: 2 }

test("manual episode sources freeze an exact excerpt or ordered chapter confirmations without inventing a plan", () => {
  const pin = { sourceKind: "novel_artifact", artifactId: firstSource.artifactId, artifactRevisionId: firstSource.artifactRevisionId,
    rangeStart: 72, rangeEnd: 149 }
  const scope = { kind: "new_episode", after: { episodeId, revisionId }, sources: [pin] }
  const input = { version: 1, scope, stopAfter: "script" }
  const goal = readComicRunGoal(input)
  assert.deepEqual(goal, input)
  assert.ok(Object.isFrozen(goal.scope.sources) && Object.isFrozen(goal.scope.sources[0]) && Object.isFrozen(goal.scope.after))
  assert.deepEqual(readComicRunGoal({ ...input, scope: { kind: "new_episode", sources: [firstSource] } }).scope.sources, [firstSource])
  for (const sources of [[], null, undefined, [pin, firstSource], [pin, { ...pin, rangeStart: 2 }], [firstSource, firstSource],
    [{ ...pin, rangeStart: -1 }], [{ ...pin, rangeEnd: 91 }], [{ ...pin, rangeEnd: 500001 }], [{ ...pin, rangeEnd: 130.5 }],
    [{ ...pin, artifactRevisionId: "other" }], [{ ...pin, text: "extra" }]]) {
    assert.throws(() => readComicRunGoal({ ...input, scope: { ...scope, sources } }), { code: "VALIDATION_ERROR" })
  }
  assert.throws(() => readComicRunGoal({ ...input, adaptationPlan: plan }))
  assert.throws(() => readComicRunGoal({ ...existing, scope: { ...existing.scope, sources: [pin] } }))
  scope.after.revisionId = episodeId
  pin.rangeEnd = 88
  assert.equal(goal.scope.after.revisionId, revisionId)
  assert.equal(goal.scope.sources[0].rangeEnd, 149)
})

test("comic goals validate exact tagged scopes and clone/freeze the authorization", () => {
  for (const stopAfter of ["script", "subjects", "shots", "memory"]) {
    const input = { ...existing, scope: { ...existing.scope }, stopAfter }, goal = readComicRunGoal(input)
    assert.deepEqual(goal, input); assert.notEqual(goal, input); assert.notEqual(goal.scope, input.scope)
    assert.ok(Object.isFrozen(goal)); assert.ok(Object.isFrozen(goal.scope))
    input.scope.episodeId = revisionId
    assert.equal(goal.scope.episodeId, episodeId)
  }
  for (const stopAfter of ["script", "subjects", "shots"]) assert.deepEqual(readComicRunGoal({ version: 1, scope: { kind: "new_episode" }, stopAfter }),
    { version: 1, scope: { kind: "new_episode" }, stopAfter })
})

test("comic goals reject unknown fields, unowned shapes, invalid UUIDs and new-episode memory", () => {
  for (const input of [null, [], Object.create(null), { ...existing, version: 2 }, { ...existing, stopAfter: "production" },
    { ...existing, shotRange: { start: 8, end: 12 } }, { ...existing, mediaPolicy: "none" },
    { ...existing, [Symbol("hidden")]: true }, { ...existing, scope: { ...existing.scope, extra: true } },
    { ...existing, scope: { ...existing.scope, episodeId: "missing" } }, { ...existing, scope: { ...existing.scope, expectedEpisodeRevisionId: null } },
    { ...existing, scope: { ...existing.scope, kind: "new_episode" } }, { ...existing, scope: { kind: "new_episode" }, stopAfter: "memory" }]) {
    assert.throws(() => readComicRunGoal(input), { code: "VALIDATION_ERROR" })
  }
})

test("new-episode goals retain a complete immutable adaptation plan", () => {
  const input = { version: 1, scope: { kind: "new_episode" }, stopAfter: "shots", adaptationPlan: plan }
  const goal = readComicRunGoal(input)
  assert.deepEqual(goal, input)
  assert.ok(Object.isFrozen(goal.adaptationPlan)); assert.ok(Object.isFrozen(goal.adaptationPlan.sources));
  assert.ok(Object.isFrozen(goal.adaptationPlan.sources[0]));
  input.adaptationPlan.sources[0].chapterIndex = 2
  assert.equal(goal.adaptationPlan.sources[0].chapterIndex, 1)
  for (const adaptationPlan of [
    { ...plan, episodeCount: 0 }, { ...plan, episodeDurationMinutes: 61 }, { ...plan, sources: [] }, { ...plan, firstEpisodeSources: [] },
    { ...plan, sources: [{ ...plan.sources[0], artifactRevisionId: "missing" }] },
    { ...plan, firstEpisodeSources: [{ ...firstSource, chapterIndex: 2, proseConfirmationId: "66666666-6666-4666-8666-666666666666" }] },
    { ...plan, firstEpisodeSources: [{ sourceKind: "novel_artifact", artifactId: "66666666-6666-4666-8666-666666666666",
      artifactRevisionId: "77777777-7777-4777-8777-777777777777", rangeStart: 0, rangeEnd: 100 }] },
    { ...plan, firstEpisodeSources: [firstSource, { sourceKind: "novel_artifact", artifactId: "66666666-6666-4666-8666-666666666666",
      artifactRevisionId: "77777777-7777-4777-8777-777777777777", rangeStart: 0, rangeEnd: 100 }] },
    { ...plan, sources: [plan.sources[0], plan.sources[0]] }
  ]) assert.throws(() => readComicRunGoal({ ...input, adaptationPlan }), { code: "VALIDATION_ERROR" })
  assert.throws(() => readComicRunGoal({ ...existing, adaptationPlan: plan }), { code: "VALIDATION_ERROR" })
})

test("comic goal resolution never infers authority and rejects clear current-message contradictory controls", () => {
  for (const message of ["生成本集剧本", "继续下一集", "把分镜做完"]) assert.equal(resolveComicRunGoal({ message }), null)
  for (const message of ["取消本轮", "下一步：不要继续", "暂停", "先不生成", "只讨论人物", "只读现有剧本", "只给建议", "只做分析", "只要建议", "生成角色图片", "生成视频", "请先生成图片", "只生成视频", "生成分镜并生成视频", "我想要生成视频", "请停止生成", "采用后放到画布", "仅做剧本", "只做到主体后停止", "本轮不做分镜"]) {
    assert.throws(() => resolveComicRunGoal({ message, explicitGoal: existing }), { code: "VALIDATION_ERROR" }, message)
  }
})

test("the novel adaptation start instruction can read its confirmed source and still authorize the selected first-episode work", () => {
  const goal = { version: 1, scope: { kind: "new_episode" }, stopAfter: "shots", adaptationPlan: plan }
  const message = "请将已确认的小说正文范围 第一章、第二章、第三章改编为漫剧，首集取材范围已明确为第一章。总集数 5 集、每集约 2 分钟、画风、画幅和单镜时长均已确认。请读取以上选定正文的确切版本，按此要求规划全量分集，并严格按首集取材范围建立首集、生成首集剧本候选。无需再次询问全量正文范围、首集取材范围、总集数和每集时长。当前本轮只授权创建首集；不要自动创建后续集，也不要自动采用候选。"
  assert.deepEqual(resolveComicRunGoal({ message, explicitGoal: goal }), goal)
})

test("quoted instructions and creative prohibitions do not cancel a comic run", () => {
  for (const message of ["不要出现血腥场面", "人物不要说取消本轮", "不要生成暴力情节", "不要只给建议，要完成分镜", "禁止生成视频", "生成分镜，不要生成视频", "台词：‘暂停’，继续完成分镜", '对白：“生成视频，只读现有剧本”，按要求创作', "```\n取消本轮\n生成视频\n```\n继续分镜", "> 取消本轮\n继续分镜", "使用第一人称；不要越轴"]) {
    assert.deepEqual(resolveComicRunGoal({ message, explicitGoal: existing }), existing, message)
  }
  assert.deepEqual(resolveComicRunGoal({ message: "仅做剧本，不要继续主体", explicitGoal: { ...existing, stopAfter: "script" } }), { ...existing, stopAfter: "script" })
})
