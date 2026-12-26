import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
import "./parameter-popover.css";

type PopoverSide = "top" | "bottom";

export function getParameterPopoverPlacement({
  anchor,
  contentHeight,
  viewport,
  preferredPlacement = "top",
  preferredWidth = 360
}: {
  anchor: Pick<DOMRect, "left" | "top" | "bottom">;
  contentHeight: number;
  viewport: { width: number; height: number; left?: number; top?: number };
  preferredPlacement?: PopoverSide;
  preferredWidth?: number;
}) {
  const gutter = 12;
  const gap = 8;
  const viewportLeft = viewport.left ?? 0;
  const viewportTop = viewport.top ?? 0;
  const width = Math.min(preferredWidth, Math.max(0, viewport.width - gutter * 2));
  const naturalHeight = Math.min(520, Math.max(0, contentHeight));
  const above = Math.max(0, anchor.top - viewportTop - gutter - gap);
  const below = Math.max(0, viewportTop + viewport.height - anchor.bottom - gutter - gap);
  const preferredSpace = preferredPlacement === "top" ? above : below;
  const alternativeSpace = preferredPlacement === "top" ? below : above;
  const side = preferredSpace >= naturalHeight || preferredSpace >= alternativeSpace
    ? preferredPlacement
    : preferredPlacement === "top" ? "bottom" : "top";
  const maxHeight = Math.min(520, side === "top" ? above : below, Math.max(0, viewport.height - gutter * 2));
  const height = Math.min(naturalHeight, maxHeight);
  const left = Math.max(viewportLeft + gutter, Math.min(anchor.left, viewportLeft + viewport.width - width - gutter));
  const idealTop = side === "top" ? anchor.top - gap - height : anchor.bottom + gap;
  const top = Math.max(viewportTop + gutter, Math.min(idealTop, viewportTop + viewport.height - height - gutter));
  return { side, left, top, width, maxHeight };
}

export type GenerationParameterPopoverPanelProps = {
  ariaLabel: string;
  children: ReactNode;
  className?: string;
  /** A DOM anchor enables the viewport-positioned portal. Omit for the inline panel. */
  anchorRef?: RefObject<HTMLElement | null>;
  triggerRef?: RefObject<HTMLElement | null>;
  onClose?: () => void;
  preferredPlacement?: PopoverSide;
  preferredWidth?: number;
};

export function GenerationParameterPopoverPanel({
  ariaLabel,
  children,
  className,
  anchorRef,
  triggerRef,
  onClose,
  preferredPlacement = "top",
  preferredWidth = 360
}: GenerationParameterPopoverPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRef = useRef(true);
  const floating = anchorRef !== undefined;

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef?.current;
    if (!floating || !panel || !anchor) return;

    let frame = 0;
    let lastGeometry = "";
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const visualViewport = window.visualViewport;
      const viewport = {
        width: visualViewport?.width ?? window.innerWidth,
        height: visualViewport?.height ?? window.innerHeight,
        left: visualViewport?.offsetLeft ?? 0,
        top: visualViewport?.offsetTop ?? 0
      };
      // Measure natural content, even while the panel is constrained and scrollable.
      const contentHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
      const placement = getParameterPopoverPlacement({ anchor: rect, contentHeight, viewport, preferredPlacement, preferredWidth });
      const geometry = JSON.stringify(placement);
      if (geometry !== lastGeometry) {
        Object.assign(panel.style, {
          left: `${placement.left}px`, top: `${placement.top}px`, width: `${placement.width}px`,
          maxHeight: `${placement.maxHeight}px`, visibility: "visible"
        });
        panel.dataset.placement = placement.side;
        lastGeometry = geometry;
      }
    };
    // A canvas transform does not trigger ResizeObserver. Track only while open,
    // keeping the popup at readable CSS-pixel size as its anchor pans or zooms.
    const followAnchor = () => {
      update();
      frame = window.requestAnimationFrame(followAnchor);
    };
    update();
    frame = window.requestAnimationFrame(followAnchor);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef, floating, preferredPlacement, preferredWidth]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!floating || !panel) return;
    const trigger = triggerRef?.current ?? anchorRef?.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    returnFocusRef.current = true;
    const firstControl = panel.querySelector<HTMLElement>('button[aria-pressed="true"]:not(:disabled)')
      ?? panel.querySelector<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
      );
    (firstControl ?? panel).focus({ preventScroll: true });

    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || panel.contains(event.target) || trigger?.contains(event.target)) return;
      // Clicking another control should give that control focus, not steal it back.
      returnFocusRef.current = false;
      onCloseRef.current?.();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onCloseRef.current?.();
    };
    // React portal events still bubble through this panel. Its pointer handler
    // shields nested menus before this document listener treats them as outside.
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      if (returnFocusRef.current && (panel.contains(document.activeElement) || document.activeElement === document.body)) {
        const target = trigger?.isConnected ? trigger : previousFocus;
        if (target?.isConnected) target.focus({ preventScroll: true });
      }
    };
  }, [anchorRef, floating, triggerRef]);

  const panel = (
    <div
      ref={panelRef}
      className={cn("generation-parameter-popover-panel", floating && "generation-parameter-popover-panel--floating", className)}
      role="dialog"
      aria-label={ariaLabel}
      tabIndex={floating ? -1 : undefined}
      style={floating ? { position: "fixed", right: "auto", bottom: "auto", transform: "none", visibility: "hidden", zIndex: 510 } : undefined}
      onPointerDown={floating ? (event) => event.stopPropagation() : undefined}
      onWheel={floating ? (event) => event.stopPropagation() : undefined}
      onKeyDown={floating ? (event) => {
        // Keep Delete, arrow keys, and canvas shortcuts local to parameter controls.
        // Do not prevent their native editing or slider behavior.
        event.stopPropagation();
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          onCloseRef.current?.();
        }
      } : undefined}
    >
      {children}
    </div>
  );
  return floating && typeof document !== "undefined" ? createPortal(panel, document.body) : panel;
}
