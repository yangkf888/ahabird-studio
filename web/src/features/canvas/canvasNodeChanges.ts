import { applyNodeChanges, type NodeChange } from "@xyflow/react";
import { applyCanvasEdgeChanges } from "./canvasConnections";
import { reconcileCanvasGroups } from "./canvasGroups";
import type { CanvasNode, CanvasSnapshot } from "./types";

/** Apply structural edits only after detaching references with their source identities intact. */
export function applyCanvasNodeChanges(snapshot: CanvasSnapshot, changes: NodeChange<CanvasNode>[], selectedEdgeIds: readonly string[] = []): CanvasSnapshot {
  if (!changes.length) return snapshot;
  const removedIds = new Set(changes.filter(change => change.type === "remove").map(change => change.id));
  const edgeIds = new Set(selectedEdgeIds);
  if (removedIds.size) {
    for (const edge of snapshot.edges) if (removedIds.has(edge.source) || removedIds.has(edge.target)) edgeIds.add(edge.id);
  }
  // React Flow can report edge removals after node removals, including before previews load.
  const detached = removedIds.size
    ? applyCanvasEdgeChanges(snapshot, [...edgeIds].map(id => ({ type: "remove" as const, id })), removedIds) : snapshot;
  const next = { ...detached, nodes: applyNodeChanges(changes, detached.nodes) as CanvasNode[] };
  if (changes.every(change => change.type === "select")) return next;
  const touched = { ...next, updatedAt: new Date().toISOString() };
  // Geometry and selection changes never alter group membership.
  return changes.some(change => change.type === "remove" || change.type === "add" || change.type === "replace")
    ? reconcileCanvasGroups(touched) : touched;
}
