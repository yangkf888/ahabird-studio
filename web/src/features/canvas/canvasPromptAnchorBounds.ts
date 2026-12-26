type CanvasScreenBounds = Pick<DOMRectReadOnly, "left" | "top" | "right" | "bottom">;

export const canvasPromptGap = 22;

/** Horizontal collision correction only; the composer remains a child of its node. */
export function resolveCanvasPromptAnchorBounds(
  stage: CanvasScreenBounds,
  node: CanvasScreenBounds,
  composerWidth: number,
  viewportZoom: number,
  gutter = 12
) {
  const availableWidth = Math.max(0, stage.right - stage.left - gutter * 2);
  const visible = node.right > stage.left && node.left < stage.right &&
    node.bottom > stage.top && node.top < stage.bottom;
  if (!visible || !availableWidth || !Number.isFinite(composerWidth) || composerWidth <= 0) {
    return { shift: 0, availableWidth, visible };
  }

  const width = Math.min(composerWidth, availableWidth);
  const desiredLeft = (node.left + node.right - width) / 2;
  const clampedLeft = Math.max(stage.left + gutter, Math.min(desiredLeft, stage.right - gutter - width));
  const zoom = Number.isFinite(viewportZoom) && viewportZoom > 0 ? viewportZoom : 1;
  return { shift: (clampedLeft - desiredLeft) / zoom, availableWidth, visible };
}

/** Keep the controls reachable even when there is no more room below the node.
 * Use the unshifted node as the origin so repeated measurements never drift. */
export function resolveCanvasPromptFootprint(
  stage: CanvasScreenBounds, node: CanvasScreenBounds, composer: Pick<DOMRectReadOnly, "width" | "height">,
  viewportZoom: number, horizontal: ReturnType<typeof resolveCanvasPromptAnchorBounds>
) {
  const zoom = Number.isFinite(viewportZoom) && viewportZoom > 0 ? viewportZoom : 1;
  const width = Math.min(horizontal.availableWidth, composer.width);
  const left = (node.left + node.right - width) / 2 + horizontal.shift * zoom;
  const origin = node.bottom + canvasPromptGap;
  const top = Math.min(origin, Math.max(stage.top + 12, stage.bottom - 12 - composer.height));
  return {
    shiftY: (top - origin) / zoom,
    overlaps: (overlay: CanvasScreenBounds | null) => Boolean(horizontal.visible && overlay &&
      overlay.right > overlay.left && overlay.bottom > overlay.top &&
      overlay.right > left && overlay.left < left + width &&
      overlay.bottom > top && overlay.top < top + composer.height)
  };
}

/** Expand below the node without moving the composer's existing top anchor. */
export function resolveCanvasPromptExpansionBounds({
  stageBottom, nodeBottom, collapsedHeight, chromeHeight
}: {
  stageBottom: number; nodeBottom: number; collapsedHeight: number; chromeHeight: number;
}) {
  const normalTop = nodeBottom + canvasPromptGap;
  // The target includes the toolbar, references, borders and padding.
  const preferredHeight = Math.max(0, 730 - chromeHeight);
  const availableHeight = stageBottom - 12 - normalTop - chromeHeight;
  // A node near the lower edge must not make Expand shrink the existing input.
  // Its content remains scrollable, and panning the canvas reveals more room.
  const minimumHeight = Math.max(0, collapsedHeight - chromeHeight);
  return {
    promptHeight: Math.floor(Math.max(minimumHeight, Math.min(preferredHeight, availableHeight)))
  };
}
