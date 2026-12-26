import type { Viewport } from "@xyflow/react";
import { getCanvasNodeSize } from "./canvasGroups";
import { getCanvasReferenceAssetIds } from "./canvasSync";
import type { CanvasSnapshot } from "./types";

// Include the inputs of a visible target even if the source sits outside the
// viewport. Signing priority must never change reference order or graph data.
export function getCanvasVisiblePreviewIds(snapshot: CanvasSnapshot, viewport: Viewport,
  width: number, height: number, selectedId: string | null) {
  const ids = new Set<string>(), targets = new Set<string>();
  const margin = 160;
  for (const node of snapshot.nodes) {
    if (!node.selected && node.id !== selectedId) {
      const x = node.position.x * viewport.zoom + viewport.x;
      const y = node.position.y * viewport.zoom + viewport.y;
      if (x > width + margin || y > height + margin) continue;
      const size = getCanvasNodeSize(node);
      if (x + size.width * viewport.zoom < -margin || y + size.height * viewport.zoom < -margin) continue;
    }
    targets.add(node.id);
    for (const id of getCanvasReferenceAssetIds(node.data)) ids.add(id);
  }
  const sources = new Set(snapshot.edges.filter(edge => targets.has(edge.target)).map(edge => edge.source));
  for (const node of snapshot.nodes) if (sources.has(node.id) && node.data.assetId) ids.add(node.data.assetId);
  return ids;
}
