const baseGap = 24;
const baseSize = 2;
const minimumScreenGap = 16;
const minimumViewportZoom = 0.01;
const normalizeZoom = (zoom: number) => Number.isFinite(zoom) && zoom > 0 ? Math.max(minimumViewportZoom, zoom) : 1;

// scale is always >= 2/3, so 150% plus two base cells covers the viewport
// even after shifting the plane one screen cell left/up. No size read is needed.
export const canvasBackgroundPlaneExtent = { factor: 1.5, padding: baseGap * 2 } as const;

/** A stable selector value: translations and zoom changes within the same
 * density band cannot cause the adaptive wrapper to render. */
export function getCanvasBackgroundZoomBucket(zoom: number): number {
  const validZoom = normalizeZoom(zoom);
  return Math.max(0, Math.ceil(Math.log2(minimumScreenGap / (baseGap * validZoom))));
}

export function getCanvasBackgroundPattern(bucket: number) {
  const step = 2 ** Math.max(0, Math.min(7, Number.isFinite(bucket) ? Math.floor(bucket) : 0));
  const gap = baseGap * step, size = baseSize * step;
  // React Flow's zero offset has a gap-dependent half-cell fallback. A positive
  // radius offset cancels DotPattern's circle center, anchoring every density
  // band to world origin 0; coarse dots remain a subset of the 24-unit lattice.
  return { gap, size, offset: size / 2 };
}

/** The CSS texture stays at 24px; only its composited transform follows the
 * viewport. Positive modulo bounds translation and retains the world origin. */
export function getCanvasBackgroundPlaneTransform(viewport: readonly [number, number, number]) {
  const zoom = normalizeZoom(viewport[2]);
  const scale = zoom * 2 ** getCanvasBackgroundZoomBucket(zoom);
  const screenGap = baseGap * scale;
  const offset = (value: number) => {
    const position = Number.isFinite(value) ? value : 0;
    return ((position % screenGap) + screenGap) % screenGap - screenGap;
  };
  const x = offset(viewport[0]), y = offset(viewport[1]);
  return { x, y, scale, transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})` };
}
