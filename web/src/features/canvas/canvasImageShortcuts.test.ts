import { describe, expect, it } from "vitest";
import {
  applyCanvasImageAnnotation,
  applyCanvasImageCrop,
  applyCanvasImageGridSplit,
  applyCanvasImageShortcut,
  getCanvasImageShortcutActions
} from "./canvasImageShortcuts";
import canvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import type { CanvasSnapshot } from "./types";

const baseSnapshot = {
  version: 1,
  viewport: { x: 0, y: 0, zoom: 1 },
  updatedAt: "2026-05-21T00:00:00.000Z"
} satisfies Pick<CanvasSnapshot, "version" | "viewport" | "updatedAt">;

function createImageSourceSnapshot(): CanvasSnapshot {
  return {
    ...baseSnapshot,
    nodes: [
      {
        id: "source-image",
        type: "image",
        position: { x: 120, y: 160 },
        data: {
          kind: "image",
          title: "参考图",
          mediaType: "image",
          mediaUrl: "/media/reference.png",
          assetId: "asset-image",
          status: "success",
          canvasRole: "reference"
        }
      }
    ],
    edges: []
  };
}

describe("canvasImageShortcuts", () => {
  it("only exposes image shortcuts for ready image nodes with media", () => {
    expect(getCanvasImageShortcutActions({
      kind: "image",
      title: "图片",
      mediaType: "image",
      mediaUrl: "/media/image.png",
      status: "success"
    }).map((action) => action.id)).toEqual([
      "describe",
      "panorama-720",
      "grid-split",
      "crop",
      "annotate"
    ]);

    expect(getCanvasImageShortcutActions({
      kind: "image",
      title: "图片",
      mediaType: "image",
      status: "running"
    })).toEqual([]);

    expect(getCanvasImageShortcutActions({
      kind: "video",
      title: "视频",
      mediaType: "video",
      mediaUrl: "/media/video.mp4",
      status: "success"
    })).toEqual([]);
  });

  it("creates a prompt extraction text node connected to the source image", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageShortcut(snapshot, {
      actionId: "describe",
      sourceNodeId: "source-image",
      targetNodeId: "text-shortcut-1",
      targetTitle: "Text node 1",
      targetPosition: { x: 520, y: 160 },
      initialData: {}
    });
    const target = next.nodes.find((node) => node.id === "text-shortcut-1");

    expect(target).toMatchObject({
      id: "text-shortcut-1",
      type: "text",
      position: { x: 520, y: 160 },
      data: {
        kind: "text",
        title: "Text node 1",
        sourceMedia: [
          {
            nodeId: "source-image",
            mediaType: "image",
            url: "/media/reference.png",
            assetId: "asset-image",
            title: "参考图"
          }
        ],
        sourceMediaNodeIds: ["source-image"]
      }
    });
    expect(String(target?.data.prompt)).toContain("反推");
    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: "source-image",
      target: "text-shortcut-1",
      type: "canvasBezier",
      data: {
        canvasConnection: true,
        sourceKind: "image",
        targetKind: "text",
        sourceMediaType: "image"
      }
    });
    expect(next.nodes[0].data.mediaUrl).toBe("/media/reference.png");
  });

  it("uses the active catalog for system-created image shortcut prompts", () => {
    const next = applyCanvasImageShortcut(createImageSourceSnapshot(), {
      actionId: "describe",
      sourceNodeId: "source-image",
      targetNodeId: "text-shortcut-description",
      targetTitle: "文本节点",
      targetPosition: { x: 520, y: 160 },
      catalog: canvasCatalog
    });
    const prompt = String(next.nodes.find((node) => node.id === "text-shortcut-description")?.data.prompt || "");

    expect(prompt).toContain("请分析连接的图片");

  });

  it("splits an image into reference grid tiles without creating generation tasks", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageGridSplit(snapshot, {
      sourceNodeId: "source-image",
      rows: 2,
      cols: 2,
      idFactory: (index) => `tile-${index + 1}`,
      titleFactory: (_source, row, col) => `Tile ${row + 1}-${col + 1}`,
      originPosition: { x: 520, y: 160 }
    });
    const tiles = next.nodes.filter((node) => String(node.id).startsWith("tile-"));

    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toMatchObject({
      id: "tile-1",
      type: "image",
      position: { x: 520, y: 160 },
      data: {
        kind: "image",
        title: "Tile 1-1",
        mediaType: "image",
        mediaUrl: "/media/reference.png",
        source: "grid-split",
        canvasRole: "reference",
        status: "success",
        sourceImageNodeId: "source-image",
        cropRegion: {
          x: 0,
          y: 0,
          width: 0.5,
          height: 0.5,
          row: 0,
          col: 0,
          rows: 2,
          cols: 2
        }
      }
    });
    expect(tiles[3].data.cropRegion).toMatchObject({ x: 0.5, y: 0.5, row: 1, col: 1 });
    expect(next.edges.filter((edge) => edge.source === "source-image")).toHaveLength(4);
  });

  it("stores rendered grid tiles as standalone image assets instead of original-image crop metadata", () => {
    const next = applyCanvasImageGridSplit(createImageSourceSnapshot(), {
      sourceNodeId: "source-image",
      rows: 1,
      cols: 2,
      idFactory: (index) => `rendered-tile-${index + 1}`,
      originPosition: { x: 520, y: 160 },
      renderedTiles: [
        { url: "/media/tile-1.png", assetId: "tile-asset-1", width: 400, height: 600 },
        { url: "/media/tile-2.png", assetId: "tile-asset-2", width: 400, height: 600 }
      ]
    });
    const tiles = next.nodes.filter((node) => node.id.startsWith("rendered-tile-"));

    expect(tiles[0].data).toMatchObject({
      mediaUrl: "/media/tile-1.png",
      downloadUrl: "/media/tile-1.png",
      sourceUrl: "/media/reference.png",
      assetId: "tile-asset-1",
      mediaWidth: 400,
      mediaHeight: 600,
      renderedCropRegion: { x: 0, y: 0, width: 0.5, height: 1 }
    });
    expect(tiles[0].data.cropRegion).toBeUndefined();
    expect(tiles[1].data.mediaUrl).toBe("/media/tile-2.png");
  });

  it("creates blank grid progress nodes and replaces them in place with formal assets", () => {
    const pending = applyCanvasImageGridSplit(createImageSourceSnapshot(), {
      sourceNodeId: "source-image",
      rows: 1,
      cols: 2,
      idFactory: (index) => `pending-tile-${index + 1}`,
      originPosition: { x: 520, y: 160 },
      pendingLabel: "正在切分并保存 2 张图片到资产，请稍候…"
    });
    const pendingTiles = pending.nodes.filter((node) => node.id.startsWith("pending-tile-"));

    expect(pendingTiles).toHaveLength(2);
    expect(pendingTiles.every((node) => node.data.status === "running")).toBe(true);
    expect(pendingTiles.every((node) => !node.data.mediaUrl)).toBe(true);
    expect(pendingTiles[0].data.progressLabel).toContain("正在切分");
    expect(pending.edges.filter((edge) => edge.source === "source-image")).toHaveLength(2);

    const completed = applyCanvasImageGridSplit(pending, {
      sourceNodeId: "source-image",
      rows: 1,
      cols: 2,
      idFactory: (index) => `pending-tile-${index + 1}`,
      originPosition: { x: 520, y: 160 },
      renderedTiles: [
        { url: "/media/tile-1.png", assetId: "asset-1", width: 400, height: 600 },
        { url: "/media/tile-2.png", assetId: "asset-2", width: 400, height: 600 }
      ]
    });
    const completedTiles = completed.nodes.filter((node) => node.id.startsWith("pending-tile-"));

    expect(completedTiles).toHaveLength(2);
    expect(completedTiles[0].data).toMatchObject({
      status: "success",
      mediaUrl: "/media/tile-1.png",
      assetId: "asset-1"
    });
    expect(completedTiles[0].data.progressLabel).toBeUndefined();
    expect(completed.edges.filter((edge) => edge.source === "source-image")).toHaveLength(2);
  });

  it("creates a derived cropped reference image from a crop editor result", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageCrop(snapshot, {
      sourceNodeId: "source-image",
      targetNodeId: "cropped-image",
      targetTitle: "Cropped image",
      targetPosition: { x: 520, y: 160 },
      cropRegion: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
      croppedImageUrl: "data:image/png;base64,cropped",
      imageDimensions: { width: 800, height: 600 }
    });
    const cropped = next.nodes.find((node) => node.id === "cropped-image");

    expect(cropped?.data.kind).toBe("image");
    expect(cropped?.data.mediaUrl).toBe("data:image/png;base64,cropped");
    expect(cropped?.data.downloadUrl).toBe("data:image/png;base64,cropped");
    expect(cropped?.data.sourceUrl).toBe("/media/reference.png");
    expect(cropped?.data.source).toBe("crop");
    expect(cropped?.data.canvasRole).toBe("reference");
    expect(cropped?.data.mediaWidth).toBe(800);
    expect(cropped?.data.mediaHeight).toBe(600);
    expect(cropped?.data.cropRegion).toBeUndefined();
    expect(cropped?.data.renderedCropRegion).toMatchObject({ x: 0.1, y: 0.2, width: 0.5, height: 0.4 });
    expect(next.edges.some((edge) => edge.source === "source-image" && edge.target === "cropped-image")).toBe(true);
  });

  it("replaces a blank crop progress node in place when the formal asset is ready", () => {
    const input = {
      sourceNodeId: "source-image",
      targetNodeId: "cropped-image",
      targetTitle: "Cropped image",
      targetPosition: { x: 520, y: 160 },
      cropRegion: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 }
    };
    const pending = applyCanvasImageCrop(createImageSourceSnapshot(), {
      ...input,
      pendingLabel: "正在裁剪并保存图片到资产，请稍候…"
    });
    const pendingNode = pending.nodes.find((node) => node.id === "cropped-image");

    expect(pendingNode?.data).toMatchObject({
      status: "running",
      source: "crop",
      progressLabel: "正在裁剪并保存图片到资产，请稍候…"
    });
    expect(pendingNode?.data.mediaUrl).toBeUndefined();

    const completed = applyCanvasImageCrop(pending, {
      ...input,
      croppedImageUrl: "/media/cropped.png",
      assetId: "crop-asset"
    });
    const completedNode = completed.nodes.find((node) => node.id === "cropped-image");

    expect(completed.nodes).toHaveLength(2);
    expect(completedNode?.data).toMatchObject({
      status: "success",
      mediaUrl: "/media/cropped.png",
      assetId: "crop-asset"
    });
    expect(completedNode?.data.progressLabel).toBeUndefined();
  });

  it("spaces grid split tiles by at least the image node frame size", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageGridSplit(snapshot, {
      sourceNodeId: "source-image",
      rows: 3,
      cols: 3,
      idFactory: (index) => `tile-${index + 1}`,
      originPosition: { x: 520, y: 160 }
    });
    const tiles = next.nodes.filter((node) => String(node.id).startsWith("tile-"));

    expect(tiles[1].position.x - tiles[0].position.x).toBeGreaterThanOrEqual(400);
    expect(tiles[3].position.y - tiles[0].position.y).toBeGreaterThanOrEqual(240);
  });

  it("creates a derived annotated reference image from brush strokes", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageAnnotation(snapshot, {
      sourceNodeId: "source-image",
      targetNodeId: "annotated-image",
      targetTitle: "Annotated image",
      targetPosition: { x: 520, y: 160 },
      strokes: [
        {
          id: "stroke-1",
          color: "#ff2d2d",
          size: 18,
          points: [
            { x: 0.45, y: 0.42 },
            { x: 0.52, y: 0.48 }
          ]
        }
      ]
    });
    const annotated = next.nodes.find((node) => node.id === "annotated-image");

    expect(annotated?.data.kind).toBe("image");
    expect(annotated?.data.source).toBe("annotation");
    expect(annotated?.data.canvasRole).toBe("reference");
    expect(String(annotated?.data.mediaUrl)).toContain("data:image/svg+xml");
    expect(annotated?.data.sourceUrl).toBe("/media/reference.png");
    expect(annotated?.data.annotationStrokes).toHaveLength(1);
    expect(next.edges.some((edge) => edge.source === "source-image" && edge.target === "annotated-image")).toBe(true);
  });

  it("creates a connected blank annotation progress node before its asset is ready", () => {
    const next = applyCanvasImageAnnotation(createImageSourceSnapshot(), {
      sourceNodeId: "source-image",
      targetNodeId: "annotated-image",
      targetTitle: "Annotated image",
      targetPosition: { x: 520, y: 160 },
      strokes: [],
      pendingLabel: "正在生成标注图片并保存到资产，请稍候…"
    });
    const annotated = next.nodes.find((node) => node.id === "annotated-image");

    expect(annotated?.data).toMatchObject({
      status: "running",
      source: "annotation",
      progressLabel: "正在生成标注图片并保存到资产，请稍候…"
    });
    expect(annotated?.data.mediaUrl).toBeUndefined();
    expect(next.edges.some((edge) => edge.source === "source-image" && edge.target === "annotated-image")).toBe(true);
  });

  it("uses a composed annotated image url when the editor provides one", () => {
    const snapshot = createImageSourceSnapshot();

    const next = applyCanvasImageAnnotation(snapshot, {
      sourceNodeId: "source-image",
      targetNodeId: "annotated-image",
      targetTitle: "Annotated image",
      targetPosition: { x: 520, y: 160 },
      annotationUrl: "data:image/png;base64,annotated",
      imageDimensions: { width: 1200, height: 800 },
      rects: [
        {
          id: "rect-1",
          color: "#ff2d2d",
          size: 18,
          x: 0.1,
          y: 0.2,
          width: 0.4,
          height: 0.3
        }
      ],
      texts: [
        {
          id: "text-1",
          color: "#ff2d2d",
          size: 18,
          x: 0.3,
          y: 0.4,
          text: "人脸遮罩"
        }
      ],
      strokes: [
        {
          id: "stroke-1",
          color: "#ff2d2d",
          size: 18,
          points: [{ x: 0.45, y: 0.42 }]
        }
      ]
    });
    const annotated = next.nodes.find((node) => node.id === "annotated-image");

    expect(annotated?.data.mediaUrl).toBe("data:image/png;base64,annotated");
    expect(annotated?.data.downloadUrl).toBe("data:image/png;base64,annotated");
    expect(annotated?.data.mediaWidth).toBe(1200);
    expect(annotated?.data.mediaHeight).toBe(800);
    expect(annotated?.data.sourceUrl).toBe("/media/reference.png");
    expect(annotated?.data.annotationRects).toHaveLength(1);
    expect(annotated?.data.annotationTexts).toHaveLength(1);
  });
});
