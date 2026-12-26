import type { GenerationCatalog } from "./generation";
import type { UploadAccessCopy } from "./uploadAccess";

export type AssetCenterCatalog = {
  dateLocale: string;
  filters: {
    types: Record<"all" | "image" | "video" | "audio", string>;
    sources: Record<"all" | "uploaded" | "generated", string>;
    favorites: Record<"all" | "favorited", string>;
  };
  controls: {
    searchPlaceholder: string;
    search: string;
    upload: string;
    uploading: string;
    batch: string;
    exitBatch: string;
    refresh: { idle: string; refreshing: string; refreshed: string };
  };
  selection: {
    selected: string;
    selectLoaded: string;
    clear: string;
    download: string;
    downloading: string;
    delete: string;
    deleting: string;
    exit: string;
    hint: string;
  };
  states: {
    empty: string;
    loadingMore: string;
  };
  card: GenerationCatalog["taskPreview"]["previewCard"] & {
    previewWaiting: string;
    retryPreview: string;
  };
  preview: {
    showInspirationShare: boolean;
    preserveConfiguredLabels: boolean;
    sourceUploaded: string;
    sourceGenerated: string;
    createdBy: string;
    uploadedBy: string;
    saved: string;
    copiedPrompt: string;
    copyPrompt: string;
    shared: string;
    share: string;
    shareAction: string;
    save: string;
    unsave: string;
    download: string;
    delete: string;
    generatedTitle: string;
    assetTitle: string;
    generatedSubtitle: string;
    assetSubtitle: string;
    close: string;
    emptyPreview: string;
    referencesTitle: string;
    assetReferencesTitle: string;
    generatedReferencesEmpty: string;
    assetReferencesEmpty: string;
    promptTitle: string;
    outputInfoTitle: string;
    assetInfoTitle: string;
    generatedPromptEmpty: string;
    assetInfoEmpty: string;
    referenceLabels: Record<
      "image" | "video" | "audio" | "input" | "storyboard" | "imageGroup" | "firstFrame" | "lastFrame" | "element",
      string
    >;
    info: Record<"name" | "type" | "mime" | "size" | "created" | "lastUsed", string>;
  };
  feedback: {
    uploadAccess: UploadAccessCopy;
    preserveServerMessages: boolean;
    errorFallback: string;
    cancel: string;
    confirmDelete: string;
    confirmDeleteLinked: string;
    subjectDeleteDescription: (names: readonly string[], associationCount: number, truncated: boolean) => string;
    deletePreviewFailed: string;
    deleteReferencesChanged: string;
    deleteTitle: string;
    deleteDescription: (name: string) => string;
    deleted: string;
    batchDeleteTitle: string;
    batchDeleteDescription: (count: number) => string;
    batchDeleted: (count: number) => string;
    batchDeleteFailed: string;
    batchDownloaded: (count: number) => string;
    batchDownloadFailed: string;
    uploadSucceeded: (count: number) => string;
    workspaceDownloadUnavailable: string;
    downloadFailed: string;
    saved: string;
    unsaved: string;
    saveFailed: string;
  };
};
