import type { XYPosition } from "@xyflow/react";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import { connectCanvasNodes, type CanvasConnectionOptions } from "./canvasConnections";
import { addCanvasNode } from "./canvasState";
import type { CanvasImageCropRegion } from "./canvasImageCrop";
import type { CanvasEdge, CanvasNode, CanvasNodeData, CanvasNodeKind, CanvasSnapshot } from "./types";

export type CanvasImageShortcutActionId =
  | "describe"
  | "panorama-720"
  | "grid-split"
  | "crop"
  | "annotate";

export type CanvasImageShortcutAction = {
  id: CanvasImageShortcutActionId;
  label: string;
  title: string;
  targetKind?: CanvasNodeKind;
};

export type ApplyCanvasImageShortcutInput = {
  actionId: CanvasImageShortcutActionId;
  sourceNodeId: string;
  targetNodeId: string;
  targetTitle: string;
  targetPosition: XYPosition;
  initialData?: Partial<CanvasNodeData>;
  connectionOptions?: CanvasConnectionOptions;
  catalog?: CanvasCatalog;
};

export type CanvasImageMarkupPoint = {
  x: number;
  y: number;
};

export type CanvasImageMarkupStroke = {
  id: string;
  color: string;
  size: number;
  points: CanvasImageMarkupPoint[];
};

