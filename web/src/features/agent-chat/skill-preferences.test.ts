// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSkillPreferences, setSkillFavorite, subscribeSkillPreferences } from "./skill-preferences";

const personal = "11111111-1111-4111-8111-111111111111:personal";
const anotherUser = "22222222-2222-4222-8222-222222222222:personal";
const team = "11111111-1111-4111-8111-111111111111:33333333-3333-4333-8333-333333333333";
const key = (scope: string) => `ahabird:agent-skills:v1:${encodeURIComponent(scope)}`;
describe("Agent Skill preferences", () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  it("persists only Skill identities and restores the exact user and workspace scope", () => {
    expect(readSkillPreferences(personal)).toEqual({ version: 1, scopeKey: personal, favoriteIds: [] });
    expect(setSkillFavorite(personal, "prompt_rewrite", true).favoriteIds).toEqual(["prompt_rewrite"]);
    expect(readSkillPreferences(personal).favoriteIds).toEqual(["prompt_rewrite"]);
    expect(readSkillPreferences(anotherUser).favoriteIds).toEqual([]);
    expect(readSkillPreferences(team).favoriteIds).toEqual([]);
    setSkillFavorite(anotherUser, "custom_agent", true); setSkillFavorite(team, "task_variant", true);
    setSkillFavorite(personal, "prompt_rewrite", true);
    expect(setSkillFavorite(personal, "creative_strategy", true).favoriteIds).toEqual(["prompt_rewrite", "creative_strategy"]);
    expect(setSkillFavorite(personal, "prompt_rewrite", false).favoriteIds).toEqual(["creative_strategy"]);
    expect(JSON.parse(localStorage.getItem(key(personal))!)).toEqual({ version: 1, scopeKey: personal, favoriteIds: ["creative_strategy"] });
    expect(readSkillPreferences(anotherUser).favoriteIds).toEqual(["custom_agent"]);
    expect(readSkillPreferences(team).favoriteIds).toEqual([]);
  });
  it("recovers damaged records without importing other scopes, unknown IDs or duplicate favorites", () => {
    for (const raw of ["{broken", "null", JSON.stringify({ version: 2, scopeKey: personal, favoriteIds: ["prompt_rewrite"] }),
      JSON.stringify({ version: 1, scopeKey: anotherUser, favoriteIds: ["custom_agent"] }),
      JSON.stringify({ version: 1, scopeKey: personal, favoriteIds: "prompt_rewrite" })]) {
      localStorage.setItem(key(personal), raw); expect(readSkillPreferences(personal).favoriteIds).toEqual([]);
    }
    localStorage.setItem(key(personal), JSON.stringify({ version: 1, scopeKey: personal, favoriteIds: ["prompt_rewrite", "future-skill", "prompt_rewrite", 3] }));
    expect(readSkillPreferences(personal).favoriteIds).toEqual(["prompt_rewrite"]);
    expect(() => setSkillFavorite(personal, "future-skill", true)).toThrow("Skill");
    expect(() => setSkillFavorite("", "prompt_rewrite", true)).toThrow("空间");
  });
  it("notifies only the matching scope in this document and other tabs and cleans up subscriptions", () => {
    const own = vi.fn(); const other = vi.fn(); const ownOff = subscribeSkillPreferences(personal, own); const otherOff = subscribeSkillPreferences(anotherUser, other);
    try {
      setSkillFavorite(personal, "prompt_rewrite", true);
      expect(own).toHaveBeenCalledTimes(1); expect(other).not.toHaveBeenCalled();
      const next = JSON.stringify({ version: 1, scopeKey: personal, favoriteIds: ["task_variant"] });
      localStorage.setItem(key(personal), next);
      window.dispatchEvent(new StorageEvent("storage", { key: key(personal), newValue: next, storageArea: localStorage }));
      expect(own).toHaveBeenLastCalledWith({ version: 1, scopeKey: personal, favoriteIds: [] });
      expect(other).not.toHaveBeenCalled();
      window.dispatchEvent(new StorageEvent("storage", { key: key(team), newValue: next, storageArea: localStorage }));
      expect(own).toHaveBeenCalledTimes(2);
      ownOff(); setSkillFavorite(personal, "prompt_rewrite", true); expect(own).toHaveBeenCalledTimes(2);
    } finally { ownOff(); otherOff(); }
  });
  it("reports storage access failures instead of pretending a favorite was saved", () => {
    const listener = vi.fn(); const unsubscribe = subscribeSkillPreferences(personal, listener);
    try {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "QuotaExceededError"); });
      expect(() => setSkillFavorite(personal, "prompt_rewrite", true)).toThrow("收藏未保存");
      expect(listener).not.toHaveBeenCalled();
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
      expect(() => readSkillPreferences(personal)).toThrow("读取收藏");
    } finally { unsubscribe(); }
  });
});
