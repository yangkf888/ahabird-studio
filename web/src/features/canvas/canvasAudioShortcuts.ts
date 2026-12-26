import { addCanvasNode } from "./canvasState";
import type { CanvasEdge, CanvasNodeData, CanvasSnapshot } from "./types";

export type CanvasAudioEditMode = "trim" | "speed";

export type CanvasAudioEditDetails = {
  startSeconds: number;
  endSeconds: number;
  speed: number;
  durationSeconds: number;
};

export type CanvasAudioShortcutRuntime = {
  scopeKey?: object;
  resolveSource?: (nodeId: string) => Promise<string>;
  onSave: (nodeId: string, file: File, details: CanvasAudioEditDetails, mode: CanvasAudioEditMode,
    expectedSource?: { identity: string; scopeKey?: object }) => Promise<void>;
};

type ApplyCanvasAudioEditInput = {
  sourceNodeId: string;
  targetNodeId: string;
  title: string;
  assetId: string;
  url: string;
  durationSeconds: number;
  mode: CanvasAudioEditMode;
  details?: CanvasAudioEditDetails;
};

const normalizeString = (value: unknown) => String(value || "").trim();
export function getCanvasAudioSourceIdentity(data: CanvasNodeData): string {
  return normalizeString(data.assetId) || normalizeString(data.mediaId) || normalizeString(data.media_id) || normalizeString(data.mediaUrl);
}
const isPositiveNumber = (value: number) => Number.isFinite(value) && value > 0;

function isValidEditDetails(details: CanvasAudioEditDetails): boolean {
  return Number.isFinite(details.startSeconds) && details.startSeconds >= 0 &&
    Number.isFinite(details.endSeconds) && details.endSeconds > details.startSeconds &&
    isPositiveNumber(details.speed) && isPositiveNumber(details.durationSeconds);
}

export function applyCanvasAudioEdit(snapshot: CanvasSnapshot, input: ApplyCanvasAudioEditInput): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  const targetNodeId = normalizeString(input.targetNodeId);
  const assetId = normalizeString(input.assetId);
  const url = normalizeString(input.url);
  if (!sourceNode || sourceNode.data.kind !== "audio" ||
    (sourceNode.data.mediaType && sourceNode.data.mediaType !== "audio") ||
    sourceNode.data.status === "queued" || sourceNode.data.status === "running" || sourceNode.data.status === "failed" ||
    !targetNodeId || snapshot.nodes.some((node) => node.id === targetNodeId) ||
    !assetId || !url || !isPositiveNumber(input.durationSeconds) ||
    (input.mode !== "trim" && input.mode !== "speed") ||
    (input.details && !isValidEditDetails(input.details))) {
    return snapshot;
  }

  const next = addCanvasNode(snapshot, {
    id: targetNodeId,
    kind: "audio",
    title: normalizeString(input.title) || normalizeString(sourceNode.data.title) || "Audio",
    position: { x: sourceNode.position.x + 380, y: sourceNode.position.y },
    data: {
      mediaType: "audio",
      assetId,
      mediaUrl: url,
      downloadUrl: url,
      sourceUrl: url,
      durationSeconds: input.durationSeconds,
      source: input.mode === "trim" ? "audio-trim" : "audio-speed",
      canvasRole: "reference",
      status: "success",
      sourceAudioNodeId: sourceNode.id,
      createdFromNodeIds: [sourceNode.id],
      ...(input.details ? { audioEditDetails: { ...input.details } } : {})
    }
  });

  const baseEdgeId = `edge-${sourceNode.id}-audio-shortcut-${targetNodeId}`;
  let edgeId = baseEdgeId;
  let suffix = 1;
  while (snapshot.edges.some((edge) => edge.id === edgeId)) {
    edgeId = `${baseEdgeId}-${suffix++}`;
  }
  const edge: CanvasEdge = {
    id: edgeId,
    source: sourceNode.id,
    sourceHandle: "source",
    target: targetNodeId,
    targetHandle: "target",
    type: "canvasBezier",
    className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
    data: {
      canvasConnection: true,
      sourceKind: "audio",
      targetKind: "audio",
      sourceMediaType: "audio"
    }
  };

  return { ...next, edges: [...next.edges, edge] };
}
