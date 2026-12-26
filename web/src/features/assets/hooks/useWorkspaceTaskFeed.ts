import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction
} from "react";
import type { WorkspaceTask } from "../../tasks/types";
import {
  areWorkspaceTaskFeedsEquivalent as areTaskListsEquivalent,
  isWorkspaceTaskFeedTaskActive,
  mergeWorkspaceTaskFeedLists as mergeWorkspaceTaskFeedLists,
  sortWorkspaceTaskFeed as sortWorkspaceTaskFeed,
  type MergeWorkspaceTaskFeedOptions as MergeWorkspaceTaskFeedOptions
} from "../../tasks/task-feed-merge";
import {
  applyWorkspaceTaskSortAnchors,
  rememberWorkspaceTaskSortAnchors
} from "../../tasks/task-sort-anchors";
import { fetchWorkspaceTasks } from "../api";
import type { WorkspaceFeedResponse } from "../types";

export { mergeWorkspaceTaskFeedLists, sortWorkspaceTaskFeed };

type UseWorkspaceTaskFeedOptions = {
  enabled?: boolean;
  limit?: number;
  pollMs?: number;
  maxItems?: number;
  cacheKey?: string;
  cacheTtlMs?: number;
  };

type WorkspaceRefreshRequest = {
  controller: AbortController;
  silent: boolean;
};

type WorkspaceRefreshOptions = {
  silent?: boolean;
  preserveSignedMediaUrls?: boolean;
};

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      String((error as { name?: unknown }).name) === "AbortError"
  );
}

function clampTaskList(tasks: WorkspaceTask[], maxItems: number): WorkspaceTask[] {
  return sortWorkspaceTaskFeed(applyWorkspaceTaskSortAnchors(tasks)).slice(0, maxItems);
}

type WorkspaceTaskFeedSnapshot = {
  tasks: WorkspaceTask[];
  nextCursor: string | null;
  serverHasMore: boolean;
  savedAt: number;
};

const DEFAULT_WORKSPACE_TASK_FEED_CACHE_TTL_MS = 5 * 60 * 1000;
const workspaceTaskFeedCache = new Map<string, WorkspaceTaskFeedSnapshot>();

function buildWorkspaceTaskFeedCacheKey(
  token: string | null,
  scope: string | undefined,
  limit: number,
  maxItems: number
): string {
  const normalizedScope = String(scope || "").trim();
  if (!token || !normalizedScope) {
    return "";
  }
  return `${normalizedScope}::${limit}::${maxItems}::${token}`;
}

function readWorkspaceTaskFeedSnapshot(cacheKey: string, cacheTtlMs: number): WorkspaceTaskFeedSnapshot | null {
  if (!cacheKey) {
    return null;
  }
  const snapshot = workspaceTaskFeedCache.get(cacheKey) || null;
  if (!snapshot) {
    return null;
  }
  if (cacheTtlMs > 0 && Date.now() - snapshot.savedAt > cacheTtlMs) {
    workspaceTaskFeedCache.delete(cacheKey);
    return null;
  }
  return snapshot;
}

function writeWorkspaceTaskFeedSnapshot(
  cacheKey: string,
  snapshot: Omit<WorkspaceTaskFeedSnapshot, "savedAt">
): void {
  if (!cacheKey) {
    return;
  }
  workspaceTaskFeedCache.set(cacheKey, {
    ...snapshot,
    savedAt: Date.now()
  });
}

