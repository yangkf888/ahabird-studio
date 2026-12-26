import type { XYPosition } from "@xyflow/react";
import type { CanvasEdge, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";

const defaultPasteOffset = { x: 48, y: 48 };

type CanvasClipboardIdKind = "node" | "edge";

export type CanvasClipboard = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  pasteCount: number;
};

function nowIso() {
  return new Date().toISOString();
}

function createCanvasClipboardId(kind: CanvasClipboardIdKind) {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneJsonValue<T>(value: T): T {
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeSelectedNodeIds(snapshot: CanvasSnapshot, nodeIds: string[]) {
  const selected = new Set(nodeIds.map((nodeId) => String(nodeId || "").trim()).filter(Boolean));
  return snapshot.nodes.map((node) => node.id).filter((nodeId) => selected.has(nodeId));
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item) => String(item || "").trim()).filter(Boolean);
}

function normalizeStringRecord(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([key, items]) => [key, normalizeStringList(items)] as const)
      .filter(([, items]) => items.length > 0)
  );
}

function remapNodeIdsInData(data: CanvasNodeData, idMap: Map<string, string>): CanvasNodeData {
  const remapList = (value: unknown) =>
    normalizeStringList(value).map((nodeId) => idMap.get(nodeId) || nodeId).filter(Boolean);
  const remapRecord = (value: unknown) => {
    const record = normalizeStringRecord(value);
    return Object.fromEntries(
      Object.entries(record).map(([slot, nodeIds]) => [
        slot,
        nodeIds.map((nodeId) => idMap.get(nodeId) || nodeId).filter(Boolean)
      ])
    );
  };
  const contextItems = Array.isArray(data.contextItems)
    ? data.contextItems.map((item) => ({
        ...item,
        nodeId: idMap.get(String(item.nodeId || "")) || item.nodeId
      }))
    : undefined;
  const sourceMedia = Array.isArray(data.sourceMedia)
    ? data.sourceMedia.map((item) => ({
        ...item,
        nodeId: idMap.get(String(item.nodeId || "")) || item.nodeId
      }))
    : undefined;

  return {
    ...data,
    ...(Array.isArray(data.referenceNodeIds) ? { referenceNodeIds: remapList(data.referenceNodeIds) } : {}),
    ...(Array.isArray(data.contextNodeIds) ? { contextNodeIds: remapList(data.contextNodeIds) } : {}),
    ...(Array.isArray(data.sourceMediaNodeIds) ? { sourceMediaNodeIds: remapList(data.sourceMediaNodeIds) } : {}),
    ...(Array.isArray(data.createdFromNodeIds) ? { createdFromNodeIds: remapList(data.createdFromNodeIds) } : {}),
    ...(data.promptSourceNodeId ? { promptSourceNodeId: idMap.get(data.promptSourceNodeId) || data.promptSourceNodeId } : {}),
    ...(data.referenceMediaNodeIdsBySlot ? { referenceMediaNodeIdsBySlot: remapRecord(data.referenceMediaNodeIdsBySlot) } : {}),
    ...(contextItems ? { contextItems } : {}),
    ...(sourceMedia ? { sourceMedia } : {})
  };
}

export function copyCanvasSelection(snapshot: CanvasSnapshot, nodeIds: string[]): CanvasClipboard | null {
  const selectedNodeIds = normalizeSelectedNodeIds(snapshot, nodeIds);
  if (selectedNodeIds.length === 0) {
    return null;
  }

  const selected = new Set(selectedNodeIds);
  if (snapshot.nodes.some(node => selected.has(node.id) && node.data.artifactReference !== undefined)) return null;
  const nodes = snapshot.nodes
    .filter((node) => selected.has(node.id))
    .map((node) => ({
      ...cloneJsonValue(node),
      selected: false,
      dragging: false
    }));
  const edges = snapshot.edges
    .filter((edge) => selected.has(edge.source) && selected.has(edge.target))
    .map((edge) => ({
      ...cloneJsonValue(edge),
      selected: false
    }));

  return {
    nodes,
    edges,
    pasteCount: 0
  };
}

export function pasteCanvasClipboard(
  snapshot: CanvasSnapshot,
  clipboard: CanvasClipboard | null,
  options: {
    offset?: XYPosition;
    position?: XYPosition;
    preserveIncomingEdges?: boolean;
    createId?: (kind: CanvasClipboardIdKind, sourceId: string) => string;
  } = {}
): {
  snapshot: CanvasSnapshot;
  pastedNodeIds: string[];
  clipboard: CanvasClipboard;
} {
  if (!clipboard || clipboard.nodes.length === 0 || clipboard.nodes.some(node => node.data.artifactReference !== undefined)) {
    return {
      snapshot,
      pastedNodeIds: [],
      clipboard: clipboard || { nodes: [], edges: [], pasteCount: 0 }
    };
  }

  const createId = options.createId || ((kind: CanvasClipboardIdKind) => createCanvasClipboardId(kind));
  const offset = options.offset || defaultPasteOffset;
  const offsetMultiplier = clipboard.pasteCount + 1;
  const origin = options.position ? {
    x: Math.min(...clipboard.nodes.map(node => node.position.x)),
    y: Math.min(...clipboard.nodes.map(node => node.position.y))
  } : null;
  const nodeIdMap = new Map<string, string>();
  clipboard.nodes.forEach((node) => {
    nodeIdMap.set(node.id, createId("node", node.id));
  });

  const pastedNodes = clipboard.nodes.map((node) => {
    const nextId = nodeIdMap.get(node.id) || createId("node", node.id);
    return {
      ...cloneJsonValue(node),
      id: nextId,
      selected: true,
      dragging: false,
      position: {
        x: node.position.x + (options.position && origin ? options.position.x - origin.x : offset.x * offsetMultiplier),
        y: node.position.y + (options.position && origin ? options.position.y - origin.y : offset.y * offsetMultiplier)
      },
      data: remapNodeIdsInData(cloneJsonValue(node.data), nodeIdMap)
    } satisfies CanvasNode;
  });

  // Same-canvas duplication keeps the existing inputs without re-admitting or changing their payload.
  const sourceEdges = options.preserveIncomingEdges ? snapshot.edges : clipboard.edges;
  const existingNodeIds = options.preserveIncomingEdges ? new Set(snapshot.nodes.map(node => node.id)) : null;
  const pastedEdges = sourceEdges
    .filter((edge) => nodeIdMap.has(edge.target) && (nodeIdMap.has(edge.source) || existingNodeIds?.has(edge.source)))
    .map((edge) => ({
      ...cloneJsonValue(edge),
      id: createId("edge", edge.id),
      source: nodeIdMap.get(edge.source) || edge.source,
      target: nodeIdMap.get(edge.target) || edge.target,
      selected: false
    } satisfies CanvasEdge));

  return {
    snapshot: {
      ...snapshot,
      nodes: [
        ...snapshot.nodes.map((node) => ({ ...node, selected: false })),
        ...pastedNodes
      ],
      edges: [
        ...snapshot.edges.map((edge) => ({ ...edge, selected: false })),
        ...pastedEdges
      ],
      updatedAt: nowIso()
    },
    pastedNodeIds: pastedNodes.map((node) => node.id),
    clipboard: {
      ...clipboard,
      pasteCount: clipboard.pasteCount + 1
    }
  };
}
