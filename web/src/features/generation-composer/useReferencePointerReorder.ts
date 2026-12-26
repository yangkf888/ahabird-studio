import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { GenerationReferenceSlot } from "./GenerationReferenceSlots";
import { createReferenceDragPreview } from "./createReferenceDragPreview";

type Preview = { slotId: string; assetId: string; ids: string[]; signature: string };
type Session = Preview & {
  pointerId: number; startX: number; startY: number; x: number; y: number;
  anchorX: number; anchorY: number; signature: string; started: boolean;
  stack: HTMLElement; layoutRoot: HTMLElement; source: HTMLElement; ghost: HTMLElement | null;
  scale: number; frame: number; beforeRects: Map<string, DOMRect> | null;
};
const slotKey = (slot: GenerationReferenceSlot, index: number) => slot.id || `${slot.kind}-${index}`;
const signature = (slot: GenerationReferenceSlot) => JSON.stringify([slot.kind, slot.label, slot.limit,
  slot.supported, slot.assets.map(asset => [asset.id, asset.badgeLabel])]);
const cards = (stack: HTMLElement) => Array.from(stack.querySelectorAll<HTMLElement>("[data-reference-asset-id]"));

/** A local drag preview. The owning composer receives only the final validated reorder. */
export function useReferencePointerReorder(slots: readonly GenerationReferenceSlot[], onStart: () => void) {
  const slotsRef = useRef(slots);
  const onStartRef = useRef(onStart);
  useLayoutEffect(() => {
    slotsRef.current = slots;
    onStartRef.current = onStart;
  }, [slots, onStart]);
  const sessionRef = useRef<Session | null>(null);
  const animationsRef = useRef<Animation[]>([]);
  const suppressClickUntil = useRef(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  if (preview && !slots.some((slot, index) => slotKey(slot, index) === preview.slotId &&
    !slot.disabled && slot.onReorder && signature(slot) === preview.signature)) {
    // Clear stale local ordering before children see a different model or asset set.
    setPreview(null);
  }

  const currentSlot = useCallback((session: Session) => {
    const slot = slotsRef.current.find((item, index) => slotKey(item, index) === session.slotId);
    return slot && !slot.disabled && slot.onReorder && signature(slot) === session.signature ? slot : null;
  }, []);
  const cleanupVisuals = useCallback((session: Session) => {
    window.cancelAnimationFrame(session.frame);
    session.ghost?.remove();
    animationsRef.current.forEach(animation => animation.cancel());
    animationsRef.current = [];
    session.stack.closest(".generation-reference-slot")?.classList.remove("generation-reference-slot--pointer-reordering");
    try { if (session.layoutRoot.hasPointerCapture?.(session.pointerId)) session.layoutRoot.releasePointerCapture(session.pointerId); } catch { /* Already released by the browser. */ }
  }, []);
  const finish = useCallback((commit: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    const slot = currentSlot(session);
    const from = slot?.assets.findIndex(asset => asset.id === session.assetId) ?? -1;
    const to = session.ids.indexOf(session.assetId);
    if (session.started) suppressClickUntil.current = performance.now() + 350;
    cleanupVisuals(session);
    setPreview(null);
    if (commit && session.started && slot && from >= 0 && to >= 0 && from !== to) slot.onReorder?.(from, to);
  }, [cleanupVisuals, currentSlot]);

  const positionGhost = useCallback((session: Session) => {
    const layer = session.ghost?.parentElement;
    if (!layer || !session.ghost) return;
    const rect = layer.getBoundingClientRect();
    const sourceRect = session.source.getBoundingClientRect();
    const scale = session.source.offsetWidth > 0 ? sourceRect.width / session.source.offsetWidth : session.scale;
    session.scale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const x = (session.x - rect.left) / session.scale - session.anchorX * (session.source.offsetWidth || sourceRect.width / session.scale);
    const y = (session.y - rect.top) / session.scale - session.anchorY * (session.source.offsetHeight || sourceRect.height / session.scale);
    session.ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }, []);

  const draw = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    session.frame = 0;
    if (!currentSlot(session) || !session.source.isConnected || !session.stack.isConnected || !session.layoutRoot.isConnected) { finish(false); return; }
    if (!session.started) {
      if (Math.hypot(session.x - session.startX, session.y - session.startY) < 4) return;
      session.started = true;
      onStartRef.current();
      const slotElement = session.stack.closest<HTMLElement>(".generation-reference-slot");
      slotElement?.classList.add("generation-reference-slot--pointer-reordering");
      const layer = slotElement?.querySelector<HTMLElement>(".generation-reference-slot__drag-layer");
      if (!layer) { finish(false); return; }
      const rect = session.source.getBoundingClientRect();
      session.scale = session.source.offsetWidth > 0 ? rect.width / session.source.offsetWidth : 1;
      const ghost = createReferenceDragPreview(session.source);
      ghost.removeAttribute("data-reference-asset-id");
      ghost.removeAttribute("aria-label");
      ghost.setAttribute("aria-hidden", "true");
      ghost.setAttribute("inert", "");
      ghost.classList.remove("generation-reference-asset--dragging", "generation-reference-asset--drag-target");
      ghost.classList.add("generation-reference-pointer-ghost");
      Object.assign(ghost.style, { position: "absolute", top: "0", left: "0", margin: "0", opacity: "1", zIndex: "1000",
        width: `${session.source.offsetWidth || rect.width / session.scale}px`,
        height: `${session.source.offsetHeight || rect.height / session.scale}px`, boxSizing: "border-box", transition: "none" });
      layer.appendChild(ghost);
      session.ghost = ghost;
      try { session.layoutRoot.setPointerCapture?.(session.pointerId); } catch { /* Window listeners still provide cancellation. */ }
      setPreview({ slotId: session.slotId, assetId: session.assetId, ids: [...session.ids], signature: session.signature });
    }
    positionGhost(session);
    // Layout offsets ignore FLIP animation, so moving neighbors cannot make ordering oscillate.
    const rootRect = session.layoutRoot.getBoundingClientRect();
    const previewCards = cards(session.stack);
    const sourceRect = session.source.getBoundingClientRect();
    const sourceWidth = session.source.offsetWidth > 0
      ? session.source.offsetWidth * session.scale : sourceRect.width;
    const sourceHeight = session.source.offsetHeight > 0
      ? session.source.offsetHeight * session.scale : sourceRect.height;
    const draggedCenterX = session.x + (0.5 - session.anchorX) * sourceWidth;
    const draggedCenterY = session.y + (0.5 - session.anchorY) * sourceHeight;
    const rows: { top: number; bottom: number; cards: { index: number; centerX: number }[] }[] = [];
    for (const [index, card] of previewCards.entries()) {
      const rect = card.getBoundingClientRect();
      const offsetParent = card.offsetParent instanceof HTMLElement ? card.offsetParent : session.layoutRoot;
      const origin = offsetParent === session.layoutRoot ? rootRect : offsetParent.getBoundingClientRect();
      const hasLayoutSize = card.offsetWidth > 0 && card.offsetHeight > 0;
      const centerX = hasLayoutSize
        ? origin.left + (card.offsetLeft - offsetParent.scrollLeft + card.offsetWidth / 2) * session.scale
        : rect.left + rect.width / 2;
      const top = hasLayoutSize
        ? origin.top + (card.offsetTop - offsetParent.scrollTop) * session.scale : rect.top;
      const bottom = top + (hasLayoutSize ? card.offsetHeight * session.scale : rect.height);
      const row = rows.find(item => top < item.bottom && bottom > item.top);
      if (row) {
        row.top = Math.min(row.top, top); row.bottom = Math.max(row.bottom, bottom);
        row.cards.push({ index, centerX });
      } else rows.push({ top, bottom, cards: [{ index, centerX }] });
    }
    // Pick the row first so the empty end of a short final row still selects that row.
    const targetRow = rows.reduce<(typeof rows)[number] | undefined>((nearest, row) => !nearest ||
      Math.abs(draggedCenterY - (row.top + row.bottom) / 2) < Math.abs(draggedCenterY - (nearest.top + nearest.bottom) / 2)
      ? row : nearest, undefined);
    let target = session.ids.indexOf(session.assetId), nearest = Number.POSITIVE_INFINITY;
    for (const card of targetRow?.cards || []) {
      const distance = Math.abs(draggedCenterX - card.centerX);
      if (distance < nearest) { target = card.index; nearest = distance; }
    }
    const current = session.ids.indexOf(session.assetId);
    if (target !== current) {
      session.beforeRects = new Map(cards(session.stack).map(card => [card.dataset.referenceAssetId!, card.getBoundingClientRect()]));
      animationsRef.current.forEach(animation => animation.cancel());
      animationsRef.current = [];
      const ids = session.ids.filter(id => id !== session.assetId);
      ids.splice(target, 0, session.assetId);
      session.ids = ids;
      setPreview({ slotId: session.slotId, assetId: session.assetId, ids, signature: session.signature });
    }
  }, [currentSlot, finish, positionGhost]);

  useLayoutEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    if (!currentSlot(session)) {
      sessionRef.current = null;
      cleanupVisuals(session);
      return;
    }
    if (!session.started) return;
    positionGhost(session);
    const ghostBadge = session.ghost?.querySelector(".generation-reference-asset__order");
    if (ghostBadge) ghostBadge.textContent = session.source.querySelector(".generation-reference-asset__order")?.textContent || "";
    if (session.beforeRects) {
      for (const card of cards(session.stack)) {
        if (card === session.source) continue;
        const before = session.beforeRects.get(card.dataset.referenceAssetId!);
        const after = card.getBoundingClientRect();
        if (before && card.animate && (before.left !== after.left || before.top !== after.top)) {
          animationsRef.current.push(card.animate([
            { transform: `translate(${(before.left - after.left) / session.scale}px, ${(before.top - after.top) / session.scale}px)` },
            { transform: "translate(0, 0)" }
          ], { duration: 130, easing: "ease-out" }));
        }
      }
      session.beforeRects = null;
    }
  }, [slots, preview, currentSlot, cleanupVisuals, positionGhost]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      session.x = event.clientX; session.y = event.clientY;
      if (session.started) event.preventDefault();
      if (!session.frame) session.frame = window.requestAnimationFrame(draw);
    };
    const up = (event: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      session.x = event.clientX; session.y = event.clientY;
      window.cancelAnimationFrame(session.frame);
      draw();
      const rect = session.layoutRoot.getBoundingClientRect();
      const target = document.elementFromPoint?.(event.clientX, event.clientY)?.closest<HTMLElement>("[data-reference-slot-id]");
      const inside = event.clientX >= rect.left - 28 && event.clientX <= rect.right + 28 &&
        event.clientY >= rect.top - 24 && event.clientY <= rect.bottom + 24 &&
        (!target || target === session.stack);
      finish(inside);
    };
    const cancel = (event?: PointerEvent) => {
      if (!event || event.pointerId === sessionRef.current?.pointerId) finish(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !sessionRef.current) return;
      event.preventDefault(); event.stopPropagation(); finish(false);
    };
    const blur = () => finish(false);
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("blur", blur);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", blur);
      document.removeEventListener("keydown", escape, true);
      const session = sessionRef.current;
      if (session) { sessionRef.current = null; cleanupVisuals(session); }
    };
  }, [draw, finish, cleanupVisuals]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>, slotId: string, assetId: string) => {
    if (event.button !== 0 || event.isPrimary === false || sessionRef.current) return;
    const slot = slotsRef.current.find((item, index) => slotKey(item, index) === slotId);
    if (!slot?.onReorder || slot.disabled || slot.assets.length < 2) return;
    const button = (event.target as Element).closest("button");
    if (button && !button.classList.contains("generation-reference-asset__replace")) return;
    const source = event.currentTarget;
    const stack = source.closest<HTMLElement>(".generation-reference-slot__stack");
    if (!stack) return;
    const layoutRoot = source.closest<HTMLElement>(".generation-reference-slots") || stack;
    const rect = source.getBoundingClientRect();
    sessionRef.current = { slotId, assetId, ids: slot.assets.map(asset => asset.id), signature: signature(slot),
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      anchorX: rect.width ? (event.clientX - rect.left) / rect.width : 0.5,
      anchorY: rect.height ? (event.clientY - rect.top) / rect.height : 0.5,
      stack, layoutRoot, source, ghost: null, scale: 1, frame: 0, started: false, beforeRects: null };
    event.stopPropagation();
    onStartRef.current();
  };
  return { preview, onPointerDown, isActive: () => Boolean(sessionRef.current),
    suppressClick: () => Boolean(sessionRef.current?.started) || performance.now() < suppressClickUntil.current };
}
