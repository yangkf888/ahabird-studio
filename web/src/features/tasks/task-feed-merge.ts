import type { WorkspaceTask } from "./types";

export type MergeWorkspaceTaskFeedOptions = {
  preserveSignedMediaUrls?: boolean;
};

const getTaskId = (task: WorkspaceTask): string => String(task.taskId || task.id || "").trim();

const getTaskClientTaskId = (task: WorkspaceTask): string => {
  const params = task.params && typeof task.params === "object" && !Array.isArray(task.params)
    ? task.params as Record<string, unknown>
    : {};
  return String(params.clientTaskId || params.client_task_id || "").trim();
};

const isOptimisticTaskId = (taskId: string): boolean => taskId.startsWith("optimistic-");

const getTaskStatus = (task: WorkspaceTask): string =>
  String(task.statusNormalized || task.status || "").trim().toLowerCase();

const getTaskMediaId = (task: WorkspaceTask): string =>
  String(task.media?.mediaId || task.mediaId || task.media_id || "").trim();

export function isWorkspaceTaskFeedTaskActive(task: WorkspaceTask): boolean {
  const status = getTaskStatus(task);
  return [
    "queued",
    "pending",
    "waiting",
    "creating",
    "running",
    "processing",
    "in_progress",
    "generating"
  ].includes(status);
}

function readTaskTimestamp(...values: unknown[]): number {
  for (const value of values) {
    if (value instanceof Date) {
      const timestamp = value.getTime();
      if (Number.isFinite(timestamp)) {
        return timestamp;
      }
      continue;
    }
    const raw = String(value || "").trim();
    if (!raw) {
      continue;
    }
    const timestamp = new Date(raw).getTime();
    if (Number.isFinite(timestamp)) {
      return timestamp;
    }
  }
  return 0;
}

function getTaskCreatedTime(task: WorkspaceTask): number {
  const taskRecord = task as WorkspaceTask & Record<string, unknown>;
  return readTaskTimestamp(
    task.workspaceSortCreatedAt,
    taskRecord.workspace_sort_created_at,
    task.createdAt,
    taskRecord.created_at,
    task.updatedAt,
    taskRecord.updated_at
  );
}

function normalizeComparableUrl(rawValue: unknown): string {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    return "";
  }
  try {
    const parsed = new URL(raw, window.location.origin);
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return raw.split("#")[0] || raw;
  }
}

function isSignedMediaUrl(rawValue: unknown): boolean {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    return false;
  }
  try {
    const parsed = new URL(raw, window.location.origin);
    return /\/api\/media\/(?:view|download)\//.test(parsed.pathname);
  } catch {
    return /\/api\/media\/(?:view|download)\//.test(raw);
  }
}

function preserveStableUrl(
  previousValue: unknown,
  nextValue: unknown,
  options: {
    preserveSignedMediaUrls?: boolean;
    previousMediaId?: string;
    nextMediaId?: string;
  } = {}
): string {
  const previousUrl = String(previousValue || "").trim();
  const nextUrl = String(nextValue || "").trim();
  if (!nextUrl) {
    return previousUrl;
  }
  if (!previousUrl) {
    return nextUrl;
  }
  if (
    options.preserveSignedMediaUrls &&
    options.previousMediaId &&
    options.previousMediaId === options.nextMediaId &&
    isSignedMediaUrl(previousUrl) &&
    isSignedMediaUrl(nextUrl)
  ) {
    return previousUrl;
  }
  return normalizeComparableUrl(previousUrl) === normalizeComparableUrl(nextUrl) ? previousUrl : nextUrl;
}

