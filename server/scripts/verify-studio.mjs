import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { pathToFileURL, fileURLToPath } from "node:url"
import { join } from "node:path"
import { verifyBuiltinSkillPackages } from "./verify-skill-packages.mjs"
import { verifyProfessionalSkillPackages } from "./verify-professional-skill-packages.mjs"
import { verifyNarrativeRuntimeSkillPackages } from "./verify-narrative-runtime-skill-packages.mjs"
import { studioSkills, studioTopics } from "../src/modules/agents/studio-skills.js"
import { skillTopics } from "../src/modules/agents/skill-library/skill-topics.js"

const source = fileURLToPath(new URL("../src/", import.meta.url))
const modules = readdirSync(join(source, "modules"))
for (const name of [
  "admin",
  "auth",
  "teams",
  "billing",
  "payment",
  "membership",
  "referrals",
  "checkin",
  "sms",
  "email",
]) {
  assert.ok(!modules.includes(name), `Unexpected service module: ${name}`)
}
const scripts = readdirSync(source, { recursive: true }).filter((path) => path.endsWith(".js"))
for (const script of scripts) await import(pathToFileURL(join(source, script)))
const library = verifyBuiltinSkillPackages()
const professional = verifyProfessionalSkillPackages()
const narrative = verifyNarrativeRuntimeSkillPackages()
const ids = skillTopics.flatMap((t) => t.sections.flatMap((section) => section.members))
assert.deepEqual(ids.sort(), studioSkills.map((s) => s.id).sort(), "Missing, duplicate or unknown public Skill")
assert.deepEqual(library.packages.map((p) => p.skillId).sort(), [...ids, "task_variant"].sort())
console.log(
  `已加载 ${scripts.length} 个源码模块，校验 ${studioTopics.length} 个方向、${studioTopics.reduce((n, t) => n + t.sections, 0)} 类、${ids.length} 个公开 Skill 和 1 个内部方法。`,
)
console.log(
  `已校验 ${professional.packageCount} 个专业指令包和 ${narrative.packageCount} 个漫剧运行包（包含历史版本）。`,
)
