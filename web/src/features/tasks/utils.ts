import type { WorkspaceTask } from "./types";
import {
  getProviderModelGenerationBinding,
  type ProviderCapability,
  type ProviderCatalogResponse
} from "../providers/catalog";
import type { RuntimeModelSceneCatalogResponse } from "../model-scenes/catalog";
import {
  resolveImageLabelByModel,
  resolveVideoLabelByModel
} from "../model-scenes/generation-models";
import { resolveRuntimeUrl } from "../../lib/runtime";

const statusMap: Record<string, "queued" | "running" | "success" | "failed"> = {
  queued: "queued",
  pending: "queued",
  waiting: "queued",
  creating: "running",
  running: "running",
  processing: "running",
  in_progress: "running",
  generating: "running",
  success: "success",
  succeeded: "success",
  completed: "success",
  done: "success",
  fail: "failed",
  failed: "failed",
  failure: "failed",
  error: "failed",
  errored: "failed",
  canceled: "failed",
  cancelled: "failed"
};

function isUnknownModelLabel(value: string | null | undefined): boolean {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
  return normalized === "unknown-model" || normalized === "unknown";
}

function resolveTaskMediaUrl(rawValue: unknown): string {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    return "";
  }
  return resolveRuntimeUrl(raw);
}

function isSignedMediaRoute(rawValue: unknown): boolean {
  const resolved = resolveTaskMediaUrl(rawValue);
  if (!resolved) {
    return false;
  }
  try {
    const { pathname } = new URL(resolved, window.location.origin);
    return /\/api\/media\/(?:view|download)\//.test(pathname);
  } catch {
    return /\/api\/media\/(?:view|download)\//.test(resolved);
  }
}

function getTaskProviderKey(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const direct = typeof task.provider === "string" ? task.provider : "";
  const fromParams = typeof params.provider === "string" ? params.provider : "";
  return (direct || fromParams).trim().toLowerCase();
}

export function getTaskRouteKey(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  return String(
    task.routeKey ||
      (/^msr_[A-Za-z0-9_-]{24}$/u.test(task.model || "") ? task.model : "") ||
      params.publicRouteKey ||
      params.public_route_key ||
      params.routeKey ||
      params.route_key ||
      params.bindingId ||
      params.binding_id ||
      ""
  ).trim();
}

function getTaskBindingCapability(task: WorkspaceTask): ProviderCapability | null {
  const type = String(task.type || "").trim().toLowerCase();
  if (type === "image" || type === "image-edit") {
    return "image";
  }
  if (type === "video" || type === "motion" || type === "animate-replace" || type === "avatar" || type === "character") {
    return "video";
  }
  return null;
}

function getTaskPublicModelLabel(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const candidates = [
    task.modelLabel,
    params.modelLabel,
    params.model_label,
    params.publicModelLabel,
    params.public_model_label,
    params.displayModelName,
    params.display_model_name
  ];
  for (const candidate of candidates) {
    const label = String(candidate || "").trim();
    if (label) {
      return label;
    }
  }
  return "";
}

function resolveTaskSceneDisplayName(
  task: WorkspaceTask,
  modelSceneCatalog: RuntimeModelSceneCatalogResponse | null = null
): string {
  const scenes = modelSceneCatalog?.scenes ? Object.values(modelSceneCatalog.scenes) : [];
  if (scenes.length === 0) {
    return "";
  }

  const routeKey = getTaskRouteKey(task);
  if (routeKey) {
    for (const scene of scenes) {
      const matchedOption = (Array.isArray(scene.options) ? scene.options : []).find(
        (option) =>
          String(option.routeKey || "").trim() === routeKey ||
          String(option.bindingId || "").trim() === routeKey
      );
      if (matchedOption) {
        return String(matchedOption.label || matchedOption.generationLabel || "").trim();
      }
    }
  }

  const capability = getTaskBindingCapability(task);
  const providerId = getTaskProviderKey(task);
  const model = getTaskModel(task);
  if (!capability || !providerId || !model) {
    return "";
  }

  for (const scene of scenes) {
    if (String(scene.capability || "").trim().toLowerCase() !== capability) {
      continue;
    }
    const matchedOption = (Array.isArray(scene.options) ? scene.options : []).find(
      (option) =>
        String(option.providerId || "").trim().toLowerCase() === providerId &&
        String(option.model || "").trim() === model
    );
    if (matchedOption) {
      return String(matchedOption.label || matchedOption.generationLabel || "").trim();
    }
  }

  return "";
}

