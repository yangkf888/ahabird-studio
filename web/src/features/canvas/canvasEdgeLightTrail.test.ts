import { describe, expect, it } from "vitest";
import {
  createCanvasEdgeLightTrailSlices,
  getCanvasEdgeLightTrailGeometry,
  getCanvasEdgeLightTrailProfile,
  getCanvasEdgeLightTrailSliceCount
} from "./canvasEdgeLightTrail";

describe("canvas edge light trail geometry", () => {
  it("keeps the full detail for up to three edges and shares a bounded slice budget across denser graphs", () => {
    for (const edges of [1, 2, 3]) expect(getCanvasEdgeLightTrailSliceCount(edges)).toBe(44);
    for (const edges of [4, 8, 16, 30, 39]) {
      const count = getCanvasEdgeLightTrailSliceCount(edges);
      expect(count).toBeGreaterThanOrEqual(4);
      expect(count * edges).toBeLessThanOrEqual(Math.max(132, 4 * edges));
    }
    expect(getCanvasEdgeLightTrailSliceCount(30)).toBe(4);
  });

  it.each([4, 7, 16, 44])("keeps overlapping continuous color coverage and a single dash at %s slices", count => {
    const geometry = getCanvasEdgeLightTrailGeometry(400, 1, count);
    const slices = createCanvasEdgeLightTrailSlices(geometry);
    expect(slices).toHaveLength(count);
    expect(slices[0]).toMatchObject({ position: 0, hue: 0, coreOpacity: 0 });
    expect(slices.at(-1)).toMatchObject({ position: 1, hue: 300, width: 0, opacity: 0, coreOpacity: 0 });
    // Slice width follows spacing, so coarser profiles do not open gaps.
    for (let index = 1; index < slices.length; index++) {
      expect(slices[index].hue).toBeGreaterThan(slices[index - 1].hue);
      expect(geometry.sliceLength).toBeCloseTo(2 * (slices[index].offset - slices[index - 1].offset));
    }
    expect(geometry.tailLength).toBeCloseTo(232);
    expect(geometry.dashGap).toBeGreaterThan(2 * geometry.travelDistance);
    const period = geometry.sliceLength + geometry.dashGap;
    for (const slice of slices) {
      for (const progress of [0, .25, .5, .75, 1]) {
        const start = progress * geometry.travelDistance - slice.offset;
        expect(start - period + geometry.sliceLength).toBeLessThan(0);
        expect(start + period).toBeGreaterThan(geometry.pathLength);
      }
    }
  });

  it("keeps a visible tail on a short edge without letting it cover the entire edge", () => {
    const geometry = getCanvasEdgeLightTrailGeometry(35, 1);
    expect(geometry.tailLength).toBeGreaterThan(geometry.pathLength * 0.5);
    expect(geometry.tailLength).toBeLessThan(geometry.pathLength);
    const slices = createCanvasEdgeLightTrailSlices(geometry);
    const spacing = slices[1].offset - slices[0].offset;
    expect(geometry.sliceLength).toBeGreaterThan(spacing);
  });

  it("keeps a long highlight while never making it thicker than the base line when zooming out", () => {
    const reference = getCanvasEdgeLightTrailGeometry(10_000, 1);
    const referenceSlices = createCanvasEdgeLightTrailSlices(reference);
    for (const zoom of [0.25, 0.75, 1.5, 3]) {
      const geometry = getCanvasEdgeLightTrailGeometry(10_000, zoom);
      const slices = createCanvasEdgeLightTrailSlices(geometry);
      expect(geometry.tailLength * zoom).toBeCloseTo(reference.tailLength);
      expect(geometry.sliceLength * zoom).toBeCloseTo(reference.sliceLength);
      expect(slices[4].width * zoom).toBeCloseTo(referenceSlices[4].width * Math.min(zoom, 1));
      expect(Math.max(...slices.map(slice => slice.width * zoom))).toBeLessThan(1.55 * zoom);
    }
  });

  it("lights a substantial span of ordinary edges instead of capping every trail at a short 90px dash", () => {
    for (const length of [180, 400, 800]) {
      const geometry = getCanvasEdgeLightTrailGeometry(length, 1);
      expect(geometry.tailLength / length).toBeGreaterThan(0.5);
      expect(geometry.tailLength / length).toBeLessThan(0.65);
    }
  });

  it("never brings a repeated dash into the edge during a full journey", () => {
    for (const length of [8, 90, 400, 8_000]) {
      const geometry = getCanvasEdgeLightTrailGeometry(length, 1);
      const period = geometry.sliceLength + geometry.dashGap;
      expect(geometry.dashGap).toBeGreaterThan(2 * geometry.travelDistance);
      for (const slice of createCanvasEdgeLightTrailSlices(geometry)) {
        for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.95, 1]) {
          const start = progress * geometry.travelDistance - slice.offset;
          expect(start - period + geometry.sliceLength).toBeLessThan(0);
          expect(start + period).toBeGreaterThan(geometry.pathLength);
        }
        // The last tail slice has completely cleared the target before the loop resets.
        expect(geometry.travelDistance - slice.offset).toBeGreaterThan(geometry.pathLength);
      }
    }
  });

  it("returns finite SVG geometry for absent, corrupt, and extreme measurements", () => {
    for (const length of [0, -1, NaN, Infinity, Number.MAX_VALUE]) {
      for (const zoom of [0, -1, NaN, Infinity, Number.MIN_VALUE]) {
        const geometry = getCanvasEdgeLightTrailGeometry(length, zoom);
        expect(Object.values(geometry).every(Number.isFinite)).toBe(true);
        expect(geometry.pathLength).toBeGreaterThan(0);
        for (const slice of createCanvasEdgeLightTrailSlices(geometry)) {
          expect(Object.values(slice).every(Number.isFinite)).toBe(true);
        }
      }
    }
  });
});

