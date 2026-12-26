import type { CanvasDocumentChangeSet } from "../canvasDocumentOperations";
import { applyEdgeChanges, applyNodeChanges, type EdgeChange, type EdgeSelectionChange, type NodeChange, type NodeSelectionChange } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import type { CanvasEdge, CanvasNode, CanvasSnapshot } from "../types";

const emptyPreview = { nodes: [] as NodeSelectionChange[], edges: [] as EdgeSelectionChange[] };

/** Marquee feedback stays local; document/editor subscriptions update once on release. */
export function useCanvasSelectionPreview(snapshot: CanvasSnapshot,
  onSnapshotChange: (update: SetStateAction<CanvasSnapshot>, changes?: CanvasDocumentChangeSet) => void, onSelect: (ids: string[]) => void) {
  const active = useRef(false);
  const nodes = useRef(new Map<string, NodeSelectionChange>());
  const edges = useRef(new Map<string, EdgeSelectionChange>());
  const [selecting, setSelecting] = useState(false);
  const [preview, setPreview] = useState(emptyPreview);
  const begin = useCallback(() => { active.current = true; setSelecting(true); }, []);
  const isSelecting = useCallback(() => active.current, []);
  const filterNodes = useCallback((changes: NodeChange<CanvasNode>[]) => {
    if (!active.current) return changes;
    for (const change of changes) if (change.type === "select") nodes.current.set(change.id, change);
    setPreview(current => ({ ...current, nodes: Array.from(nodes.current.values()) }));
    return changes.filter(change => change.type !== "select");
  }, []);
  const filterEdges = useCallback((changes: EdgeChange<CanvasEdge>[]) => {
    if (!active.current) return changes;
    for (const change of changes) if (change.type === "select") edges.current.set(change.id, change);
    setPreview(current => ({ ...current, edges: Array.from(edges.current.values()) }));
    return changes.filter(change => change.type !== "select");
  }, []);
  const finish = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    const nodeChanges = Array.from(nodes.current.values()), edgeChanges = Array.from(edges.current.values());
    nodes.current.clear(); edges.current.clear();
    setSelecting(false); setPreview(emptyPreview);
    if (nodeChanges.length || edgeChanges.length) onSnapshotChange(current => ({ ...current,
      nodes: nodeChanges.length ? applyNodeChanges(nodeChanges, current.nodes) : current.nodes,
      edges: edgeChanges.length ? applyEdgeChanges(edgeChanges, current.edges) : current.edges }),
      { kind: "interaction", affectedNodeIds: nodeChanges.map(change => change.id), affectedEdgeIds: edgeChanges.map(change => change.id) });
    onSelect(applyNodeChanges(nodeChanges, snapshot.nodes).filter(node => node.selected).map(node => node.id));
  }, [onSelect, onSnapshotChange, snapshot.nodes]);
  useEffect(() => {
    window.addEventListener("blur", finish);
    window.addEventListener("pointercancel", finish);
    return () => { window.removeEventListener("blur", finish); window.removeEventListener("pointercancel", finish); };
  }, [finish]);
  const applyNodes = useCallback((input: CanvasNode[]) => preview.nodes.length ? applyNodeChanges(preview.nodes, input) : input, [preview.nodes]);
  const applyEdges = useCallback((input: CanvasEdge[]) => preview.edges.length ? applyEdgeChanges(preview.edges, input) : input, [preview.edges]);
  return { begin, finish, isSelecting, selecting, filterNodes, filterEdges, applyNodes, applyEdges };
}
