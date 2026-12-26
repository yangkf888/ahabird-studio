import { isAgentSkillId } from "@ahabird/frontend-core/agent-skills";
import { canonicalAgentSkillId, normalizeAgentSkillFavorites } from "@ahabird/frontend-core/agent-skill-metadata";

export type SkillPreferences = Readonly<{ version: 1; scopeKey: string; favoriteIds: readonly string[] }>;
const CHANGED_EVENT = "ahabird:agent-skills:preferences";
function storageKey(scopeKey: string) {
  if (typeof scopeKey !== "string" || !scopeKey || scopeKey.trim() !== scopeKey || scopeKey.length > 256 ||
    Array.from(scopeKey).some(character => character.codePointAt(0)! < 32 || character.codePointAt(0) === 127)) {
    throw new TypeError("请先确认本地工作空间。");
  }
  return `ahabird:agent-skills:v1:${encodeURIComponent(scopeKey)}`;
}
const snapshot = (scopeKey: string, favoriteIds: readonly string[] = []): SkillPreferences => Object.freeze({
  version: 1, scopeKey, favoriteIds: Object.freeze([...favoriteIds])
});
function parsePreferences(raw: string | null, scopeKey: string): SkillPreferences {
  try {
    if (!raw || raw.length > 64000) return snapshot(scopeKey);
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    if (!value || Array.isArray(value) || value.version !== 1 || value.scopeKey !== scopeKey ||
      !Array.isArray(value.favoriteIds) || Object.keys(value).length !== 3) return snapshot(scopeKey);
    const selected = new Set(value.favoriteIds.filter((id): id is string => isAgentSkillId(id)));
    return snapshot(scopeKey, normalizeAgentSkillFavorites([...selected]).slice(0, 500));
  } catch { return snapshot(scopeKey); }
}
export function readSkillPreferences(scopeKey: string): SkillPreferences {
  const key = storageKey(scopeKey);
  if (typeof window === "undefined") return snapshot(scopeKey);
  try { return parsePreferences(window.localStorage.getItem(key), scopeKey); }
  catch { throw new Error("浏览器暂时无法读取收藏，其他创作功能仍可使用。"); }
}
export function setSkillFavorite(scopeKey: string, skillId: string, favorite: boolean): SkillPreferences {
  const key = storageKey(scopeKey);
  if (!isAgentSkillId(skillId) || typeof favorite !== "boolean") throw new TypeError("请选择目录中可用的 Skill。");
  const current = readSkillPreferences(scopeKey);
  const selected = new Set(current.favoriteIds);
  if (favorite && skillId !== "task_variant") selected.add(canonicalAgentSkillId(skillId)); else selected.delete(canonicalAgentSkillId(skillId));
  const next = snapshot(scopeKey, [...selected].slice(0, 500));
  try { window.localStorage.setItem(key, JSON.stringify(next)); }
  catch { throw new Error("收藏未保存：浏览器本地存储暂时不可用，其他创作功能仍可使用。"); }
  window.dispatchEvent(new CustomEvent<SkillPreferences>(CHANGED_EVENT, { detail: next }));
  return next;
}
export function subscribeSkillPreferences(scopeKey: string, listener: (preferences: SkillPreferences) => void): () => void {
  const key = storageKey(scopeKey);
  if (typeof window === "undefined") return () => undefined;
  const onChanged = (event: Event) => {
    const detail = (event as CustomEvent<SkillPreferences | undefined>).detail;
    if (detail?.scopeKey === scopeKey) listener(parsePreferences(JSON.stringify(detail), scopeKey));
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    try { if (event.storageArea && event.storageArea !== window.localStorage) return; }
    catch { return; }
    listener(parsePreferences(event.key === null ? null : event.newValue, scopeKey));
  };
  window.addEventListener(CHANGED_EVENT, onChanged);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(CHANGED_EVENT, onChanged); window.removeEventListener("storage", onStorage); };
}
