// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
export const AGENT_SKILL_CATEGORIES = [
  { id: "general", label: "通用" }, { id: "commerce", label: "电商" }, { id: "drama", label: "漫剧与短剧" },
  { id: "remake", label: "爆款复刻" }, { id: "creative", label: "创意片型" }, { id: "image", label: "图片创作" },
  { id: "video", label: "视频制作" }, { id: "quality", label: "检查与交接" },
  { id: "ads", label: "旧版广告" }, { id: "prompt", label: "旧版提示词" }, { id: "remix", label: "旧版变体" }
] as const;
export type AgentSkillCategory = (typeof AGENT_SKILL_CATEGORIES)[number]["id"];
export type AgentSkillMode = "prompt_rewrite" | "custom_agent" | "creative_strategy" | "task_variant" | "viral_remake" | "viral_remake_ugc" | "viral_remake_ad" | "viral_remake_comic";
export type AgentSkillDelivery = "document" | "image" | "video" | "flexible";
export const AGENT_SKILL_REFERENCE_IMAGE_LIMIT = 30;
export type AgentImageWorkflow = Readonly<{ version: 1; shortcutId: "multi-view-subject" | "storyboard-sheet" | "product-white-grid"; storyboardStyleId: "auto" | "ugc" | "commercial" | "comic" | "general" }>;
export const AGENT_IMAGE_WORKFLOWS: readonly Readonly<{ label: string; value: AgentImageWorkflow }>[] = [
  { label: "多视角", value: { version: 1, shortcutId: "multi-view-subject", storyboardStyleId: "auto" } },
  { label: "白底宫格", value: { version: 1, shortcutId: "product-white-grid", storyboardStyleId: "auto" } },
  ...([ ["auto", "故事板 · 自动"], ["ugc", "故事板 · UGC真实"], ["commercial", "故事板 · 广告商业"], ["comic", "漫剧分镜"], ["general", "通用分镜"] ] as const)
    .map(([storyboardStyleId, label]) => ({ label, value: { version: 1 as const, shortcutId: "storyboard-sheet" as const, storyboardStyleId } }))
];
export const agentImageWorkflowLabel = (value?: AgentImageWorkflow | null) => value ? AGENT_IMAGE_WORKFLOWS.find(item => item.value.shortcutId === value.shortcutId && item.value.storyboardStyleId === value.storyboardStyleId)?.label ?? "" : "";
export function readAgentImageWorkflow(value: unknown): AgentImageWorkflow | null {
  if (value == null) return null;
  if (!exact(value, ["version", "shortcutId", "storyboardStyleId"]) || value.version !== 1 || !AGENT_IMAGE_WORKFLOWS.some(item => item.value.shortcutId === value.shortcutId && item.value.storyboardStyleId === value.storyboardStyleId)) throw new TypeError("图片工作流配置不正确。");
  return Object.freeze({ ...value }) as AgentImageWorkflow;
}
export type AgentSkillMetadata = Readonly<{
  id: string; definitionKey: string; title: string; description: string; categoryId: AgentSkillCategory; subcategoryId?: string;
  tags: readonly string[]; icon: "rewrite" | "tuning" | "commerce" | "variant"; hint: string;
  details: Readonly<{ purpose: string; inputs: readonly string[]; outputs: readonly string[] }>;
  examples: readonly Readonly<{ id: string; title: string; message: string }>[];
  imageWorkflow?: AgentImageWorkflow | null;
  delivery: AgentSkillDelivery; maxReferenceImages: number; requiresImages: boolean; sortOrder: number;
}>;
export type PublishedAgentSkill = AgentSkillMetadata & Readonly<{ revision: string; enabled: boolean; featured: boolean;
  execution: Readonly<{ kind: "builtin"; mode: AgentSkillMode }> }>;
