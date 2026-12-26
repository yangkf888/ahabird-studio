import { useLayoutEffect, useRef, type ReactNode } from "react";

/** NodeToolbar keeps its node anchor; the editor stays inside the visible canvas. */
export function CanvasAudioEditorPopover({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const canvas = panel.closest(".react-flow");
    const toolbar = panel.parentElement;
    let offset = { x: 0, y: 0 };
    const place = () => {
      const bounds = canvas?.getBoundingClientRect() ?? {
        left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
        width: window.innerWidth, height: window.innerHeight
      };
      panel.style.maxWidth = `${Math.max(1, bounds.width - 24)}px`;
      panel.style.maxHeight = `${Math.max(1, bounds.height - 24)}px`;
      const rect = panel.getBoundingClientRect();
      const left = rect.left - offset.x, top = rect.top - offset.y;
      const x = Math.max(bounds.left + 12, Math.min(left, bounds.right - 12 - rect.width)) - left;
      const y = Math.max(bounds.top + 12, Math.min(top, bounds.bottom - 12 - rect.height)) - top;
      offset = { x, y };
      panel.style.transform = `translate(${x}px, ${y}px)`;
    };
    place();
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    resize?.observe(panel);
    if (canvas) resize?.observe(canvas);
    const observer = typeof MutationObserver === "function" ? new MutationObserver(place) : null;
    if (toolbar) observer?.observe(toolbar, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", place);
    return () => { resize?.disconnect(); observer?.disconnect(); window.removeEventListener("resize", place); };
  }, []);
  return <div ref={ref} className="canvas-audio-editor-popover nodrag nopan nowheel"
    style={{ width: "max-content", overflow: "auto" }}
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    {children}
  </div>;
}