export type CanvasImageMarkupRect = {
  id: string;
  color: string;
  size: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CanvasImageMarkupText = {
  id: string;
  color: string;
  size: number;
  x: number;
  y: number;
  text: string;
};

export type CanvasImageMarkupImageDimensions = {
  width: number;
  height: number;
};

export type CanvasImageCropImageDimensions = {
  width: number;
  height: number;
};

export type ApplyCanvasImageGridSplitInput = {
  sourceNodeId: string;
  rows: number;
  cols: number;
  originPosition: XYPosition;
  idFactory?: (index: number, row: number, col: number) => string;
  titleFactory?: (sourceNode: CanvasNode, row: number, col: number) => string;
  renderedTiles?: Array<{
    url: string;
    assetId?: string;
    width: number;
    height: number;
  }>;
  pendingLabel?: string;
};

export type ApplyCanvasImageAnnotationInput = {
  sourceNodeId: string;
  targetNodeId: string;
  targetTitle: string;
  targetPosition: XYPosition;
  strokes: CanvasImageMarkupStroke[];
  rects?: CanvasImageMarkupRect[];
  texts?: CanvasImageMarkupText[];
  annotationUrl?: string;
  assetId?: string;
  imageDimensions?: CanvasImageMarkupImageDimensions;
  pendingLabel?: string;
};

export type ApplyCanvasImageCropInput = {
  sourceNodeId: string;
  targetNodeId: string;
  targetTitle: string;
  targetPosition: XYPosition;
  cropRegion: CanvasImageCropRegion;
  croppedImageUrl?: string;
  assetId?: string;
  imageDimensions?: CanvasImageCropImageDimensions;
  pendingLabel?: string;
};

const imageShortcutActions: CanvasImageShortcutAction[] = [
  {
    id: "describe",
    label: "反推",
    title: "反推提示词",
    targetKind: "text"
  },
  {
    id: "panorama-720",
    label: "720° 全景",
    title: "生成 720° VR 全景图",
    targetKind: "image"
  },
  {
    id: "grid-split",
    label: "宫格切分",
    title: "宫格切分"
  },
  {
    id: "crop",
    label: "裁剪",
    title: "裁剪"
  },
  {
    id: "annotate",
    label: "标注",
    title: "标注/画笔涂抹"
  }
];

const imageShortcutPrompts: Record<CanvasImageShortcutActionId, string> = {
  describe:
    "请分析连接的图片，反推一段可直接用于 AI 图像或视频生成的中文提示词，包含主体、场景、构图、光线、风格和关键细节。",
  "panorama-720": "保持参考图中的场景、角色与美术风格一致。",
  "grid-split": "",
  crop: "",
  annotate: ""
};

const canvasImageGridTileXGap = 420;
const canvasImageGridTileYGap = 260;

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function readPositiveMediaNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function hasReadyImageMedia(data: CanvasNodeData | null | undefined) {
  if (!data) {
    return false;
  }

  const kind = normalizeString(data.kind);
  const mediaType = normalizeString(data.mediaType || data.kind);
  const mediaUrl = normalizeString(data.mediaUrl || data.sourceUrl || data.downloadUrl);
  const status = normalizeString(data.status);

  return kind === "image" && mediaType === "image" && Boolean(mediaUrl) && status !== "queued" && status !== "running";
}

export function getCanvasImageShortcutActions(data: CanvasNodeData | null | undefined): CanvasImageShortcutAction[] {
  return hasReadyImageMedia(data) && !data?.panorama720 ? imageShortcutActions : [];
}

export function getCanvasImageShortcutAction(actionId: CanvasImageShortcutActionId) {
  return imageShortcutActions.find((action) => action.id === actionId) || null;
}

function resolveSourceImageUrl(data: CanvasNodeData): string {
  return normalizeString(data.mediaUrl || data.sourceUrl || data.downloadUrl);
}

function createDerivedCanvasImageEdge(sourceNodeId: string, targetNodeId: string): CanvasEdge {
  return {
    id: `edge-${sourceNodeId}-source-${targetNodeId}-target`,
    source: sourceNodeId,
    sourceHandle: "source",
    target: targetNodeId,
    targetHandle: "target",
    type: "canvasBezier",
    className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
    data: {
      canvasConnection: true,
      sourceKind: "image",
      targetKind: "image",
      sourceMediaType: "image"
    }
  };
}

function appendDerivedCanvasImageEdge(snapshot: CanvasSnapshot, sourceNodeId: string, targetNodeId: string) {
  const edge = createDerivedCanvasImageEdge(sourceNodeId, targetNodeId);
  if (snapshot.edges.some((item) => item.id === edge.id)) {
    return snapshot;
  }

  return {
    ...snapshot,
    edges: [...snapshot.edges, edge]
  };
}

function upsertDerivedCanvasImageNode(
  snapshot: CanvasSnapshot,
  input: {
    id: string;
    title: string;
    position: XYPosition;
    data: Omit<Partial<CanvasNodeData>, "kind" | "title">;
  }
): CanvasSnapshot {
  if (!snapshot.nodes.some((node) => node.id === input.id)) {
    return addCanvasNode(snapshot, {
      id: input.id,
      kind: "image",
      title: input.title,
      position: input.position,
      data: input.data
    });
  }

  return {
    ...snapshot,
    nodes: snapshot.nodes.map((node) =>
      node.id === input.id
        ? {
            ...node,
            position: input.position,
            data: {
              kind: "image" as const,
              title: input.title,
              ...input.data
            }
          }
        : node
    ),
    updatedAt: new Date().toISOString()
  };
}

function escapeSvgText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildCanvasImageAnnotationSvgDataUrl(
  sourceUrl: string,
  strokes: CanvasImageMarkupStroke[],
  rects: CanvasImageMarkupRect[] = [],
  texts: CanvasImageMarkupText[] = []
): string {
  const strokePaths = strokes
    .filter((stroke) => stroke.points.length > 0)
    .map((stroke) => {
      const color = escapeSvgText(stroke.color || "#ff2d2d");
      const width = Math.max(1, Math.min(96, Number(stroke.size) || 18));
      const points = stroke.points.map((point) => ({
        x: Math.round(clamp01(point.x) * 1000),
        y: Math.round(clamp01(point.y) * 1000)
      }));
      const pathData = points
        .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
        .join(" ");

      return `<path d="${pathData}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>`;
    })
    .join("");
  const rectNodes = rects
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => {
      const color = escapeSvgText(rect.color || "#ff2d2d");
      const width = Math.max(1, Math.min(96, Number(rect.size) || 18));
      return `<rect x="${Math.round(clamp01(rect.x) * 1000)}" y="${Math.round(clamp01(rect.y) * 1000)}" width="${Math.round(clamp01(rect.width) * 1000)}" height="${Math.round(clamp01(rect.height) * 1000)}" fill="none" stroke="${color}" stroke-width="${width}" opacity="0.9"/>`;
    })
    .join("");
  const textNodes = texts
    .filter((item) => normalizeString(item.text))
    .map((item) => {
      const color = escapeSvgText(item.color || "#ff2d2d");
      const size = Math.max(12, Math.min(120, (Number(item.size) || 18) * 2));
      return `<text x="${Math.round(clamp01(item.x) * 1000)}" y="${Math.round(clamp01(item.y) * 1000)}" fill="${color}" font-size="${size}" font-weight="700" font-family="sans-serif" dominant-baseline="middle">${escapeSvgText(item.text)}</text>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><image href="${escapeSvgText(sourceUrl)}" x="0" y="0" width="1000" height="1000" preserveAspectRatio="none"/>${strokePaths}${rectNodes}${textNodes}</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function applyCanvasImageShortcut(
  snapshot: CanvasSnapshot,
  input: ApplyCanvasImageShortcutInput
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  const action = getCanvasImageShortcutAction(input.actionId);
  if (!sourceNode || !action?.targetKind || !hasReadyImageMedia(sourceNode.data)) {
    return snapshot;
  }

  const withNode = addCanvasNode(snapshot, {
    id: input.targetNodeId,
    kind: action.targetKind,
    title: input.targetTitle,
    position: input.targetPosition,
    data: {
      ...input.initialData,
      prompt: input.catalog?.mediaNode.imageTools.prompts[action.id] ?? imageShortcutPrompts[action.id],
      createdFromNodeIds: [input.sourceNodeId],
      imageShortcutIntent: action.id
    }
  });

  return connectCanvasNodes(
    withNode,
    {
      source: input.sourceNodeId,
      sourceHandle: "source",
      target: input.targetNodeId,
      targetHandle: "target"
    },
    input.connectionOptions
  );
}

export function applyCanvasImageGridSplit(
  snapshot: CanvasSnapshot,
  input: ApplyCanvasImageGridSplitInput
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  if (!sourceNode || !hasReadyImageMedia(sourceNode.data)) {
    return snapshot;
  }

  const rows = Math.max(1, Math.min(6, Math.floor(input.rows)));
  const cols = Math.max(1, Math.min(6, Math.floor(input.cols)));
  const sourceUrl = resolveSourceImageUrl(sourceNode.data);
  const sourceTitle = normalizeString(sourceNode.data.title) || "Image";
  const pendingLabel = normalizeString(input.pendingLabel);
  let next = snapshot;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const renderedTile = input.renderedTiles?.[index];
      const renderedTileUrl = normalizeString(renderedTile?.url);
      const targetNodeId = input.idFactory?.(index, row, col) || `image-grid-${Date.now().toString(36)}-${index}`;
      next = upsertDerivedCanvasImageNode(next, {
        id: targetNodeId,
        title: input.titleFactory?.(sourceNode, row, col) || `${sourceTitle} ${row + 1}-${col + 1}`,
        position: {
          x: input.originPosition.x + col * canvasImageGridTileXGap,
          y: input.originPosition.y + row * canvasImageGridTileYGap
        },
        data: pendingLabel
          ? {
              mediaType: "image",
              sourceUrl,
              source: "grid-split",
              canvasRole: "reference",
              status: "running",
              progressLabel: pendingLabel,
              sourceImageNodeId: sourceNode.id,
              createdFromNodeIds: [sourceNode.id]
            }
          : {
          mediaType: "image",
          mediaUrl: renderedTileUrl || sourceUrl,
          sourceUrl,
          downloadUrl: renderedTileUrl || normalizeString(sourceNode.data.downloadUrl) || sourceUrl,
          assetId: normalizeString(renderedTile?.assetId),
          source: "grid-split",
          canvasRole: "reference",
          status: "success",
          sourceImageNodeId: sourceNode.id,
          createdFromNodeIds: [sourceNode.id],
          ...(renderedTileUrl
            ? {
                renderedCropRegion: {
                  x: col / cols,
                  y: row / rows,
                  width: 1 / cols,
                  height: 1 / rows,
                  row,
                  col,
                  rows,
                  cols
                },
                mediaWidth: renderedTile?.width,
                mediaHeight: renderedTile?.height
              }
            : {
                cropRegion: {
                  x: col / cols,
                  y: row / rows,
                  width: 1 / cols,
                  height: 1 / rows,
                  row,
                  col,
                  rows,
                  cols
                }
              })
          }
      });
      next = appendDerivedCanvasImageEdge(next, sourceNode.id, targetNodeId);
    }
  }

  return next;
}

export function applyCanvasImageAnnotation(
  snapshot: CanvasSnapshot,
  input: ApplyCanvasImageAnnotationInput
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  if (!sourceNode || !hasReadyImageMedia(sourceNode.data)) {
    return snapshot;
  }

  const sourceUrl = resolveSourceImageUrl(sourceNode.data);
  const pendingLabel = normalizeString(input.pendingLabel);
  const rects = input.rects || [];
  const texts = input.texts || [];
  const annotationUrl = pendingLabel
    ? ""
    : normalizeString(input.annotationUrl) ||
      buildCanvasImageAnnotationSvgDataUrl(sourceUrl, input.strokes, rects, texts);
  const imageWidth = readPositiveMediaNumber(input.imageDimensions?.width);
  const imageHeight = readPositiveMediaNumber(input.imageDimensions?.height);
  const withNode = upsertDerivedCanvasImageNode(snapshot, {
    id: input.targetNodeId,
    title: input.targetTitle,
    position: input.targetPosition,
    data: pendingLabel
      ? {
          mediaType: "image",
          sourceUrl,
          source: "annotation",
          canvasRole: "reference",
          status: "running",
          progressLabel: pendingLabel,
          sourceImageNodeId: sourceNode.id,
          createdFromNodeIds: [sourceNode.id],
          annotationStrokes: input.strokes,
          annotationRects: rects,
          annotationTexts: texts
        }
      : {
      mediaType: "image",
      mediaUrl: annotationUrl,
      sourceUrl,
      downloadUrl: annotationUrl,
      assetId: normalizeString(input.assetId),
      source: "annotation",
      canvasRole: "reference",
      status: "success",
      sourceImageNodeId: sourceNode.id,
      createdFromNodeIds: [sourceNode.id],
      annotationStrokes: input.strokes,
      annotationRects: rects,
      annotationTexts: texts,
      ...(imageWidth && imageHeight
        ? {
            mediaWidth: imageWidth,
            mediaHeight: imageHeight
          }
        : {})
      }
  });

  return appendDerivedCanvasImageEdge(withNode, sourceNode.id, input.targetNodeId);
}

export function applyCanvasImageCrop(
  snapshot: CanvasSnapshot,
  input: ApplyCanvasImageCropInput
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  if (!sourceNode || !hasReadyImageMedia(sourceNode.data)) {
    return snapshot;
  }

  const sourceUrl = resolveSourceImageUrl(sourceNode.data);
  const pendingLabel = normalizeString(input.pendingLabel);
  const croppedImageUrl = normalizeString(input.croppedImageUrl);
  const imageWidth = readPositiveMediaNumber(input.imageDimensions?.width);
  const imageHeight = readPositiveMediaNumber(input.imageDimensions?.height);
  const mediaUrl = pendingLabel ? "" : croppedImageUrl || sourceUrl;
  const withNode = upsertDerivedCanvasImageNode(snapshot, {
    id: input.targetNodeId,
    title: input.targetTitle,
    position: input.targetPosition,
    data: pendingLabel
      ? {
          mediaType: "image",
          sourceUrl,
          source: "crop",
          canvasRole: "reference",
          status: "running",
          progressLabel: pendingLabel,
          sourceImageNodeId: sourceNode.id,
          createdFromNodeIds: [sourceNode.id],
          renderedCropRegion: input.cropRegion
        }
      : {
      mediaType: "image",
      mediaUrl,
      sourceUrl,
      downloadUrl: croppedImageUrl || normalizeString(sourceNode.data.downloadUrl) || sourceUrl,
      assetId: normalizeString(input.assetId),
      source: "crop",
      canvasRole: "reference",
      status: "success",
      sourceImageNodeId: sourceNode.id,
      createdFromNodeIds: [sourceNode.id],
      ...(croppedImageUrl
        ? {
            renderedCropRegion: input.cropRegion
          }
        : {
            cropRegion: input.cropRegion
          }),
      ...(imageWidth && imageHeight
        ? {
            mediaWidth: imageWidth,
            mediaHeight: imageHeight
          }
        : {})
      }
  });

  return appendDerivedCanvasImageEdge(withNode, sourceNode.id, input.targetNodeId);
}
