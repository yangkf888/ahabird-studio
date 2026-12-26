import { useEffect, type RefObject } from "react";

/** Offset just the illustration, keeping pointer changes out of the editor tree. */
export function useAmbientPointer(skyRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const sky = skyRef.current;
    const page = sky?.parentElement;
    if (!enabled || !sky || !page || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0, x = 0, y = 0;
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      sky.style.removeProperty("--flight-x");
      sky.style.removeProperty("--flight-y");
    };
    const paint = () => {
      frame = 0;
      const rect = sky.getBoundingClientRect();
      if (y > rect.bottom || y < rect.top) return reset();
      sky.style.setProperty("--flight-x", `${(x - rect.left) / rect.width - .5}`);
      sky.style.setProperty("--flight-y", `${(y - rect.top) / rect.height - .5}`);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      x = event.clientX; y = event.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    page.addEventListener("pointermove", move, { passive: true });
    page.addEventListener("pointerleave", reset);
    return () => {
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerleave", reset);
      reset();
    };
  }, [skyRef, enabled]);
}
