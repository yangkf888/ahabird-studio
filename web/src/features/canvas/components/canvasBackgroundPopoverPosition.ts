export type CanvasBackgroundPopoverSize = { width: number; height: number };
export type CanvasBackgroundPopoverBounds = { left: number; top: number; right: number; bottom: number };
export type CanvasBackgroundPopoverRect = CanvasBackgroundPopoverBounds & CanvasBackgroundPopoverSize;
export type CanvasBackgroundPopoverPosition = { left: number; top: number; maxWidth: number; maxHeight: number };
export type CanvasBackgroundPopoverOptions = {
  anchor: CanvasBackgroundPopoverRect;
  viewport: CanvasBackgroundPopoverSize;
  menu: CanvasBackgroundPopoverSize;
  bounds?: CanvasBackgroundPopoverBounds;
  gap?: number;
  margin?: number;
};

const clamp = (value: number, minimum: number, maximum: number) => Math.max(minimum, Math.min(value, maximum));

/** Viewport coordinates for a fixed palette, with any overflow scrolling inside it. */
export function getCanvasBackgroundPopoverPosition({
  anchor, viewport, menu, bounds, gap = 7, margin = 8
}: CanvasBackgroundPopoverOptions): CanvasBackgroundPopoverPosition {
  const viewportWidth = Math.max(0, viewport.width);
  const viewportHeight = Math.max(0, viewport.height);
  const boundsLeft = clamp(bounds?.left ?? 0, 0, viewportWidth);
  const boundsTop = clamp(bounds?.top ?? 0, 0, viewportHeight);
  const boundsRight = clamp(bounds?.right ?? viewportWidth, boundsLeft, viewportWidth);
  const boundsBottom = clamp(bounds?.bottom ?? viewportHeight, boundsTop, viewportHeight);
  // Collapse the margins as well when a very small viewport has no usable space.
  const horizontalMargin = Math.min(Math.max(0, margin), (boundsRight - boundsLeft) / 2);
  const verticalMargin = Math.min(Math.max(0, margin), (boundsBottom - boundsTop) / 2);
  const left = boundsLeft + horizontalMargin;
  const right = boundsRight - horizontalMargin;
  const top = boundsTop + verticalMargin;
  const bottom = boundsBottom - verticalMargin;
  const anchorGap = Math.max(0, gap);
  const menuHeight = Math.max(0, menu.height);
  const below = Math.max(0, bottom - Math.max(top, anchor.bottom + anchorGap));
  const above = Math.max(0, Math.min(bottom, anchor.top - anchorGap) - top);
  const opensBelow = below >= menuHeight || (above < menuHeight && below >= above);
  const maxWidth = Math.min(Math.max(0, menu.width), right - left);
  const maxHeight = Math.min(menuHeight, opensBelow ? below : above);

  return {
    left: clamp(anchor.left, left, right - maxWidth),
    top: clamp(opensBelow ? anchor.bottom + anchorGap : anchor.top - anchorGap - maxHeight, top, bottom - maxHeight),
    maxWidth,
    maxHeight
  };
}