describe("canvas edge light trail profile", () => {
  it("puts the brightest and widest shoulder just behind the rounded front", () => {
    const front = getCanvasEdgeLightTrailProfile(0);
    const shoulder = getCanvasEdgeLightTrailProfile(0.16);
    expect(front.width).toBeGreaterThan(0);
    expect(front.opacity).toBeGreaterThan(0);
    expect(shoulder.width).toBeGreaterThan(front.width);
    expect(shoulder.opacity).toBeGreaterThan(front.opacity);
    expect(front.coreOpacity).toBe(0);
    expect(shoulder.coreOpacity).toBeGreaterThan(0);
    expect(getCanvasEdgeLightTrailProfile(0.4).coreOpacity).toBeGreaterThan(0);
  });

  it("keeps the luminous section line-thin, then tapers the faint trailing end to zero", () => {
    expect(getCanvasEdgeLightTrailProfile(0.4).width).toBe(getCanvasEdgeLightTrailProfile(0.16).width);
    let previous = getCanvasEdgeLightTrailProfile(0.78);
    for (const position of [0.8, 0.85, 0.9, 0.98, 1]) {
      const profile = getCanvasEdgeLightTrailProfile(position);
      expect(profile.width).toBeLessThan(previous.width);
      expect(profile.opacity).toBeLessThan(previous.opacity);
      previous = profile;
    }
    expect(previous.width).toBe(0);
    expect(previous.opacity).toBe(0);
  });

  it("retains a continuous spectrum with a weak extended core and transparent endpoints", () => {
    const slices = createCanvasEdgeLightTrailSlices(getCanvasEdgeLightTrailGeometry(400, 1));
    expect(slices[0].hue).toBe(0);
    expect(slices.at(-1)?.hue).toBe(300);
    expect(slices.filter((slice) => slice.coreOpacity > 0).length).toBeGreaterThan(slices.length / 2);
    expect(slices[0].coreOpacity).toBe(0);
    expect(slices.at(-1)?.coreOpacity).toBe(0);
    expect(Math.max(...slices.map(slice => slice.coreOpacity))).toBeLessThan(0.3);
    for (let index = 1; index < slices.length; index += 1) {
      expect(slices[index].hue).toBeGreaterThan(slices[index - 1].hue);
      expect(slices[index].hue - slices[index - 1].hue).toBeLessThan(12);
    }
  });
});
