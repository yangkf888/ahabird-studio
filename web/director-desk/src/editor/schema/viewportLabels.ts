export const VIEWPORT_OBJECT_LABEL_VERTICAL_GAP = 0.18;
export const VIEWPORT_OBJECT_LABEL_VISUAL_CLEARANCE = 0.28;

export function getViewportObjectLabelY(anchorY: number): number {
  return anchorY + VIEWPORT_OBJECT_LABEL_VISUAL_CLEARANCE;
}
