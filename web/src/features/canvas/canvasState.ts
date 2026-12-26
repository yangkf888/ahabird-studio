import type {
  AddCanvasNodeInput,
  CanvasNodeData,
  CanvasSnapshot
} from "./types";
import { hasCanvasConnectionSourceChanged, syncCanvasConnectedSourceTargets, type CanvasConnectionOptions } from "./canvasConnections";

const createCanvasId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const nowIso = () => new Date().toISOString();

export function createEmptyCanvasSnapshot(): CanvasSnapshot {
  return {
    version: 1,
    nodes: [],
    edges: [],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: nowIso()
  };
}

export function addCanvasNode(snapshot: CanvasSnapshot, input: AddCanvasNodeInput): CanvasSnapshot {
  const id = input.id || createCanvasId(input.kind);

  return {
    ...snapshot,
    nodes: [
      ...snapshot.nodes,
      {
        id,
        type: input.kind,
        position: input.position,
        data: {
          kind: input.kind,
          title: input.title,
          ...input.data
        }
      }
    ],
    updatedAt: nowIso()
  };
}

export function updateCanvasNodeData(
  snapshot: CanvasSnapshot,
  nodeId: string,
  data: Partial<CanvasNodeData>,
  connectionOptions?: CanvasConnectionOptions
): CanvasSnapshot {
  let sourceChanged = false;
  const nextSnapshot = {
    ...snapshot,
    nodes: snapshot.nodes.map((node) => {
      if (node.id !== nodeId) return node;
      const next = { ...node, data: { ...node.data, ...data } };
      sourceChanged ||= hasCanvasConnectionSourceChanged(node, next);
      return next;
    }),
    updatedAt: nowIso()
  };

  return sourceChanged ? syncCanvasConnectedSourceTargets(nextSnapshot, nodeId, connectionOptions) : nextSnapshot;
}