export function normalizeTaskStatus(task: WorkspaceTask): "queued" | "running" | "success" | "failed" {
  const byNormalized = String(task.statusNormalized || "").toLowerCase();
  if (statusMap[byNormalized]) {
    return statusMap[byNormalized];
  }
  const byRaw = String(task.status || "").toLowerCase();
  if (statusMap[byRaw]) {
    return statusMap[byRaw];
  }
  if (getTaskPreviewUrl(task)) {
    return "success";
  }
  return "running";
}

export function isTaskCancelled(task: WorkspaceTask): boolean {
  return [task.statusNormalized, task.status]
    .map((value) => String(value || "").trim().toLowerCase())
    .some((value) => value === "canceled" || value === "cancelled");
}

export function getTaskLocalId(task: WorkspaceTask): string {
  return String(task.taskId || task.id || "");
}

export function getTaskProviderId(task: WorkspaceTask): string {
  return String(
    task.providerTaskId ||
    task.provider_task_id ||
    ((task.params as Record<string, unknown> | null)?.task_id as string) ||
    ""
  );
}

export function getTaskDisplayId(task: WorkspaceTask): string {
  return getTaskProviderId(task) || getTaskLocalId(task);
}

export function getTaskFrontendModelLabel(
  task: WorkspaceTask,
  providerCatalog: ProviderCatalogResponse | null = null,
  modelSceneCatalog: RuntimeModelSceneCatalogResponse | null = null
): string {
  if (getTaskOperationLabel(task)) {
    return "";
  }

  const publicModelLabel = getTaskPublicModelLabel(task);
  if (publicModelLabel) {
    return publicModelLabel;
  }

  const sceneDisplayName = resolveTaskSceneDisplayName(task, modelSceneCatalog);
  if (sceneDisplayName) {
    return sceneDisplayName;
  }

  if (/^msr_[A-Za-z0-9_-]{24}$/u.test(getTaskRouteKey(task))) return "";

  const model = getTaskModel(task);
  const capability = getTaskBindingCapability(task);
  if (capability) {
    const binding = getProviderModelGenerationBinding(
      providerCatalog,
      capability,
      getTaskProviderKey(task),
      model
    );
    const providerBoundLabel = String(binding.generationLabel || binding.metadata?.label || "").trim();
    if (providerBoundLabel) {
      return providerBoundLabel;
    }

    const boundLabel = String(
      capability === "image"
        ? resolveImageLabelByModel(model)
        : resolveVideoLabelByModel(model)
    ).trim();
    if (boundLabel) {
      return boundLabel;
    }
  }

  if (model && !isUnknownModelLabel(model) && !/^msr_[A-Za-z0-9_-]{24}$/u.test(model)) {
    return model;
  }

  return "";
}

export function getTaskDurationLabel(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const duration = Number(
    params.duration ??
      params.duration_seconds ??
      params.durationSeconds ??
      params.extend_times ??
      0
  );
  if (!Number.isFinite(duration) || duration <= 0) {
    return "";
  }
  return `${Math.round(duration * 10) / 10}s`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function formatPromptDuration(value: unknown): string {
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration <= 0) {
    return "";
  }
  return `（${Math.round(duration * 10) / 10}s）`;
}

function getShotPromptText(value: unknown): string {
  if (!isRecord(value)) {
    return "";
  }
  return String(value.prompt || value.Scene || value.scene || "").trim();
}

function getTaskPromptFromShots(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }
  return value
    .map((shot, index) => {
      const prompt = getShotPromptText(shot);
      if (!prompt) {
        return "";
      }
      const durationLabel = isRecord(shot) ? formatPromptDuration(shot.duration) : "";
      return `镜头 ${index + 1}${durationLabel}：${prompt}`;
    })
    .filter(Boolean)
    .join("\n");
}

