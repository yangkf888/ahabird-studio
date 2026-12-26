import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Library,
  Loader2,
  Music2,
  Search,
  Upload,
  X
} from "lucide-react";
import { getAssetSelectionPayload } from "../../features/assets/api";
import { useAssetFeed, useWorkspaceTaskFeed } from "../../features/assets/hooks";
import type {
  AssetItem,
  AssetListResponse,
  AssetUseResponse,
  AssetSourceFilter,
  AssetUploadOptions,
  AssetUploadResponse,
  LibraryTypeFilter
} from "../../features/assets/types";
import type { WorkspaceTask } from "../../features/tasks/types";
import {
  getPreviewType,
  getTaskDisplayId,
  getTaskDisplayName,
  getTaskFullVideoUrl,
  getTaskLocalId,
  getTaskModel,
  getTaskPreviewUrl,
  getTaskPrompt,
  getTaskThumbUrl
} from "../../features/tasks/utils";
import {
  GLOBAL_UPLOAD_SIZE_LIMIT_BYTES,
  formatUploadSizeLimit,
  resolveFileUploadKind,
  type UploadAssetKind
} from "../../lib/uploadLimits";
import { Button } from "./button";
import { Input } from "./input";
import { MediaSurface } from "./media-surface";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { SegmentedControl } from "./segmented-control";
import type { GenerationCatalog } from "../../localization/catalogs/generation";
import type { SubjectLibrarySelection } from "../../features/subjects/SubjectLibrarySelector";
import { useUploadAccess } from "../../features/assets/useUploadAccess";
import { chineseUploadAccessCopy } from "../../localization/catalogs/uploadAccess";

type SelectorTab = "assets" | "subjects" | "upload";

const SubjectLibrarySelector = lazy(() => import("../../features/subjects/SubjectLibrarySelector")
  .then(module => ({ default: module.SubjectLibrarySelector })));

type AssetSelectorSelection = {
  id: string;
  url: string;
  type: string;
  title?: string;
  size?: number | null;
  durationSeconds?: number | null;
  mediaWidth?: number | null;
  mediaHeight?: number | null;
  aspectRatio?: string | null;
  source?: string;
  assetId?: string;
  canvasNodeId?: string;
  taskId?: string;
  mediaId?: string;
};

export type AssetSelectorCopy = GenerationCatalog["assetSelector"];

type AssetSelectorProps = {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: AssetSelectorSelection) => void;
  type?: LibraryTypeFilter;
  allowedTypes?: readonly UploadAssetKind[];
  initialTab?: SelectorTab;
  token: string | null;
  extraEntries?: Array<{
    id: string;
    url: string;
    type: "image" | "video" | "audio";
    title?: string;
    posterUrl?: string;
    sortAt?: number;
    source?: "asset" | "generated" | "canvas";
    assetId?: string;
    canvasNodeId?: string;
    taskId?: string;
    mediaId?: string;
  }>;
  persistUploadToLibrary?: boolean;
  deferUploadPreview?: boolean;
  allowMultiUpload?: boolean;
  maxUploadCount?: number | null;
  maxSelectionCountByType?: Partial<Record<UploadAssetKind, number>>;
  maxImageFileSizeBytes?: number;
  maxVideoFileSizeBytes?: number;
  maxAudioFileSizeBytes?: number;
  maxVideoDurationSeconds?: number;
  uploadAssetWithToken?: (
    token: string,
    file: File,
    options: AssetUploadOptions
  ) => Promise<AssetUploadResponse>;
  fetchAssetListWithToken?: (
    token: string,
    input: Parameters<typeof import("../../features/assets/api").fetchAssetList>[1],
    signal?: AbortSignal
  ) => Promise<AssetListResponse>;
  touchAssetWithToken?: (token: string, assetId: string) => Promise<AssetUseResponse>;
  taskFeedEnabled?: boolean;
  enableSubjects?: boolean;
  assetCacheKey?: string;
  canSelectAssets?: (assets: readonly AssetSelectorSelection[]) => boolean;
  onBeforeUploadBatch?: (files: readonly File[], batchId: string) => boolean;
  onUploadBatchEnd?: (batchId: string) => void;
  onUploadStart?: (file: File, context: { index: number; total: number; batchId?: string }) => string | void;
  onUploadComplete?: (uploadId: string, asset: AssetSelectorSelection) => void;
  onUploadError?: (uploadId: string, message: string) => void;
  copy?: AssetSelectorCopy;
};

type SelectorEntry = {
  key: string;
  id: string;
  url: string;
  type: "image" | "video" | "audio";
  title: string;
  posterUrl?: string;
  source: "asset" | "generated" | "canvas";
  sortAt: number;
  searchText: string;
  size?: number | null;
  durationSeconds?: number | null;
  mediaWidth?: number | null;
  mediaHeight?: number | null;
  aspectRatio?: string | null;
  assetId?: string;
  canvasNodeId?: string;
  taskId?: string;
  mediaId?: string;
  asset?: AssetItem;
  task?: WorkspaceTask;
};

const MEDIA_KINDS: readonly UploadAssetKind[] = ["image", "video", "audio"];

function resolveRestrictedUploadKind(file: File): UploadAssetKind | null {
  const mime = String(file.type || "").trim().toLowerCase();
  const mimeKind = MEDIA_KINDS.find(kind => mime.startsWith(`${kind}/`));
  if (mimeKind) return mimeKind;
  if (mime && mime !== "application/octet-stream") return null;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension && ["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp", "svg", "heic", "heif"].includes(extension)) return "image";
  if (extension && ["mp4", "m4v", "mov", "webm", "avi", "mkv", "mpeg", "mpg"].includes(extension)) return "video";
  if (extension && ["mp3", "wav", "m4a", "aac", "ogg", "oga", "flac", "opus", "aiff"].includes(extension)) return "audio";
  return null;
}

const DEFAULT_ASSET_SELECTOR_COPY: AssetSelectorCopy = {
  uploadAccess: chineseUploadAccessCopy,
  title: "选择资产",
  close: "关闭资产选择器",
  tabs: { assets: "资产", upload: "本地上传" },
  sources: { all: "全部来源", uploaded: "上传资产", generated: "生成产出" },
  mediaTypes: { all: "全部类型", image: "图片", video: "视频", audio: "音频" },
  allFileTypes: "图片、视频和音频",
  filters: { type: "按类型筛选", source: "按来源筛选" },
  searchPlaceholder: "搜索资产名称...",
  search: "搜索",
  loadingAssets: "加载资产中...",
  emptyAssets: "未找到相关资产",
  loadingMore: "加载中...",
  loadMore: "加载更多",
  loadMoreGenerated: "加载更多生成产出",
  previousPage: "上一页",
  nextPage: "下一页",
  uploading: "正在上传文件...",
  uploadToLibrary: "上传成功后会自动加入资产并选中",
  uploadToEditor: "上传成功后将直接导入当前编辑区",
  chooseLocalFile: "点击选择本地文件",
  clear: "清空",
  cancel: "取消",
  confirm: "确认选择",
  uploadFailed: "上传资产失败，请稍后重试",
  loadFailed: "资产加载失败，请稍后重试",
  preserveServerMessages: true,
  entryLabel: (type, title) => `${type}素材：${title}`,
  sizeExceeded: (kind, limit) => kind === "audio"
    ? `参考音频不能超过 ${limit}，请压缩后再上传。`
    : kind === "video"
      ? `参考视频大小不能超过 ${limit}，请压缩后再上传。`
      : `参考图单图不能超过 ${limit}，请压缩后再上传。`,
  durationExceeded: (seconds) => `参考视频时长需小于 ${seconds} 秒，请裁剪后再上传。`,
  selectionLimitExceeded: (kind, limit) => limit === 0
    ? `${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}参考素材已达到上限。`
    : `本次最多可添加 ${limit} 个${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}参考素材。`,
  multiSelection: (count, limit) => limit === null
    ? `可按 Ctrl/Cmd 多选，当前已选 ${count} 个资产`
    : `可按 Ctrl/Cmd 多选，当前已选 ${count}/${limit} 个资产`,
  page: (current, total) => `第 ${current} / ${total} 页`,
  uploadSupport: (type, limit) => `支持 ${type} 文件${limit && limit > 1 ? `，本次最多可选 ${limit} 个` : ""}`,
  selectedCount: (count) => `已选 ${count} 个资产`,
  selectedSummary: (title, count) => `${title}${count > 1 ? ` 等 ${count} 个` : ""}`
};

