import { randomUUID } from "node:crypto"
import { createLegacySkillPackage, readSkillPackage } from "../modules/agents/skill-package.js"
import { publicAgentSkill, readAgentSkillDraft } from "../modules/agents/agent-skill-spec.js"
import { studioSkills, searchStudioSkills } from "../modules/agents/studio-skills.js"
import { text, iso, problem, validate, transaction } from "./errors.js"

function spec(row) {
  const { id, title, description, instruction } = row
  try {
    const compiled = createLegacySkillPackage({ id, description, instruction })
    return readAgentSkillDraft({
      id,
      mode: "custom_agent",
      definitionKey: "agent.skill." + id,
      draft: {
        title,
        description,
        categoryId: "general",
        subcategoryId: "general_prompt",
        tags: ["个人 Skill"],
        icon: "tuning",
        sortOrder: 0,
        hint: description,
        delivery: "flexible",
        maxReferenceImages: 30,
        requiresImages: false,
        skillPackage: compiled.source,
        details: {
          purpose: description,
          inputs: ["本次创作要求与可选参考素材"],
          outputs: ["按你的方法组织创作结果"],
        },
        examples: [{ id: "example", title: "输入创作要求", message: row.example || description }],
      },
    })
  } catch {
    problem("请检查 Skill 名称、简介和指令内容，移除不支持的格式。")
  }
}
function parseMarkdown(source) {
  try {
    validate(typeof source === "string" && source.length <= 100000)
    const value = source.replace(/^\uFEFF/u, "").replace(/\r\n?/g, "\n")
    if (!value.startsWith("---\n")) return { instruction: text(value, 32000) }
    const { metadata, instruction } = readSkillPackage({
      schemaVersion: 1,
      entrypoint: "SKILL.md",
      files: [{ path: "SKILL.md", encoding: "utf8", contentType: "text/markdown", content: value }],
    })
    return { title: metadata.name, description: metadata.description, instruction }
  } catch {
    problem("无法读取这份 Markdown，请检查文件编码和开头的 name、description。")
  }
}

export function createPersonalSkills(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS personal_skills (
    id TEXT NOT NULL, revision TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, instruction TEXT NOT NULL,
    example TEXT NOT NULL, created TEXT NOT NULL, active INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS active_personal_skills ON personal_skills(id) WHERE active=1;`)
  const get = (id) => db.prepare("SELECT * FROM personal_skills WHERE active=1 AND id=?").get(id)
  function read(id) {
    const row = get(id)
    if (!row) problem("找不到所选个人 Skill，请重新选择。", 404)
    return row
  }
  const list = () => db.prepare("SELECT * FROM personal_skills WHERE active=1 ORDER BY rowid DESC").all()
  const project = (row) => publicAgentSkill(spec(row), row.revision)
  function save(data, id) {
    const info = {
      id: id ?? "local_" + randomUUID().replaceAll("-", ""),
      revision: "managed-" + randomUUID(),
      title: text(data.title, 100),
      description: text(data.description, 500),
      instruction: text(data.instruction, 32000),
      example: data.example ? text(data.example, 4000) : "",
    }
    const published = project(info)
    return transaction(db, () => {
      if (id) {
        if (read(id).revision !== data.revision) problem("此方法已在其他窗口更新。", 409)
        db.prepare("UPDATE personal_skills SET active=0 WHERE id=?").run(id)
      }
      db.prepare("INSERT INTO personal_skills VALUES(?,?,?,?,?,?,?,1)").run(
        info.id,
        info.revision,
        info.title,
        info.description,
        info.instruction,
        info.example,
        iso(),
      )
      return published
    })
  }
  function handle({ read: reading, id, method, body, query }) {
    if (reading) {
      if (id === "mine") return list()
      if (id) return read(id)
      if (query.q)
        return [
          ...list()
            .filter((row) => (row.title + row.description).includes(query.q))
            .map(project),
          ...searchStudioSkills(query.q),
        ]
      return [...list().map(project), ...studioSkills]
    }
    if (method === "POST" && id === "preview") return parseMarkdown(body.content)
    if (method === "POST" && !id) return save(body)
    if (method === "PUT" && id) return save(body, id)
    if (method === "DELETE" && id) {
      if (read(id).revision !== body.revision) problem("此方法有更新，请重新打开。", 409)
      db.prepare("UPDATE personal_skills SET active=0 WHERE id=?").run(id)
      return { id }
    }
  }
  return { handle, has: (id) => Boolean(get(id)), resolve: (id) => spec(read(id)) }
}
