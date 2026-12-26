import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Viewport } from "@xyflow/react";
import { scheduleCanvasLayout, type CanvasLayoutReader } from "../canvasLayoutScheduler";

interface CanvasGroupToolbarProps {
  frame: { x: number; y: number; width: number; height: number };
  viewport: Viewport;
  getViewport?: () => Viewport;
  viewportMoving?: boolean;
  overlayRoot?: HTMLElement | null;
  label: string;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  children: ReactNode;
}

type Geometry = {
  stage: DOMRect; width: number; height: number; chrome: DOMRect[];
  bounds: { left: number; top: number; right: number; bottom: number };
};
const chromeSelector = ".canvas-project-topline, .canvas-bottom-dock, .canvas-tool-rail, .canvas-viewport-controls";
const overlayStyle: CSSProperties = { visibility: "hidden", left: 0, top: 0, transform: "translate3d(0px, 0px, 0)", willChange: "transform" };

function placeToolbar({ stage, width, height, chrome, bounds }: Geometry, frame: CanvasGroupToolbarProps["frame"], viewport: Viewport) {
  const group = {
    left: stage.left + viewport.x + frame.x * viewport.zoom,
    top: stage.top + viewport.y + frame.y * viewport.zoom,
    right: stage.left + viewport.x + (frame.x + frame.width) * viewport.zoom,
    bottom: stage.top + viewport.y + (frame.y + frame.height) * viewport.zoom
  };
  const header = { left: group.left, right: group.right, top: group.top, bottom: group.top + 42 };
  const clampX = (x: number) => Math.max(bounds.left, Math.min(x, bounds.right - width));
  const clampY = (y: number) => Math.max(bounds.top, Math.min(y, bounds.bottom - height));
  const x = clampX(group.left), top = group.top - height - 8;
  const candidates = [
    { left: x, top },
    ...chrome.map(rect => ({ left: rect.right + 8, top })),
    { left: x, top: group.bottom + 8 },
    { left: group.right + 8, top: clampY(group.top) },
    { left: group.left - width - 8, top: clampY(group.top) },
    { left: x, top: bounds.bottom - height },
    { left: x, top: bounds.top },
    ...chrome.map(rect => ({ left: clampX(rect.right + 8), top: bounds.top })),
    ...chrome.map(rect => ({ left: x, top: rect.bottom + 8 })),
    { left: x, top: header.bottom + 8 }
  ];
  const clear = (candidate: { left: number; top: number }) => {
    if (candidate.left < bounds.left || candidate.top < bounds.top || candidate.left + width > bounds.right || candidate.top + height > bounds.bottom) return false;
    return [header, ...chrome].every(rect => candidate.left + width <= rect.left - 8 || candidate.left >= rect.right + 8 ||
      candidate.top + height <= rect.top - 8 || candidate.top >= rect.bottom + 8);
  };
  const placed = candidates.find(clear) || { left: x, top: clampY(group.bottom + 8) };
  return { x: placed.left - stage.left, y: placed.top - stage.top, maxWidth: Math.max(0, bounds.right - bounds.left) };
}

