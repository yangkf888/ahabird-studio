import { readCanvasArtifactReference } from "./canvasArtifactReference";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasEdge, type CanvasGroup, type CanvasNode, type CanvasNodeData, type CanvasSnapshot } from "./types";
import type { V2CanvasSafeSnapshot } from "./v2-canvas-document-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const ROUTE = /^msr_[A-Za-z0-9_-]{24}$/u;
const DATA_TEXT = ["prompt", "outputText", "originalName", "aspectRatio", "resolution", "duration", "generationMode", "source", "imageQuality", "imageOutputFormat"] as const;
const DATA_NUMBER = ["size", "durationSeconds", "mediaWidth", "mediaHeight", "imageWidth", "imageHeight"] as const;
const DATA_NODE_IDS = ["referenceNodeIds", "contextNodeIds", "createdFromNodeIds"] as const;
const safeString = (value: unknown, maximum: number, empty = false, creative = false, preserveWhitespace = false) => {
  const raw = String(value ?? "");
  const text = preserveWhitespace ? raw : raw.trim();
  if ((!empty && !text) || text.length > maximum || Array.from(text).some((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point === 127 || (point <= 31 && !(creative && [9, 10, 13].includes(point)));
  })) return undefined;
  return text;
};
const finite = (value: unknown, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) => {
  const number = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(number) && number >= minimum && number <= maximum ? number : undefined;
};
const uniqueStrings = (value: unknown, validator: (item: string) => boolean, maximum: number) => {
  if (!Array.isArray(value)) return undefined;
  const result = [...new Set(value.map((item) => String(item || "").trim()).filter(validator))].slice(0, maximum);
  return result;
};
const safeNodeId = (value: string) => Boolean(safeString(value, 128));
const safeUuid = (value: string) => UUID.test(value);


