import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasTextBackground } from "../types";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { getCanvasBackgroundPopoverPosition } from "./canvasBackgroundPopoverPosition";
import "../styles/canvas-background-picker.css";

interface CanvasBackgroundPickerProps {
  value: CanvasTextBackground;
  onChange?: (background: CanvasTextBackground) => void;
  ariaLabel: string;
  label?: string;
  buttonClassName?: string;
}

export function CanvasBackgroundPicker({ value, onChange, ariaLabel, label, buttonClassName = "" }: CanvasBackgroundPickerProps) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).textNode;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const palette = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const measure = useCallback(() => {
    if (!trigger.current || !palette.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const rect = palette.current.getBoundingClientRect();
    const stage = trigger.current.closest(".canvas-stage")?.getBoundingClientRect();
    const theme = getComputedStyle(trigger.current);
    const next: CSSProperties = getCanvasBackgroundPopoverPosition({
      anchor, viewport: { width: window.innerWidth, height: window.innerHeight },
      menu: { width: 160, height: Math.max(palette.current.scrollHeight, rect.height, 204) },
      bounds: stage && stage.width > 0 && stage.height > 0 ? stage : undefined
    });
    for (const variable of ["surface", "text", "line", "raised", "accent"]) {
      const name = `--canvas-studio-${variable}`;
      const value = theme.getPropertyValue(name);
      if (value) (next as Record<string, string | number>)[name] = value;
    }
    setPosition(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    measure();
    palette.current?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
  }, [measure, open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !palette.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    const observer = new MutationObserver(measure);
    for (const ancestor of [trigger.current?.closest(".react-flow__viewport"), trigger.current?.closest(".react-flow__node"), trigger.current?.closest(".canvas-group-frame__toolbar")]) {
      if (ancestor) observer.observe(ancestor, { attributes: true, attributeFilter: ["style"] });
    }
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      observer.disconnect();
    };
  }, [measure, open]);

  return (
    <div className="canvas-background-picker" data-text-background={value}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !palette.current?.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button ref={trigger} type="button" className={`canvas-background-picker__trigger ${buttonClassName}`.trim()}
        aria-label={ariaLabel} aria-expanded={open} disabled={!onChange}
        onClick={() => setOpen(current => !current)}>
        <span className="canvas-text-toolbar__swatch" aria-hidden="true" />
        <span>{label || copy.background}</span>
      </button>
      {open ? createPortal(
        <div ref={palette} className="canvas-text-palette canvas-text-palette--floating nodrag nopan nowheel"
          style={{ ...position, position: "fixed" }} role="radiogroup" aria-label={copy.background}>
          {CANVAS_TEXT_BACKGROUNDS.map(background => (
            <button key={background} type="button" role="radio" aria-checked={value === background}
              onClick={() => { onChange?.(background); setOpen(false); trigger.current?.focus(); }}>
              <span data-text-background={background} className="canvas-text-palette__swatch" aria-hidden="true" />
              <span>{copy.backgroundOptions[background]}</span>
              {value === background ? <Check size={13} className="canvas-text-palette__check" aria-hidden="true" /> : null}
            </button>
          ))}
        </div>, document.body
      ) : null}
    </div>
  );
}