export function useWorkspaceTaskFeed(
  token: string | null,
  options: UseWorkspaceTaskFeedOptions = {}
) {
  const enabled = options.enabled ?? true;
  const limit = Math.max(1, Number(options.limit) || 24);
  const pollMs = Math.max(0, Number(options.pollMs) || 0);
  const maxItems = Math.max(limit, Number(options.maxItems) || 300);
  const cacheTtlMs = Math.max(0, Number(options.cacheTtlMs) || DEFAULT_WORKSPACE_TASK_FEED_CACHE_TTL_MS);
  const workspaceScopeKey = "personal";
  const scopedCacheKey = `${options.cacheKey || ""}::${workspaceScopeKey}`;
  const feedCacheKey = buildWorkspaceTaskFeedCacheKey(token, scopedCacheKey, limit, maxItems);
  const initialSnapshot = readWorkspaceTaskFeedSnapshot(feedCacheKey, cacheTtlMs);
  const didStartWithCachedTasksRef = useRef(Boolean(initialSnapshot?.tasks.length));
  const [tasks, setTasksState] = useState<WorkspaceTask[]>(() =>
    applyWorkspaceTaskSortAnchors(initialSnapshot?.tasks || [])
  );
  const [nextCursor, setNextCursor] = useState<string | null>(() => initialSnapshot?.nextCursor || null);
  const [serverHasMore, setServerHasMore] = useState(() => Boolean(initialSnapshot?.serverHasMore));
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const refreshAbortRef = useRef<WorkspaceRefreshRequest | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  const hasActiveTasks = useMemo(
    () => tasks.some((task) => isWorkspaceTaskFeedTaskActive(task)),
    [tasks]
  );

  const applyFreshTasks = useCallback(
    (
      freshTasks: WorkspaceTask[],
      freshNextCursor: string | null,
      freshHasMore: boolean,
      mergeOptions: MergeWorkspaceTaskFeedOptions = {},
      updatePagination = true
    ) => {
      const anchoredFreshTasks = applyWorkspaceTaskSortAnchors(freshTasks);
      startTransition(() => {
        setTasksState((previous) => {
          const nextTasks = clampTaskList(
            mergeWorkspaceTaskFeedLists(anchoredFreshTasks, previous, mergeOptions),
            maxItems
          );
          rememberWorkspaceTaskSortAnchors(nextTasks);
          return areTaskListsEquivalent(nextTasks, previous) ? previous : nextTasks;
        });
        if (updatePagination) {
          setNextCursor((previous) => (previous === freshNextCursor ? previous : freshNextCursor));
          setServerHasMore((previous) => (previous === freshHasMore ? previous : freshHasMore));
        }
      });
    },
    [maxItems]
  );

  const refresh = useCallback(
    async (refreshOptions: WorkspaceRefreshOptions = {}) => {
      if (!enabled) {
        refreshAbortRef.current?.controller.abort();
        refreshAbortRef.current = null;
        loadMoreAbortRef.current?.abort();
        loadMoreAbortRef.current = null;
        setLoading(false);
        setLoadingMore(false);
        return;
      }
      if (!token) {
        refreshAbortRef.current?.controller.abort();
        refreshAbortRef.current = null;
        loadMoreAbortRef.current?.abort();
        loadMoreAbortRef.current = null;
        setLoading(false);
        setLoadingMore(false);
        startTransition(() => {
          setTasksState([]);
          setNextCursor(null);
          setServerHasMore(false);
        });
        return;
      }

      const previousRefresh = refreshAbortRef.current;
      if (previousRefresh) {
        previousRefresh.controller.abort();
        if (!previousRefresh.silent && refreshOptions.silent) {
          setLoading(false);
        }
      }
      if (loadMoreAbortRef.current) {
        loadMoreAbortRef.current.abort();
        loadMoreAbortRef.current = null;
        setLoadingMore(false);
      }

      const controller = new AbortController();
      const request: WorkspaceRefreshRequest = {
        controller,
        silent: Boolean(refreshOptions.silent)
      };
      refreshAbortRef.current = request;

      if (!request.silent) {
        setLoading(true);
      }
      setError("");
      try {
        let paginationPublished = false;
        const applyPage = (response: WorkspaceFeedResponse) => {
          if (controller.signal.aborted || refreshAbortRef.current !== request) return;
          applyFreshTasks(Array.isArray(response.tasks) ? response.tasks : [],
            String(response.nextCursor || "").trim() || null, Boolean(response.hasMore),
            { preserveSignedMediaUrls: Boolean(refreshOptions.preserveSignedMediaUrls) }, !paginationPublished);
          // Later preview signatures belong to this page's items, not its cursor.
          paginationPublished = true;
        };
        const response = await fetchWorkspaceTasks(token, { limit, onProgress: applyPage }, controller.signal);
        applyPage(response);

      } catch (loadError) {
        if (controller.signal.aborted || isAbortError(loadError)) {
          return;
        }
        setError(loadError instanceof Error ? loadError.message : "Failed to load workspace feed");
      } finally {
        if (refreshAbortRef.current === request) {
          refreshAbortRef.current = null;
          if (!request.silent) {
            setLoading(false);
          }
        }
        if (refreshAbortRef.current === null && previousRefresh && !previousRefresh.silent && request.silent) {
          setLoading(false);
        }
      }
    },
    [applyFreshTasks, enabled, limit, token]
  );

  const hasMore = useMemo(() => serverHasMore && tasks.length < maxItems, [maxItems, serverHasMore, tasks.length]);
  const isCapped = tasks.length >= maxItems;

  const loadMore = useCallback(async () => {
    if (!enabled || !token || !hasMore || !nextCursor || loadingMore || loadMoreAbortRef.current) {
      return;
    }
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    setError("");
    try {
      let paginationPublished = false;
      const applyPage = (response: WorkspaceFeedResponse) => {
        if (controller.signal.aborted || loadMoreAbortRef.current !== controller) return;
        applyFreshTasks(Array.isArray(response.tasks) ? response.tasks : [],
          String(response.nextCursor || "").trim() || null, Boolean(response.hasMore), {}, !paginationPublished);
        paginationPublished = true;
      };
      const response = await fetchWorkspaceTasks(token, { limit, cursor: nextCursor, onProgress: applyPage }, controller.signal);
      applyPage(response);

    } catch (loadError) {
      if (controller.signal.aborted || isAbortError(loadError)) {
        return;
      }
      setError(loadError instanceof Error ? loadError.message : "Failed to load more workspace tasks");
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setLoadingMore(false);
      }
    }
  }, [applyFreshTasks, enabled, hasMore, limit, loadingMore, nextCursor, token]);

  useEffect(() => {
    return () => {
      refreshAbortRef.current?.controller.abort();
      refreshAbortRef.current = null;
      loadMoreAbortRef.current?.abort();
      loadMoreAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    startTransition(() => {
      const snapshot = readWorkspaceTaskFeedSnapshot(feedCacheKey, cacheTtlMs);
      if (!snapshot) {
        setTasksState((previous) => (previous.length ? [] : previous));
        setNextCursor((previous) => (previous === null ? previous : null));
        setServerHasMore((previous) => (previous ? false : previous));
        return;
      }
      const anchoredSnapshotTasks = applyWorkspaceTaskSortAnchors(snapshot.tasks);
      setTasksState((previous) =>
        areTaskListsEquivalent(anchoredSnapshotTasks, previous) ? previous : anchoredSnapshotTasks
      );
      setNextCursor((previous) => (previous === snapshot.nextCursor ? previous : snapshot.nextCursor));
      setServerHasMore((previous) => (previous === snapshot.serverHasMore ? previous : snapshot.serverHasMore));
    });
  }, [cacheTtlMs, feedCacheKey]);

  useEffect(() => {
    writeWorkspaceTaskFeedSnapshot(feedCacheKey, {
      tasks,
      nextCursor,
      serverHasMore
    });
  }, [feedCacheKey, nextCursor, serverHasMore, tasks]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const didStartWithCachedTasks = didStartWithCachedTasksRef.current;
    void refresh({
      silent: didStartWithCachedTasks,
      preserveSignedMediaUrls: !didStartWithCachedTasks
    });
    didStartWithCachedTasksRef.current = false;
    return undefined;
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled || !pollMs || !token || !hasActiveTasks) {
      return undefined;
    }
    let cancelled = false;
    let timer = 0;
    const loop = async () => {
      if (cancelled) {
        return;
      }
      await refresh({ silent: true, preserveSignedMediaUrls: true });
      if (!cancelled) {
        timer = window.setTimeout(loop, pollMs);
      }
    };
    timer = window.setTimeout(loop, pollMs);
    return () => {
      cancelled = true;
      if (timer) {
        window.clearTimeout(timer);
      }
    };
  }, [enabled, hasActiveTasks, pollMs, refresh, token]);

  const activeTaskCount = useMemo(
    () =>
      tasks.reduce((count, task) => (isWorkspaceTaskFeedTaskActive(task) ? count + 1 : count), 0),
    [tasks]
  );

  const setTasks = useCallback(
    (value: SetStateAction<WorkspaceTask[]>) => {
      startTransition(() => {
        setTasksState((previous) => {
          const nextValue = typeof value === "function" ? value(previous) : value;
          const nextTasks = clampTaskList(nextValue, maxItems);
          rememberWorkspaceTaskSortAnchors(nextTasks);
          return nextTasks;
        });
      });
    },
    [maxItems]
  );

  return {
    tasks,
    loading,
    loadingMore,
    error,
    hasMore,
    nextCursor,
    activeTaskCount,
    maxItems,
    isCapped,
    refresh,
    loadMore,
    setTasks
  };
}