export const AGENT_SKILL_PUBLIC_FIELDS = ["id", "definitionKey", "title", "description", "categoryId", "tags", "icon", "hint", "details", "examples", "delivery", "maxReferenceImages", "requiresImages", "sortOrder", "revision", "enabled", "featured", "execution"] as const;
const modes = new Set(["prompt_rewrite", "custom_agent", "creative_strategy", "task_variant", "viral_remake", "viral_remake_ugc", "viral_remake_ad", "viral_remake_comic"]);
const definitions = new Map([
  ["prompt_rewrite", "agent.creative_rewrite.prompt"], ["custom_agent", "agent.creative_rewrite.tuning"],
  ["creative_strategy", "agent.creative_strategy.analysis"], ["task_variant", "agent.creative_rewrite.task_variant"],
  ["viral_remake_ugc", "agent.viral_remake.ugc"], ["viral_remake_ad", "agent.viral_remake.ad"], ["viral_remake_comic", "agent.viral_remake.comic"]
]);
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
const exact = (value: unknown, fields: readonly string[]): value is Record<string, unknown> => plain(value) && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const text = (value: unknown, maximum: number): value is string => typeof value === "string" && value.trim() === value && value.length > 0 && Array.from(value).length <= maximum && !Array.from(value).some(character => {
  const point = character.codePointAt(0) ?? 0;
  return (point < 32 && ![9, 10, 13].includes(point)) || point === 127;
});
const texts = (value: unknown, min: number, max: number, length: number) => Array.isArray(value) && value.length >= min && value.length <= max && Array.from(value).every(item => text(item, length));
export const isAgentSkillId = (value: unknown): value is string => typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/u.test(value);
export const AGENT_SKILL_BUILTIN_REVISIONS: readonly string[] = Object.freeze(["builtin-agent-v2", "builtin-agent-v3", "builtin-agent-v4", "builtin-agent-v5", "builtin-agent-v6", "builtin-agent-v7", "builtin-agent-v9", "builtin-agent-v10", "builtin-agent-v11", "builtin-agent-v12", "builtin-agent-v13", "builtin-agent-v14", "builtin-agent-v15", "builtin-agent-v16", "builtin-agent-v17", "builtin-agent-v18", "builtin-agent-v19", "builtin-agent-v20", "builtin-agent-v21", "builtin-agent-v22", "builtin-agent-v23", "builtin-agent-v24", "builtin-agent-v25", "builtin-agent-v26", "builtin-agent-v27", "builtin-agent-v28", "builtin-agent-v29", "builtin-agent-v30", "builtin-agent-v31", "builtin-agent-v32"]);
export const isAgentSkillRevision = (value: unknown, allowDraft = false): value is string => typeof value === "string" &&
  (["builtin-v1", "builtin-v2", ...AGENT_SKILL_BUILTIN_REVISIONS].includes(value) || /^managed-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value) ||
    (allowDraft && (value === "draft-preview" || /^draft-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value))));

export function readPublishedAgentSkill(value: unknown, { allowDraft = false } = {}): PublishedAgentSkill {
  if (!exact(value, [...AGENT_SKILL_PUBLIC_FIELDS, ...(plain(value) && Object.hasOwn(value, "subcategoryId") ? ["subcategoryId"] : []),
    ...(plain(value) && Object.hasOwn(value, "imageWorkflow") ? ["imageWorkflow"] : [])]) || !isAgentSkillId(value.id) || !isAgentSkillRevision(value.revision, allowDraft) || typeof value.enabled !== "boolean" || typeof value.featured !== "boolean" ||
    !exact(value.execution, ["kind", "mode"]) || value.execution.kind !== "builtin" || !modes.has(String(value.execution.mode)) ||
    !text(value.definitionKey, 128) || (definitions.has(value.id)
      ? value.execution.mode !== value.id || value.definitionKey !== definitions.get(value.id)
      : value.definitionKey !== `agent.skill.${value.id}`) ||
    !text(value.title, 100) || !text(value.description, 1000) || !text(value.hint, 500) || !AGENT_SKILL_CATEGORIES.some(category => category.id === value.categoryId) ||
    (value.subcategoryId !== undefined && (!text(value.subcategoryId, 64) || !String(value.subcategoryId).startsWith(`${value.categoryId}_`))) ||
    !["rewrite", "tuning", "commerce", "variant"].includes(String(value.icon)) || !["document", "image", "video", "flexible"].includes(String(value.delivery)) ||
    (value.execution.mode !== "custom_agent" && value.delivery !== (["prompt_rewrite", "task_variant"].includes(String(value.execution.mode)) ? "flexible" : "video") &&
      !(value.execution.mode === "creative_strategy" && value.delivery === "document")) ||
    !texts(value.tags, 0, 16, 64) || !Number.isSafeInteger(value.sortOrder) || Number(value.sortOrder) < 0 || Number(value.sortOrder) > 10000 ||
    !Number.isSafeInteger(value.maxReferenceImages) || Number(value.maxReferenceImages) < 0 || Number(value.maxReferenceImages) > (value.execution.mode === "task_variant" ? 0 : AGENT_SKILL_REFERENCE_IMAGE_LIMIT) ||
    typeof value.requiresImages !== "boolean" || (value.requiresImages && value.maxReferenceImages === 0) ||
    !exact(value.details, ["purpose", "inputs", "outputs"]) || !text(value.details.purpose, 2000) || !texts(value.details.inputs, 1, 12, 500) || !texts(value.details.outputs, 1, 12, 500) ||
    !Array.isArray(value.examples) || value.examples.length < 1 || value.examples.length > 6 || !Array.from(value.examples).every(example => exact(example, ["id", "title", "message"]) && text(example.id, 80) && text(example.title, 100) && text(example.message, 4000)) ||
    new Set(value.examples.map(example => example.id)).size !== value.examples.length) throw new TypeError("Skill 响应格式不正确。");
  const workflow = readAgentImageWorkflow(value.imageWorkflow);
  if (workflow && (value.delivery !== "image" || value.execution.mode !== "custom_agent")) throw new TypeError("图片工作流需要图片交付类型。");
  return Object.freeze(structuredClone(value)) as PublishedAgentSkill;
}
