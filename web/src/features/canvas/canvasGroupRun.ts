import type { CanvasGroup, CanvasNode, CanvasSnapshot } from "./types";
import { getCanvasGroupInternalEdgeIds } from "./canvasGroups";

const runnableKinds = new Set(["text", "image", "video", "audio"]);

function hasRunnablePrompt(node: CanvasNode) {
  return runnableKinds.has(node.data.kind) && Boolean(String(node.data.prompt || "").trim());
}

function hasGeneratedTextOutput(node: CanvasNode) {
  return node.data.kind === "text" && Boolean(String(node.data.outputText || "").trim());
}

function isRunnableByOwnPrompt(node: CanvasNode) {
  if (!hasRunnablePrompt(node)) {
    return false;
  }

  return !hasGeneratedTextOutput(node);
}

function getCanvasGroup(snapshot: CanvasSnapshot, groupId: string): CanvasGroup | null {
  return (snapshot.groups || []).find((group) => group.id === groupId) || null;
}

function hasIncomingTextSource(
  snapshot: CanvasSnapshot,
  nodeId: string,
  groupNodeIdSet: Set<string>,
  internalEdgeIds: Set<string>
) {
  return snapshot.edges.some((edge) => {
    if (edge.target !== nodeId || !groupNodeIdSet.has(edge.source) || !internalEdgeIds.has(edge.id)) {
      return false;
    }

    const sourceNode = snapshot.nodes.find((node) => node.id === edge.source);
    return Boolean(sourceNode && sourceNode.data.kind === "text" && (isRunnableByOwnPrompt(sourceNode) || hasGeneratedTextOutput(sourceNode)));
  });
}

function isRunnableGroupNode(
  snapshot: CanvasSnapshot,
  node: CanvasNode,
  groupNodeIdSet: Set<string>,
  internalEdgeIds: Set<string>
) {
  return isRunnableByOwnPrompt(node) || (
    runnableKinds.has(node.data.kind) &&
    hasIncomingTextSource(snapshot, node.id, groupNodeIdSet, internalEdgeIds)
  );
}

export function getCanvasGroupRunNodeIds(snapshot: CanvasSnapshot, groupId: string): string[] {
  const group = getCanvasGroup(snapshot, groupId);
  if (!group) {
    return [];
  }

  const groupNodeOrder = group.nodeIds;
  const groupNodeIdSet = new Set(groupNodeOrder);
  const internalEdgeIds = new Set(getCanvasGroupInternalEdgeIds(snapshot, group.nodeIds));
  const runnableNodeIds = groupNodeOrder.filter((nodeId) => {
    const node = snapshot.nodes.find((item) => item.id === nodeId);
    return node ? isRunnableGroupNode(snapshot, node, groupNodeIdSet, internalEdgeIds) : false;
  });
  const runnableSet = new Set(runnableNodeIds);
  const internalEdges = snapshot.edges.filter((edge) =>
    groupNodeIdSet.has(edge.source) &&
    groupNodeIdSet.has(edge.target) &&
    runnableSet.has(edge.source) &&
    runnableSet.has(edge.target) &&
    internalEdgeIds.has(edge.id)
  );

  const incomingCount = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  runnableNodeIds.forEach((nodeId) => {
    incomingCount.set(nodeId, 0);
    outgoing.set(nodeId, []);
  });
  internalEdges.forEach((edge) => {
    outgoing.get(edge.source)?.push(edge.target);
    incomingCount.set(edge.target, (incomingCount.get(edge.target) || 0) + 1);
  });

  const queue = runnableNodeIds.filter((nodeId) => incomingCount.get(nodeId) === 0);
  const ordered: string[] = [];
  while (queue.length > 0) {
    const nodeId = queue.shift() as string;
    ordered.push(nodeId);
    for (const targetId of outgoing.get(nodeId) || []) {
      const nextIncoming = (incomingCount.get(targetId) || 0) - 1;
      incomingCount.set(targetId, nextIncoming);
      if (nextIncoming === 0) {
        queue.push(targetId);
      }
    }
  }

  return ordered.length === runnableNodeIds.length ? ordered : runnableNodeIds;
}
