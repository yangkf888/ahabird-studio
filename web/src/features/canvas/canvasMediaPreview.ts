import type { CanvasMediaType, CanvasNodeData } from "./types";

export type CanvasMediaPreviewSource = {
  thumbnailUrl?: string | null; thumbnailWidth?: number | null; thumbnailHeight?: number | null;
  posterUrl?: string | null; previewVariants?: readonly { url: string; width: number; height: number }[];
  playbackUrl?: string | null;
};
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

/** Accept only resources actually supplied by an authorized Asset response.
 * A thumbnail alias equal to the original URL provides no decode/network saving. */
export function canvasMediaPreviewPatch(source: CanvasMediaPreviewSource, originalUrl: string, type: CanvasMediaType): Partial<CanvasNodeData> {
  const thumbnail = text(source.thumbnailUrl), poster = text(source.posterUrl);
  const playback = type === "video" && originalUrl ? text(source.playbackUrl) : "";
  const variants = type === "audio" ? [] : (Array.isArray(source.previewVariants) ? source.previewVariants : []).filter(item => text(item?.url) &&
    text(item.url) !== originalUrl && positive(item.width) && positive(item.height)).map(item => ({ ...item, url: text(item.url) }));
  return {
    thumbnailUrl: type !== "audio" && thumbnail && thumbnail !== originalUrl ? thumbnail : undefined,
    thumbnailWidth: positive(source.thumbnailWidth) || undefined,
    thumbnailHeight: positive(source.thumbnailHeight) || undefined,
    posterUrl: type === "video" && poster && poster !== originalUrl ? poster : undefined,
    playbackUrl: playback && playback !== originalUrl ? playback : undefined,
    playbackSourceUrl: playback && playback !== originalUrl ? originalUrl : undefined,
    previewVariants: variants.length ? variants : undefined
  };
}

export function selectCanvasMediaPreview(data: CanvasNodeData, options: {
  width: number; height: number; zoom: number; pixelRatio: number; allowImageThumbnail?: boolean;
  failedUrls?: readonly string[]; measured?: { url: string; width: number; height: number };
}): { imageUrl: string; posterUrl: string } {
  const original = text(data.mediaUrl), type = data.mediaType ?? data.kind;
  if (type === "audio") return { imageUrl: original, posterUrl: "" };
  const failed = new Set(options.failedUrls ?? []), targetWidth = options.width * options.zoom * options.pixelRatio,
    targetHeight = options.height * options.zoom * options.pixelRatio;
  const localPoster = type === "video" && data.assetId && original === "/api/media/"+data.assetId
    ? "/api/posters/"+data.assetId : "";
  const thumbnail = text(data.thumbnailUrl), explicitPoster = text(data.posterUrl) || localPoster;
  const candidates = (Array.isArray(data.previewVariants) ? data.previewVariants : []).filter(item => text(item?.url) && item.url !== original && !failed.has(item.url) &&
    positive(item.width) && positive(item.height)).map(item => ({ ...item }));
  if (thumbnail && thumbnail !== original && !failed.has(thumbnail)) candidates.push({ url: thumbnail,
    width: positive(data.thumbnailWidth) || (options.measured?.url === thumbnail ? options.measured.width : 0),
    height: positive(data.thumbnailHeight) || (options.measured?.url === thumbnail ? options.measured.height : 0) });
  const adequate = candidates.filter(item => item.width >= targetWidth && item.height >= targetHeight)
    .sort((left, right) => left.width * left.height - right.width * right.height)[0];
  const unknown = candidates.find(item => !item.width || !item.height);
  const largest = [...candidates].sort((left, right) => right.width * right.height - left.width * left.height)[0];
  const candidate = adequate ?? unknown ?? (type === "video" ? largest : undefined);
  if (type === "video") return { imageUrl: original, posterUrl: explicitPoster && explicitPoster !== original && !failed.has(explicitPoster)
    ? explicitPoster : candidate?.url ?? "" };
  return { imageUrl: options.allowImageThumbnail === false ? original : candidate?.url ?? original, posterUrl: "" };
}
