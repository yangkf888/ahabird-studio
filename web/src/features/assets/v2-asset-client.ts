export const V2_ASSET_BATCH_LIMIT = 50;
export type V2AssetAccess = Readonly<{
  access: "view" | "download";
  url: string;
  expiresAt: string;
  posterUrl?: string;
  playbackUrl?: string;
  previewVariants?: Array<{ url: string; width: number; height: number }>;
  previewPending?: boolean;
}>;

export type V2AssetDeletionSubjectReference = Readonly<{
  id: string;
  name: string;
  type: "character" | "scene" | "prop" | "voice" | "other";
  source: "asset" | "local" | "storyboard";
  relation: "primary" | "voice";
}>;
export type V2AssetDeletionPreviewItem = Readonly<{
  assetId: string;
  subjectCount: number;
  subjects: readonly V2AssetDeletionSubjectReference[];
  truncated: boolean;
}>;
export type V2AssetDeletionPreviewResult = Readonly<{ items: readonly V2AssetDeletionPreviewItem[]; subjectReferencesFingerprint: string }>;
