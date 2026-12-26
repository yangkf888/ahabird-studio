import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createSubjectLibraryClient,
  SUBJECT_LIBRARY_CHANGED_EVENT,
  type SubjectCategory,
  type SubjectLibraryClient,
  type SubjectLibraryItem
} from "./subject-library-client";

export function useSubjectLibrary({
  category = "all", search = "", favoriteOnly = false, client: suppliedClient
}: {
  category?: SubjectCategory | "all";
  search?: string;
  favoriteOnly?: boolean;
  client?: SubjectLibraryClient;
} = {}) {
  const canView = true, canManage = true;
  const client = useMemo(() => suppliedClient ?? createSubjectLibraryClient(), [suppliedClient]);
  const keyword = search.trim();
  const authority = useMemo(() => ({ canView, canManage, category, keyword, favoriteOnly, client }),
    [canView, canManage, category, keyword, favoriteOnly, client]);
  const authorityRef = useRef(authority);
  authorityRef.current = authority;
  const mounted = useRef(true);
  const requestVersion = useRef(0);
  const mutationLock = useRef(false);
  const renameScope = useMemo(() => ({ client }), [client]);
  const renameIntentCache = useMemo(() => ({ scope: renameScope, keys: new Map<string, string>() }), [renameScope]);
  const emptyState = useCallback(() => ({ authority, items: [] as SubjectLibraryItem[], nextCursor: null as string | null,
    loading: canView, loadingMore: false, error: "", mutatingId: null as string | null }), [authority, canView]);
  const [stored, setStored] = useState(emptyState);
  const state = stored.authority === authority ? stored : emptyState();
  const stateRef = useRef(state);
  stateRef.current = state;
  const current = useCallback(() => mounted.current && authorityRef.current === authority, [authority]);
  const update = useCallback((operation: (value: typeof stored) => typeof stored) => {
    if (!current()) return;
    setStored((previous) => current() ? operation(previous.authority === authority ? previous : emptyState()) : previous);
  }, [authority, current, emptyState]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; requestVersion.current += 1; };
  }, []);

  const fetchPage = useCallback(async (append = false) => {
    if (!canView || !current()) return;
    const cursor = append ? stateRef.current.nextCursor : null;
    if (append && (!cursor || stateRef.current.loading || stateRef.current.loadingMore)) return;
    const request = ++requestVersion.current;
    const live = () => current() && requestVersion.current === request;
    update((previous) => ({ ...previous, loading: !append, loadingMore: append, error: "" }));
    try {
      const page = await client.list({ category, search: keyword, favoriteOnly, ...(cursor ? { cursor } : {}) });
      if (!live()) return;
      update((previous) => {
        const seen = new Set(append ? previous.items.map((item) => `${item.source}:${item.id}`) : []);
        return { ...previous, items: [...(append ? previous.items : []), ...page.items.filter((item) => !seen.has(`${item.source}:${item.id}`))],
          nextCursor: page.nextCursor, loading: false, loadingMore: false };
      });
    } catch (error) {
      if (live()) update((previous) => ({ ...previous, loading: false, loadingMore: false,
        error: error instanceof Error ? error.message : "主体库加载失败" }));
    }
  }, [canView, current, update, client, category, keyword, favoriteOnly]);

  const refresh = useCallback(() => fetchPage(false), [fetchPage]);
  const loadMore = useCallback(() => fetchPage(true), [fetchPage]);
  useEffect(() => {
    if (!keyword) { void refresh(); return; }
    const timeout = window.setTimeout(() => { void refresh(); }, 200);
    return () => window.clearTimeout(timeout);
  }, [keyword, refresh]);
  useEffect(() => {
    const refreshOnChange = () => { void refresh(); };
    window.addEventListener(SUBJECT_LIBRARY_CHANGED_EVENT, refreshOnChange);
    return () => window.removeEventListener(SUBJECT_LIBRARY_CHANGED_EVENT, refreshOnChange);
  }, [refresh]);

  const resolvePreview = useCallback(async (item: SubjectLibraryItem, force = false) => {
    const matchesCurrent = () => current() && canView && stateRef.current.items.some(value =>
      value.id === item.id && value.source === item.source && value.assetId === item.assetId);
    if (!matchesCurrent()) throw new DOMException("Subject workspace changed", "AbortError");
    if (!item.assetId) return item;
    if (!force && item.previewUrl && (!item.previewExpiresAt || Date.parse(item.previewExpiresAt) > Date.now() + 30000)) return item;
    const resolved = await client.resolvePreview(item, force);
    if (!matchesCurrent()) throw new DOMException("Subject workspace changed", "AbortError");
    update(previous => {
      let changed = false;
      const items = previous.items.map(value => {
        if (value.assetId !== item.assetId || value.previewUrl === resolved.previewUrl &&
          value.previewExpiresAt === resolved.previewExpiresAt) return value;
        changed = true;
        return { ...value, previewUrl: resolved.previewUrl, previewExpiresAt: resolved.previewExpiresAt };
      });
      return changed ? { ...previous, items } : previous;
    });
    return resolved;
  }, [canView, client, current, update]);

  const toggleFavorite = useCallback(async (item: SubjectLibraryItem) => {
    if (!current()) throw new DOMException("Subject workspace changed", "AbortError");
    if (!canView) throw new Error("当前空间无收藏权限");
    if (mutationLock.current) throw new Error("请等待当前操作完成");
    mutationLock.current = true;
    update((previous) => ({ ...previous, mutatingId: item.id, error: "" }));
    try {
      const key = crypto.randomUUID();
      const next = await client.toggleFavorite(item, key);
      if (!current()) return;
      update((previous) => ({ ...previous, items: previous.items.flatMap((value) =>
        value.id === item.id && value.source === item.source ? favoriteOnly && !next.isFavorite ? [] : [next] : [value]) }));
    } catch (error) {
      if (current()) update((previous) => ({ ...previous, error: error instanceof Error ? error.message : "收藏失败" }));
      throw error;
    } finally {
      mutationLock.current = false;
      update((previous) => ({ ...previous, mutatingId: null }));
    }
  }, [canView, current, update, client, favoriteOnly]);

  const remove = useCallback(async (item: SubjectLibraryItem) => {
    if (!current()) throw new DOMException("Subject workspace changed", "AbortError");
    if (!canManage) throw new Error("当前空间无移除权限");
    if (mutationLock.current) throw new Error("请等待当前操作完成");
    if (item.source === "storyboard") throw new Error("请在所属项目管理此主体");
    mutationLock.current = true;
    update((previous) => ({ ...previous, mutatingId: item.id, error: "" }));
    try {
      const key = crypto.randomUUID();
      await client.remove(item, key);
      if (current()) update((previous) => ({ ...previous,
        items: previous.items.filter((value) => value.id !== item.id || value.source !== item.source) }));
    } catch (error) {
      if (current()) update((previous) => ({ ...previous, error: error instanceof Error ? error.message : "删除失败" }));
      throw error;
    } finally {
      mutationLock.current = false;
      update((previous) => ({ ...previous, mutatingId: null }));
    }
  }, [canManage, current, update, client]);

  const rename = useCallback(async (item: SubjectLibraryItem, name: string): Promise<SubjectLibraryItem> => {
    if (!current()) throw new DOMException("Subject workspace changed", "AbortError");
    if (!canManage) throw new Error("当前空间无改名权限");
    if (mutationLock.current) throw new Error("请等待当前操作完成");
    if (item.source === "storyboard" || item.stateVersion === null) throw new Error("请在所属项目管理此主体");
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error("请输入主体名称");
    const signature = JSON.stringify([item.source, item.id, item.stateVersion, trimmedName,
      item.type, item.description, item.prompt, item.tags, item.voiceAssetId]);
    let key = renameIntentCache.keys.get(signature);
    if (!key) {
      key = crypto.randomUUID();
      if (renameIntentCache.keys.size >= 20) renameIntentCache.keys.delete(renameIntentCache.keys.keys().next().value!);
      renameIntentCache.keys.set(signature, key);
    }
    const idempotencyKey = key;
    mutationLock.current = true;
    update((previous) => ({ ...previous, mutatingId: item.id, error: "" }));
    try {
      const next = await client.rename(item, trimmedName, idempotencyKey);
      if (!current()) throw new DOMException("Subject workspace changed", "AbortError");
      // In-flight reads started before this write must not restore the old name.
      requestVersion.current += 1;
      const match = !keyword || [next.name, next.description, next.prompt]
        .some((value) => value.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()));
      update((previous) => ({ ...previous, loading: false, loadingMore: false,
        items: previous.items.flatMap((value) => value.id === item.id && value.source === item.source ? match ? [next] : [] : [value]) }));
      return next;
    } catch (error) {
      if (current() && error && typeof error === "object" && "status" in error && error.status === 409) {
        renameIntentCache.keys.delete(signature);
        const latest = await client.refreshItem(item, { shouldContinue: current });
        if (current() && latest) {
          requestVersion.current += 1;
          update((previous) => ({ ...previous, loading: false, loadingMore: false,
            items: previous.items.map((value) => value.id === item.id && value.source === item.source ? latest : value) }));
        }
      }
      if (current()) update((previous) => ({ ...previous, error: error instanceof Error ? error.message : "改名失败" }));
      throw error;
    } finally {
      mutationLock.current = false;
      update((previous) => ({ ...previous, mutatingId: null }));
    }
  }, [current, canManage, renameIntentCache, update, client, keyword]);

  return { ...state, canView, canManage, resolvePreview, previewScopeKey: "local", hasMore: Boolean(state.nextCursor), refresh, loadMore, toggleFavorite, rename, remove };
}
