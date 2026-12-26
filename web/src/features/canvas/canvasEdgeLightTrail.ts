export const CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT = 44;
const TRAIL_SLICE_BUDGET = 132;
const MIN_TRAIL_SLICE_COUNT = 4;

const TRAIL_SCREEN_LENGTH = 520;
const TRAIL_PATH_WIDTH = 1.4;

export interface CanvasEdgeLightTrailGeometry {
  sliceCount: number;
  pathLength: number;
  zoom: number;
  tailLength: number;
  sliceLength: number;
  dashGap: number;
  travelDistance: number;
}

export interface CanvasEdgeLightTrailProfile {
  position: number;
  hue: number;
  width: number;
  opacity: number;
  coreOpacity: number;
}

export interface CanvasEdgeLightTrailSlice extends CanvasEdgeLightTrailProfile {
  index: number;
  offset: number;
}

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function normalizeSliceCount(count: number) {
  return Number.isFinite(count) ? Math.max(MIN_TRAIL_SLICE_COUNT,
    Math.min(CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT, Math.floor(count))) : CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT;
}

/** Keep small graphs detailed while bounding their combined animated SVG work. */
export function getCanvasEdgeLightTrailSliceCount(edgeCount: number) {
  const count = Number.isFinite(edgeCount) ? Math.max(1, Math.floor(edgeCount)) : 1;
  return normalizeSliceCount(Math.floor(TRAIL_SLICE_BUDGET / count));
}

export function getCanvasEdgeLightTrailGeometry(
  pathLength: number,
  viewportZoom: number,
  sliceCount = CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT
): CanvasEdgeLightTrailGeometry {
  // Bounds also keep malformed imported geometry from producing infinite SVG values.
  const length = Number.isFinite(pathLength) && pathLength > 0
    ? Math.min(pathLength, 1_000_000)
    : 1;
  const zoom = Number.isFinite(viewportZoom) && viewportZoom > 0
    ? Math.min(100, Math.max(0.01, viewportZoom))
    : 1;
  const count = normalizeSliceCount(sliceCount);
  const tailLength = Math.min(TRAIL_SCREEN_LENGTH / zoom, length * 0.58);
  const sliceLength = 2 * tailLength / (count - 1);
  const travelDistance = length + tailLength + sliceLength;

  return {
    sliceCount: count,
    pathLength: length,
    zoom,
    tailLength,
    sliceLength,
    // A single dash stays on the edge; adjacent periods never enter the path.
    dashGap: 2 * travelDistance + 1,
    travelDistance
  };
}

export function getCanvasEdgeLightTrailProfile(position: number): CanvasEdgeLightTrailProfile {
  const u = Number.isFinite(position) ? Math.max(0, Math.min(1, position)) : 0;
  const frontRise = smoothstep(Math.min(1, u / 0.12));
  const tailFall = 1 - smoothstep(Math.max(0, (u - 0.58) / 0.42));
  // Stay inside the base stroke through the luminous section. Taper only the
  // faint terminal tail so the light reads as part of the line, not a spindle.
  const terminalTaper = 1 - smoothstep(Math.max(0, (u - 0.78) / 0.22));
  const width = TRAIL_PATH_WIDTH * (0.94 + 0.06 * frontRise) * terminalTaper;
  const opacity = (0.35 + 0.65 * frontRise) * tailFall;
  const coreFall = 1 - smoothstep(Math.min(1, Math.max(0, (u - 0.5) / 0.32)));

  return {
    position: u,
    hue: u * 300,
    width,
    opacity,
    coreOpacity: 0.14 * frontRise * coreFall
  };
}

export function createCanvasEdgeLightTrailSlices(
  geometry: CanvasEdgeLightTrailGeometry
): CanvasEdgeLightTrailSlice[] {
  return Array.from({ length: geometry.sliceCount }, (_, index) => {
    const profile = getCanvasEdgeLightTrailProfile(index / (geometry.sliceCount - 1));
    return {
      ...profile,
      index,
      // The base edge scales with the viewport. Do not keep a thick screen-space
      // beam when zooming out; only cap its width when zooming above 100%.
      width: profile.width / Math.max(1, geometry.zoom),
      offset: profile.position * geometry.tailLength + geometry.sliceLength / 2
    };
  });
}
