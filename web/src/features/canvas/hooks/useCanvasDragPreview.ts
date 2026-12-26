import type { CanvasDocumentChangeSet } from "../canvasDocumentOperations";
import { applyNodeChanges, type NodePositionChange, type XYPosition } from "@xyflow/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type SetStateAction } from "react";
import { getCanvasNodeIndex } from "../canvasGraphIndex";
import { createCanvasViewPreviewStore } from "../canvasViewPreviewStore";
import type { CanvasNode, CanvasSnapshot } from "../types";

const emptyChanges: NodePositionChange[] = [];
const samePosition = (left: XYPosition | undefined, right: XYPosition | undefined) =>
  left === right || Boolean(left && right && left.x === right.x && left.y === right.y);

/** Gesture frames update only ephemeral views. React/document owners see the
 * gesture boundary, and the final updater always merges into current authority. */
export function useCanvasDragPreview(snapshot: CanvasSnapshot, onSnapshotChange: (update: SetStateAction<CanvasSnapshot>, changes?: CanvasDocumentChangeSet) => void,
  prepareChanges?: (changes: NodePositionChange[]) => NodePositionChange[], onViewChanges?: (changes: NodePositionChange[]) => void) {
  const pending = useRef(new Map<string, NodePositionChange>());
  const origins = useRef(new Map<string, XYPosition>());
  const blocked = useRef(new Set<string>());
  const groupDrag = useRef(false), active = useRef(false), epoch = useRef(0);
  const ended = useRef(false), mounted = useRef(true);
  const frame = useRef<number | null>(null);
  const committed = useRef({ snapshot, onSnapshotChange, prepareChanges, onViewChanges });
  const [store] = useState(() => createCanvasViewPreviewStore(emptyChanges));
  const [dragging, setDragging] = useState(false);
  useLayoutEffect(() => {
    committed.current = { snapshot, onSnapshotChange, prepareChanges, onViewChanges };
    if (!pending.current.size) return;
    const nodes = getCanvasNodeIndex(snapshot.nodes).nodesById;
    for (const id of pending.current.keys()) {
      const node = nodes.get(id), origin = origins.current.get(id);
      if (!node || !origin || !samePosition(node.position, origin)) { pending.current.delete(id); blocked.current.add(id); }
    }
    const previous = store.getSnapshot(), next = previous.filter(change => pending.current.has(change.id));
    if (next.length !== previous.length) store.publish(next);
  }, [snapshot, onSnapshotChange, prepareChanges, onViewChanges, store]);

  const cancelPreviewFrame = useCallback(() => {
    epoch.current++;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const finish = useCallback(() => {
    if (!mounted.current) return;
    // pointerup may precede D3's mouseup/dragging:false notification. Once this
    // gesture is terminal, its final packet must not create a new origin.
    ended.current = true;
    cancelPreviewFrame();
    const updates = Array.from(pending.current.values(), change => ({ ...change, dragging: false }));
    const finalChanges = groupDrag.current ? updates : committed.current.prepareChanges?.(updates) ?? updates;
    const startingPositions = new Map(origins.current);
    pending.current.clear(); origins.current.clear(); blocked.current.clear(); groupDrag.current = false;
    store.publish(emptyChanges);
    if (active.current) { active.current = false; setDragging(false); }
    if (!finalChanges.length) return;
    committed.current.onSnapshotChange(current => {
      const nodes = getCanvasNodeIndex(current.nodes).nodesById;
      const applicable = finalChanges.filter(change => {
        const node = nodes.get(change.id), origin = startingPositions.get(change.id);
        return node && origin && samePosition(node.position, origin);
      });
      const moved = applicable.some(change => change.position && !samePosition(nodes.get(change.id)!.position, change.position));
      return moved ? { ...current, nodes: applyNodeChanges(applicable, current.nodes), updatedAt: new Date().toISOString() } : current;
    }, { kind: "layout", affectedNodeIds: finalChanges.map(change => change.id) });
  }, [cancelPreviewFrame, store]);

  const begin = useCallback((event?: MouseEvent | TouchEvent | ReactMouseEvent) => {
    if (!mounted.current || event && "buttons" in event && event.buttons === 0) return;
    // Only a real Flow drag-start or the group frame's pointerdown may reopen
    // a terminal gesture; D3 can emit old dragging:true after window blur.
    ended.current = false;
  }, []);

  const preview = useCallback((updates: NodePositionChange[]) => {
    if (!mounted.current || ended.current) return;
    const nodes = getCanvasNodeIndex(committed.current.snapshot.nodes).nodesById;
    for (const change of updates) {
      const node = nodes.get(change.id);
      if (!node || blocked.current.has(change.id)) continue;
      if (!origins.current.has(change.id)) origins.current.set(change.id, { ...node.position });
      pending.current.set(change.id, { ...pending.current.get(change.id), ...change });
    }
    if (updates.some(change => change.dragging === false)) { finish(); return; }
    if (!pending.current.size) return;
    if (!active.current) { active.current = true; setDragging(true); }
    if (frame.current === null) {
      const generation = epoch.current;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (generation !== epoch.current) return;
        const updates = Array.from(pending.current.values());
        const prepared = groupDrag.current ? updates : committed.current.prepareChanges?.(updates) ?? updates;
        const previous = store.getSnapshot();
        // Keep group overlays idle while the raw pointer moves inside the same
        // snap. Retain raw pending positions for release and threshold exits.
        if (previous.length !== prepared.length || prepared.some((change, index) => {
          const before = previous[index];
          return before.id !== change.id || before.dragging !== change.dragging
            || !samePosition(before.position, change.position) || !samePosition(before.positionAbsolute, change.positionAbsolute);
        })) store.publish(prepared);
        // A controlled re-projection may need repair even when preview agrees.
        committed.current.onViewChanges?.(prepared);
      });
    }
  }, [finish, store]);

  const moveGroup = useCallback((groupId: string, delta: XYPosition) => {
    if (!mounted.current || ended.current) return;
    const current = committed.current.snapshot, nodes = getCanvasNodeIndex(current.nodes).nodesById;
    const updates = (current.groups?.find(group => group.id === groupId)?.nodeIds ?? []).flatMap(id => {
      const node = nodes.get(id);
      if (!node || blocked.current.has(id)) return [];
      const position = pending.current.get(id)?.position ?? node.position;
      return [{ id, type: "position" as const, dragging: true, position: { x: position.x + delta.x, y: position.y + delta.y } }];
    });
    if (!updates.length) return;
    groupDrag.current = true;
    preview(updates);
  }, [preview]);

  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") finish(); };
    window.addEventListener("beforeunload", finish, true);
    window.addEventListener("pagehide", finish, true);
    window.addEventListener("blur", finish);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("mouseup", finish);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("beforeunload", finish, true);
      window.removeEventListener("pagehide", finish, true);
      window.removeEventListener("blur", finish);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("mouseup", finish);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [finish]);
  useLayoutEffect(() => {
    mounted.current = true;
    const pendingPositions = pending.current, originPositions = origins.current, blockedIds = blocked.current;
    return () => {
      mounted.current = false; ended.current = true;
      cancelPreviewFrame();
      pendingPositions.clear(); originPositions.clear(); blockedIds.clear();
    };
  }, [cancelPreviewFrame]);

  const applyPreview = useCallback((nodes: CanvasNode[]) => {
    const preview = store.getSnapshot();
    if (!preview.length) return nodes;
    const byId = getCanvasNodeIndex(nodes).nodesById;
    const valid = preview.filter(change => {
      const node = byId.get(change.id), origin = origins.current.get(change.id);
      return node && origin && samePosition(node.position, origin);
    });
    return valid.length ? applyNodeChanges(valid, nodes) : nodes;
  }, [store]);
  return { begin, preview, finish, moveGroup, store, applyPreview, dragging,
    get displaySnapshot() {
      const current = committed.current.snapshot;
      return store.getSnapshot().length ? { ...current, nodes: applyPreview(current.nodes) } : current;
    }
  };
}