const sanitizeData = (value: CanvasNodeData) => {
  const kind = value.kind;
  const titleValue = typeof value.title === "string" ? value.title.trim() : "";
  const title = titleValue && Array.from(titleValue).length <= 200 && !Array.from(titleValue).some(character => {
    const point = character.codePointAt(0)!; return point < 32 || point === 127 || point >= 0xd800 && point <= 0xdfff;
  }) ? titleValue : "未命名";
  const result: Record<string, unknown> = { kind, title };
  if (typeof value.titleEdited === "boolean") result.titleEdited = value.titleEdited;
  if (kind === "image") {
    if (value.imageCount !== undefined && Number.isInteger(value.imageCount) && value.imageCount >= 1 && value.imageCount <= 8) result.imageCount = value.imageCount;
    if (typeof value.imageTransparentBackground === "boolean") result.imageTransparentBackground = value.imageTransparentBackground;
    if (value.taskId && safeUuid(value.taskId) && value.imageResultsAppliedTaskId === value.taskId) result.imageResultsAppliedTaskId = value.taskId;
  }
  if (kind === "image" && typeof value.panorama720 === "boolean") result.panorama720 = value.panorama720;
  if (kind === "text" && value.textBackground !== undefined && CANVAS_TEXT_BACKGROUNDS.includes(value.textBackground)) result.textBackground = value.textBackground;
  const reference = readCanvasArtifactReference(value);
  if (reference) result.artifactReference = reference;
  if (typeof value.imageGoogleSearch === "boolean") result.imageGoogleSearch = value.imageGoogleSearch;
  for (const field of DATA_TEXT) {
    const text = safeString(value[field], field === "prompt" ? 100_000 : field === "outputText" ? 500_000 : field === "originalName" ? 255 : 128,
      true, field === "prompt" || field === "outputText", field === "outputText");
    if (text !== undefined && Object.hasOwn(value, field)) result[field] = text;
  }
  if (kind === "audio") {
    const voice = safeString(value.voice, 128);
    if (voice && (/^[A-Za-z0-9_.-]{1,128}$/u.test(voice) || /^cloned:[0-9a-f-]{36}$/u.test(voice))) result.voice = voice;
    if (["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"].includes(String(value.rate))) result.rate = String(value.rate);
    const instruction = safeString(value.instruction, 1000, true, true);
    if (instruction !== undefined && Object.hasOwn(value, "instruction")) result.instruction = instruction;
    const voiceCloneName = safeString(value.voiceCloneName, 80, true);
    if (voiceCloneName !== undefined && Object.hasOwn(value, "voiceCloneName")) result.voiceCloneName = voiceCloneName;
  }
  const assetId = String(value.assetId || "").trim();
  const taskId = String(value.taskId || "").trim();
  const mediaId = String(value.mediaId || value.media_id || "").trim();
  if (UUID.test(assetId)) result.assetId = assetId;
  if (UUID.test(taskId)) result.taskId = taskId;
  if (UUID.test(mediaId) && UUID.test(taskId)) result.mediaId = mediaId;
  if (["image", "video", "audio"].includes(String(value.mediaType))) result.mediaType = value.mediaType;
  if (["reference", "task", "output"].includes(String(value.canvasRole))) result.canvasRole = value.canvasRole;
  const routeKey = String(value.routeKey || "").trim();
  if (ROUTE.test(routeKey)) result.routeKey = routeKey;
  for (const field of DATA_NUMBER) {
    const number = finite(value[field]);
    if (number !== undefined) result[field] = number;
  }
  for (const field of DATA_NODE_IDS) {
    const values = uniqueStrings(value[field], safeNodeId, 500);
    if (values) result[field] = values;
  }
  const assetIds = uniqueStrings(value.referenceAssetIds, safeUuid, 128);
  if (assetIds) result.referenceAssetIds = assetIds;
  if (value.referenceMediaAssetIdsBySlot && typeof value.referenceMediaAssetIdsBySlot === "object" && !Array.isArray(value.referenceMediaAssetIdsBySlot)) {
    const slots: Record<string, string[]> = {};
    for (const [slot, ids] of Object.entries(value.referenceMediaAssetIdsBySlot).slice(0, 16)) {
      const safeSlot = safeString(slot, 64);
      const safeIds = uniqueStrings(ids, safeUuid, 128);
      if (safeSlot && safeIds) slots[safeSlot] = safeIds;
    }
    result.referenceMediaAssetIdsBySlot = slots;
  }
  if (value.referenceMediaNodeIdsBySlot && typeof value.referenceMediaNodeIdsBySlot === "object" &&
    !Array.isArray(value.referenceMediaNodeIdsBySlot)) {
    const slots: Record<string, string[]> = {};
    for (const [slot, ids] of Object.entries(value.referenceMediaNodeIdsBySlot).slice(0, 16)) {
      const safeSlot = safeString(slot, 64);
      const safeIds = uniqueStrings(ids, safeNodeId, 128);
      if (safeSlot && safeIds) slots[safeSlot] = safeIds;
    }
    result.referenceMediaNodeIdsBySlot = slots;
  }
  return result;
};

const projectNodeData = (data: CanvasNodeData, kind: string) => sanitizeData({ ...data, kind } as CanvasNodeData);
type SafeRecord = Record<string, unknown> & { id: string };
type SafeEdge = SafeRecord & { source: string; target: string };
type SafeGroup = SafeRecord & { nodeIds: string[]; edgeIds: string[] };
type RecordProjections = {
  nodes: WeakMap<CanvasNode, SafeRecord>;
  edges: WeakMap<CanvasEdge, SafeEdge>;
  groups: WeakMap<CanvasGroup, SafeGroup>;
};
const sameStrings = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((value, index) => value === right[index]);

