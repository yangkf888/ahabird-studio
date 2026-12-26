export type AssetType = "image" | "video" | "audio";

export type AssetUsage = Readonly<{
  usedBytes?: number;
  totalBytes?: number;
  assetsBytes?: number;
  outputsBytes?: number;
  reservedBytes?: number;
}>;

export type AssetWorkspaceCapabilities = Readonly<{
  batchDownload: boolean;
  favoriteFilter: boolean;
  protect: boolean;
}>;

export type AssetItem = {
  id: string;
  type: AssetType | string;
  mimeType?: string | null;
  size?: number | null;
  originalName?: string | null;
  publicUrl?: string | null;
  thumbnailUrl?: string | null;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
  posterUrl?: string;
  playbackUrl?: string;
  previewVariants?: Array<{ url: string; width: number; height: number }>;
  previewPending?: boolean;
  previewUnavailable?: boolean;
  previewWaiting?: boolean;
  source?: string | null;
  sourceCategory?: AssetSourceFilter | null;
  storagePinned?: boolean | null;
  createdAt?: string | null;
  lastUsedAt?: string | null;
  taskSnapshot?: import("../tasks/types").WorkspaceTask | null;
  taskId?: string | null;
  mediaId?: string | null;
};

export type AssetListResponse = {
  items?: AssetItem[];
  page?: number;
  limit?: number;
  totalPages?: number;
  total?: number;
  hasMore?: boolean;
  usage?: AssetUsage;
};

export type BatchDeleteResponse = {
  success?: boolean;
  deletedCount?: number;
};

export type AssetUploadOptions = Readonly<{
  persistToLibrary?: boolean;
  // Only consumers that can retain the durable Asset ID and resolve their own preview opt in.
  deferPreview?: boolean;
}>;

export type AssetUploadResponse = {
  success?: boolean;
  url?: string;
  fileUrl?: string;
  assetId?: string | null;
  type?: string | null;
  thumbnailUrl?: string | null;
  error?: string;
  message?: string;
  asset?: AssetItem | null;
};

export type AssetUseResponse = {
  success?: boolean;
  asset?: AssetItem | null;
};

export type PreviewState = {
  url: string;
  kind: "image" | "video" | "audio";
  title: string;
};
export type AssetSourceFilter = "all" | "uploaded" | "generated";
export type AssetFavoriteFilter = "all" | "favorited";

export type LibraryTypeFilter = "all" | "image" | "video" | "audio";

export type WorkspaceFeedResponse = {
  tasks?: import("../tasks/types").WorkspaceTask[];
  hasMore?: boolean;
  nextCursor?: string | null;
  limit?: number;
  windowStartedAt?: string | null;
  hasActiveTasks?: boolean;
};
