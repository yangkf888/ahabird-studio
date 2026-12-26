import snapshot from "./agent-skill-metadata.json";
import type { AgentSkillDelivery } from "./agent-skills";

// Labels and alias resolution are needed by the composer, without loading every Skill example.
export const AGENT_SKILL_TAXONOMY = Object.freeze(snapshot.taxonomy);
const familyById = new Map(snapshot.families.flatMap(family => family.members.map(id => [id, family] as const)));
const groupedRevisions = new Set(snapshot.packagedRevisions);
type SkillIdentity = { id: string; revision?: string };
export const agentSkillFamily = (skill: SkillIdentity) =>
  skill.revision && groupedRevisions.has(skill.revision) ? familyById.get(skill.id) : undefined;
const topicById = new Map(snapshot.topics.flatMap(topic => topic.sections.flatMap(section =>
  section.members.map(id => [id, { topic, section }] as const))));
export const agentSkillTopic = (skill: SkillIdentity) =>
  skill.revision && groupedRevisions.has(skill.revision) ? topicById.get(skill.id) : undefined;

export type AgentSkillTopic<T> = {
  title: string; description: string; sections: { title: string; items: T[] }[]; items: T[];
};

// Project the currently visible rows only. A managed replacement can have
// entirely different instructions and remains a separate entry.
export function organizeAgentSkills<T extends SkillIdentity>(rows: readonly T[]) {
  const byId = new Map(rows.filter(agentSkillTopic).map(row => [row.id, row]));
  const topics: AgentSkillTopic<T>[] = [];
  for (const topic of snapshot.topics) {
    const sections = topic.sections.map(({ title, members }) => ({
      title, items: members.map(id => byId.get(id)).filter((item): item is T => item !== undefined)
    })).filter(section => section.items.length);
    if (!sections.length) continue;
    topics.push({ title: topic.title, description: topic.description, sections, items: sections.flatMap(section => section.items) });
  }
  return { topics, independent: rows.filter(row => !byId.has(row.id)) };
}
const aliases: Readonly<Record<string, string>> = snapshot.aliases;
const outputs: Readonly<Record<string, string>> = snapshot.outputs;
const deliveries: Readonly<Record<string, string>> = snapshot.deliveries;
export const canonicalAgentSkillId = (id: string): string => Object.hasOwn(aliases, id) ? aliases[id] : id;
export const normalizeAgentSkillFavorites = (ids: readonly string[]) => [...new Set(ids.filter(id => id !== "task_variant").map(canonicalAgentSkillId))];
export const agentSkillOutputLabel = (skill: { id: string; delivery?: AgentSkillDelivery }) => {
  const id = canonicalAgentSkillId(skill.id);
  if (Object.hasOwn(deliveries, id) && (!skill.delivery || deliveries[id] === skill.delivery)) return outputs[id];
  return ({ document: "文案 / 脚本", image: "图片", video: "视频", flexible: "文案 / 提示词" })[skill.delivery ?? "flexible"];
};
export const agentSkillOutputFilter = (skill: { id: string; delivery?: AgentSkillDelivery }) => {
  const label = agentSkillOutputLabel(skill);
  return label === "图片" ? "image" : label === "视频" ? "video" : label === "检查报告" ? "review" : "document";
};
