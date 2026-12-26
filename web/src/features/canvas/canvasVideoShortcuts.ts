import type { XYPosition } from "@xyflow/react";
import { addCanvasNode } from "./canvasState";
import type { CanvasEdge, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";

export type CanvasVideoShortcutActionId = "extract-frames" | "separate-audio";

export type CanvasExtractedVideoFrame = {
  nodeId?: string | null;
  assetId?: string | null;
  kind?: "first" | "last" | string;
  title?: string | null;
  url?: string | null;
  mediaUrl?: string | null;
  viewUrl?: string | null;
  downloadUrl?: string | null;
  mediaId?: string | null;
  media_id?: string | null;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
};

export type CanvasSeparatedVideoAudio = {
  nodeId?: string | null;
  assetId?: string | null;
  title?: string | null;
  url?: string | null;
  mediaUrl?: string | null;
  viewUrl?: string | null;
  downloadUrl?: string | null;
  mediaId?: string | null;
  media_id?: string | null;
  mimeType?: string | null;
  durationSeconds?: number | null;
};

const canvasVideoShortcutXOffset = 440;
const canvasVideoFrameYOffset = [-120, 210];
const canvasVideoAudioYOffset = 390;

const normalizeString = (value: unknown) => String(value || "").trim();

const readPositiveNumber = (value: unknown): number | undefined => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
};

export function resolveCanvasVideoToolSourceUrl(data: CanvasNodeData | null | undefined): string {
  if (!data) {
    return "";
  }
  return normalizeString(data.downloadUrl || data.mediaUrl || data.sourceUrl);
}

export function isReadyCanvasVideoToolNodeData(data: CanvasNodeData | null | undefined): boolean {
  if (!data) {
    return false;
  }
  const kind = normalizeString(data.kind);
  const mediaType = normalizeString(data.mediaType || data.kind);
  const status = normalizeString(data.status);
  return kind === "video" && mediaType === "video" && Boolean(resolveCanvasVideoToolSourceUrl(data)) &&
    status !== "queued" && status !== "running";
}

export function isDurableCanvasVideoTransformNodeData(data: CanvasNodeData | null | undefined): boolean {
  if (!data) return false;
  const kind = normalizeString(data.kind);
  const mediaType = normalizeString(data.mediaType || data.kind);
  const status = normalizeString(data.status);
  const durableIdentity = Boolean(normalizeString(data.assetId) ||
    (normalizeString(data.taskId) && normalizeString(data.mediaId || data.media_id)));
  return kind === "video" && mediaType === "video" && durableIdentity &&
    status !== "queued" && status !== "running";
}

function getSourceTitle(sourceNode: CanvasNode) {
  return normalizeString(sourceNode.data.title) || "Video";
}

function getFrameLabel(frame: CanvasExtractedVideoFrame, catalog: CanvasCatalog) {
  const explicit = normalizeString(frame.title);
  if (explicit) {
    if (explicit === "首帧") return catalog.workspace.videoToolNotices.firstFrame;
    if (explicit === "尾帧") return catalog.workspace.videoToolNotices.lastFrame;
    return explicit;
  }
  return frame.kind === "last"
    ? catalog.workspace.videoToolNotices.lastFrame
    : catalog.workspace.videoToolNotices.firstFrame;
}

function getFrameUrl(frame: CanvasExtractedVideoFrame) {
  return normalizeString(frame.url || frame.mediaUrl || frame.viewUrl);
}

function getFrameDownloadUrl(frame: CanvasExtractedVideoFrame) {
  return normalizeString(frame.downloadUrl || frame.url || frame.mediaUrl || frame.viewUrl);
}

function getMediaId(item: CanvasExtractedVideoFrame | CanvasSeparatedVideoAudio) {
  return normalizeString(item.mediaId || item.media_id);
}

function getAudioUrl(audio: CanvasSeparatedVideoAudio) {
  return normalizeString(audio.url || audio.mediaUrl || audio.viewUrl);
}

function getAudioDownloadUrl(audio: CanvasSeparatedVideoAudio) {
  return normalizeString(audio.downloadUrl || audio.url || audio.mediaUrl || audio.viewUrl);
}

function createCanvasVideoDerivedEdge(
  sourceNodeId: string,
  targetNodeId: string,
  targetKind: "image" | "audio"
): CanvasEdge {
  return {
    id: `edge-${sourceNodeId}-video-shortcut-${targetNodeId}`,
    source: sourceNodeId,
    sourceHandle: "source",
    target: targetNodeId,
    targetHandle: "target",
    type: "canvasBezier",
    className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
    data: {
      canvasConnection: true,
      sourceKind: "video",
      targetKind,
      sourceMediaType: "video"
    }
  };
}

function appendCanvasVideoDerivedEdge(snapshot: CanvasSnapshot, sourceNodeId: string, targetNodeId: string, targetKind: "image" | "audio") {
  const edge = createCanvasVideoDerivedEdge(sourceNodeId, targetNodeId, targetKind);
  if (snapshot.edges.some((item) => item.id === edge.id)) {
    return snapshot;
  }
  return {
    ...snapshot,
    edges: [...snapshot.edges, edge],
    updatedAt: new Date().toISOString()
  };
}

