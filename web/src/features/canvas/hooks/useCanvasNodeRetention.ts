import { useLayoutEffect, useMemo, useState } from "react";
import { getCanvasNodeIndex } from "../canvasGraphIndex";
import type { CanvasNode } from "../types";

// Chosen from local 5/20/100/300-node text and media measurements. This is a
// bounded instance-retention policy, not a frame-rate guarantee at any scale.
export const CANVAS_RETAINED_NODE_LIMIT = 300;

/** Preserve an already-mounted small scene until its active editors finish.
 * Large/panorama scenes start with culling and never opt out just on selection. */
export function useCanvasNodeRetention(nodes: CanvasNode[], selectedIds: string[], editorNodeId: string | null | undefined,
  stage: HTMLElement | null): boolean {
  const eligible = useMemo(() => nodes.length <= CANVAS_RETAINED_NODE_LIMIT && !nodes.some(node => node.data.panorama720 &&
    (node.data.mediaType || (node.data.kind === "video" || node.data.kind === "audio" ? node.data.kind : "image")) === "image"), [nodes]);
  const [retaining, setRetaining] = useState(eligible);
  if (eligible && !retaining) setRetaining(true);
  const hasSelectedNode = useMemo(() => {
    if (eligible || !retaining) return false;
    const { nodesById } = getCanvasNodeIndex(nodes);
    return nodes.some(node => node.selected) || selectedIds.some(id => nodesById.has(id)) || Boolean(editorNodeId && nodesById.has(editorNodeId));
  }, [eligible, retaining, nodes, selectedIds, editorNodeId]);
  useLayoutEffect(() => {
    if (eligible || !retaining || !stage) return;
    let disposed = false;
    const releaseIfInactive = () => {
      if (disposed) return;
      const focused = stage.ownerDocument.activeElement?.closest(".react-flow__node");
      // Expanded text editors render in portals. Their owning node marks its
      // transient editor/selection state inside this Stage, never the document.
      if (hasSelectedNode || focused && stage.contains(focused) || stage.querySelector('[data-canvas-active-editor="true"]')) return;
      setRetaining(false);
    };
    // Let focusout/focusin finish as one transition before deciding to unmount.
    const schedule = () => queueMicrotask(releaseIfInactive);
    const observer = new MutationObserver(schedule);
    observer.observe(stage, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-canvas-active-editor"] });
    stage.addEventListener("focusin", schedule, true);
    stage.addEventListener("focusout", schedule, true);
    releaseIfInactive();
    return () => {
      disposed = true; observer.disconnect();
      stage.removeEventListener("focusin", schedule, true);
      stage.removeEventListener("focusout", schedule, true);
    };
  }, [eligible, retaining, hasSelectedNode, stage, nodes]);
  return eligible || retaining;
}
