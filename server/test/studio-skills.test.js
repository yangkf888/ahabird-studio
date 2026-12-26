import test from "node:test"
import assert from "node:assert/strict"
import { studioSkills, searchStudioSkills, studioTopics } from "../src/modules/agents/studio-skills.js"
import {
  currentAgentSkillSpecs,
  builtinAgentSkillVersionFor,
  createAgentSkillProfile,
} from "../src/modules/agents/agent-skill-spec.js"
import { CREATIVE_AGENT_INSTRUCTION } from "../src/modules/agents/creative-agent-contract.js"
import { imageSetMediaKey, imageSetView } from "../src/shared/agent-image-set.js"

test("the published library includes all creative methods, without the internal variant or package contents", () => {
  assert.equal(studioTopics.length, 15)
  assert.equal(
    studioTopics.reduce((sum, t) => sum + t.sections, 0),
    84,
  )
  assert.equal(new Set(studioSkills.map((s) => s.id)).size, 491)
  assert.equal(studioSkills.length, 491)
  assert.equal(currentAgentSkillSpecs.length, 492)
  assert.ok(currentAgentSkillSpecs.some((s) => s.id === "task_variant"))
  assert.ok(studioSkills.every((s) => s.id !== "task_variant" && !("instruction" in s) && !("skillPackage" in s)))
  for (const spec of currentAgentSkillSpecs) {
    const profile = createAgentSkillProfile(spec, builtinAgentSkillVersionFor(spec))
    assert.ok(profile.instruction.startsWith(spec.instruction), spec.id)
  }
})

test("Chinese requests reach creative methods locally, including commerce and remake", () => {
  assert.deepEqual(searchStudioSkills(" "), [])
  for (const [request, title] of [
    ["把小说改编成漫剧", "小说转短剧剧本"],
    ["商品详情页", "电商详情页"],
    ["拍一条保温杯种草视频", "UGC 带货编导"],
    ["我想复刻一条视频", "1比1复刻视频"],
  ])
    assert.ok(
      searchStudioSkills(request).some((s) => s.title === title),
      title,
    )
})

test("the local Agent preserves generation consent without account allowance instructions", () => {
  assert.match(CREATIVE_AGENT_INSTRUCTION, /等待用户确认/)
  assert.doesNotMatch(CREATIVE_AGENT_INSTRUCTION, /会员|积分|充值|兑换|Agent 额度|钱包|报价卡/)
})

test("image set confirmation identifies the actual model, references and revision without wallet fields", () => {
  const parent = {
    id: "set",
    input: {
      mainCount: 1,
      detailCount: 1,
      items: [
        { role: "main", title: "主图" },
        { role: "detail", title: "详情图" },
      ],
    },
    result: { imageSet: { reused: [] } },
  }
  const steps = [1, 2].map((i) => ({
    id: "image-" + i,
    name: "generate_image",
    runtimeKey: imageSetMediaKey("set", i, 1),
    status: "pending",
    input: { promptArtifactId: "prompt-" + i, promptRevisionId: "v1" },
    generationPlan: { modelLabel: "image", parameters: { aspectRatio: "1:1", referenceAssetIds: ["a", "b"] } },
  }))
  const view = () => imageSetView({ steps, status: "awaiting_confirmation" }, parent)
  const first = view()
  assert.match(first.confirmationKey, /^[a-f0-9]{64}$/)
  assert.deepEqual(
    first.items.map((i) => i.status),
    ["ready", "ready"],
  )
  assert.doesNotMatch(JSON.stringify(first), /amount|credits|wallet|quote/i)
  steps[0].generationPlan.parameters = { referenceAssetIds: ["a", "b"], aspectRatio: "1:1" }
  assert.equal(view().confirmationKey, first.confirmationKey)
  steps[0].generationPlan.parameters.referenceAssetIds.reverse()
  const second = view()
  assert.notEqual(second.confirmationKey, first.confirmationKey)
  steps[0].input.promptRevisionId = "v2"
  const third = view()
  assert.notEqual(third.confirmationKey, second.confirmationKey)
  steps[0].generationPlan.modelLabel = "other"
  assert.notEqual(view().confirmationKey, third.confirmationKey)
  delete steps[1].generationPlan
  assert.equal(view().confirmationKey, undefined)
  assert.equal(view().items[1].status, "preparing")
})