export function getTaskPrompt(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const direct = typeof task.prompt === "string" ? task.prompt : "";
  const fromParams = typeof params.prompt === "string" ? params.prompt : "";
  const fromInput = String(task.type || "").trim().toLowerCase() === "audio" && typeof params.input === "string"
    ? params.input
    : "";
  const fromCharacter = typeof params.character_prompt === "string" ? params.character_prompt : "";
  const fromMultiPrompt = getTaskPromptFromShots(params.multi_prompt || params.multiPrompt);
  const fromShots = getTaskPromptFromShots(params.shots);
  return (direct || fromParams || fromInput || fromCharacter || fromMultiPrompt || fromShots || "").trim();
}

export function getTaskModel(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const direct = typeof task.model === "string" ? task.model : "";
  const fromProviderModel = typeof params.provider_model === "string" ? params.provider_model : "";
  const fromParams = typeof params.model === "string" ? params.model : "";
  return fromProviderModel || direct || fromParams || "unknown-model";
}

export function getTaskOperation(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const fromParams = typeof params.operation === "string" ? params.operation : "";
  return fromParams.trim();
}

export function getTaskOperationLabel(task: WorkspaceTask): string {
  return getTaskOperation(task);
}

export function getTaskDisplayName(
  task: WorkspaceTask,
  providerCatalog: ProviderCatalogResponse | null = null,
  modelSceneCatalog: RuntimeModelSceneCatalogResponse | null = null
): string {
  const operationLabel = getTaskOperationLabel(task);
  if (operationLabel) {
    return operationLabel;
  }

  const publicModelLabel = getTaskPublicModelLabel(task);
  if (publicModelLabel) {
    return publicModelLabel;
  }

  const sceneDisplayName = resolveTaskSceneDisplayName(task, modelSceneCatalog);
  if (sceneDisplayName) {
    return sceneDisplayName;
  }

  if (/^msr_[A-Za-z0-9_-]{24}$/u.test(getTaskRouteKey(task))) return "任务";

  const model = getTaskModel(task);
  const capability = getTaskBindingCapability(task);
  if (capability) {
    const binding = getProviderModelGenerationBinding(
      providerCatalog,
      capability,
      getTaskProviderKey(task),
      model
    );
    const providerBoundLabel = String(binding.generationLabel || binding.metadata?.label || "").trim();
    if (providerBoundLabel) {
      return providerBoundLabel;
    }
    const boundLabel = String(
      capability === "image"
        ? resolveImageLabelByModel(model)
        : resolveVideoLabelByModel(model)
    ).trim();
    if (boundLabel) {
      return boundLabel;
    }
  }
  if (model && !isUnknownModelLabel(model) && !/^msr_[A-Za-z0-9_-]{24}$/u.test(model)) {
    return model;
  }

  const taskType = String(task.type || "").toLowerCase();
  if (taskType === "image-edit") {
    return "图像编辑任务";
  }
  return "任务";
}

export function getTaskError(task: WorkspaceTask): string {
  return String(task.fatalError || task.errorMessage || task.error || "");
}

export function getTaskPreviewUrl(task: WorkspaceTask): string {
  return resolveTaskMediaUrl(
    task.media?.viewUrl ||
    task.view_url ||
    task.local_url ||
    task.media?.originUrl ||
    task.origin_url ||
    task.media?.downloadUrl ||
    task.download_url ||
    ""
  );
}

/**
 * 优先返回 API 原始结果地址，方便本地下载失败时手动打开或转交浏览器下载。
 */
export function getTaskSourceUrl(task: WorkspaceTask): string {
  const candidates = [
    task.media?.originUrl,
    task.origin_url,
    task.media?.downloadUrl,
    task.download_url,
    task.media?.viewUrl,
    task.view_url,
    task.local_url
  ];
  const firstStableCandidate = candidates.find((candidate) => candidate && !isSignedMediaRoute(candidate));
  return resolveTaskMediaUrl(firstStableCandidate || "");
}

