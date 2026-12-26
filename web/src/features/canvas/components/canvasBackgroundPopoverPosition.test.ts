import { describe, expect, it } from "vitest";

import { getCanvasBackgroundPopoverPosition, type CanvasBackgroundPopoverRect } from "./canvasBackgroundPopoverPosition";

const rect = (left: number, top: number, width: number, height: number): CanvasBackgroundPopoverRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height });
const viewport = { width: 800, height: 600 };
const menu = { width: 160, height: 204 };

describe("Canvas background popover positioning", () => {
  it("prefers below the anchor with the existing seven-pixel palette gap", () => {
    expect(getCanvasBackgroundPopoverPosition({ anchor: rect(100, 250, 90, 30), viewport, menu }))
      .toEqual({ left: 100, top: 287, maxWidth: 160, maxHeight: 204 });
  });

  it("flips above and clamps horizontally near the bottom-right corner", () => {
    expect(getCanvasBackgroundPopoverPosition({ anchor: rect(700, 550, 80, 30), viewport, menu }))
      .toEqual({ left: 632, top: 339, maxWidth: 160, maxHeight: 204 });
  });

  it("clamps an anchor partially outside the left and top edges", () => {
    expect(getCanvasBackgroundPopoverPosition({ anchor: rect(-20, -15, 90, 30), viewport, menu }))
      .toEqual({ left: 8, top: 22, maxWidth: 160, maxHeight: 204 });
  });

  it.each([
    { anchor: rect(30, 90, 60, 30), expected: { left: 30, top: 127, maxWidth: 160, maxHeight: 125 } },
    { anchor: rect(30, 150, 60, 30), expected: { left: 30, top: 8, maxWidth: 160, maxHeight: 135 } }
  ])("uses the larger scrollable side when neither side fits: $anchor.top", ({ anchor, expected }) => {
    expect(getCanvasBackgroundPopoverPosition({ anchor, viewport: { width: 300, height: 260 }, menu }))
      .toEqual(expected);
  });

  it("intersects canvas bounds with the viewport before placing the palette", () => {
    expect(getCanvasBackgroundPopoverPosition({ anchor: rect(730, 520, 60, 30), viewport, menu,
      bounds: { left: 200, top: 100, right: 950, bottom: 580 } }))
      .toEqual({ left: 632, top: 309, maxWidth: 160, maxHeight: 204 });
  });

  it("keeps a shrinking viewport palette within both canvas and viewport edges", () => {
    const position = getCanvasBackgroundPopoverPosition({ anchor: rect(100, 55, 35, 20),
      viewport: { width: 140, height: 100 }, menu,
      bounds: { left: 20, top: -30, right: 250, bottom: 150 } });
    expect(position).toEqual({ left: 28, top: 8, maxWidth: 104, maxHeight: 40 });
    expect(position.left + position.maxWidth).toBeLessThanOrEqual(132);
    expect(position.top + position.maxHeight).toBeLessThanOrEqual(92);
  });

  it("reads the measured menu dimensions and supports explicit gap and margin", () => {
    expect(getCanvasBackgroundPopoverPosition({ anchor: rect(10, 50, 90, 30), viewport,
      menu: { width: 220, height: 90 }, gap: 12, margin: 16 }))
      .toEqual({ left: 16, top: 92, maxWidth: 220, maxHeight: 90 });
  });

  it.each([
    { viewport: { width: 10, height: 6 }, bounds: undefined },
    { viewport, bounds: { left: 900, top: 700, right: 1000, bottom: 800 } },
    { viewport: { width: 0, height: 0 }, bounds: undefined }
  ])("does not overflow when the available rectangle collapses", ({ viewport: view, bounds }) => {
    const position = getCanvasBackgroundPopoverPosition({ anchor: rect(10, 10, 20, 20), viewport: view, menu, bounds });
    expect(position.left).toBeGreaterThanOrEqual(0);
    expect(position.top).toBeGreaterThanOrEqual(0);
    expect(position.maxWidth).toBeGreaterThanOrEqual(0);
    expect(position.maxHeight).toBeGreaterThanOrEqual(0);
    expect(position.left + position.maxWidth).toBeLessThanOrEqual(view.width);
    expect(position.top + position.maxHeight).toBeLessThanOrEqual(view.height);
  });
});
