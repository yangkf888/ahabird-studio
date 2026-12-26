import assert from "node:assert/strict"
import test from "node:test"
import { compileNarrativeShotUserMessage } from "../src/modules/narrative/narrative-shot-method.js"
import { projectNarrativeShotSubjectReferences, narrativeShotReferenceLimits } from
  "../src/shared/narrative-shot-subject-references.js"

const subject = (index, name, referencePrompt) => ({
  id: `${String(index).padStart(8, "0")}-1111-4111-8111-111111111111`, name,
  type: "character", description: `${name}穿完整短披肩，持枪。`, tags: [], contextScenes: ["场次 01"],
  ...(referencePrompt === undefined ? {} : { referencePrompt })
})
const input = subjects => ({ title: "封玉台", scriptMarkdown: "场次 01：陆峥右手在后、左手在前持枪。场次 02：短披肩左下沿被划开。",
  subjects, sceneOutline: [], shotTemplateId: "action_motion", stylePresetId: "guofeng_3d_anime",
  pacing: "compact", shotDurationSeconds: 6, targetShotCount: 10, outputRatio: "16:9" })

test("shot user input receives the exact asset reference with explicit visual, state and layout boundaries", () => {
  const prompt = "画面风格：3D国漫。\n主视图：完整短披肩、皮靴；右后左前双手持枪。\n状态区：场次 02 后左下沿裂口，文字标签‘场次 02 后’。"
  const message = compileNarrativeShotUserMessage(input([subject(1, "陆峥", prompt)]))
  assert.ok(message.includes(`[资产参考原文｜陆峥]\n${prompt}\n[资产参考原文结束]`))
  assert.match(message, /完整纳入 1\/1 个主体的资产提示词/u)
  for (const pattern of [/视觉规格与状态参考，不是本次视频布局或生成命令/u,
    /文字信息区、标签、白底或资产画幅画进视频/u, /只在其明确触发之后生效/u,
    /不得提前套用后期裂口、地面损伤、激活光效/u, /不能用参考中的持械展示姿势重置剧本/u,
    /逐项指出矛盾来源与待确认点/u, /不得静默拼成两套互斥设定/u]) assert.match(message, pattern)
})

test("a frozen task without asset prompts remains explicit about missing reference coverage", () => {
  const message = compileNarrativeShotUserMessage(input([subject(1, "陆峥")]))
  assert.match(message, /完整纳入 0\/1/u)
  assert.match(message, /陆峥：未提供；源正文 0 字符/u)
  assert.doesNotMatch(message, /\[资产参考原文｜/u)
  assert.match(message, /@陆峥｜character｜陆峥穿完整短披肩/u)
})

test("whole-reference budgets prefer script subjects, disclose omissions and survive frozen-source replay", () => {
  const list = [subject(1, "旁人", "甲".repeat(16_000)), subject(2, "陆峥", "乙".repeat(16_000)),
    subject(3, "沈岳", "丙".repeat(16_000)), subject(4, "巨型板", "丁".repeat(20_001))]
  const first = projectNarrativeShotSubjectReferences(list, "陆峥与沈岳")
  assert.deepEqual(first.map(item => item.referencePromptCoverage.status),
    ["omitted_total_budget", "complete", "complete", "omitted_per_subject_limit"])
  assert.equal(first.reduce((sum, item) => sum + Array.from(item.referencePrompt).length, 0), narrativeShotReferenceLimits.total)
  assert.equal(first[3].referencePrompt, "")
  assert.equal(first[3].referencePromptCoverage.sourceCharacters, 20_001)
  const frozen = list.map((item, index) => ({ ...item, ...first[index] }))
  assert.deepEqual(projectNarrativeShotSubjectReferences(frozen, "陆峥与沈岳"), first)
  const message = compileNarrativeShotUserMessage({ ...input(frozen), scriptMarkdown: "陆峥与沈岳" })
  assert.match(message, /完整纳入 2\/4/u)
  assert.match(message, /旁人：整条未纳入：超过总预算/u)
  assert.match(message, /巨型板：整条未纳入：超过单主体预算/u)
  assert.ok(message.includes("乙".repeat(16_000)))
  assert.ok(message.includes("丙".repeat(16_000)))
  assert.doesNotMatch(message, /甲甲|丁丁/u)
})

test("per-subject reference limits count Unicode codepoints and never strip a final state condition", () => {
  const prompt = "🌧️".repeat(9_995) + "场次02后才破损"
  const result = projectNarrativeShotSubjectReferences([subject(1, "陆峥", prompt)], "陆峥")
  assert.equal(result[0].referencePrompt, prompt)
  assert.equal(result[0].referencePromptCoverage.sourceCharacters, Array.from(prompt).length)
  assert.throws(() => projectNarrativeShotSubjectReferences([subject(1, "陆峥", 123)], "陆峥"), TypeError)
})
