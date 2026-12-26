import type { CanvasImageValues } from "./canvas-image-values";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";
import type { CanvasSnapshot } from "./types";
import { type V2CanvasAudioCatalog, type CanvasSpeechValues } from "./v2-canvas-audio";
import {
  type V2CanvasNodeGenerationItem,
  type V2CanvasImageGenerationItem,
  type V2CanvasTextGenerationItem,
  type V2CanvasAudioGenerationItem,
  type V2CanvasVideoGenerationItem
} from "./v2-canvas-node-generation-client";
import {
  type V2CanvasSeedanceCatalog
} from "./v2-canvas-seedance";
import {
  type V2CanvasTextCatalog
} from "./v2-canvas-text";
import { type V2CanvasImageCatalog } from
  "./v2-canvas-image";
import type { V2DynamicImageValues } from "../generation-composer/submission/dynamic-image-generation";
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
const canonicalSource = (value: unknown): unknown => Array.isArray(value) ? value.map(canonicalSource)
  : plain(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalSource(value[key])])) : value;
// Only creative source facts participate. Drag positions, selection, previews,
// task status and viewport autosaves cannot create a new generation attempt.
const sourceKey = (snapshot: unknown, nodeId: string): string | null => {
  if (!plain(snapshot) || !Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges)) return null;
  const nodes = snapshot.nodes.filter(plain);
  const target = nodes.find(node => node.id === nodeId);
  if (!target || !plain(target.data)) return null;
  const data = target.data;
  const ids: string[] = [];
  const append = (value: unknown) => { if (Array.isArray(value)) for (const id of value) if (typeof id === "string" && !ids.includes(id)) ids.push(id); };
  if (plain(data.referenceMediaNodeIdsBySlot)) for (const slot of Object.keys(data.referenceMediaNodeIdsBySlot).sort()) append(data.referenceMediaNodeIdsBySlot[slot]);
  append(data.referenceNodeIds);
  if (target.type !== "video") for (const edge of snapshot.edges.filter(plain)) {
    if (edge.target === nodeId && plain(edge.data) && edge.data.canvasConnection === true) append([edge.source]);
  }
  const references = ids.map(id => {
    const node = nodes.find(item => item.id === id);
    if (!node || !plain(node.data)) return { id, missing: true };
    const source = node.data;
    return { id, kind: node.type, mediaType: source.mediaType, artifactReference: source.artifactReference,
      ...(node.type === "text" ? { title: source.title, text: source.outputText }
        : { assetId: source.assetId, taskId: source.taskId, mediaId: source.mediaId ?? source.media_id }) };
  });
  return JSON.stringify(canonicalSource({ kind: target.type, mediaType: data.mediaType, prompt: data.prompt,
    ...(target.type === "image" ? { panorama720: data.panorama720 === true } : {}),
    artifactReference: data.artifactReference, references, referenceNodeIds: data.referenceNodeIds,
    referenceSlots: data.referenceMediaNodeIdsBySlot }));
};

// A user can edit the prompt or replace a linked input while a pre-submit
// save is waiting. Compare the document fields and the linked source identities
// without including geometry, signed previews or transient progress.
export function canvasGenerationDraftKey(snapshot: CanvasSnapshot, nodeId: string) {
  const projected = getCanvasDocumentProjection(snapshot).safeSnapshot;
  const target = Array.isArray(projected.nodes) && projected.nodes.find(node => node.id === nodeId);
  return target ? JSON.stringify([sourceKey(projected, nodeId), canonicalSource(target.data)]) : null;
}


export type BoundV2CanvasNodeGenerationAdapter = Readonly<{
  submitAudio: (input: { documentId: string; nodeId: string; catalog: V2CanvasAudioCatalog; routeKey: string } & CanvasSpeechValues) => Promise<V2CanvasAudioGenerationItem>;
  submitImage: (input: {
      documentId: string;
      nodeId: string;
      catalog: V2CanvasImageCatalog;
      aspectRatio: string;
      resolution: string;
      imageValues?: V2DynamicImageValues;
      outputSettings?: CanvasImageValues;
    }) => Promise<V2CanvasImageGenerationItem>;
  submitVideo: (input: {
      documentId: string;
      nodeId: string;
      catalog: V2CanvasSeedanceCatalog;
      routeKey: string;
      duration: number;
      resolution: string;
      ratio: string;
      referenceMode: "none" | "first_frame" | "first_last_frame" | "multimodal" |
        "video_reference";
      generateAudio: boolean;
      watermark: boolean;
    }) => Promise<V2CanvasVideoGenerationItem>;
  submitText: (input: {
      documentId: string;
      nodeId: string;
      catalog: V2CanvasTextCatalog;
      referenceImageCount: number;
      referenceVideoCount: number;
    }) => Promise<V2CanvasTextGenerationItem>;
  get: (generationId: string) => Promise<V2CanvasNodeGenerationItem>;
  listCurrent: (documentId: string) => Promise<readonly V2CanvasNodeGenerationItem[]>;
}>;
