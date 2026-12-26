import { getCanvasTextSourceMedia, syncCanvasConnectedSourceTargets } from "./canvasConnections";
import { reconcileCanvasGroups } from "./canvasGroups";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import type { CanvasEdge, CanvasNode, CanvasSnapshot, CanvasSourceMediaReference } from "./types";

export type ApplyCanvasTextGenerationResultInput = {
  sourceNodeId: string;
  text: string;
  taskId?: string;
  model?: string;
  providerId?: string;
  credentialLabel?: string;
  sourceMedia?: CanvasSourceMediaReference[];
  idFactory?: () => string;
  completedAt?: string;
  catalog?: CanvasCatalog;
};

const generatedTextResultXOffset = 420;
const generatedTextResultYSpacing = 260;

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = normalizeString(value).toLowerCase();
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function uniqueSourceMediaReferences(items: CanvasSourceMediaReference[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.mediaType}:${item.nodeId}:${item.url}`.toLowerCase();
    if (!item.nodeId || !item.url || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function createGeneratedTextResultId() {
  return `text-result-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getGeneratedTextResultTitle(sourceNode: CanvasNode, catalog: CanvasCatalog) {
  const sourceTitle = normalizeString(sourceNode.data.title);
  return catalog.workspace.textResultTitle(sourceTitle || undefined);
}

function getGeneratedTextResultPosition(snapshot: CanvasSnapshot, sourceNode: CanvasNode) {
  const hasOutgoingTarget = snapshot.edges.some((edge) => edge.source === sourceNode.id);
  return {
    x: sourceNode.position.x + generatedTextResultXOffset,
    y: sourceNode.position.y + (hasOutgoingTarget ? generatedTextResultYSpacing : 0)
  };
}

function createGeneratedTextResultEdge(sourceNode: CanvasNode, targetNodeId: string): CanvasEdge {
  return {
    id: `edge-${sourceNode.id}-text-result-${targetNodeId}`,
    source: sourceNode.id,
    sourceHandle: "source",
    target: targetNodeId,
    targetHandle: "target",
    type: "canvasBezier",
    className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
    data: {
      canvasConnection: true,
      sourceKind: "text",
      targetKind: "text"
    }
  };
}

function getRewiredTextResultEdgeId(resultNodeId: string, edge: CanvasEdge) {
  const sourceHandle = normalizeString(edge.sourceHandle) || "source";
  const targetHandle = normalizeString(edge.targetHandle) || "target";
  return `edge-${resultNodeId}-${sourceHandle}-${edge.target}-${targetHandle}`;
}

function isGeneratedTextOutputNode(node: CanvasNode | null | undefined) {
  return node?.data.kind === "text" && Boolean(normalizeString(node.data.outputText));
}

function getExistingGeneratedResultNodeIds(
  snapshot: CanvasSnapshot,
  sourceNodeId: string,
  nodeById: Map<string, CanvasNode>
) {
  return snapshot.edges
    .filter((edge) => edge.source === sourceNodeId)
    .map((edge) => nodeById.get(edge.target))
    .filter((node): node is CanvasNode =>
      Boolean(
        node &&
          node.data.kind === "text" &&
          normalizeString(node.data.source) === "canvas-text" &&
          normalizeString(node.data.outputText)
      )
    )
    .map((node) => node.id);
}

function shouldRewireGeneratedTextEdge(edge: CanvasEdge, resultNodeId: string, nodeById: Map<string, CanvasNode>) {
  if (edge.target === resultNodeId) {
    return false;
  }

  const targetNode = nodeById.get(edge.target);
  if (!targetNode) {
    return false;
  }

  return !isGeneratedTextOutputNode(targetNode);
}

function upsertGroupNodeAfterSource(nodeIds: string[], sourceNodeId: string, resultNodeId: string) {
  if (!nodeIds.includes(sourceNodeId) || nodeIds.includes(resultNodeId)) {
    return nodeIds;
  }

  const sourceIndex = nodeIds.indexOf(sourceNodeId);
  return [
    ...nodeIds.slice(0, sourceIndex + 1),
    resultNodeId,
    ...nodeIds.slice(sourceIndex + 1)
  ];
}

export function applyCanvasTextGenerationResult(
  snapshot: CanvasSnapshot,
  input: ApplyCanvasTextGenerationResultInput
): CanvasSnapshot {
  const sourceNode = snapshot.nodes.find((node) => node.id === input.sourceNodeId);
  const outputText = normalizeString(input.text);
  if (!sourceNode || sourceNode.data.kind !== "text" || !outputText) {
    return snapshot;
  }

  const resultNodeId = input.idFactory?.() || createGeneratedTextResultId();
  const completedAt = input.completedAt || new Date().toISOString();
  const sourceMedia = uniqueSourceMediaReferences(input.sourceMedia || getCanvasTextSourceMedia(snapshot, sourceNode.id));
  const sourceMediaNodeIds = sourceMedia.map((item) => item.nodeId);
  const createdFromNodeIds = uniqueStrings([sourceNode.id, ...sourceMediaNodeIds]);
  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const existingGeneratedResultNodeIds = new Set(
    getExistingGeneratedResultNodeIds(snapshot, sourceNode.id, nodeById)
  );
  const rewireSourceIds = new Set([sourceNode.id, ...existingGeneratedResultNodeIds]);
  const edgeIds = new Set(snapshot.edges.map((edge) => edge.id));
  const sourceToResultEdge = createGeneratedTextResultEdge(sourceNode, resultNodeId);
  const resultNode: CanvasNode = {
    id: resultNodeId,
    type: "text",
    position: getGeneratedTextResultPosition(snapshot, sourceNode),
    data: {
      kind: "text",
      title: getGeneratedTextResultTitle(sourceNode, input.catalog || defaultCanvasCatalog),
      prompt: outputText,
      outputText,
      status: "success",
      source: "canvas-text",
      ...(input.taskId ? { taskId: input.taskId } : {}),
      ...(input.model ? { model: input.model } : {}),
      ...(input.providerId ? { providerId: input.providerId } : {}),
      ...(input.credentialLabel ? { credentialLabel: input.credentialLabel } : {}),
      ...(sourceMedia.length > 0 ? { sourceMedia, sourceMediaNodeIds } : {}),
      createdFromNodeIds,
      completedAt
    }
  };

  const nextEdges = [
    ...snapshot.edges.map((edge) => {
      if (!rewireSourceIds.has(edge.source) || !shouldRewireGeneratedTextEdge(edge, resultNodeId, nodeById)) {
        return edge;
      }

      const targetNode = nodeById.get(edge.target);
      return {
        ...edge,
        id: getRewiredTextResultEdgeId(resultNodeId, edge),
        source: resultNodeId,
        sourceHandle: normalizeString(edge.sourceHandle) || "source",
        data: {
          ...(edge.data || {}),
          canvasConnection: true,
          sourceKind: "text" as const,
          targetKind: targetNode?.data.kind || edge.data?.targetKind
        }
      };
    }),
    ...(edgeIds.has(sourceToResultEdge.id) ? [] : [sourceToResultEdge])
  ];

  const nextSnapshot = reconcileCanvasGroups({
    ...snapshot,
    nodes: [
      ...snapshot.nodes.map((node) =>
        node.id === sourceNode.id
          ? {
              ...node,
              data: {
                ...node.data,
                status: "idle" as const,
                outputText: "",
                errorMessage: "",
                taskId: undefined,
                model: undefined,
                providerId: undefined,
                credentialLabel: undefined,
                sourceMedia: undefined,
                sourceMediaNodeIds: undefined
              }
            }
          : node
      ),
      resultNode
    ],
    edges: nextEdges,
    groups: (snapshot.groups || []).map((group) => ({
      ...group,
      nodeIds: upsertGroupNodeAfterSource(group.nodeIds, sourceNode.id, resultNodeId)
    })),
    updatedAt: completedAt
  });

  return syncCanvasConnectedSourceTargets(nextSnapshot, resultNodeId);
}
