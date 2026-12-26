import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT,
  createCanvasEdgeLightTrailSlices,
  getCanvasEdgeLightTrailGeometry,
  type CanvasEdgeLightTrailSlice
} from "../canvasEdgeLightTrail";

export interface CanvasEdgeLightTrailProps {
  enabled?: boolean;
  sliceCount?: number;
  path: string;
  zoom: number;
  active: boolean;
  fallbackLength: number;
}

const trailLayers = [
  { name: "halo", width: 2.1, opacity: 0.035 },
  { name: "soft", width: 1.4, opacity: 0.08 },
  { name: "body", width: 1, opacity: 0.62 }
] as const;

function getSliceStyle(slice: CanvasEdgeLightTrailSlice, width: number, opacity: number): CSSProperties {
  return {
    "--canvas-beam-offset": `${slice.offset}px`,
    "--canvas-beam-hue": slice.hue,
    animationPlayState: "var(--canvas-edge-play-state, running)",
    strokeWidth: width,
    strokeOpacity: opacity
  } as CSSProperties;
}

/** Decorative strokes follow the exact edge path; CSS owns the animation clock. */
export const CanvasEdgeLightTrail = memo(function CanvasEdgeLightTrail({
  path,
  zoom,
  active,
  fallbackLength,
  sliceCount = CANVAS_EDGE_LIGHT_TRAIL_SLICE_COUNT
}: CanvasEdgeLightTrailProps) {
  const measurementRef = useRef<SVGPathElement>(null);
  const [measurement, setMeasurement] = useState<{ path: string; length: number } | null>(null);

  useLayoutEffect(() => {
    let length = fallbackLength;
    try {
      const measured = measurementRef.current?.getTotalLength?.();
      if (measured !== undefined && Number.isFinite(measured) && measured > 0) length = measured;
    } catch {
      // Detached SVGs and DOM test environments can lack path measurement support.
    }
    // SVG arc length is available only after commit; synchronize once before paint, never per frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMeasurement((current) => current?.path === path && current.length === length
      ? current
      : { path, length });
  }, [path, fallbackLength]);

  const length = measurement?.path === path ? measurement.length : fallbackLength;
  const geometry = useMemo(() => getCanvasEdgeLightTrailGeometry(length, zoom, sliceCount), [length, zoom, sliceCount]);
  const slices = useMemo(() => createCanvasEdgeLightTrailSlices(geometry), [geometry]);
  const dasharray = `${geometry.sliceLength} ${geometry.dashGap}`;

  return (
    <g
      className={`canvas-edge__beam canvas-edge__flow--${active ? "active" : "idle"}`}
      style={{ "--canvas-beam-travel": `${geometry.travelDistance}px`,
        animationPlayState: "var(--canvas-edge-play-state, running)" } as CSSProperties}
      pointerEvents="none"
      aria-hidden="true"
    >
      <path ref={measurementRef} d={path} fill="none" stroke="none" pointerEvents="none" />
      {trailLayers.map((layer) => slices.map((slice) => (
        <path
          key={`${layer.name}-${slice.index}`}
          className={`canvas-edge__beam-slice canvas-edge__beam-slice--${layer.name}`}
          d={path}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={dasharray}
          pointerEvents="none"
          style={getSliceStyle(slice, slice.width * layer.width, slice.opacity * layer.opacity)}
        />
      )))}
      {slices.filter((slice) => slice.coreOpacity > 0).map((slice) => (
        <path
          key={`core-${slice.index}`}
          className="canvas-edge__beam-slice canvas-edge__beam-slice--core"
          d={path}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={dasharray}
          pointerEvents="none"
          style={getSliceStyle(slice, slice.width * 0.85, slice.coreOpacity)}
        />
      ))}
    </g>
  );
}, (previous, next) => {
  // The parent hides and pauses this retained subtree during gestures. Ignore
  // transient edge geometry until it becomes visible, including SVG measuring.
  if (next.enabled === false) return true;
  return previous.path === next.path && previous.zoom === next.zoom && previous.active === next.active &&
    previous.fallbackLength === next.fallbackLength && previous.sliceCount === next.sliceCount;
});
