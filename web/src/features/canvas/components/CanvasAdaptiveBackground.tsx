import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useStoreApi } from "@xyflow/react";
import { canvasBackgroundPlaneExtent, getCanvasBackgroundPlaneTransform } from "../canvasBackgroundDensity";

const containerStyle: CSSProperties = { position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" };
const planeStyle: CSSProperties = {
  position: "absolute", top: 0, left: 0,
  width: `calc(${canvasBackgroundPlaneExtent.factor * 100}% + ${canvasBackgroundPlaneExtent.padding}px)`,
  height: `calc(${canvasBackgroundPlaneExtent.factor * 100}% + ${canvasBackgroundPlaneExtent.padding}px)`,
  backgroundSize: "24px 24px",
  // A centered circle shifted half a cell gives complete dots at world origin.
  backgroundPosition: "-12px -12px",
  transformOrigin: "0 0",
  willChange: "transform"
};

/** A static CSS texture on one moving plane. Camera updates touch transform
 * only; they neither repaint an SVG pattern nor publish React component state. */
export const CanvasAdaptiveBackground = memo(function CanvasAdaptiveBackground({ color, host }: { color: string; host?: HTMLElement | null }) {
  const store = useStoreApi();
  const planeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const plane = planeRef.current;
    if (!plane) return;
    let frame: number | null = null;
    let disposed = false;
    let observed = [...store.getState().transform];
    let applied = "";
    const paint = () => {
      frame = null;
      if (disposed) return;
      const { transform } = getCanvasBackgroundPlaneTransform(store.getState().transform);
      if (transform !== applied) { plane.style.transform = transform; applied = transform; }
    };
    const unsubscribe = store.subscribe(state => {
      const next = state.transform;
      if (next[0] === observed[0] && next[1] === observed[1] && next[2] === observed[2]) return;
      observed = [...next];
      if (frame === null) frame = requestAnimationFrame(paint);
    });
    paint();
    return () => {
      disposed = true;
      unsubscribe();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [store, host]);
  const background = (
    <div className="react-flow__background canvas-adaptive-background" data-testid="rf__background" aria-hidden="true" style={containerStyle}>
      <div ref={planeRef} data-testid="canvas-background-plane" style={{ ...planeStyle, backgroundImage: `radial-gradient(circle, ${color} 1px, transparent 1.15px)` }} />
    </div>
  );
  return host ? createPortal(background, host) : background;
});
