import { Keyboard, X } from "lucide-react";
import { type CSSProperties, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import "../styles/canvas-shortcut-reference.css";

export function CanvasShortcutGuideButton() {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).viewport;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [referencePosition, setReferencePosition] = useState<CSSProperties>({ visibility: "hidden" });
  const shortcutButtonRef = useRef<HTMLButtonElement>(null);
  const shortcutReferenceRef = useRef<HTMLDivElement>(null);
  const closeShortcuts = useCallback(() => { setShortcutsOpen(false); shortcutButtonRef.current?.focus(); }, []);

  useLayoutEffect(() => {
    if (!shortcutsOpen) return;
    const updatePosition = () => {
      const anchor = shortcutButtonRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const margin = 12, gap = 12, viewportWidth = window.innerWidth, viewportHeight = window.innerHeight;
      const width = Math.min(680, Math.max(0, viewportWidth - margin * 2));
      const maxHeight = Math.max(0, Math.min(560, Math.max(180, anchor.top - gap - margin), viewportHeight - margin * 2));
      const left = Math.min(Math.max(margin, anchor.left + anchor.width / 2 - width / 2), Math.max(margin, viewportWidth - width - margin));
      const bottom = Math.max(margin, Math.min(viewportHeight - anchor.top + gap, viewportHeight - maxHeight - margin));
      setReferencePosition(previous => previous.left === left && previous.bottom === bottom && previous.width === width && previous.maxHeight === maxHeight
        ? previous : { left, bottom, width, maxHeight, transform: "none", visibility: "visible" });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePosition) : null;
    if (shortcutButtonRef.current) {
      observer?.observe(shortcutButtonRef.current);
      const canvas = shortcutButtonRef.current.closest(".canvas-workspace") ?? shortcutButtonRef.current.parentElement;
      if (canvas) observer?.observe(canvas);
    }
    return () => {
      window.removeEventListener("resize", updatePosition); window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition); observer?.disconnect();
    };
  }, [shortcutsOpen]);

  useEffect(() => {
    if (shortcutsOpen && referencePosition.visibility === "visible") {
      shortcutReferenceRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  }, [shortcutsOpen, referencePosition.visibility]);

  useEffect(() => {
    if (!shortcutsOpen) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); closeShortcuts();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        !target ||
        shortcutReferenceRef.current?.contains(target) ||
        shortcutButtonRef.current?.contains(target)
      ) {
        return;
      }
      setShortcutsOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closeShortcuts, shortcutsOpen]);

  return (
    <span className="canvas-shortcut-guide">
      <button
        ref={shortcutButtonRef}
        type="button"
        className={`canvas-tool-rail__button${shortcutsOpen ? " canvas-tool-rail__button--active" : ""}`}
        onClick={() => setShortcutsOpen((current) => !current)}
        aria-label={copy.shortcutGuide}
        aria-expanded={shortcutsOpen}
        aria-controls="canvas-shortcut-reference"
        data-canvas-tooltip={copy.shortcutGuide}
        data-canvas-tooltip-placement="top"
      >
        <Keyboard size={18} strokeWidth={1.7} aria-hidden="true" />
      </button>
      {shortcutsOpen ? (
        <CanvasShortcutReference
          containerRef={shortcutReferenceRef}
          positionStyle={referencePosition}
          onClose={closeShortcuts}
        />
      ) : null}
    </span>
  );
}

function CanvasShortcutReference({
  containerRef,
  positionStyle,
  onClose
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  positionStyle: CSSProperties;
  onClose: () => void;
}) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).viewport;
  return createPortal(
    <div
      ref={containerRef}
      id="canvas-shortcut-reference"
      className="canvas-shortcut-reference canvas-shortcut-reference--anchored nodrag nopan nowheel"
      style={positionStyle}
      role="dialog"
      aria-label={copy.shortcuts}
      aria-modal="false"
    >
      <div className="canvas-shortcut-reference__header">
        <span>{copy.shortcuts}</span>
        <button
          type="button"
          className="canvas-shortcut-reference__close"
          onClick={onClose}
          aria-label={copy.closeShortcuts}
          data-canvas-tooltip={copy.closeShortcuts}
          data-canvas-tooltip-placement="left"
        >
          <X size={18} />
        </button>
      </div>
      <div className="canvas-shortcut-reference__grid">
        {copy.shortcutGroups.map((group) => (
          <section className="canvas-shortcut-reference__group" key={group.title}>
            <h3>{group.title}</h3>
            <div className="canvas-shortcut-reference__items">
              {group.items.map((item) => (
                <div className="canvas-shortcut-reference__item" key={`${group.title}-${item.label}`}>
                  <span className="canvas-shortcut-reference__label">{item.label}</span>
                  <span className="canvas-shortcut-reference__key">{item.shortcut}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>, document.body
  );
}
