import type { V2AssetAccess } from "./v2-asset-client";

/** These URLs are already authorized and signed. Never derive transform query parameters. */
export function v2AssetPreviewFields(access: Pick<V2AssetAccess, "url" | "posterUrl" | "playbackUrl" | "previewVariants" | "previewPending">, mediaType: string) {
  if (mediaType === "audio") return { publicUrl: access.url, thumbnailUrl: access.url };
  const first = access.previewVariants?.[0];
  return { publicUrl: access.url, thumbnailUrl: access.posterUrl ?? first?.url ?? access.url,
    ...(access.previewPending === true ? { previewPending: true } : {}),
    ...(first ? { thumbnailWidth: first.width, thumbnailHeight: first.height } : {}),
    ...(access.posterUrl ? { posterUrl: access.posterUrl } : {}),
    ...(mediaType === "video" && access.playbackUrl ? { playbackUrl: access.playbackUrl } : {}),
    ...(access.previewVariants?.length ? { previewVariants: access.previewVariants } : {}) };
}
