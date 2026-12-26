import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { XYPosition } from "@xyflow/react";
import { addCanvasNode } from "../canvasState";
import type {
  AddCanvasNodeInput,
  CanvasMediaType,
  CanvasSnapshot
} from "../types";
import type { CanvasCatalog } from "../../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { canvasMediaPreviewPatch, type CanvasMediaPreviewSource } from "../canvasMediaPreview";

export type CanvasAssetSelection = CanvasMediaPreviewSource & {
  id: string;
  type: string;
  url?: string | null;
  title?: string | null;
  publicUrl?: string | null;
  thumbnailUrl?: string | null;
  originalName?: string | null;
  assetId?: string | null;
  size?: number | null;
  durationSeconds?: number | null;
  mediaWidth?: number | null;
  mediaHeight?: number | null;
  aspectRatio?: string | null;
  source?: string | null;
  canvasNodeId?: string | null;
  taskId?: string | null;
  mediaId?: string | null;
};

export type CanvasAssetNodeInput = Omit<AddCanvasNodeInput, "position">;

export type UseCanvasAssetActionsOptions = {
  setSnapshot: Dispatch<SetStateAction<CanvasSnapshot>>;
  getPosition?: (snapshot: CanvasSnapshot) => XYPosition;
  catalog?: CanvasCatalog;
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function normalizePositiveNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resolveMediaType(type: string): CanvasMediaType {
  return type === "video" || type === "audio" ? type : "image";
}

function resolveAssetUrl(asset: CanvasAssetSelection) {
  return (
    normalizeString(asset.url) ||
    normalizeString(asset.publicUrl) ||
    normalizeString(asset.thumbnailUrl)
  );
}

function resolveAssetSource(asset: CanvasAssetSelection) {
  return normalizeString(asset.source) || "asset";
}

function getDefaultAssetPosition(snapshot: CanvasSnapshot): XYPosition {
  const offset = snapshot.nodes.length * 36;
  return { x: 220 + offset, y: 180 + offset };
}

export function buildCanvasNodeInputFromAsset(
  asset: CanvasAssetSelection,
  catalog: CanvasCatalog = defaultCanvasCatalog
): CanvasAssetNodeInput {
  const mediaType = resolveMediaType(normalizeString(asset.type));
  const mediaUrl = resolveAssetUrl(asset);
  const source = resolveAssetSource(asset);
  const mediaId = normalizeString(asset.mediaId);
  const explicitAssetId = normalizeString(asset.assetId);
  const assetId = explicitAssetId || (
    source === "asset" || source === "upload" || source === "generated"
      ? normalizeString(asset.id)
      : ""
  );
  const mediaWidth = normalizePositiveNumber(asset.mediaWidth);
  const mediaHeight = normalizePositiveNumber(asset.mediaHeight);
  const aspectRatio = normalizeString(asset.aspectRatio);
  const shouldUseAssetTitle = source !== "generated";
  const title =
    (shouldUseAssetTitle ? normalizeString(asset.title) : "") ||
    normalizeString(asset.originalName) ||
    catalog.workspace.assetNotices.defaultTitles[mediaType];

  return {
    kind: mediaType,
    title,
    data: {
      assetId,
      mediaUrl,
      ...canvasMediaPreviewPatch(asset, mediaUrl, mediaType),
      mediaType,
      canvasRole: "reference",
      source,
      status: mediaUrl ? "success" : "idle",
      ...(mediaId ? { mediaId, media_id: mediaId } : {}),
      ...(normalizeString(asset.taskId) ? { taskId: normalizeString(asset.taskId) } : {}),
      ...(normalizeString(asset.originalName) ? { originalName: normalizeString(asset.originalName) } : {}),
      ...(typeof asset.size === "number" ? { size: asset.size } : {}),
      ...(typeof asset.durationSeconds === "number" ? { durationSeconds: asset.durationSeconds } : {}),
      ...(mediaWidth ? { mediaWidth } : {}),
      ...(mediaHeight ? { mediaHeight } : {}),
      ...(aspectRatio ? { aspectRatio } : {})
    }
  };
}

export function addCanvasAssetNode(
  snapshot: CanvasSnapshot,
  asset: CanvasAssetSelection,
  position: XYPosition,
  catalog: CanvasCatalog = defaultCanvasCatalog
): CanvasSnapshot {
  return addCanvasNode(snapshot, {
    ...buildCanvasNodeInputFromAsset(asset, catalog),
    position
  });
}

export function useCanvasAssetActions({
  setSnapshot,
  getPosition = getDefaultAssetPosition,
  catalog = defaultCanvasCatalog
}: UseCanvasAssetActionsOptions) {
  const addAssetToCanvas = useCallback((asset: CanvasAssetSelection) => {
    setSnapshot((current) => addCanvasAssetNode(current, asset, getPosition(current), catalog));
  }, [catalog, getPosition, setSnapshot]);

  return {
    addAssetToCanvas
  };
}
