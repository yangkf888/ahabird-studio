import { Handle } from "@xyflow/react";
import type { ComponentProps } from "react";

/** Keep Flow's measured anchor in world coordinates. Its visual and hit-area
 * layers scale independently so the control stays usable when zoomed out. */
export function CanvasNodeHandle(props: ComponentProps<typeof Handle>) {
  return <Handle {...props}><span className="canvas-node__handle-control" aria-hidden="true" /></Handle>;
}