export function CanvasGroupToolbar({ frame, viewport, getViewport, viewportMoving = false, overlayRoot, label, onPointerDown, children }: CanvasGroupToolbarProps) {
  const element = useRef<HTMLDivElement>(null);
  const committed = useRef({ frame, viewport, getViewport, viewportMoving });
  const scheduleCurrent = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    committed.current = { frame, viewport, getViewport, viewportMoving };
    scheduleCurrent.current?.();
  }, [frame, viewport, getViewport, viewportMoving]);

  useLayoutEffect(() => {
    const node = element.current;
    if (!overlayRoot || !node) return;
    const toolbar = node;
    const workspace = overlayRoot.closest(".canvas-workspace");
    let geometry: Geometry | null = null;
    let cancelled = false;
    let cancelFrame: (() => void) | null = null;
    let observedChrome = new Set<HTMLElement>();
    const schedule = () => { if (!cancelled && !cancelFrame) cancelFrame = scheduleCanvasLayout(measure); };
    const invalidate = () => { geometry = null; schedule(); };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(invalidate);
    const mutations = typeof MutationObserver === "undefined" ? null : new MutationObserver(records => {
      if (records.some(record => record.type === "attributes" || [...record.addedNodes, ...record.removedNodes].some(node =>
        node instanceof Element && (node.matches(chromeSelector) || node.querySelector(chromeSelector))))) invalidate();
    });
    const readGeometry = (read: CanvasLayoutReader): Geometry => {
      const chrome = new Set(Array.from(workspace?.querySelectorAll<HTMLElement>(chromeSelector) || []));
      if (chrome.size !== observedChrome.size || [...chrome].some(node => !observedChrome.has(node))) {
        for (const node of observedChrome) if (!chrome.has(node)) resize?.unobserve(node);
        for (const node of chrome) if (!observedChrome.has(node)) resize?.observe(node);
        observedChrome = chrome;
        mutations?.disconnect();
        if (workspace) mutations?.observe(workspace, { childList: true, subtree: true });
        for (const node of chrome) mutations?.observe(node, { attributes: true, attributeFilter: ["style", "class", "hidden"] });
      }
      const stage = read(overlayRoot), measured = read(toolbar);
      const bounds = {
        left: Math.max(0, stage.left) + 8, top: Math.max(0, stage.top) + 8,
        right: Math.min(window.innerWidth, stage.width > 0 ? stage.right : window.innerWidth) - 8,
        bottom: Math.min(window.innerHeight, stage.height > 0 ? stage.bottom : window.innerHeight) - 8
      };
      return { stage, bounds, width: Math.min(measured.width || 580, Math.max(0, bounds.right - bounds.left)), height: measured.height || 52,
        chrome: [...chrome].map(read).filter(rect => rect.width > 0 && rect.height > 0) };
    };
    function measure(read: CanvasLayoutReader) {
      cancelFrame = null;
      if (cancelled) return;
      geometry ??= readGeometry(read);
      const latest = committed.current;
      const placed = placeToolbar(geometry, latest.frame, latest.getViewport?.() ?? latest.viewport);
      return () => {
        if (cancelled) return;
        const transform = `translate3d(${placed.x}px, ${placed.y}px, 0)`, maxWidth = `${placed.maxWidth}px`;
        if (toolbar.style.transform !== transform) toolbar.style.transform = transform;
        if (toolbar.style.maxWidth !== maxWidth) toolbar.style.maxWidth = maxWidth;
        if (toolbar.style.visibility !== "visible") toolbar.style.visibility = "visible";
        // Reuse the shared frame loop, but read static chrome only on invalidation.
        if (committed.current.viewportMoving && committed.current.getViewport) schedule();
      };
    }
    scheduleCurrent.current = schedule;
    resize?.observe(overlayRoot); resize?.observe(toolbar);
    if (workspace) mutations?.observe(workspace, { childList: true, subtree: true });
    window.addEventListener("resize", invalidate);
    window.addEventListener("scroll", invalidate, true);
    schedule();
    return () => {
      cancelled = true; cancelFrame?.(); resize?.disconnect(); mutations?.disconnect();
      window.removeEventListener("resize", invalidate); window.removeEventListener("scroll", invalidate, true);
      if (scheduleCurrent.current === schedule) scheduleCurrent.current = null;
    };
  }, [overlayRoot]);

  const toolbar = <div ref={element} role="toolbar" aria-label={label}
    className={`canvas-group-frame__toolbar canvas-floating-toolbar nodrag nopan${overlayRoot ? " canvas-group-frame__toolbar--overlay" : ""}`}
    style={overlayRoot ? overlayStyle : undefined}
    onPointerDown={onPointerDown} onClick={event => event.stopPropagation()}>{children}</div>;
  return overlayRoot ? createPortal(toolbar, overlayRoot) : toolbar;
}
