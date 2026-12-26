import type { Viewport, XYPosition } from "@xyflow/react";

export function getFlowViewportPosition(position: XYPosition, viewport: Viewport): XYPosition {
  return {
    x: position.x * viewport.zoom + viewport.x,
    y: position.y * viewport.zoom + viewport.y
  };
}
