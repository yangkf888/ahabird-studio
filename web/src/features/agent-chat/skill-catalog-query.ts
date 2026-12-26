import type { AgentSkillCategory, AgentSkillMode, PublishedAgentSkill } from "@ahabird/frontend-core/agent-skills";
import type { AgentImageWorkflow } from "@ahabird/frontend-core/agent-skills";
import { AGENT_SKILL_TAXONOMY, agentSkillFamily, agentSkillTopic, normalizeAgentSkillFavorites,
  organizeAgentSkills, type AgentSkillTopic } from "@ahabird/frontend-core/agent-skill-metadata";

export type AgentSkillCategoryId = AgentSkillCategory;
export type AgentSkillDescriptor = Readonly<{
  id: string;
  revision?: string;
  title: string;
  description: string;
  categoryId: AgentSkillCategoryId;
  subcategoryId?: string;
  tags: readonly string[];
  icon: "rewrite" | "tuning" | "commerce" | "variant";
  hint: string;
  maxReferenceImages?: number;
  requiresImages?: boolean;
  imageWorkflow?: AgentImageWorkflow | null;
  delivery?: "document" | "image" | "video" | "flexible";
  details: Readonly<{ purpose: string; inputs: readonly string[]; outputs: readonly string[] }>;
  examples: readonly Readonly<{ id: string; title: string; message: string }>[];
  execution: Readonly<{ kind: "builtin"; mode: AgentSkillMode }> | Readonly<{ kind: "unconfigured" }>;
}>;

export const AGENT_SKILL_CATEGORIES: readonly Readonly<{ id: "all" | AgentSkillCategoryId; label: string }>[] = Object.freeze([
  { id: "all", label: "全部" }, ...AGENT_SKILL_TAXONOMY.map(group => ({ id: group.id as AgentSkillCategoryId, label: group.label }))
]);
export const agentSkillSubcategories = (categoryId: string, catalog: readonly AgentSkillDescriptor[] = []) =>
  AGENT_SKILL_TAXONOMY.find(group => group.id === categoryId)?.children.filter(child => catalog.some(skill => skill.subcategoryId === child.id)) ?? [];
export const agentSkillSubcategoryLabel = (skill: AgentSkillDescriptor) =>
  AGENT_SKILL_TAXONOMY.find(group => group.id === skill.categoryId)?.children.find(child => child.id === skill.subcategoryId)?.label ?? "其他";

export function findAgentSkill(id: string, catalog: readonly AgentSkillDescriptor[] = []): AgentSkillDescriptor | null {
  return catalog.find(skill => skill.id === id) ?? null;
}
const normalizeSearch = (value: string) => value.normalize("NFKC").trim().toLowerCase();
export const matchesAgentSkillCategory = (skill: AgentSkillDescriptor, categoryId: string) => categoryId === "all" || skill.categoryId === categoryId;
export function filterAgentSkills({ query = "", categoryId = "all", subcategoryId = "all", favoriteIds = [], favoritesOnly = false, catalog = [] }: {
  catalog?: readonly AgentSkillDescriptor[];
  query?: string;
  categoryId?: string;
  subcategoryId?: string;
  favoriteIds?: readonly string[];
  favoritesOnly?: boolean;
} = {}): readonly AgentSkillDescriptor[] {
  const terms = normalizeSearch(query).split(/\s+/u).filter(Boolean);
  const favorites = new Set(normalizeAgentSkillFavorites(favoriteIds));
  return catalog.filter(skill => {
    if (!matchesAgentSkillCategory(skill, categoryId) || (subcategoryId !== "all" && skill.subcategoryId !== subcategoryId) ||
      (favoritesOnly && !favorites.has(skill.id))) return false;
    if (!terms.length) return true;
    const family = agentSkillFamily(skill), location = agentSkillTopic(skill);
    const searchable = normalizeSearch([skill.id, location?.topic.title, location?.section.title, family?.title, ...(family?.directEntry?.aliases ?? []), skill.title, skill.description, ...skill.tags, skill.details.purpose,
      agentSkillSubcategoryLabel(skill), ...skill.details.inputs, ...skill.details.outputs,
      ...skill.examples.flatMap(example => [example.title, example.message])].join(" "));
    return terms.every(term => searchable.includes(term));
  });
}

type SkillFamily = NonNullable<ReturnType<typeof agentSkillFamily>>;
export type SkillBrowseEntry = { skill: AgentSkillDescriptor; family?: SkillFamily; topic?: AgentSkillTopic<AgentSkillDescriptor>; members: AgentSkillDescriptor[] };

export function groupSkillEntries(skills: readonly AgentSkillDescriptor[], group: boolean, query = "", overview = false): SkillBrowseEntry[] {
  const term = normalizeSearch(query);
  const entries: SkillBrowseEntry[] = [];
  if (group && overview) {
    const { topics } = organizeAgentSkills(skills);
    const collected = new Set<string>();
    for (const topic of topics) {
      if (topic.sections.length < 2 || term && (term.length < 2 || !normalizeSearch(topic.title).includes(term))) continue;
      entries.push({ skill: topic.items[0], topic, members: topic.items });
      for (const item of topic.items) collected.add(item.id);
    }
    return [...entries, ...groupSkillEntries(skills.filter(skill => !collected.has(skill.id)), true, query)];
  }
  const grouped = new Map<SkillFamily, SkillBrowseEntry>();
  for (const skill of skills) {
    const candidate = group ? agentSkillFamily(skill) : undefined;
    const family = candidate && (!term || normalizeSearch(candidate.title).includes(term) || candidate.directEntry?.aliases.includes(term)) ? candidate : undefined;
    const existing = family && grouped.get(family);
    if (existing) { existing.members.push(skill); continue; }
    const entry = { skill, family, members: [skill] };
    entries.push(entry);
    if (family) grouped.set(family, entry);
  }
  return entries;
}


export const familyPrimary = (entry?: SkillBrowseEntry) => entry?.family && entry.members.length === entry.family.members.length
  ? entry.members.find(skill => skill.id === entry.family?.primary && (skill.revision === "builtin-agent-v26" || skill.revision === "builtin-agent-v31")) : undefined;

// Use the family label only on the current draft. Saved receipts retain their exact skill names.
export function skillReferenceTitle(skill: PublishedAgentSkill, catalog: readonly PublishedAgentSkill[]) {
  const family = agentSkillFamily(skill);
  if (!family?.directEntry || family.primary !== skill.id) return skill.title;
  const members = catalog.filter(item => item.enabled && item.execution.kind === "builtin" && agentSkillFamily(item) === family);
  return familyPrimary({ family, members, skill }) ? family.title : skill.title;
}
