import type { WorkspaceTask } from "./types";
import { getTaskLocalId } from "./utils";

export const WORKSPACE_TASK_SORT_ANCHORS_STORAGE_KEY = "ahabird:workspace-task-sort-anchors:v1";

type WorkspaceTaskSortAnchor = {
  sortCreatedAt: string;
  savedAt: number;
};

type WorkspaceTaskSortAnchorPayload = {
  version?: unknown;
  items?: Record<string, Partial<WorkspaceTaskSortAnchor> | undefined>;
};

const WORKSPACE_TASK_SORT_ANCHOR_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const WORKSPACE_TASK_SORT_ANCHOR_LIMIT = 500;

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function normalizeIsoTimestampValue(value: unknown): string {
  if (value instanceof Date) {
    const timestamp = value.getTime();
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
  }
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  const timestamp = new Date(raw).getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}

function normalizeIsoTimestamp(...values: unknown[]): string {
  for (const value of values) {
    const normalized = normalizeIsoTimestampValue(value);
    if (normalized) {
      return normalized;
    }
  }
  return "";
}

function readTaskSortTimestamp(task: WorkspaceTask): string {
  const taskRecord = task as WorkspaceTask & Record<string, unknown>;
  return normalizeIsoTimestamp(
    task.workspaceSortCreatedAt,
    taskRecord.workspace_sort_created_at,
    task.createdAt,
    taskRecord.created_at,
    task.updatedAt,
    taskRecord.updated_at
  );
}

function isFreshAnchor(anchor: WorkspaceTaskSortAnchor, now: number): boolean {
  const sortTime = new Date(anchor.sortCreatedAt).getTime();
  if (!Number.isFinite(sortTime)) {
    return false;
  }
  if (!Number.isFinite(anchor.savedAt)) {
    return false;
  }
  return now - anchor.savedAt <= WORKSPACE_TASK_SORT_ANCHOR_TTL_MS;
}

function parseAnchorPayload(raw: string | null, now: number): Record<string, WorkspaceTaskSortAnchor> {
  if (!raw) {
    return {};
  }
  try {
    const payload = JSON.parse(raw) as WorkspaceTaskSortAnchorPayload;
    const items = payload && typeof payload === "object" && payload.items && typeof payload.items === "object"
      ? payload.items
      : {};
    return Object.entries(items).reduce<Record<string, WorkspaceTaskSortAnchor>>((anchors, [rawTaskId, rawAnchor]) => {
      const taskId = String(rawTaskId || "").trim();
      const sortCreatedAt = normalizeIsoTimestamp(rawAnchor?.sortCreatedAt);
      const savedAt = Number(rawAnchor?.savedAt);
      if (!taskId || !sortCreatedAt) {
        return anchors;
      }
      const anchor = {
        sortCreatedAt,
        savedAt: Number.isFinite(savedAt) ? savedAt : now
      };
      if (isFreshAnchor(anchor, now)) {
        anchors[taskId] = anchor;
      }
      return anchors;
    }, {});
  } catch {
    return {};
  }
}

function pruneAnchors(
  anchors: Record<string, WorkspaceTaskSortAnchor>,
  now: number
): Record<string, WorkspaceTaskSortAnchor> {
  return Object.entries(anchors)
    .filter(([, anchor]) => isFreshAnchor(anchor, now))
    .sort(([, left], [, right]) => {
      const savedDiff = right.savedAt - left.savedAt;
      if (savedDiff !== 0) {
        return savedDiff;
      }
      return new Date(right.sortCreatedAt).getTime() - new Date(left.sortCreatedAt).getTime();
    })
    .slice(0, WORKSPACE_TASK_SORT_ANCHOR_LIMIT)
    .reduce<Record<string, WorkspaceTaskSortAnchor>>((nextAnchors, [taskId, anchor]) => {
      nextAnchors[taskId] = anchor;
      return nextAnchors;
    }, {});
}

function readAnchors(now: number): Record<string, WorkspaceTaskSortAnchor> {
  const storage = getLocalStorage();
  return storage ? parseAnchorPayload(storage.getItem(WORKSPACE_TASK_SORT_ANCHORS_STORAGE_KEY), now) : {};
}

function writeAnchors(anchors: Record<string, WorkspaceTaskSortAnchor>, now: number): void {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }
  const prunedAnchors = pruneAnchors(anchors, now);
  try {
    storage.setItem(
      WORKSPACE_TASK_SORT_ANCHORS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: prunedAnchors
      })
    );
  } catch {
    // Storage is a best-effort ordering aid; failing to persist should not block the generation.
  }
}

export function rememberWorkspaceTaskSortAnchors(tasks: WorkspaceTask[], now: number = Date.now()): void {
  if (!tasks.length) {
    return;
  }
  const anchors = readAnchors(now);
  let changed = false;

  tasks.forEach((task) => {
    const taskId = getTaskLocalId(task);
    if (!taskId) {
      return;
    }
    const existing = anchors[taskId];
    const nextSortCreatedAt = readTaskSortTimestamp(task);
    if (!nextSortCreatedAt && !existing) {
      return;
    }
    const taskRecord = task as WorkspaceTask & Record<string, unknown>;
    const hasExplicitWorkspaceSortTime = Boolean(task.workspaceSortCreatedAt || taskRecord.workspace_sort_created_at);
    const sortCreatedAt = hasExplicitWorkspaceSortTime || !existing
      ? nextSortCreatedAt
      : existing.sortCreatedAt;
    if (!sortCreatedAt) {
      return;
    }
    anchors[taskId] = {
      sortCreatedAt,
      savedAt: now
    };
    changed = true;
  });

  if (changed) {
    writeAnchors(anchors, now);
  }
}

export function applyWorkspaceTaskSortAnchors(
  tasks: WorkspaceTask[],
  now: number = Date.now()
): WorkspaceTask[] {
  if (!tasks.length) {
    return tasks;
  }
  const anchors = readAnchors(now);
  if (!Object.keys(anchors).length) {
    return tasks;
  }

  let changed = false;
  const anchoredTasks = tasks.map((task) => {
    const taskId = getTaskLocalId(task);
    const anchor = taskId ? anchors[taskId] : null;
    if (!anchor || task.workspaceSortCreatedAt === anchor.sortCreatedAt) {
      return task;
    }
    changed = true;
    return {
      ...task,
      workspaceSortCreatedAt: anchor.sortCreatedAt
    };
  });

  return changed ? anchoredTasks : tasks;
}
