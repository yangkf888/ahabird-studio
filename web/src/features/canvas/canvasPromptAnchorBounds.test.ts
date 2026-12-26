import { describe, expect, it } from "vitest";
import { resolveCanvasPromptAnchorBounds, resolveCanvasPromptExpansionBounds, resolveCanvasPromptFootprint } from "./canvasPromptAnchorBounds";

const stage = { left: 64, top: 120, right: 1442, bottom: 900 };
const node = { left: 211, top: 180, right: 591, bottom: 425 };

describe("node-bound composer horizontal bounds", () => {
  it("corrects only the clipped portion at the left and right edges", () => {
    expect(resolveCanvasPromptAnchorBounds(stage, node, 760, 1)).toEqual({
      shift: 55, availableWidth: 1354, visible: true
    });
    expect(resolveCanvasPromptAnchorBounds(stage, { ...node, left: 1080, right: 1460 }, 760, 1).shift).toBe(-220);
    expect(resolveCanvasPromptAnchorBounds(stage, { ...node, left: 500, right: 880 }, 760, 1).shift).toBe(0);
  });

  it("converts the screen correction into node coordinates at different zoom levels", () => {
    expect(resolveCanvasPromptAnchorBounds(stage, node, 760, .5).shift).toBe(110);
    expect(resolveCanvasPromptAnchorBounds(stage, node, 760, 2).shift).toBe(27.5);
    expect(resolveCanvasPromptAnchorBounds(stage, node, 760, Number.NaN).shift).toBe(55);
  });

  it("limits narrow workspaces to their width minus the two safe gutters", () => {
    expect(resolveCanvasPromptAnchorBounds({ ...stage, right: 364 }, { ...node, left: 170, right: 270 }, 760, 1))
      .toEqual({ shift: -6, availableWidth: 276, visible: true });
  });

  it("stops boundary correction when the attached node is completely outside the stage", () => {
    expect(resolveCanvasPromptAnchorBounds(stage, { ...node, left: -420, right: -40 }, 760, 1))
      .toEqual({ shift: 0, availableWidth: 1354, visible: false });
    expect(resolveCanvasPromptAnchorBounds(stage, { ...node, top: 940, bottom: 1185 }, 760, 1).visible).toBe(false);
    expect(resolveCanvasPromptAnchorBounds(stage, { ...node, top: 90, bottom: 130 }, 760, 1).visible).toBe(true);
  });
});

describe("node parameters near the bottom tools", () => {
  const area = { left: 64, top: 0, right: 908, bottom: 720 };
  const item = { left: 315, top: 254, right: 657, bottom: 466 };
  const dock = { left: 277, right: 695, top: 600, bottom: 704 };
  const composer = { width: 560, height: 231 };
  function placement(rect = item, zoom = .9) {
    return resolveCanvasPromptFootprint(area, rect, composer, zoom,
      resolveCanvasPromptAnchorBounds(area, rect, composer.width, zoom));
  }
  it("keeps the complete toolbar in the viewport, yielding only overlapping chrome", () => {
    for (const zoom of [.4, .9, 1, 2]) {
      const result = placement(item, zoom);
      expect(result.shiftY * zoom).toBeCloseTo(-11);
      expect(result.overlaps(dock)).toBe(true);
      expect(result.overlaps({ ...dock, left: 780, right: 896 })).toBe(false);
    }
  });
  it("restores the dock when the node moves away or off screen", () => {
    const high = placement({ ...item, bottom: 295 });
    expect(high.shiftY).toBe(0);
    expect(high.overlaps(dock)).toBe(false);
    expect(placement({ ...item, top: 740, bottom: 890 }).overlaps(dock)).toBe(false);
    expect(placement().overlaps(null)).toBe(false);
  });
});

describe("node-bound composer downward expansion", () => {
  const input = { stageBottom: 900, nodeBottom: 425, collapsedHeight: 290, chromeHeight: 170 };

  it("fits the expanded editor below the node with its top kept at the existing gap", () => {
    const result = resolveCanvasPromptExpansionBounds(input);
    expect(result).toEqual({ promptHeight: 271 });
    expect(input.nodeBottom + 22 + input.chromeHeight + result.promptHeight).toBe(888);
  });

  it("uses the same available space when the workspace and attached node scroll together", () => {
    expect(resolveCanvasPromptExpansionBounds({ ...input, stageBottom: 800, nodeBottom: 325 }))
      .toEqual({ promptHeight: 271 });
  });

  it("retains at least the collapsed height near the bottom instead of flipping or shrinking", () => {
    const result = resolveCanvasPromptExpansionBounds({ ...input, nodeBottom: 700 });
    expect(result).toEqual({ promptHeight: 120 });
  });

  it("reaches 730px including controls when there is room below the node", () => {
    const result = resolveCanvasPromptExpansionBounds({ ...input, stageBottom: 1400, nodeBottom: 200 });
    expect(result.promptHeight + input.chromeHeight).toBe(730);
  });

  it("does not consume the space above the node when the lower viewport is cramped", () => {
    const result = resolveCanvasPromptExpansionBounds({ ...input, stageBottom: 350, nodeBottom: 200 });
    expect(result).toEqual({ promptHeight: 120 });
  });

  it("gives space saved by a wider toolbar to the editor below the same top anchor", () => {
    const result = resolveCanvasPromptExpansionBounds({ ...input, chromeHeight: 100 });
    expect(result).toEqual({ promptHeight: 341 });
    expect(input.nodeBottom + 22 + 100 + result.promptHeight).toBe(888);
  });
});