export function getTaskDownloadUrl(task: WorkspaceTask): string {
  return resolveTaskMediaUrl(
    task.media?.downloadUrl ||
    task.download_url ||
    task.media?.originUrl ||
    task.origin_url ||
    task.media?.viewUrl ||
    task.view_url ||
    task.local_url ||
    ""
  );
}

/**
 * 获取用于全屏播放的完整视频 URL（去除 CDN 可能附带的 #t=x,y 时间片段）。
 * 优先使用本地/可直接播放的 view URL，加快桌面端预览打开速度；
 * 再回退到原始/下载 URL，兼容缺少本地媒体记录的历史任务。
 */
export function getTaskFullVideoUrl(task: WorkspaceTask): string {
  const raw =
    task.media?.viewUrl ||
    task.view_url ||
    task.local_url ||
    task.media?.originUrl ||
    task.origin_url ||
    task.media?.downloadUrl ||
    task.download_url ||
    "";
  const url = String(raw || "").trim();
  // 去除 URL hash 片段（如 #t=0,3），避免浏览器媒体片段规范限制播放范围
  const normalized = url.includes("#") ? url.slice(0, url.indexOf("#")) : url;
  return resolveTaskMediaUrl(normalized);
}

export function getTaskThumbUrl(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const thumb =
    task.media?.thumbnail ||
    task.thumb_url ||
    task.thumbUrl ||
    (typeof params.thumbnail === "string" ? params.thumbnail : "") ||
    (typeof params.thumbnail_url === "string" ? params.thumbnail_url : "") ||
    (typeof params.cover_url === "string" ? params.cover_url : "") ||
    "";
  return resolveTaskMediaUrl(thumb);
}

export function isImageTask(task: WorkspaceTask): boolean {
  const type = String(task.type || "").toLowerCase();
  return type === "image" || type === "image-edit";
}

export function isAudioTask(task: WorkspaceTask): boolean {
  const type = String(task.type || "").toLowerCase();
  return type === "audio";
}

export function getPreviewType(task: WorkspaceTask): "image" | "video" | "audio" {
  if (isImageTask(task)) {
    return "image";
  }
  if (isAudioTask(task)) {
    return "audio";
  }
  const params = (task.params || {}) as Record<string, unknown>;
  const outputFormat = String(params.output_format || "").trim().toLowerCase();
  if (outputFormat === "webp" || outputFormat === "gif") {
    return "image";
  }
  const model = getTaskModel(task).toLowerCase();
  if (model.includes("banana") && !model.includes("video")) {
    return "image";
  }
  return "video";
}

export function formatTaskTime(task: WorkspaceTask, locale = "zh-CN"): string {
  const raw = String(task.updatedAt || task.createdAt || "");
  if (!raw) {
    return "-";
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleString(locale, { hour12: false });
}

const DOWNLOAD_EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/aac": ".aac",
  "audio/mp4": ".m4a"
};

const IMAGE_DOWNLOAD_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const VIDEO_DOWNLOAD_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v", ".ogg"]);
const AUDIO_DOWNLOAD_EXTENSIONS = new Set([".mp3", ".wav", ".aac", ".m4a", ".ogg"]);

function sanitizeDownloadName(value: string): string {
  return String(value || "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function normalizeDownloadExtension(value: string): string {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  return /^\.[a-z0-9]{1,10}$/.test(normalized) ? normalized : "";
}

function getDownloadExtensionFromPathLike(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }
  try {
    const parsed = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? new URL(raw) : new URL(raw, "https://download.local");
    return normalizeDownloadExtension(parsed.pathname.match(/\.[a-z0-9]{1,10}$/i)?.[0] || "");
  } catch {
    const cleaned = raw.split("#")[0]?.split("?")[0] || "";
    return normalizeDownloadExtension(cleaned.match(/\.[a-z0-9]{1,10}$/i)?.[0] || "");
  }
}

function getDownloadExtensionFromMimeType(contentType: string): string {
  const normalized = String(contentType || "").split(";")[0]?.trim().toLowerCase() || "";
  return DOWNLOAD_EXTENSION_BY_MIME[normalized] || "";
}

