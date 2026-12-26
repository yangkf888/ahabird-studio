import assert from "node:assert/strict"
import { boot } from "../test/helpers/studio-fixture.js"
import { currentAgentSkillSpecs } from "../src/modules/agents/agent-skill-spec.js"
import { studioSkills } from "../src/modules/agents/studio-skills.js"
let close
const f = await boot({
  after(cleanup) {
    close = cleanup
  },
})
try {
  assert.equal(new URL(f.mock.origin).hostname, "127.0.0.1")
  await f.setup()
  const ref = await f.upload()
  const specs = new Map(currentAgentSkillSpecs.map((item) => [item.id, item]))
  const methods = await f.api("/skills")
  assert.equal(methods.length, studioSkills.length)
  for (const [index, method] of methods.entries()) {
    const spec = specs.get(method.id)
    const p = await f.create(method.categoryId === "commerce" ? "commerce" : "canvas")
    const job = await f.generate({
      documentId: p.id,
      kind: "agent",
      skillId: method.id,
      prompt: method.examples[0].message,
      assetIds: method.requiresImages ? [ref.id] : [],
    })
    const envelope = f.mock.calls.at(-1)
    assert.equal(envelope.url, "/v1/chat/completions")
    assert.ok(envelope.data.messages[0].content.includes(spec.instruction), method.id + " missing instruction")
    const work = await f.api("/work/" + p.id)
    assert.equal(work.messages.at(-1).jobId, job.id)
    assert.equal(work.messages.at(-1).revisionId, job.result.revisionId)
    if (!((index + 1) % 100)) console.log("已核对 " + (index + 1) + " 项")
  }
  assert.equal(f.mock.calls.length, methods.length)
  console.log(
    "本机模拟验证通过。" +
      methods.length +
      " 个公开 Skill 均能从示例请求创建任务、发送对应方法、保存回复及文稿。未请求外部模型。",
  )
} finally {
  await close()
}