function buildSafeSnapshot(snapshot: CanvasSnapshot, readData = projectNodeData, records?: RecordProjections): V2CanvasSafeSnapshot {
  const nodeIds = new Set<string>();
  const nodes = snapshot.nodes.flatMap((node) => {
    const cached = records?.nodes.get(node);
    if (cached) {
      if (nodeIds.has(cached.id)) return [];
      nodeIds.add(cached.id);
      return [cached];
    }
    const id = safeString(node.id, 128);
    const type = String(node.type || node.data.kind);
    const x = finite(node.position?.x, -1_000_000, 1_000_000);
    const y = finite(node.position?.y, -1_000_000, 1_000_000);
    if (!id || nodeIds.has(id) || !["text", "image", "video", "audio", "director", "generation", "task", "output"].includes(type) || x === undefined || y === undefined) return [];
    nodeIds.add(id);
    const item: SafeRecord = { id, type, position: { x, y }, data: readData(node.data, type) };
    for (const field of ["width", "height"] as const) {
      const number = finite(node[field], 0, 100_000);
      if (number !== undefined) item[field] = number;
    }
    if (node.measured) {
      const measured = Object.fromEntries((["width", "height"] as const).flatMap((field) => {
        const number = finite(node.measured?.[field], 0, 100_000);
        return number === undefined ? [] : [[field, number]];
      }));
      if (Object.keys(measured).length) item.measured = measured;
    }
    records?.nodes.set(node, item);
    return [item];
  });
  const edgeIds = new Set<string>();
  const edges = snapshot.edges.flatMap((edge) => {
    const cached = records?.edges.get(edge);
    if (cached) {
      if (edgeIds.has(cached.id) || !nodeIds.has(cached.source) || !nodeIds.has(cached.target)) return [];
      edgeIds.add(cached.id);
      return [cached];
    }
    const id = safeString(edge.id, 128);
    const source = safeString(edge.source, 128);
    const target = safeString(edge.target, 128);
    if (!id || !source || !target || edgeIds.has(id) || !nodeIds.has(source) || !nodeIds.has(target)) return [];
    edgeIds.add(id);
    const item: SafeEdge = { id, source, target };
    for (const field of ["sourceHandle", "targetHandle"] as const) {
      if (edge[field] === null) item[field] = null;
      else { const text = safeString(edge[field], 128, true); if (text !== undefined && edge[field] !== undefined) item[field] = text; }
    }
    for (const field of ["type", "className"] as const) { const text = safeString(edge[field], 128, true); if (text !== undefined && edge[field] !== undefined) item[field] = text; }
    if (edge.data) {
      const data: Record<string, unknown> = {};
      for (const field of ["canvasConnection", "active"] as const) if (typeof edge.data[field] === "boolean") data[field] = edge.data[field];
      for (const field of ["sourceKind", "targetKind"] as const) {
        if (["text", "image", "video", "audio", "director", "generation", "task", "output"].includes(String(edge.data[field]))) data[field] = edge.data[field];
      }
      if (["image", "video", "audio"].includes(String(edge.data.sourceMediaType))) data.sourceMediaType = edge.data.sourceMediaType;
      if (Object.keys(data).length) item.data = data;
    }
    records?.edges.set(edge, item);
    return [item];
  });
  const groups = (snapshot.groups || []).flatMap((group) => {
    // Membership validity belongs to the current graph, not the group object.
    // A shared group must still lose deleted node/edge IDs and regain restored IDs.
    const members = (group.nodeIds || []).filter(item => nodeIds.has(item));
    const connections = (group.edgeIds || []).filter(item => edgeIds.has(item));
    const cached = records?.groups.get(group);
    if (cached && sameStrings(cached.nodeIds, members) && sameStrings(cached.edgeIds, connections)) return [cached];
    const id = safeString(group.id, 128);
    const title = safeString(group.title, 200);
    if (!id || !title) return [];
    const item: SafeGroup = { id, title, nodeIds: members, edgeIds: connections,
      ...(group.background !== undefined && CANVAS_TEXT_BACKGROUNDS.includes(group.background) ? { background: group.background } : {}) };
    records?.groups.set(group, item);
    return [item];
  });
  return Object.freeze({ version: 1, nodes, edges, groups, viewport: {
    x: finite(snapshot.viewport?.x, -1_000_000, 1_000_000) ?? 0,
    y: finite(snapshot.viewport?.y, -1_000_000, 1_000_000) ?? 0,
    zoom: finite(snapshot.viewport?.zoom, 0.01, 8) ?? 1
  } });
}

export const buildV2CanvasSafeSnapshot = (snapshot: CanvasSnapshot): V2CanvasSafeSnapshot => buildSafeSnapshot(snapshot);