const CHINESE_TEXT_PATTERN = /[\u3400-\u9fff]/u;

function resolveSelectorError(message: string, fallback: string, preserveServerMessages: boolean) {
  const normalized = String(message || "").trim();
  if (!normalized) return fallback;
  return preserveServerMessages || !CHINESE_TEXT_PATTERN.test(normalized) ? normalized : fallback;
}

function getEntryTypeMeta(type: SelectorEntry["type"], copy: AssetSelectorCopy) {
  const labels = copy.mediaTypes;
  if (type === "video") return { label: labels.video, Icon: Film };
  if (type === "audio") return { label: labels.audio, Icon: Music2 };
  return { label: labels.image, Icon: ImageIcon };
}

function buildAssetSearchText(asset: AssetItem): string {
  return [asset.originalName, asset.mimeType, asset.type, asset.id].filter(Boolean).join(" ").toLowerCase();
}

function entryOrderKey(entry: SelectorEntry): string {
  // A generated task can be replaced by its directory asset on a later page.
  return (entry.task || entry.asset) && entry.assetId ? `asset:${entry.assetId}` : entry.key;
}

function buildTaskSearchText(task: WorkspaceTask): string {
  return [
    getTaskDisplayName(task),
    getTaskPrompt(task),
    getTaskModel(task),
    getTaskDisplayId(task),
    getTaskLocalId(task)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function isManagedOutputUrl(value: string): boolean {
  const raw = String(value || "").trim();
  if (!raw) {
    return false;
  }
  try {
    return /^\/outputs(?:\/|$)/.test(new URL(raw, window.location.origin).pathname);
  } catch {
    return /^\/outputs(?:\/|$)/.test(raw);
  }
}

function hasPersistentTaskMedia(task: WorkspaceTask): boolean {
  const directMediaId = String(
    task.mediaId ||
    task.media_id ||
    task.media?.mediaId ||
    ""
  ).trim();
  if (directMediaId) {
    return true;
  }
  const mediaItems = Array.isArray(task.mediaItems)
    ? task.mediaItems
    : Array.isArray(task.media_items)
      ? task.media_items
      : [];
  return mediaItems.some((item) => Boolean(String(item?.mediaId || item?.id || "").trim()));
}

function buildEntryPayload(entry: SelectorEntry) {
  return {
    id: entry.id,
    url: entry.url,
    type: entry.type,
    title: entry.title,
    size: entry.size ?? null,
    durationSeconds: entry.durationSeconds ?? null,
    mediaWidth: entry.mediaWidth ?? null,
    mediaHeight: entry.mediaHeight ?? null,
    aspectRatio: entry.aspectRatio ?? null,
    source: entry.source,
    assetId: entry.assetId,
    canvasNodeId: entry.canvasNodeId,
    taskId: entry.task ? getTaskLocalId(entry.task) : entry.taskId,
    mediaId: entry.mediaId
  };
}

function normalizePositiveNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = Math.round(Math.abs(left));
  let b = Math.round(Math.abs(right));
  while (b > 0) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1;
}

function formatAspectRatio(width: number, height: number): string {
  const normalizedWidth = Math.round(normalizePositiveNumber(width));
  const normalizedHeight = Math.round(normalizePositiveNumber(height));
  if (!normalizedWidth || !normalizedHeight) {
    return "";
  }
  const divisor = greatestCommonDivisor(normalizedWidth, normalizedHeight);
  return `${normalizedWidth / divisor}:${normalizedHeight / divisor}`;
}

function readAspectRatioDimensions(value: unknown): { mediaWidth: number; mediaHeight: number; aspectRatio: string } {
  const aspectRatio = String(value || "").trim();
  const ratioParts = aspectRatio.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (!ratioParts) {
    return { mediaWidth: 0, mediaHeight: 0, aspectRatio: "" };
  }
  const mediaWidth = normalizePositiveNumber(ratioParts[1]);
  const mediaHeight = normalizePositiveNumber(ratioParts[2]);
  return {
    mediaWidth,
    mediaHeight,
    aspectRatio: mediaWidth && mediaHeight ? formatAspectRatio(mediaWidth, mediaHeight) : ""
  };
}

function resolveTaskVideoMetadata(task?: WorkspaceTask | null) {
  const params = task?.params && typeof task.params === "object" ? task.params : {};
  const mediaWidth =
    normalizePositiveNumber(params.mediaWidth) ||
    normalizePositiveNumber(params.width) ||
    normalizePositiveNumber(params.videoWidth) ||
    normalizePositiveNumber(params.video_width) ||
    normalizePositiveNumber(params.outputWidth) ||
    normalizePositiveNumber(params.output_width);
  const mediaHeight =
    normalizePositiveNumber(params.mediaHeight) ||
    normalizePositiveNumber(params.height) ||
    normalizePositiveNumber(params.videoHeight) ||
    normalizePositiveNumber(params.video_height) ||
    normalizePositiveNumber(params.outputHeight) ||
    normalizePositiveNumber(params.output_height);
  const explicitAspectRatio = String(
    params.aspectRatio ||
      params.aspect_ratio ||
      params.ratio ||
      ""
  ).trim();
  if (mediaWidth && mediaHeight) {
    return {
      mediaWidth,
      mediaHeight,
      aspectRatio: explicitAspectRatio || formatAspectRatio(mediaWidth, mediaHeight)
    };
  }
  return readAspectRatioDimensions(explicitAspectRatio);
}

function resolveTaskDurationSeconds(task?: WorkspaceTask | null): number {
  const params = task?.params && typeof task.params === "object" ? task.params : {};
  return (
    normalizePositiveNumber(params.durationSeconds) ||
    normalizePositiveNumber(params.duration_seconds) ||
    normalizePositiveNumber(params.duration) ||
    normalizePositiveNumber(params.videoDuration) ||
    normalizePositiveNumber(params.video_duration) ||
    normalizePositiveNumber(params.outputDuration) ||
    normalizePositiveNumber(params.output_duration)
  );
}

type VideoSourceMetadata = {
  durationSeconds: number;
  mediaWidth: number;
  mediaHeight: number;
  aspectRatio: string;
};

const emptyVideoSourceMetadata: VideoSourceMetadata = {
  durationSeconds: 0,
  mediaWidth: 0,
  mediaHeight: 0,
  aspectRatio: ""
};

function readVideoMetadataFromSource(source: string): Promise<VideoSourceMetadata> {
  const normalizedSource = String(source || "").trim();
  if (!normalizedSource || typeof document === "undefined") {
    return Promise.resolve(emptyVideoSourceMetadata);
  }

  return new Promise((resolve) => {
    const video = document.createElement("video");
    let settled = false;
    const timeoutId = window.setTimeout(() => finish(emptyVideoSourceMetadata), 5000);
    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.removeAttribute("src");
    };
    const finish = (value: VideoSourceMetadata) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(value);
    };

    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const mediaWidth = normalizePositiveNumber(video.videoWidth);
      const mediaHeight = normalizePositiveNumber(video.videoHeight);
      finish({
        durationSeconds: normalizePositiveNumber(video.duration),
        mediaWidth,
        mediaHeight,
        aspectRatio: formatAspectRatio(mediaWidth, mediaHeight)
      });
    };
    video.onerror = () => finish(emptyVideoSourceMetadata);
    video.src = normalizedSource;
  });
}