export function getCanvasVideoFrameTargetPosition(sourceNode: CanvasNode, index: number): XYPosition {
  return {
    x: sourceNode.position.x + canvasVideoShortcutXOffset,
    y: sourceNode.position.y + (canvasVideoFrameYOffset[index] ?? canvasVideoFrameYOffset[canvasVideoFrameYOffset.length - 1])
  };
}

export function getCanvasVideoAudioTargetPosition(sourceNode: CanvasNode): XYPosition {
  return {
    x: sourceNode.position.x + canvasVideoShortcutXOffset,
    y: sourceNode.position.y + canvasVideoAudioYOffset
  };
}

export function applyCanvasVideoFrameExtractionResults(
  snapshot: CanvasSnapshot,
  input: {
    sourceNodeId: string;
    frames: CanvasExtractedVideoFrame[];
    idFactory?: (index: number) => string;
    catalog?: CanvasCatalog;
    durableSource?: boolean;
  }
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  if (!sourceNode || !(input.durableSource
    ? isDurableCanvasVideoTransformNodeData(sourceNode.data)
    : isReadyCanvasVideoToolNodeData(sourceNode.data))) {
    return snapshot;
  }

  const sourceTitle = getSourceTitle(sourceNode);
  const catalog = input.catalog || defaultCanvasCatalog;
  let next = snapshot;
  input.frames
    .map((frame, index) => ({ frame, index, url: getFrameUrl(frame) }))
    .filter((item) => Boolean(item.url))
    .slice(0, 2)
    .forEach(({ frame, index, url }) => {
      const targetNodeId = input.idFactory?.(index) || `image-${Date.now().toString(36)}-${index}`;
      const label = getFrameLabel(frame, catalog);
      const mediaId = getMediaId(frame);
      const assetId = normalizeString(frame.assetId);
      const downloadUrl = getFrameDownloadUrl(frame) || url;
      next = addCanvasNode(next, {
        id: targetNodeId,
        kind: "image",
        title: `${sourceTitle} ${label}`,
        position: getCanvasVideoFrameTargetPosition(sourceNode, index),
        data: {
          mediaType: "image",
          mediaUrl: url,
          sourceUrl: url,
          downloadUrl,
          ...(mediaId ? { mediaId, media_id: mediaId } : {}),
          ...(assetId ? { assetId } : {}),
          source: "video-frame",
          canvasRole: "reference",
          status: "success",
          frameKind: normalizeString(frame.kind) || (index === 1 ? "last" : "first"),
          sourceVideoNodeId: sourceNode.id,
          createdFromNodeIds: [sourceNode.id],
          ...(normalizeString(frame.mimeType) ? { mimeType: normalizeString(frame.mimeType) } : {}),
          ...(readPositiveNumber(frame.width) ? { mediaWidth: readPositiveNumber(frame.width) } : {}),
          ...(readPositiveNumber(frame.height) ? { mediaHeight: readPositiveNumber(frame.height) } : {})
        }
      });
      next = appendCanvasVideoDerivedEdge(next, sourceNode.id, targetNodeId, "image");
    });

  return next;
}

export function applyCanvasVideoAudioSeparationResult(
  snapshot: CanvasSnapshot,
  input: {
    sourceNodeId: string;
    audio: CanvasSeparatedVideoAudio;
    targetNodeId: string;
    catalog?: CanvasCatalog;
    durableSource?: boolean;
  }
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  const audioUrl = getAudioUrl(input.audio);
  if (!sourceNode || !(input.durableSource
    ? isDurableCanvasVideoTransformNodeData(sourceNode.data)
    : isReadyCanvasVideoToolNodeData(sourceNode.data)) || !audioUrl) {
    return snapshot;
  }

  const mediaId = getMediaId(input.audio);
  const assetId = normalizeString(input.audio.assetId);
  const downloadUrl = getAudioDownloadUrl(input.audio) || audioUrl;
  const catalog = input.catalog || defaultCanvasCatalog;
  const explicitAudioTitle = normalizeString(input.audio.title);
  const audioTitle = explicitAudioTitle && explicitAudioTitle !== "音频"
    ? explicitAudioTitle
    : catalog.workspace.videoToolNotices.audioResult;
  const withAudioNode = addCanvasNode(snapshot, {
    id: input.targetNodeId,
    kind: "audio",
    title: `${getSourceTitle(sourceNode)} ${audioTitle}`,
    position: getCanvasVideoAudioTargetPosition(sourceNode),
    data: {
      mediaType: "audio",
      mediaUrl: audioUrl,
      sourceUrl: audioUrl,
      downloadUrl,
      ...(mediaId ? { mediaId, media_id: mediaId } : {}),
      ...(assetId ? { assetId } : {}),
      source: "video-audio",
      canvasRole: "reference",
      status: "success",
      sourceVideoNodeId: sourceNode.id,
      createdFromNodeIds: [sourceNode.id],
      ...(normalizeString(input.audio.mimeType) ? { mimeType: normalizeString(input.audio.mimeType) } : {}),
      ...(readPositiveNumber(input.audio.durationSeconds)
        ? { durationSeconds: readPositiveNumber(input.audio.durationSeconds) }
        : {})
    }
  });

  return appendCanvasVideoDerivedEdge(withAudioNode, sourceNode.id, input.targetNodeId, "audio");
}