/** Compare document content without viewport preferences or renderer measurements. */
export function projectV2CanvasContentSnapshot(snapshot: V2CanvasSafeSnapshot): V2CanvasSafeSnapshot {
  return {
    version: snapshot.version,
    nodes: Array.isArray(snapshot.nodes) ? snapshot.nodes.map((node: unknown) =>
      node && typeof node === "object" && !Array.isArray(node)
        ? Object.fromEntries(Object.entries(node).filter(([key]) => key !== "measured")) : node) : snapshot.nodes,
    edges: snapshot.edges,
    groups: snapshot.groups
  };
}

export type CanvasDocumentProjection = Readonly<{
  safeSnapshot: V2CanvasSafeSnapshot;
  contentSnapshot: V2CanvasSafeSnapshot;
  contentPayload: string;
}>;

const projections = new WeakMap<CanvasSnapshot, CanvasDocumentProjection>();
const nodeDataProjections = new WeakMap<CanvasNodeData, Map<string, Record<string, unknown>>>();
const recordProjections: RecordProjections = { nodes: new WeakMap(), edges: new WeakMap(), groups: new WeakMap() };
const contentNodes = new WeakMap<object, object>();
const protectedValues = new WeakSet<object>();
function freezeProjection(value: unknown): void {
  if (!value || typeof value !== "object" || protectedValues.has(value)) return;
  // The sanitizer freezes its root; its newly allocated children still need
  // protecting because the cached projection is shared by multiple consumers.
  for (const child of Object.values(value)) freezeProjection(child);
  Object.freeze(value);
  protectedValues.add(value);
}

function readImmutableNodeData(data: CanvasNodeData, kind: string) {
  let byKind = nodeDataProjections.get(data);
  const cached = byKind?.get(kind);
  if (cached) return cached;
  const safe = projectNodeData(data, kind);
  freezeProjection(safe);
  if (!byKind) { byKind = new Map(); nodeDataProjections.set(data, byKind); }
  byKind.set(kind, safe);
  return safe;
}

/** Only for immutable document snapshots. Boundary validation of mutable input
 * must continue to use buildV2CanvasSafeSnapshot, which deliberately is uncached. */
export function getCanvasDocumentProjection(snapshot: CanvasSnapshot): CanvasDocumentProjection {
  const cached = projections.get(snapshot);
  if (cached) return cached;
  const safeSnapshot = buildSafeSnapshot(snapshot, readImmutableNodeData, recordProjections);
  freezeProjection(safeSnapshot);
  let contentSnapshot: V2CanvasSafeSnapshot | undefined;
  let contentPayload: string | undefined;
  const readContent = () => {
    if (contentSnapshot) return contentSnapshot;
    const nodes = (safeSnapshot.nodes as object[]).map(node => {
      if (!Object.hasOwn(node, "measured")) return node;
      let content = contentNodes.get(node);
      if (!content) {
        content = Object.freeze(Object.fromEntries(Object.entries(node).filter(([key]) => key !== "measured")));
        contentNodes.set(node, content);
      }
      return content;
    });
    contentSnapshot = Object.freeze({ version: safeSnapshot.version, nodes: Object.freeze(nodes), edges: safeSnapshot.edges, groups: safeSnapshot.groups });
    return contentSnapshot;
  };
  const projection = Object.freeze({ safeSnapshot,
    get contentSnapshot() { return readContent(); },
    get contentPayload() { return contentPayload ??= JSON.stringify(readContent()); }
  });
  projections.set(snapshot, projection);
  return projection;
}

/** Exact canonical equality, with identity exits for unchanged safe records.
 * No hashes and no document-wide string construction occur on the input path. */
export function canvasDocumentContentEqual(left: CanvasSnapshot, right: CanvasSnapshot): boolean {
  if (left === right) return true;
  const equal = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    const first = a as Record<string, unknown>, second = b as Record<string, unknown>;
    const keys = Object.keys(first);
    return keys.length === Object.keys(second).length && keys.every(key => Object.hasOwn(second, key) && equal(first[key], second[key]));
  };
  return equal(getCanvasDocumentProjection(left).contentSnapshot, getCanvasDocumentProjection(right).contentSnapshot);
}

/** Preserve the exact existing payload format without serializing the graph again. */
export const canvasDocumentPayload = (title: string, snapshot: CanvasSnapshot) =>
  `{"title":${JSON.stringify(title)},"snapshot":${getCanvasDocumentProjection(snapshot).contentPayload}}`;

