import type { CanvasNode, CanvasNodeData } from "./types";

export const CANVAS_MEDIA_FRAME_WIDTHS = { audio: 300, landscape: 380, portrait: 272, square: 320 };
const positive = (value: unknown) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;

export type CanvasMeasuredMediaGeometry = {
  identity: string;
  width: number;
  height: number;
  // Preview dimensions describe only the displayed ratio, never original pixels.
  source: "original" | "preview";
};
const measuredMediaGeometry = new Map<string, CanvasMeasuredMediaGeometry>();
const MAX_MEASURED_MEDIA_GEOMETRY = 512;
type CanvasMediaGeometrySource = Pick<CanvasNodeData, "kind" | "mediaType" | "assetId" | "mediaId" | "media_id"> & {
  cropRegion?: unknown;
  renderedCropRegion?: unknown;
  annotationStrokes?: unknown;
  annotationRects?: unknown;
  annotationTexts?: unknown;
};

/** Signed resources and preview variants are deliveries of the same immutable
 * Asset. URL-only media deliberately keeps its complete URL as its identity. */
export function resolveCanvasMediaGeometryIdentity(data: CanvasMediaGeometrySource, mediaUrl: string) {
  const assetId = String(data.assetId || "").trim();
  const mediaId = String(data.mediaId || data.media_id || "").trim();
  const crop = data.cropRegion as { x?: number; y?: number; width?: number; height?: number } | undefined;
  const cropIdentity = crop && !(crop.x === 0 && crop.y === 0 && crop.width === 1 && crop.height === 1) ? crop : null;
  return {
    key: JSON.stringify([data.mediaType || data.kind, assetId ? ["asset", assetId] : mediaId ? ["media", mediaId] : ["url", mediaUrl],
      cropIdentity, data.renderedCropRegion || null,
      data.annotationStrokes || null, data.annotationRects || null, data.annotationTexts || null]),
    cacheable: Boolean(assetId || mediaId)
  };
}

export function readCanvasMeasuredMediaGeometry(identity: { key: string; cacheable: boolean }) {
  return identity.cacheable ? measuredMediaGeometry.get(identity.key) : undefined;
}

export function rememberCanvasMeasuredMediaGeometry(identity: { key: string; cacheable: boolean }, geometry: CanvasMeasuredMediaGeometry) {
  if (!identity.cacheable) return;
  const previous = measuredMediaGeometry.get(identity.key);
  if (previous?.source === "original" && geometry.source === "preview") return;
  measuredMediaGeometry.delete(identity.key);
  measuredMediaGeometry.set(identity.key, geometry);
  if (measuredMediaGeometry.size > MAX_MEASURED_MEDIA_GEOMETRY) {
    measuredMediaGeometry.delete(measuredMediaGeometry.keys().next().value!);
  }
}

export function resolveStoredCanvasMediaDimensions(data: CanvasNodeData) {
  const width = positive(data.mediaWidth) || positive(data.width) || positive(data.videoWidth);
  const height = positive(data.mediaHeight) || positive(data.height) || positive(data.videoHeight);
  if (width && height) return { width, height };
  const ratio = String(data.aspectRatio || "").trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/u);
  return ratio ? { width: positive(ratio[1]), height: positive(ratio[2]) } : { width: 0, height: 0 };
}

export function getCanvasVisualMediaFrameSize(dimensions: { width: number; height: number }) {
  const hasDimensions = dimensions.width > 0 && dimensions.height > 0;
  const ratio = hasDimensions ? dimensions.width / dimensions.height : 16 / 9;
  let width = ratio < .78 ? CANVAS_MEDIA_FRAME_WIDTHS.portrait : ratio < 1.18 ? CANVAS_MEDIA_FRAME_WIDTHS.square
    : ratio < 1.7 ? 360 : CANVAS_MEDIA_FRAME_WIDTHS.landscape;
  if (width / ratio > 520) width = Math.max(180, Math.round(520 * ratio));
  return { width, height: Math.max(1, Math.round(width / ratio)) };
}

export function getCanvasMediaNodeLayoutSize(node: CanvasNode) {
  const frame = getCanvasVisualMediaFrameSize(resolveStoredCanvasMediaDimensions(node.data));
  // DOM measurements are authoritative. Before measurement, reserve the actual
  // ratio-dependent frame plus its title/border area rather than a flat card.
  return { width: positive(node.measured?.width) || positive(node.width) || positive(node.initialWidth) || frame.width,
    height: positive(node.measured?.height) || positive(node.height) || positive(node.initialHeight) || frame.height + 22 };
}
