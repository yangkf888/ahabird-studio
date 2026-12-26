import { expect, it } from "vitest";
import { canvasBackgroundPlaneExtent, getCanvasBackgroundPattern, getCanvasBackgroundPlaneTransform, getCanvasBackgroundZoomBucket } from "./canvasBackgroundDensity";

it.each([0.01, 0.05, 0.1, 0.18, 0.25, 0.4, 0.6, 2 / 3, 0.9, 1, 1.8])("bounds screen dot density at zoom %s using a power-of-two world grid", zoom => {
  const bucket = getCanvasBackgroundZoomBucket(zoom), pattern = getCanvasBackgroundPattern(bucket);
  expect(pattern.gap / 24).toBe(2 ** bucket);
  expect(pattern.gap * zoom).toBeGreaterThanOrEqual(16 - 1e-10);
  if (bucket > 0) expect(pattern.gap * zoom).toBeLessThan(32 + 1e-10);
  expect(pattern.offset).toBe(pattern.size / 2);
  if (bucket > 0) {
    expect(pattern.size * zoom).toBeGreaterThanOrEqual(4 / 3 - 1e-10);
    expect(pattern.size * zoom).toBeLessThan(8 / 3 + 1e-10);
  }
});

it("preserves every coarse dot's world origin and its membership in the 24-unit base grid", () => {
  for (const zoom of [1, 0.5, 0.25, 0.1]) {
    const { gap, size, offset } = getCanvasBackgroundPattern(getCanvasBackgroundZoomBucket(zoom));
    // React Flow offsets the pattern, then draws a circle centered at size/2.
    const worldPhase = size / 2 - offset;
    expect(worldPhase).toBe(0);
    for (const index of [-3, -1, 0, 1, 3]) expect((worldPhase + index * gap) % 24).toBeCloseTo(0);
  }
});

it("keeps the normal zoom appearance and tolerates an uninitialized viewport", () => {
  expect(getCanvasBackgroundPattern(getCanvasBackgroundZoomBucket(1))).toEqual({ gap: 24, size: 2, offset: 1 });
  for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(getCanvasBackgroundZoomBucket(invalid)).toBe(0);
});

it.each([0.01, 0.1, 0.25, 0.5, 2 / 3, 1, 1.8])("keeps the CSS plane aligned and covering the viewport at zoom %s", zoom => {
  for (const pan of [-100000.25, -49, -24, -0.1, 0, 24, 101.75, 100000]) {
    const plane = getCanvasBackgroundPlaneTransform([pan, -pan, zoom]);
    const gap = 24 * plane.scale;
    expect(plane.scale).toBeGreaterThanOrEqual(2 / 3 - 1e-10);
    for (const [offset, position] of [[plane.x, pan], [plane.y, -pan]]) {
      expect(offset).toBeGreaterThanOrEqual(-gap - 1e-10);
      expect(offset).toBeLessThanOrEqual(0);
      // Every CSS dot maps to the same world lattice after arbitrary signed pan.
      expect((position - offset) / gap).toBeCloseTo(Math.round((position - offset) / gap), 8);
      for (const size of [320, 1080, 3840]) {
        const coveredEnd = offset + (size * canvasBackgroundPlaneExtent.factor + canvasBackgroundPlaneExtent.padding) * plane.scale;
        expect(coveredEnd).toBeGreaterThanOrEqual(size);
      }
    }
  }
});
