import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

export const PROJECT_AGENT_WIDTH_KEY = "ahabird:project-agent-panel-width:v2";
export const PROJECT_AGENT_MIN_WIDTH = 320;
export const PROJECT_AGENT_MAX_WIDTH = 640;
const MIN_MAIN_WIDTH = 420;

const clamp = (value: number, minimum: number, maximum: number) => Math.min(Math.max(value, minimum), maximum);

export function readProjectAgentPanelWidth(): number | null {
  try {
    const saved = localStorage.getItem(PROJECT_AGENT_WIDTH_KEY);
    if (!saved?.trim()) return null;
    const width = Number(saved);
    return Number.isFinite(width) && width > 0 ? clamp(Math.round(width), PROJECT_AGENT_MIN_WIDTH, PROJECT_AGENT_MAX_WIDTH) : null;
  } catch { return null; }
}

const availableMaximum = (container: HTMLElement | null, reservedWidth: number) => {
  const containerWidth = container?.getBoundingClientRect().width ?? 0;
  if (containerWidth <= 0) return PROJECT_AGENT_MAX_WIDTH;
  return Math.max(PROJECT_AGENT_MIN_WIDTH, Math.min(PROJECT_AGENT_MAX_WIDTH, Math.floor(containerWidth - reservedWidth - MIN_MAIN_WIDTH)));
};

export function ProjectAgentPanelResize({ containerRef, reservedWidth, width, onWidthChange }: {
  containerRef: RefObject<HTMLElement | null>; reservedWidth: number; width: number | null; onWidthChange: (width: number | null) => void;
}) {
  const separatorRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number; lastWidth: number; changed: boolean } | null>(null);
  const [measurement, setMeasurement] = useState<{ width: number | null; maximum: number }>({ width, maximum: PROJECT_AGENT_MAX_WIDTH });
  // A child layout effect can run before its parent's ref is attached. The
  // separator is a direct child of that same workspace in all three surfaces.
  const readContainer = useCallback(() => containerRef.current ?? separatorRef.current?.parentElement ?? null, [containerRef]);
  const readRenderedWidth = useCallback(() => {
    const panel = readContainer()?.querySelector<HTMLElement>(".project-agent-panel:not([hidden])");
    const rendered = panel?.getBoundingClientRect().width ?? 0;
    return Number.isFinite(rendered) && rendered > 0 ? rendered : null;
  }, [readContainer]);
  const update = useCallback((next: number) => {
    const bounded = clamp(Math.round(next), PROJECT_AGENT_MIN_WIDTH, availableMaximum(readContainer(), reservedWidth));
    if (drag.current) drag.current.lastWidth = bounded;
    onWidthChange(bounded); return bounded;
  }, [readContainer, onWidthChange, reservedWidth]);
  const persist = (value: number) => { try { localStorage.setItem(PROJECT_AGENT_WIDTH_KEY, String(value)); } catch { /* Width remains usable for this page. */ } };

  useLayoutEffect(() => {
    const fit = () => {
      const maximum = availableMaximum(readContainer(), reservedWidth);
      // Responsive CSS owns auto width. Observing a resize must never turn it
      // into a fixed user preference or replace that CSS value with a default.
      if (width !== null) {
        const bounded = clamp(width, PROJECT_AGENT_MIN_WIDTH, maximum);
        if (bounded !== width) onWidthChange(bounded);
      }
      const rendered = readRenderedWidth() ?? width;
      const nextWidth = rendered === null ? null : Math.round(rendered);
      setMeasurement(current => current.width === nextWidth && current.maximum === maximum ? current : { width: nextWidth, maximum });
    };
    fit(); window.addEventListener("resize", fit);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    const container = readContainer(), panel = container?.querySelector<HTMLElement>(".project-agent-panel:not([hidden])");
    if (container) observer?.observe(container);
    if (panel) observer?.observe(panel);
    return () => { window.removeEventListener("resize", fit); observer?.disconnect(); };
  }, [readContainer, onWidthChange, readRenderedWidth, reservedWidth, width]);

  const begin = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const startWidth = readRenderedWidth() ?? width ?? PROJECT_AGENT_MIN_WIDTH;
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth, lastWidth: startWidth, changed: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    const delta = drag.current.startX - event.clientX;
    if (delta === 0 && !drag.current.changed) return;
    update(drag.current.startWidth + delta); drag.current.changed = true;
  };
  const finish = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const completed = drag.current; drag.current = null;
    if (completed.changed) persist(completed.lastWidth);
  };
  return <div ref={separatorRef} className="project-agent-panel__resize" role="separator" aria-label="调整 Agent 面板宽度" aria-orientation="vertical"
    aria-valuemin={PROJECT_AGENT_MIN_WIDTH} aria-valuemax={measurement.maximum} aria-valuenow={measurement.width ?? undefined} tabIndex={0}
    onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
    onDoubleClick={() => {
      drag.current = null;
      try { localStorage.removeItem(PROJECT_AGENT_WIDTH_KEY); } catch { /* Auto sizing still works for this page. */ }
      onWidthChange(null);
    }}
    onKeyDown={event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const amount = event.shiftKey ? 48 : 16;
      const currentWidth = readRenderedWidth() ?? width ?? PROJECT_AGENT_MIN_WIDTH;
      const next = event.key === "ArrowLeft" ? currentWidth + amount : event.key === "ArrowRight" ? currentWidth - amount
        : event.key === "Home" ? PROJECT_AGENT_MIN_WIDTH : event.key === "End" ? availableMaximum(readContainer(), reservedWidth) : null;
      if (next === null) return; event.preventDefault(); persist(update(next));
    }} />;
}