async function readVideoFileMetadata(file: File): Promise<VideoSourceMetadata> {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return emptyVideoSourceMetadata;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await readVideoMetadataFromSource(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function readImageFileMetadata(file: File): Promise<VideoSourceMetadata> {
  if (typeof Image === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return emptyVideoSourceMetadata;
  }

  let objectUrl: string | undefined;
  try {
    objectUrl = URL.createObjectURL(file);
    const image = new Image();
    return await new Promise((resolve) => {
      let settled = false;
      const timeoutId = window.setTimeout(() => finish(emptyVideoSourceMetadata), 5000);
      const finish = (metadata: VideoSourceMetadata) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        image.onload = null;
        image.onerror = null;
        image.removeAttribute("src");
        resolve(metadata);
      };
      image.onload = () => {
        const mediaWidth = normalizePositiveNumber(image.naturalWidth);
        const mediaHeight = normalizePositiveNumber(image.naturalHeight);
        finish({
          durationSeconds: 0,
          mediaWidth,
          mediaHeight,
          aspectRatio: formatAspectRatio(mediaWidth, mediaHeight)
        });
      };
      image.onerror = () => finish(emptyVideoSourceMetadata);
      image.decoding = "async";
      try {
        image.src = objectUrl!;
      } catch {
        finish(emptyVideoSourceMetadata);
      }
    });
  } catch {
    // Image metadata is optional: formats the browser cannot decode can still upload.
    return emptyVideoSourceMetadata;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function AssetSelector({
  open,
  onClose,
  onSelect,
  type = "all",
  allowedTypes,
  initialTab = "assets",
  token,
  persistUploadToLibrary = true,
  deferUploadPreview = false,
  allowMultiUpload = false,
  maxUploadCount = 1,
  maxSelectionCountByType,
  maxImageFileSizeBytes,
  maxVideoFileSizeBytes,
  maxAudioFileSizeBytes,
  maxVideoDurationSeconds,
  extraEntries = [],
  uploadAssetWithToken,
  fetchAssetListWithToken,
  touchAssetWithToken,
  taskFeedEnabled = true,
  enableSubjects = false,
  assetCacheKey,
  canSelectAssets,
  onBeforeUploadBatch,
  onUploadBatchEnd,
  onUploadStart,
  onUploadComplete,
  onUploadError,
  copy = DEFAULT_ASSET_SELECTOR_COPY
}: AssetSelectorProps) {
  const uploadAccess = useUploadAccess(token, copy.uploadAccess);
  const getUploadDeniedMessage = uploadAccess.getDeniedMessage;
  const effectivePersistUploadToLibrary = persistUploadToLibrary;
  const restrictMediaTypes = allowedTypes !== undefined;
  const allowedTypeKey = MEDIA_KINDS
    .filter(kind => (type === "all" || kind === type) && (!allowedTypes || allowedTypes.includes(kind)))
    .join(",");
  const permittedTypes = useMemo(() => MEDIA_KINDS.filter(kind => allowedTypeKey.split(",").includes(kind)), [allowedTypeKey]);
  const isTypeAllowed = useCallback((kind: string) => !restrictMediaTypes || permittedTypes.some(type => type === kind), [permittedTypes, restrictMediaTypes]);
  const uploadTypeLabel = restrictMediaTypes
    ? permittedTypes.map(kind => copy.mediaTypes[kind]).join(", ")
    : type === "all" ? copy.allFileTypes : copy.mediaTypes[type];
  const unsupportedTypeMessage = uploadTypeLabel ? copy.uploadSupport(uploadTypeLabel, null) : copy.uploadFailed;
  const currentTypeAllowedRef = useRef(isTypeAllowed);
  const currentUnsupportedTypeMessageRef = useRef(unsupportedTypeMessage);
  useLayoutEffect(() => {
    currentTypeAllowedRef.current = isTypeAllowed;
    currentUnsupportedTypeMessageRef.current = unsupportedTypeMessage;
  }, [isTypeAllowed, unsupportedTypeMessage]);
  const sourceOptions: Array<{ value: AssetSourceFilter; label: string }> = [
    { value: "all", label: copy.sources.all },
    { value: "uploaded", label: copy.sources.uploaded },
    { value: "generated", label: copy.sources.generated }
  ];
  const mediaTypeOptions: Array<{ value: LibraryTypeFilter; label: string }> = [
    { value: "all", label: copy.mediaTypes.all },
    ...MEDIA_KINDS.filter(isTypeAllowed).map(kind => ({ value: kind, label: copy.mediaTypes[kind] }))
  ];
  const [tab, setTab] = useState<SelectorTab>(initialTab);
  const [sourceFilter, setSourceFilter] = useState<AssetSourceFilter>("all");
  const [previewEntry, setPreviewEntry] = useState<SelectorEntry | null>(null);
  const [selectedEntries, setSelectedEntries] = useState<SelectorEntry[]>([]);
  const [uploadError, setUploadError] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const {
    assets,
    assetLoading,
    assetLoadingMore,
    assetType,
    setAssetType,
    setAssetSource,
    assetKeywordInput,
    setAssetKeywordInput,
    assetKeyword,
    setAssetKeyword,
    setAssetPage,
    applyAssetSearch,
    assetError,
    retryAssetPreview,
    assetRetryingId,
    hasMoreAssets,
    loadMoreAssets,
    uploading,
    uploadAsset,
    touchAsset
  } = useAssetFeed(token, {
    enabled: open && tab === "assets",
    initialType: type,
    initialSource: "all",
    pageSize: 24,
    accumulatePages: true,
    cacheKey: assetCacheKey,
    uploadAssetWithToken,
    fetchAssetListWithToken,
    touchAssetWithToken
  });
  const effectiveAssetType = assetType !== "all" && !isTypeAllowed(assetType) ? "all" : assetType;

  const {
    tasks,
    loading: taskLoading,
    loadingMore: taskLoadingMore,
    error: taskError,
    hasMore: hasMoreTasks,
    loadMore: loadMoreTasks
  } = useWorkspaceTaskFeed(token, {
    enabled: taskFeedEnabled && open && tab === "assets" && sourceFilter !== "uploaded",
    limit: 48,
    maxItems: 300,
    pollMs: 0
  });

  const accept = permittedTypes.map(kind => `${kind}/*`).join(",");
  const normalizedMaxUploadCount = useMemo(() => {
    if (maxUploadCount === null) {
      return null;
    }
    const parsed = Number(maxUploadCount);
    if (!Number.isFinite(parsed)) {
      return null;
    }
    return parsed > 0 ? Math.floor(parsed) : 0;
  }, [maxUploadCount]);
  const selectedEntryKeySet = useMemo(() => new Set(selectedEntries.map((entry) => entry.key)), [selectedEntries]);
  const typeSelectionLimit = useCallback((kind: UploadAssetKind) => {
    const value = maxSelectionCountByType?.[kind];
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null;
  }, [maxSelectionCountByType]);
  const exceededTypeLimit = useCallback((kinds: readonly UploadAssetKind[]) => {
    for (const kind of ["image", "video", "audio"] as const) {
      const limit = typeSelectionLimit(kind);
      if (limit !== null && kinds.filter(item => item === kind).length > limit) return { kind, limit };
    }
    return null;
  }, [typeSelectionLimit]);
  const publicationContextRef = useRef({ active: false, epoch: 0 });
  useLayoutEffect(() => {
    const context = publicationContextRef.current;
    context.active = open;
    context.epoch += 1;
    return () => {
      context.active = false;
      context.epoch += 1;
    };
  }, [assetCacheKey, open, uploadAccess.scopeKey]);
  const publicationPolicyRef = useRef({
    allowMultiUpload, normalizedMaxUploadCount, exceededTypeLimit, copy,
    uploadAsset, touchAsset, onSelect, onClose, canSelectAssets, onBeforeUploadBatch, onUploadBatchEnd, onUploadStart, onUploadComplete, onUploadError
  });
  useLayoutEffect(() => {
    publicationPolicyRef.current = {
      allowMultiUpload, normalizedMaxUploadCount, exceededTypeLimit, copy,
      uploadAsset, touchAsset, onSelect, onClose, canSelectAssets, onBeforeUploadBatch, onUploadBatchEnd, onUploadStart, onUploadComplete, onUploadError
    };
  }, [allowMultiUpload, normalizedMaxUploadCount, exceededTypeLimit, copy,
    uploadAsset, touchAsset, onSelect, onClose, canSelectAssets, onBeforeUploadBatch, onUploadBatchEnd, onUploadStart, onUploadComplete, onUploadError]);
  const isCurrentPublication = useCallback((epoch: number) => {
    const context = publicationContextRef.current;
    return context.active && context.epoch === epoch;
  }, []);
  const publicationError = useCallback((kinds: readonly string[]) => {
    const policy = publicationPolicyRef.current;
    if (kinds.some(kind => !currentTypeAllowedRef.current(kind))) return currentUnsupportedTypeMessageRef.current;
    const totalLimit = policy.allowMultiUpload ? policy.normalizedMaxUploadCount : Math.min(policy.normalizedMaxUploadCount ?? 1, 1);
    if (totalLimit !== null && kinds.length > totalLimit) return policy.copy.multiSelection(kinds.length, totalLimit);
    const exceeded = policy.exceededTypeLimit(kinds as readonly UploadAssetKind[]);
    return exceeded ? policy.copy.selectionLimitExceeded(exceeded.kind, exceeded.limit) : "";
  }, []);
  const canPublishSelection = useCallback((epoch: number, kinds: readonly string[]) => {
    if (!isCurrentPublication(epoch)) return false;
    const message = publicationError(kinds);
    if (message) setUploadError(message);
    return !message;
  }, [isCurrentPublication, publicationError]);

  useEffect(() => {
    if (!open) {
      setTab(initialTab);
      setSourceFilter("all");
      setAssetSource("all");
      setPreviewEntry(null);
      setSelectedEntries([]);
      setUploadError("");
      setAssetKeywordInput("");
      setAssetKeyword("");
      setAssetPage(1);
      setAssetType(type);
      return;
    }

    setTab(initialTab);
    setSourceFilter("all");
    setAssetSource("all");
    setAssetType(type);
  }, [initialTab, open, setAssetKeyword, setAssetKeywordInput, setAssetPage, setAssetSource, setAssetType, type]);

  useEffect(() => {
    if (!open || type === "all" || assetType === type) {
      return;
    }
    if (!isTypeAllowed(type)) return;
    setAssetType(type);
  }, [assetType, isTypeAllowed, open, setAssetType, type]);

  useEffect(() => {
    if (open && assetType !== effectiveAssetType) setAssetType(effectiveAssetType);
  }, [assetType, effectiveAssetType, open, setAssetType]);

  useEffect(() => {
    setPreviewEntry(entry => entry && isTypeAllowed(entry.type) ? entry : null);
    setSelectedEntries(entries => entries.filter(entry => isTypeAllowed(entry.type)));
  }, [isTypeAllowed]);

  useEffect(() => {
    setPreviewEntry(null);
    setSelectedEntries([]);
    setUploadError("");
  }, [assetCacheKey, assetType, sourceFilter, tab, type]);

  const taskKeyword = assetKeyword.trim().toLowerCase();

  const assetEntries = useMemo<SelectorEntry[]>(
    () =>
      assets
        .map((asset) => {
          const source = String(asset.sourceCategory || "").trim().toLowerCase() === "generated"
            ? "generated"
            : "asset";
          const id = String(asset.id || "").trim();
          return {
            key: `${source}:${id}`,
            id,
            url: String(asset.publicUrl || "").trim(),
            type: resolveAssetType(asset),
            title: String(asset.originalName || "asset").trim() || "asset",
            posterUrl: String(asset.thumbnailUrl || asset.publicUrl || "").trim() || undefined,
            source: source as SelectorEntry["source"],
            sortAt: new Date(asset.createdAt || 0).getTime(),
            searchText: buildAssetSearchText(asset),
            size: typeof asset.size === "number" ? asset.size : null,
            assetId: id,
            mediaId: source === "generated" ? id : undefined,
            asset
          };
        })
        .filter((entry) => Boolean(entry.id)),
    [assets]
  );

  const taskEntries = useMemo<SelectorEntry[]>(
    () =>
      (taskFeedEnabled ? tasks : [])
        .map((task) => {
          const videoMetadata = resolveTaskVideoMetadata(task);
          const mediaId = String(task.mediaId || task.media_id || task.media?.mediaId || "").trim();
          const assetId = String(task.assetId || task.asset_id || task.media?.assetId || task.media?.asset_id || mediaId).trim();
          return {
            key: `task:${getTaskLocalId(task)}`,
            id: getTaskLocalId(task),
            url: getPreviewType(task) === "video" ? getTaskFullVideoUrl(task) || getTaskPreviewUrl(task) : getTaskPreviewUrl(task),
            type: getPreviewType(task),
            title: getTaskDisplayName(task),
            posterUrl: getTaskThumbUrl(task) || undefined,
            source: "generated" as const,
            sortAt: new Date(task.updatedAt || task.createdAt || 0).getTime(),
            searchText: buildTaskSearchText(task),
            durationSeconds: resolveTaskDurationSeconds(task) || null,
            mediaWidth: videoMetadata.mediaWidth || null,
            mediaHeight: videoMetadata.mediaHeight || null,
            aspectRatio: videoMetadata.aspectRatio || null,
            assetId,
            mediaId,
            task
          };
        })
        .filter((entry) => {
          if (!entry.id || !entry.url) {
            return false;
          }
          if (isManagedOutputUrl(entry.url) && !hasPersistentTaskMedia(entry.task)) {
            return false;
          }
          if (assetType !== "all" && entry.type !== assetType) {
            return false;
          }
          if (taskKeyword && !entry.searchText.includes(taskKeyword)) {
            return false;
          }
          return true;
        }),
    [assetType, taskFeedEnabled, taskKeyword, tasks]
  );

  const canvasEntries = useMemo<SelectorEntry[]>(
    () =>
      extraEntries
        .map((entry, index) => {
          const mediaType: SelectorEntry["type"] =
            entry.type === "video" || entry.type === "audio" ? entry.type : "image";
          const source: SelectorEntry["source"] =
            entry.source === "asset" || entry.source === "generated" ? entry.source : "canvas";
          const title = String(entry.title || "Canvas image").trim() || "Canvas image";
          return {
            key: `canvas:${entry.id || entry.canvasNodeId || index}`,
            id: String(entry.id || entry.canvasNodeId || "").trim(),
            url: String(entry.url || "").trim(),
            type: mediaType,
            title,
            posterUrl: String(entry.posterUrl || entry.url || "").trim() || undefined,
            source,
            sortAt: typeof entry.sortAt === "number" ? entry.sortAt : Date.now() - index,
            searchText: [title, entry.id, entry.canvasNodeId, entry.taskId, entry.mediaId]
              .filter(Boolean)
              .join(" ")
              .toLowerCase(),
            assetId: entry.assetId,
            canvasNodeId: entry.canvasNodeId,
            taskId: entry.taskId,
            mediaId: entry.mediaId
          };
        })
        .filter((entry) => {
          if (!entry.id || !entry.url) {
            return false;
          }
          if (assetType !== "all" && entry.type !== assetType) {
            return false;
          }
          if (taskKeyword && !entry.searchText.includes(taskKeyword)) {
            return false;
          }
          return true;
        }),
    [assetType, extraEntries, taskKeyword]
  );

  const orderScope = useMemo(
    () => ({ token, assetCacheKey, open, tab, effectiveAssetType, allowedTypeKey, sourceFilter, assetKeyword }),
    [token, assetCacheKey, open, tab, effectiveAssetType, allowedTypeKey, sourceFilter, assetKeyword]
  );
  const [mixedOrder, setMixedOrder] = useState<{ scope: typeof orderScope; positions: Map<string, number> } | null>(null);
  const positions = mixedOrder?.scope === orderScope ? mixedOrder.positions : undefined;
  const entries = useMemo(
    () => {
      const assetEntryIds = new Set(
        assetEntries
          .map((entry) => String(entry.assetId || entry.id || "").trim())
          .filter(Boolean)
      );
      const dedupedTaskEntries = taskEntries.filter((entry) => {
        const assetId = String(entry.assetId || entry.mediaId || "").trim();
        return !assetId || !assetEntryIds.has(assetId);
      });
      const visible = [...assetEntries, ...dedupedTaskEntries, ...canvasEntries]
        .filter((entry) => {
          if (!isTypeAllowed(entry.type)) return false;
          if (restrictMediaTypes && effectiveAssetType !== "all" && entry.type !== effectiveAssetType) return false;
          if (sourceFilter === "uploaded") {
            return entry.source === "asset";
          }
          if (sourceFilter === "generated") {
            return entry.source === "generated" || entry.source === "canvas";
          }
          return true;
        });
      // The directory already supplies cursor order, including ties within a page.
      if (!positions && !dedupedTaskEntries.length && !canvasEntries.length) return visible;
      return visible.sort((left, right) => {
        const leftPosition = positions?.get(entryOrderKey(left)) ?? Infinity;
        const rightPosition = positions?.get(entryOrderKey(right)) ?? Infinity;
        return leftPosition === rightPosition ? right.sortAt - left.sortAt : leftPosition - rightPosition;
      });
    },
    [assetEntries, canvasEntries, effectiveAssetType, isTypeAllowed, positions, restrictMediaTypes, sourceFilter, taskEntries]
  );

  const rememberVisibleOrder = useCallback(() => {
    setMixedOrder({ scope: orderScope, positions: new Map(entries.map((entry, index) => [entryOrderKey(entry), index])) });
  }, [entries, orderScope]);

  // Independent feeds may finish in either order. Once displayed, a card keeps
  // its place while the other feed or its previews are still arriving.
  useLayoutEffect(() => {
    if (positions && entries.some(entry => !positions.has(entryOrderKey(entry)))) rememberVisibleOrder();
  }, [entries, positions, rememberVisibleOrder]);

  const showingGenerated = taskFeedEnabled && sourceFilter !== "uploaded";
  const feedError = assetError || (showingGenerated ? taskError : "");
  const combinedError = uploadError || (feedError
    ? resolveSelectorError(feedError, copy.loadFailed, copy.preserveServerMessages)
    : "");
  const isLoading = assetLoading || (showingGenerated && taskLoading);
  const isLoadingMore = assetLoadingMore || (showingGenerated && taskLoadingMore);
  const hasMoreEntries = hasMoreAssets || (showingGenerated && hasMoreTasks);
  const handleSourceFilterChange = useCallback((value: AssetSourceFilter) => {
    setSourceFilter(value);
    setAssetSource(value);
  }, [setAssetSource]);
  const handleLoadMore = useCallback(async () => {
    if (!positions && (showingGenerated || extraEntries.length)) rememberVisibleOrder();
    if (hasMoreAssets) {
      loadMoreAssets();
    }
    if (showingGenerated && hasMoreTasks) {
      await loadMoreTasks();
    }
  }, [extraEntries.length, hasMoreAssets, hasMoreTasks, loadMoreAssets, loadMoreTasks, positions, rememberVisibleOrder, showingGenerated]);
  const resolveMaxFileSizeBytes = useCallback(
    (kind: UploadAssetKind) => {
      const configured =
        kind === "image"
          ? maxImageFileSizeBytes
          : kind === "video"
            ? maxVideoFileSizeBytes
            : maxAudioFileSizeBytes;
      const configuredLimit = normalizePositiveNumber(configured);
      const globalLimit = GLOBAL_UPLOAD_SIZE_LIMIT_BYTES[kind];
      return configuredLimit ? Math.min(configuredLimit, globalLimit) : globalLimit;
    },
    [maxAudioFileSizeBytes, maxImageFileSizeBytes, maxVideoFileSizeBytes]
  );
  const buildSizeLimitMessage = useCallback((kind: UploadAssetKind, maxSize: number) => {
    return copy.sizeExceeded(kind, formatUploadSizeLimit(maxSize));
  }, [copy]);

  const validateImageSelection = useCallback(
    (entry: SelectorEntry): SelectorEntry | null => {
      if (entry.type !== "image") {
        return entry;
      }

      const maxSize = resolveMaxFileSizeBytes("image");
      const size = normalizePositiveNumber(entry.size);
      if (maxSize && size > maxSize) {
        setUploadError(buildSizeLimitMessage("image", maxSize));
        return null;
      }

      return entry;
    },
    [buildSizeLimitMessage, resolveMaxFileSizeBytes]
  );

  const validateVideoSelection = useCallback(
    async (entry: SelectorEntry, epoch: number): Promise<SelectorEntry | null> => {
      if (entry.type !== "video") {
        return entry;
      }

      const maxSize = resolveMaxFileSizeBytes("video");
      const maxDuration = normalizePositiveNumber(maxVideoDurationSeconds);
      const size = normalizePositiveNumber(entry.size);
      if (maxSize && size > maxSize) {
        setUploadError(buildSizeLimitMessage("video", maxSize));
        return null;
      }

      const hasStoredDimensions =
        normalizePositiveNumber(entry.mediaWidth) &&
        normalizePositiveNumber(entry.mediaHeight);
      const needsDuration = Boolean(maxDuration && !normalizePositiveNumber(entry.durationSeconds));
      const metadata = hasStoredDimensions && !needsDuration
        ? emptyVideoSourceMetadata
        : await readVideoMetadataFromSource(entry.url);
      if (!isCurrentPublication(epoch)) return null;
      const durationSeconds =
        normalizePositiveNumber(entry.durationSeconds) ||
        metadata.durationSeconds;
      if (maxDuration && durationSeconds >= maxDuration) {
        setUploadError(copy.durationExceeded(maxDuration));
        return null;
      }

      return {
        ...entry,
        durationSeconds: durationSeconds || entry.durationSeconds || null,
        mediaWidth: normalizePositiveNumber(entry.mediaWidth) || metadata.mediaWidth || null,
        mediaHeight: normalizePositiveNumber(entry.mediaHeight) || metadata.mediaHeight || null,
        aspectRatio: String(entry.aspectRatio || metadata.aspectRatio || "").trim() || null
      };
    },
    [buildSizeLimitMessage, copy, isCurrentPublication, maxVideoDurationSeconds, resolveMaxFileSizeBytes]
  );

  const validateAudioSelection = useCallback(
    (entry: SelectorEntry): SelectorEntry | null => {
      if (entry.type !== "audio") {
        return entry;
      }

      const maxSize = resolveMaxFileSizeBytes("audio");
      const size = normalizePositiveNumber(entry.size);
      if (maxSize && size > maxSize) {
        setUploadError(buildSizeLimitMessage("audio", maxSize));
        return null;
      }

      return entry;
    },
    [buildSizeLimitMessage, resolveMaxFileSizeBytes]
  );

  const validateMediaSelection = useCallback(
    async (entry: SelectorEntry, epoch: number): Promise<SelectorEntry | null> => {
      if (!isCurrentPublication(epoch)) return null;
      if (!currentTypeAllowedRef.current(entry.type)) {
        setUploadError(currentUnsupportedTypeMessageRef.current);
        return null;
      }
      const imageEntry = validateImageSelection(entry);
      if (!imageEntry) {
        return null;
      }
      const videoEntry = await validateVideoSelection(imageEntry, epoch);
      if (!videoEntry) {
        return null;
      }
      if (!currentTypeAllowedRef.current(videoEntry.type)) return null;
      return validateAudioSelection(videoEntry);
    },
    [isCurrentPublication, validateAudioSelection, validateImageSelection, validateVideoSelection]
  );

  const validateFileSize = useCallback(
    (file: File, kind: UploadAssetKind) => {
      const maxSize = resolveMaxFileSizeBytes(kind);
      if (maxSize && file.size > maxSize) {
        throw new Error(buildSizeLimitMessage(kind, maxSize));
      }
    },
    [buildSizeLimitMessage, resolveMaxFileSizeBytes]
  );

  const validateVideoFile = useCallback(
    async (file: File, kind: UploadAssetKind) => {
      const maxDuration = normalizePositiveNumber(maxVideoDurationSeconds);

      const isVideo = restrictMediaTypes ? kind === "video" : String(file.type || "").toLowerCase().startsWith("video/");
      const metadata = isVideo
        ? await readVideoFileMetadata(file)
        : emptyVideoSourceMetadata;
      if (maxDuration && metadata.durationSeconds >= maxDuration) {
        throw new Error(copy.durationExceeded(maxDuration));
      }

      return metadata;
    },
    [copy, maxVideoDurationSeconds, restrictMediaTypes]
  );

  const handleSelectEntry = useCallback(
    async (entry: SelectorEntry) => {
      const epoch = publicationContextRef.current.epoch;
      const exceeded = exceededTypeLimit([entry.type]);
      if (exceeded) {
        setUploadError(copy.selectionLimitExceeded(exceeded.kind, exceeded.limit));
        return;
      }
      const validatedEntry = await validateMediaSelection(entry, epoch);
      if (!validatedEntry || !canPublishSelection(epoch, [validatedEntry.type])) {
        return;
      }
      const payload = buildEntryPayload(validatedEntry);
      if (!payload.url) {
        return;
      }
      if (publicationPolicyRef.current.canSelectAssets?.([payload]) === false) return;
      publicationPolicyRef.current.onSelect(payload);
      if (!isCurrentPublication(epoch)) return;
      publicationPolicyRef.current.onClose();
      if (!isCurrentPublication(epoch)) return;
      setPreviewEntry(null);
      if (entry.asset?.id) {
        void publicationPolicyRef.current.touchAsset(entry.asset.id);
      }
    },
    [canPublishSelection, copy, exceededTypeLimit, isCurrentPublication, validateMediaSelection]
  );

  const toggleEntrySelection = useCallback(
    (entry: SelectorEntry, additive: boolean) => {
      if (!isTypeAllowed(entry.type)) {
        setUploadError(unsupportedTypeMessage);
        return;
      }
      const exists = selectedEntries.some((item) => item.key === entry.key);
      const next = !additive
        ? exists && selectedEntries.length === 1 ? [] : [entry]
        : exists
          ? selectedEntries.filter((item) => item.key !== entry.key)
          : normalizedMaxUploadCount !== null && selectedEntries.length >= normalizedMaxUploadCount
            ? selectedEntries
            : [...selectedEntries, entry];
      const exceeded = exceededTypeLimit(next.map(item => item.type));
      if (exceeded) {
        setUploadError(copy.selectionLimitExceeded(exceeded.kind, exceeded.limit));
        return;
      }
      setUploadError("");
      setSelectedEntries(next);
    },
    [copy, exceededTypeLimit, isTypeAllowed, normalizedMaxUploadCount, selectedEntries, unsupportedTypeMessage]
  );

  const commitSelection = useCallback(async () => {
    const epoch = publicationContextRef.current.epoch;
    const entriesToSelect =
      normalizedMaxUploadCount !== null ? selectedEntries.slice(0, normalizedMaxUploadCount) : selectedEntries;
    if (entriesToSelect.length === 0) {
      return;
    }
    if (entriesToSelect.some(entry => !currentTypeAllowedRef.current(entry.type))) {
      setUploadError(unsupportedTypeMessage);
      return;
    }
    const exceeded = exceededTypeLimit(entriesToSelect.map(entry => entry.type));
    if (exceeded) {
      setUploadError(copy.selectionLimitExceeded(exceeded.kind, exceeded.limit));
      return;
    }

    const payloads: AssetSelectorSelection[] = [];
    for (const entry of entriesToSelect) {
      const validatedEntry = await validateMediaSelection(entry, epoch);
      if (!validatedEntry || !isCurrentPublication(epoch)) {
        return;
      }
      const payload = buildEntryPayload(validatedEntry);
      if (!payload.url) {
        return;
      }
      payloads.push(payload);
    }
    if (!canPublishSelection(epoch, payloads.map(payload => payload.type))) return;
    if (publicationPolicyRef.current.canSelectAssets?.(payloads) === false) return;
    for (const [index, payload] of payloads.entries()) {
      if (!canPublishSelection(epoch, payloads.slice(index).map(payload => payload.type))) return;
      publicationPolicyRef.current.onSelect(payload);
      if (!isCurrentPublication(epoch)) return;
      const entry = entriesToSelect[index];
      if (entry.asset?.id) {
        void publicationPolicyRef.current.touchAsset(entry.asset.id);
      }
    }

    if (!isCurrentPublication(epoch)) return;
    publicationPolicyRef.current.onClose();
    if (!isCurrentPublication(epoch)) return;
    setPreviewEntry(null);
    setSelectedEntries([]);
  }, [canPublishSelection, copy, exceededTypeLimit, isCurrentPublication, normalizedMaxUploadCount, selectedEntries, unsupportedTypeMessage, validateMediaSelection]);

  const handleSelectSubject = useCallback((selection: SubjectLibrarySelection) => {
    const epoch = publicationContextRef.current.epoch;
    if (!canPublishSelection(epoch, [selection.type])) return;
    if (publicationPolicyRef.current.canSelectAssets?.([selection]) === false) return;
    publicationPolicyRef.current.onSelect(selection);
    if (isCurrentPublication(epoch)) publicationPolicyRef.current.onClose();
  }, [canPublishSelection, isCurrentPublication]);

  const inferUploadType = useCallback((file: File, fallback?: string | null) => {
    const fallbackType = String(fallback || "").toLowerCase();
    if (fallbackType === "image" || fallbackType === "video" || fallbackType === "audio") {
      return fallbackType;
    }
    const mime = String(file.type || "").toLowerCase();
    if (mime.startsWith("video/")) {
      return "video";
    }
    if (mime.startsWith("audio/")) {
      return "audio";
    }
    return "image";
  }, []);

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const epoch = publicationContextRef.current.epoch;
      if (!isCurrentPublication(epoch)) return;
      const selectedFiles = Array.from(event.target.files || []);
      const files = allowMultiUpload
        ? normalizedMaxUploadCount !== null
          ? selectedFiles.slice(0, normalizedMaxUploadCount)
          : selectedFiles
        : selectedFiles.slice(0, 1);
      if (files.length === 0) {
        return;
      }
      let admittedBatch: { id: string; release?: (id: string) => void } | undefined;

      try {
        setUploadError("");
        const denied = getUploadDeniedMessage();
        if (denied) { setUploadError(denied); return; }
        const fileKinds = files.map(file => restrictMediaTypes ? resolveRestrictedUploadKind(file) : resolveFileUploadKind(file, type));
        if (fileKinds.some(kind => !kind || !currentTypeAllowedRef.current(kind))) {
          setUploadError(currentUnsupportedTypeMessageRef.current);
          return;
        }
        const resolvedFileKinds = fileKinds.filter((kind): kind is UploadAssetKind => kind !== null);
        const exceeded = exceededTypeLimit(resolvedFileKinds);
        if (exceeded) {
          setUploadError(copy.selectionLimitExceeded(exceeded.kind, exceeded.limit));
          return;
        }
        const batchPolicy = publicationPolicyRef.current;
        if (batchPolicy.onBeforeUploadBatch) {
          const id = crypto.randomUUID();
          if (!batchPolicy.onBeforeUploadBatch(files, id)) return;
          admittedBatch = { id, release: batchPolicy.onUploadBatchEnd };
        }
        const selectedPayloads: AssetSelectorSelection[] = [];
        let completedUploadCount = 0;
        for (const [index, file] of files.entries()) {
          const kind = resolvedFileKinds[index];
          const pendingKinds = [...selectedPayloads.map(payload => payload.type), ...resolvedFileKinds.slice(index)];
          validateFileSize(file, kind);
          const videoMetadata = await validateVideoFile(file, kind);
          if (!isCurrentPublication(epoch)) return;
          const uploadDenied = getUploadDeniedMessage();
          if (uploadDenied) throw new Error(uploadDenied);
          const startError = publicationError(pendingKinds);
          if (startError) throw new Error(startError);
          const uploadId = String(publicationPolicyRef.current.onUploadStart?.(file, { index, total: files.length,
            ...(admittedBatch ? { batchId: admittedBatch.id } : {}) }) || "").trim();
          try {
            if (!isCurrentPublication(epoch)) return;
            const deferPreview = Boolean(deferUploadPreview && uploadId && publicationPolicyRef.current.onUploadComplete && effectivePersistUploadToLibrary);
            let availableImageMetadata: VideoSourceMetadata | undefined;
            const imageMetadata = kind === "image" ? readImageFileMetadata(file).then(metadata => availableImageMetadata = metadata) : null;
            const result = await publicationPolicyRef.current.uploadAsset(file, {
              persistToLibrary: effectivePersistUploadToLibrary, ...(deferPreview ? { deferPreview: true } : {})
            });
            // Image decoding is optional. Do not delay saving the confirmed Asset ID for it.
            const mediaMetadata = deferPreview ? availableImageMetadata ?? videoMetadata : imageMetadata ? await imageMetadata : videoMetadata;
            if (!isCurrentPublication(epoch)) return;
            const completedDenied = getUploadDeniedMessage();
            if (completedDenied) throw new Error(completedDenied);
            if (result.asset && effectivePersistUploadToLibrary) {
              const payload: AssetSelectorSelection = {
                ...getAssetSelectionPayload(result.asset),
                title: result.asset.originalName || file.name,
                size: file.size,
                durationSeconds: mediaMetadata.durationSeconds || null,
                mediaWidth: mediaMetadata.mediaWidth || null,
                mediaHeight: mediaMetadata.mediaHeight || null,
                aspectRatio: mediaMetadata.aspectRatio || null,
                source: "upload"
              };
              const completeError = publicationError([...selectedPayloads.map(payload => payload.type), payload.type, ...resolvedFileKinds.slice(index + 1)]);
              if (completeError) throw new Error(completeError);
              if (payload.url || (deferPreview && payload.id)) {
                if (uploadId && publicationPolicyRef.current.onUploadComplete) {
                  publicationPolicyRef.current.onUploadComplete(uploadId, payload);
                  completedUploadCount += 1;
                } else {
                  selectedPayloads.push(payload);
                }
                if (payload.id) {
                  if (isCurrentPublication(epoch)) void publicationPolicyRef.current.touchAsset(payload.id);
                }
              } else if (uploadId) {
                throw new Error(copy.uploadFailed);
              }
              continue;
            }

            const uploadedUrl = String(result.url || result.fileUrl || result.asset?.publicUrl || "").trim();
            if (!uploadedUrl) {
              if (uploadId) throw new Error(copy.uploadFailed);
              continue;
            }

            const payload: AssetSelectorSelection = {
              id: "",
              url: uploadedUrl,
              type: inferUploadType(file, result.type || (restrictMediaTypes ? kind : undefined)),
              title: file.name,
              size: file.size,
              durationSeconds: mediaMetadata.durationSeconds || null,
              mediaWidth: mediaMetadata.mediaWidth || null,
              mediaHeight: mediaMetadata.mediaHeight || null,
              aspectRatio: mediaMetadata.aspectRatio || null,
              source: "upload"
            };
            const completeError = publicationError([...selectedPayloads.map(payload => payload.type), payload.type, ...resolvedFileKinds.slice(index + 1)]);
            if (completeError) throw new Error(completeError);
            if (uploadId && publicationPolicyRef.current.onUploadComplete) {
              publicationPolicyRef.current.onUploadComplete(uploadId, payload);
              completedUploadCount += 1;
            } else {
              selectedPayloads.push(payload);
            }
          } catch (error) {
            if (!isCurrentPublication(epoch)) return;
            const message = resolveSelectorError(
              error instanceof Error ? error.message : "",
              copy.uploadFailed,
              copy.preserveServerMessages
            );
            if (uploadId && publicationPolicyRef.current.onUploadError) {
              publicationPolicyRef.current.onUploadError(uploadId, message);
            }
            throw error;
          }
        }

        if (selectedPayloads.length > 0) {
          if (!isCurrentPublication(epoch)) return;
          const finalError = publicationError(selectedPayloads.map(payload => payload.type));
          if (finalError) throw new Error(finalError);
          if (publicationPolicyRef.current.canSelectAssets?.(selectedPayloads) === false) return;
          for (const [index, payload] of selectedPayloads.entries()) {
            if (!canPublishSelection(epoch, selectedPayloads.slice(index).map(payload => payload.type))) return;
            publicationPolicyRef.current.onSelect(payload);
          }
        }
        if (selectedPayloads.length === 0 && completedUploadCount === 0) {
          return;
        }
        if (!isCurrentPublication(epoch)) return;
        publicationPolicyRef.current.onClose();
        if (!isCurrentPublication(epoch)) return;
        setPreviewEntry(null);
      } catch (error) {
        if (!isCurrentPublication(epoch)) return;
        console.error("Asset upload failed", error);
        setUploadError(resolveSelectorError(
          error instanceof Error ? error.message : "",
          copy.uploadFailed,
          copy.preserveServerMessages
        ));
      } finally {
        admittedBatch?.release?.(admittedBatch.id);
        if (isCurrentPublication(epoch) && uploadInputRef.current) {
          uploadInputRef.current.value = "";
        }
      }
    },
    [
      allowMultiUpload,
      canPublishSelection,
      copy,
      deferUploadPreview,
      effectivePersistUploadToLibrary,
      getUploadDeniedMessage,
      exceededTypeLimit,
      inferUploadType,
      isCurrentPublication,
      normalizedMaxUploadCount,
      publicationError,
      restrictMediaTypes,
      setUploadError,
      validateFileSize,
      validateVideoFile,
      type
    ]
  );

  if (!open) {
    return null;
  }

  const selector = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-6 animate-in fade-in duration-200"
      onClick={(event) => event.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-selector-title"
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />

      <div className="relative flex max-h-[78vh] w-full max-w-[1120px] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--panel)] shadow-2xl animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-[var(--border)] p-4">
          <div className="flex items-center gap-2">
            <FolderOpen size={20} className="text-[var(--primary)]" />
            <h2 id="asset-selector-title" className="text-lg font-bold">{copy.title}</h2>
          </div>
          <Button variant="ghost" size="sm" aria-label={copy.close} title={copy.close} onClick={onClose}>
            <X size={20} />
          </Button>
        </div>

        <div className="border-b border-[var(--border)] bg-[var(--panel-soft)] p-3">
          <SegmentedControl
            compact
            className="w-full"
            items={[
              { value: "assets", label: copy.tabs.assets, icon: <ImageIcon size={16} /> },
              ...(enableSubjects ? [{ value: "subjects", label: copy.tabs.subjects || (copy.preserveServerMessages ? "主体库" : "Subjects"), icon: <Library size={16} /> }] : []),
              { value: "upload", label: copy.tabs.upload, icon: <Upload size={16} /> }
            ]}
            value={tab}
            onValueChange={(value) => setTab(value as SelectorTab)}
          />
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-hidden p-4">
          {tab === "assets" ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {type === "all" ? (
                  <div className="w-[132px] shrink-0">
                    <Select value={effectiveAssetType} onValueChange={(value) => {
                      if (value === "all" || isTypeAllowed(value)) setAssetType(value as LibraryTypeFilter);
                    }}>
                      <SelectTrigger className="h-10" aria-label={copy.filters.type}>
                        <SelectValue>{mediaTypeOptions.find((option) => option.value === effectiveAssetType)?.label}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {mediaTypeOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="ui-empty-copy shrink-0 rounded-lg border border-[var(--border)] bg-[var(--panel-soft)] px-3 py-2 text-sm">
                    {mediaTypeOptions.find((option) => option.value === effectiveAssetType)?.label || effectiveAssetType}
                  </div>
                )}
                <div className="w-[150px] shrink-0">
                  <Select value={sourceFilter} onValueChange={(value) => handleSourceFilterChange(value as AssetSourceFilter)}>
                    <SelectTrigger className="h-10" aria-label={copy.filters.source}>
                      <SelectValue>{sourceOptions.find((option) => option.value === sourceFilter)?.label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {sourceOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="relative min-w-[220px] flex-1">
                  <Search className="ui-muted absolute left-3 top-1/2 -translate-y-1/2" size={16} />
                  <Input
                    placeholder={copy.searchPlaceholder}
                    value={assetKeywordInput}
                    onChange={(event) => setAssetKeywordInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        applyAssetSearch();
                      }
                    }}
                    className="pl-9"
                  />
                </div>
                <Button variant="primary" onClick={applyAssetSearch} disabled={isLoading}>
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : copy.search}
                </Button>
              </div>

              <div className="min-h-[300px] flex-1 overflow-y-auto custom-scrollbar">
                {isLoading && entries.length === 0 ? (
                  <div className="ui-empty-copy flex h-full flex-col items-center justify-center gap-2">
                    <Loader2 size={32} className="animate-spin text-[var(--primary)]" />
                    <span>{copy.loadingAssets}</span>
                  </div>
                ) : entries.length === 0 ? (
                  <div className="ui-empty-copy flex h-full flex-col items-center justify-center gap-2">
                    <FolderOpen size={48} className="opacity-20" />
                    <span>{copy.emptyAssets}</span>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-3 pb-4 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                      {entries.map((entry) => {
                        const selected = selectedEntryKeySet.has(entry.key);
                        const typeMeta = getEntryTypeMeta(entry.type, copy);
                        const TypeIcon = typeMeta.Icon;
                        return (
                          <div
                            key={entry.key}
                            aria-label={copy.entryLabel(typeMeta.label, entry.title)}
                            aria-disabled={!entry.url}
                            className={
                              "asset-selector-entry-card group relative aspect-video cursor-pointer overflow-hidden rounded-lg border bg-[var(--panel-soft)] transition-all hover:border-[var(--primary)] hover:ring-2 hover:ring-[var(--primary)]/20 " +
                              (selected ? "border-[var(--primary)] ring-2 ring-[var(--primary)]/25" : "border-[var(--border)]")
                            }
                            onClick={(event) => {
                              if (!entry.url) return;
                              if (allowMultiUpload) {
                                toggleEntrySelection(entry, event.ctrlKey || event.metaKey);
                                return;
                              }
                              setPreviewEntry(entry);
                            }}
                          >
                            <MediaSurface
                              kind={entry.type}
                              url={entry.url}
                              posterUrl={entry.posterUrl || entry.url}
                              alt={entry.title}
                              loading={!entry.url && !entry.asset?.previewUnavailable}
                              emptyLabel={entry.asset?.previewUnavailable ? (copy.previewFailed || "预览加载失败") : undefined}
                              className="h-full w-full"
                            />
                            {entry.asset?.previewUnavailable && <button
                              type="button"
                              aria-label={`${copy.retryPreview || "重试预览"} ${entry.title}`}
                              disabled={assetLoading || Boolean(assetRetryingId)}
                              className="absolute bottom-1.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-[var(--panel)] px-2 py-1 text-[10px] text-[var(--text-body)] disabled:opacity-50"
                              onClick={event => { event.stopPropagation(); void retryAssetPreview(entry.asset!.id); }}
                            >{copy.retryPreview || "重试预览"}</button>}
                            <div className="absolute left-1.5 top-1.5 inline-flex max-w-[calc(100%-3rem)] items-center gap-1 rounded-md bg-black/68 px-1.5 py-1 text-[9px] font-semibold leading-none text-white shadow-sm backdrop-blur-sm">
                              <TypeIcon size={11} />
                              <span>{typeMeta.label}</span>
                            </div>
                            <div className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1.5 pt-5 text-[9px] text-white opacity-0 transition-opacity group-hover:opacity-100">
                              {entry.title}
                            </div>
                            {allowMultiUpload ? (
                              <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
                                {selected ? <Check size={14} /> : <span className="h-2 w-2 rounded-full border border-white/70" />}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {hasMoreEntries ? (
                      <div className="flex justify-center pb-2">
                        <Button variant="ghost" size="sm" onClick={() => void handleLoadMore()} disabled={isLoadingMore}>
                          {isLoadingMore ? (
                            <>
                              <Loader2 size={16} className="mr-1 animate-spin" />
                              {copy.loadingMore}
                            </>
                          ) : (
                            sourceFilter === "generated" ? copy.loadMoreGenerated : copy.loadMore
                          )}
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>

              {allowMultiUpload ? (
                <div className="ui-helper-text rounded-xl border border-[var(--border)] bg-[var(--panel-soft)] px-3 py-2">
                  {copy.multiSelection(selectedEntries.length, normalizedMaxUploadCount)}
                </div>
              ) : null}

            </>
          ) : tab === "subjects" && enableSubjects ? (
            <Suspense fallback={<div className="ui-empty-copy flex min-h-[300px] items-center justify-center"><Loader2 size={24} className="animate-spin" /></div>}>
              <SubjectLibrarySelector onSelect={handleSelectSubject} allowedTypes={permittedTypes}
                />
            </Suspense>
          ) : (
            <div className="group flex flex-1 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--panel-soft)] p-8 text-center transition-colors hover:bg-[var(--panel-soft)]/80">
              <input
                ref={uploadInputRef}
                type="file"
                className="hidden"
                accept={accept}
                multiple={allowMultiUpload && (normalizedMaxUploadCount === null || normalizedMaxUploadCount > 1)}
                onChange={handleFileChange}
                disabled={uploading || !uploadAccess.canUpload || permittedTypes.length === 0}
              />
              {uploading ? (
                <div className="flex flex-col items-center gap-4">
                  <Loader2 size={48} className="animate-spin text-[var(--primary)]" />
                  <div className="space-y-1">
                    <p className="text-lg font-medium">{copy.uploading}</p>
                    <p className="ui-empty-copy text-sm">
                      {effectivePersistUploadToLibrary ? copy.uploadToLibrary : copy.uploadToEditor}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className={`flex h-full w-full flex-col items-center justify-center gap-4 ${uploadAccess.canUpload ? "cursor-pointer" : "cursor-not-allowed"}`}
                  aria-disabled={!uploadAccess.canUpload}
                  onClick={() => { if (!getUploadDeniedMessage()) uploadInputRef.current?.click(); }}
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--primary)]/10 text-[var(--primary)] transition-transform group-hover:scale-110">
                    <Upload size={32} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-lg font-medium">{copy.chooseLocalFile}</p>
                    {uploadAccess.message ? <p className="ui-helper-text text-sm" role="status">{uploadAccess.message}</p> : null}
                    <p className="ui-empty-copy text-sm">
                      {copy.uploadSupport(
                        uploadTypeLabel,
                        allowMultiUpload ? normalizedMaxUploadCount : null
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {combinedError && combinedError !== uploadAccess.message ? <div className="px-4 pb-2 text-sm text-red-500">{combinedError}</div> : null}

        {allowMultiUpload ? (
          selectedEntries.length > 0 ? (
            <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] bg-[var(--panel-soft)] p-4 animate-in slide-in-from-bottom-4 duration-200">
              <div className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden">
                <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-black">
                  <MediaSurface
                    kind={selectedEntries[0]?.type || "image"}
                    url={selectedEntries[0]?.url || ""}
                    posterUrl={selectedEntries[0]?.posterUrl || selectedEntries[0]?.url || ""}
                    className="h-full w-full"
                    videoIcon={<Film size={20} />}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{copy.selectedCount(selectedEntries.length)}</p>
                  <p className="ui-helper-text">
                    {copy.selectedSummary(selectedEntries[0]?.title || "", selectedEntries.length)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setSelectedEntries([])}>
                  {copy.clear}
                </Button>
                <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => void commitSelection()}>
                  <Check size={16} className="mr-1" />
                  {copy.confirm}
                </Button>
              </div>
            </div>
          ) : null
        ) : previewEntry ? (
          <div className="flex items-center justify-between gap-4 border-t border-[var(--border)] bg-[var(--panel-soft)] p-4 animate-in slide-in-from-bottom-4 duration-200">
            <div className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden">
              <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-black">
                <MediaSurface
                  kind={previewEntry.type}
                  url={previewEntry.url}
                  posterUrl={previewEntry.posterUrl || previewEntry.url}
                  className="h-full w-full"
                  videoIcon={<Film size={20} />}
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{previewEntry.title}</p>
                <p className="ui-helper-text">{copy.mediaTypes[previewEntry.type]}</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="ghost" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setPreviewEntry(null)}>
                {copy.cancel}
              </Button>
              <Button variant="primary" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => void handleSelectEntry(previewEntry)}>
                <Check size={16} className="mr-1" />
                {copy.confirm}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return typeof document === "undefined" ? selector : createPortal(selector, document.body);
}

function resolveAssetType(asset: AssetItem): "image" | "video" | "audio" {
  const raw = String(asset.type || "").trim().toLowerCase();
  if (raw === "video" || raw === "audio") {
    return raw;
  }
  return "image";
}