function mergeTask(
  previousTask: WorkspaceTask,
  nextTask: WorkspaceTask,
  options: MergeWorkspaceTaskFeedOptions = {}
): WorkspaceTask {
  const previousMediaId = getTaskMediaId(previousTask);
  const nextMediaId = getTaskMediaId(nextTask);
  const mediaUrlOptions = {
    preserveSignedMediaUrls: options.preserveSignedMediaUrls,
    previousMediaId,
    nextMediaId
  };

  return {
    ...previousTask,
    ...nextTask,
    workspaceSortCreatedAt:
      nextTask.workspaceSortCreatedAt ||
      previousTask.workspaceSortCreatedAt ||
      nextTask.createdAt ||
      previousTask.createdAt ||
      null,
    view_url: preserveStableUrl(previousTask.view_url, nextTask.view_url, mediaUrlOptions),
    local_url: preserveStableUrl(previousTask.local_url, nextTask.local_url, mediaUrlOptions),
    origin_url: preserveStableUrl(previousTask.origin_url, nextTask.origin_url),
    download_url: preserveStableUrl(previousTask.download_url, nextTask.download_url, mediaUrlOptions),
    thumb_url: preserveStableUrl(previousTask.thumb_url, nextTask.thumb_url),
    thumbUrl: preserveStableUrl(previousTask.thumbUrl, nextTask.thumbUrl),
    media: previousTask.media || nextTask.media
      ? {
          ...(previousTask.media || {}),
          ...(nextTask.media || {}),
          viewUrl: preserveStableUrl(previousTask.media?.viewUrl, nextTask.media?.viewUrl, mediaUrlOptions),
          originUrl: preserveStableUrl(previousTask.media?.originUrl, nextTask.media?.originUrl),
          downloadUrl: preserveStableUrl(previousTask.media?.downloadUrl, nextTask.media?.downloadUrl, mediaUrlOptions),
          thumbnail: preserveStableUrl(previousTask.media?.thumbnail, nextTask.media?.thumbnail)
        }
      : null
  };
}

export function getWorkspaceTaskFeedFingerprint(task: WorkspaceTask): string {
  return [
    getTaskId(task),
    getTaskStatus(task),
    String(task.progress ?? ""),
    String(task.workspaceSortCreatedAt || ""),
    String(task.updatedAt || ""),
    String(task.createdAt || ""),
    normalizeComparableUrl(task.media?.viewUrl || task.view_url || task.local_url),
    normalizeComparableUrl(task.media?.originUrl || task.origin_url),
    normalizeComparableUrl(task.media?.downloadUrl || task.download_url),
    normalizeComparableUrl(task.media?.thumbnail || task.thumb_url || task.thumbUrl),
    JSON.stringify((task.mediaItems || task.media_items || []).map(media => [
      media.mediaId || media.id || "", media.assetId || "", media.type || "", media.status || "",
      media.contentType || "", media.sizeBytes ?? null, media.availableAt || "", media.createdAt || "", media.updatedAt || "",
      normalizeComparableUrl(media.viewUrl), normalizeComparableUrl(media.originUrl),
      normalizeComparableUrl(media.downloadUrl), normalizeComparableUrl(media.thumbnail)
    ])),
    String(task.error || task.errorMessage || task.fatalError || ""),
    String(task.prompt || ""),
    String(task.model || "")
  ].join("::");
}

export function areWorkspaceTaskFeedsEquivalent(
  nextTasks: WorkspaceTask[],
  previousTasks: WorkspaceTask[]
): boolean {
  if (nextTasks.length !== previousTasks.length) {
    return false;
  }
  for (let index = 0; index < nextTasks.length; index += 1) {
    if (getWorkspaceTaskFeedFingerprint(nextTasks[index]) !== getWorkspaceTaskFeedFingerprint(previousTasks[index])) {
      return false;
    }
  }
  return true;
}

export function sortWorkspaceTaskFeed(tasks: WorkspaceTask[]): WorkspaceTask[] {
  return [...tasks].sort((left, right) => {
    const createdTimeDiff = getTaskCreatedTime(right) - getTaskCreatedTime(left);
    if (createdTimeDiff !== 0) {
      return createdTimeDiff;
    }

    return getTaskId(left).localeCompare(getTaskId(right));
  });
}

export function mergeWorkspaceTaskFeedLists(
  remoteTasks: WorkspaceTask[],
  localTasks: WorkspaceTask[],
  options: MergeWorkspaceTaskFeedOptions = {}
): WorkspaceTask[] {
  const previousById = new Map(localTasks.map((task) => [getTaskId(task), task] as const));
  const mergedRemoteTasks = remoteTasks.map((task) => {
    const taskId = getTaskId(task);
    if (!taskId) {
      return task;
    }
    const previousTask = previousById.get(taskId);
    return previousTask ? mergeTask(previousTask, task, options) : task;
  });
  const remoteIds = new Set(mergedRemoteTasks.map(getTaskId).filter(Boolean));
  const replacedClientTaskIds = new Set(mergedRemoteTasks.map(getTaskClientTaskId).filter(Boolean));
  const merged = [
    ...mergedRemoteTasks,
    ...localTasks.filter((task) => {
      const taskId = getTaskId(task);
      if (remoteIds.has(taskId)) {
        return false;
      }
      return !(isOptimisticTaskId(taskId) && replacedClientTaskIds.has(taskId));
    })
  ];
  return sortWorkspaceTaskFeed(merged);
}