function getDownloadKindFromExtension(extension: string): "image" | "video" | "audio" | "unknown" {
  const normalized = normalizeDownloadExtension(extension);
  if (!normalized) {
    return "unknown";
  }
  if (IMAGE_DOWNLOAD_EXTENSIONS.has(normalized)) {
    return "image";
  }
  if (VIDEO_DOWNLOAD_EXTENSIONS.has(normalized)) {
    return "video";
  }
  if (AUDIO_DOWNLOAD_EXTENSIONS.has(normalized)) {
    return "audio";
  }
  return "unknown";
}

function stripTrailingDownloadExtension(value: string): string {
  return String(value || "").replace(/\.[a-z0-9]{1,10}$/i, "");
}

function getTaskDeclaredOutputExtension(task: WorkspaceTask): string {
  const params = (task.params || {}) as Record<string, unknown>;
  const candidates = [
    params.output_format,
    params.format
  ];
  for (const candidate of candidates) {
    const normalized = String(candidate || "").trim().toLowerCase();
    if (!normalized) {
      continue;
    }
    const extension = normalizeDownloadExtension(normalized.startsWith(".") ? normalized : `.${normalized}`);
    if (extension) {
      return extension;
    }
  }
  return "";
}

function parseContentDispositionFileName(contentDisposition: string): string {
  const normalized = String(contentDisposition || "").trim();
  if (!normalized) {
    return "";
  }
  const encodedMatch = normalized.match(/filename\*\s*=\s*([^;]+)/i);
  if (encodedMatch) {
    const value = encodedMatch[1].trim().replace(/^["']|["']$/g, "");
    const encodedPayload = value.includes("''") ? value.slice(value.indexOf("''") + 2) : value;
    try {
      return sanitizeDownloadName(decodeURIComponent(encodedPayload));
    } catch {
      return sanitizeDownloadName(encodedPayload);
    }
  }
  const plainMatch = normalized.match(/filename\s*=\s*([^;]+)/i);
  if (!plainMatch) {
    return "";
  }
  return sanitizeDownloadName(plainMatch[1].trim().replace(/^["']|["']$/g, ""));
}

export function buildDownloadFileName(
  task: WorkspaceTask,
  options: {
    contentDisposition?: string;
    contentType?: string;
    responseUrl?: string;
    requestedUrl?: string;
  } = {}
): string {
  const id = getTaskDisplayId(task) || String(Date.now());
  const model =
    sanitizeDownloadName((getTaskPublicModelLabel(task) || getTaskModel(task)).replace(/[\\/:*?"<>|]+/g, "_")) ||
    "task-result";
  const defaultBase = `${model}-${id}`.replace(/\s+/g, "-");
  const declaredExtension = getTaskDeclaredOutputExtension(task);
  const sourceExtension =
    getDownloadExtensionFromPathLike(getTaskSourceUrl(task)) ||
    getDownloadExtensionFromPathLike(options.responseUrl || "") ||
    getDownloadExtensionFromPathLike(options.requestedUrl || "");
  const mimeExtension = getDownloadExtensionFromMimeType(options.contentType || "");
  const fallbackExtension = isImageTask(task) ? ".png" : isAudioTask(task) ? ".mp3" : ".mp4";
  const extension = declaredExtension || sourceExtension || mimeExtension || fallbackExtension;
  const headerFileName = parseContentDispositionFileName(options.contentDisposition || "");
  const headerExtension = getDownloadExtensionFromPathLike(headerFileName);
  if (headerFileName && headerExtension) {
    const headerKind = getDownloadKindFromExtension(headerExtension);
    const preferredKind = getDownloadKindFromExtension(declaredExtension || sourceExtension || fallbackExtension);
    if (headerKind !== "unknown" && preferredKind !== "unknown" && headerKind !== preferredKind) {
      return `${stripTrailingDownloadExtension(headerFileName)}${extension}`;
    }
    return headerFileName;
  }

  if (headerFileName) {
    return `${headerFileName}${extension}`;
  }
  return `${defaultBase}${extension}`;
}
