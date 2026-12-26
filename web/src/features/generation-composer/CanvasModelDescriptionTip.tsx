import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { getReferenceHoverPlacement } from "../../components/ui/reference-hover-preview";

export function CanvasModelDescriptionTip({ id, anchor, name, description, keep, leave, dismiss }: {
  id: string; anchor: HTMLElement; name: string; description?: string | null;
  keep: () => void; leave: () => void; dismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    if (!tip) return;
    const visual = window.visualViewport;
    const position = () => {
      const rect = anchor.getBoundingClientRect(), list = anchor.closest('[role="listbox"]')?.getBoundingClientRect();
      if (!anchor.isConnected || (list && list.height > 0 && (rect.bottom <= list.top || rect.top >= list.bottom))) { dismiss(); return; }
      const viewport = { left: visual?.offsetLeft ?? 0, top: visual?.offsetTop ?? 0,
        width: visual?.width ?? window.innerWidth, height: visual?.height ?? window.innerHeight };
      tip.style.maxWidth = `${Math.max(1, Math.min(380, viewport.width - 20))}px`;
      tip.style.maxHeight = `${Math.max(1, Math.min(380, viewport.height - 20))}px`;
      const { left, top } = getReferenceHoverPlacement(rect, { width: tip.offsetWidth, height: tip.offsetHeight }, viewport);
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    visual?.addEventListener("resize", position);
    visual?.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      visual?.removeEventListener("resize", position);
      visual?.removeEventListener("scroll", position);
    };
  }, [anchor, name, description, dismiss]);
  return createPortal(<div id={id} role="tooltip" ref={ref} className="channel-model-tip"
    onPointerEnter={keep} onPointerLeave={leave} onMouseDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
    <strong>{name}</strong>{description && <p>{description}</p>}
  </div>, document.body);
}
