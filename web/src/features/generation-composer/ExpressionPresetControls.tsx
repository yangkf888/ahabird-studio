import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Smile, X } from "lucide-react";
import { cn } from "../../lib/cn";
import {
  EXPRESSION_PRESETS,
  type ExpressionPreset,
  type ExpressionPresetCategory,
  type ExpressionPresetLocale
} from "../prompt-shortcuts/expression-presets";
import { useGenerationPromptInsertion } from "./GenerationComposer";

export type ExpressionPresetControlsCopy = {
  triggerLabel: string;
  triggerTitle: string;
  dialogTitle: string;
  dialogDescription: string;
  closeLabel: string;
  categories: Record<ExpressionPresetCategory, string>;
  insertedLabel: (label: string) => string;
};

const CATEGORIES: readonly ExpressionPresetCategory[] = ["joy", "anger", "sadness"];

const DEFAULT_COPY: Record<ExpressionPresetLocale, ExpressionPresetControlsCopy> = {
  "zh-CN": {
    triggerLabel: "表情",
    triggerTitle: "插入表情预设",
    dialogTitle: "选择表情",
    dialogDescription: "选择合适的表情，让角色的情绪表达更准确。",
    closeLabel: "关闭表情选择",
    categories: { joy: "开心、甜蜜与俏皮", anger: "愤怒、委屈与压抑", sadness: "悲伤、哭泣与崩溃" },
    insertedLabel: (label) => `插入表情：${label}`
  },
};

export function ExpressionPresetControls({
  locale = "zh-CN",
  copy = DEFAULT_COPY[locale],
  onSelect,
  className
}: {
  locale?: ExpressionPresetLocale;
  copy?: ExpressionPresetControlsCopy;
  onSelect?: (token: string, preset: ExpressionPreset) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const insertPromptText = useGenerationPromptInsertion();
  const groups = useMemo(
    () => CATEGORIES.map((category) => ({
      category,
      presets: EXPRESSION_PRESETS.filter((item) => item.category === category)
    })),
    []
  );

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    const returnFocusElement = triggerRef.current;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLButtonElement>(".expression-preset-picker__card")?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      returnFocusElement?.focus();
    };
  }, [open]);

  const dialog = open && typeof document !== "undefined"
    ? createPortal(
        <div className="expression-preset-picker" role="presentation" onMouseDown={() => setOpen(false)}>
          <div
            ref={dialogRef}
            className="expression-preset-picker__dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="expression-preset-picker-title"
            aria-describedby="expression-preset-picker-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="expression-preset-picker__header">
              <div>
                <h2 id="expression-preset-picker-title">{copy.dialogTitle}</h2>
                <p id="expression-preset-picker-description">{copy.dialogDescription}</p>
              </div>
              <button
                type="button"
                className="expression-preset-picker__close"
                aria-label={copy.closeLabel}
                onClick={() => setOpen(false)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="expression-preset-picker__body">
              {groups.map(({ category, presets }) => (
                <section className="expression-preset-picker__section" key={category}>
                  <h3>{copy.categories[category]}</h3>
                  <div className="expression-preset-picker__grid">
                    {presets.map((preset) => (
                      <button
                        type="button"
                        className="expression-preset-picker__card"
                        key={preset.id}
                        aria-label={copy.insertedLabel(preset.label[locale])}
                        onClick={() => {
                          if (onSelect) {
                            onSelect(preset.token[locale], preset);
                          } else {
                            insertPromptText(preset.token[locale]);
                          }
                          setOpen(false);
                        }}
                      >
                        <img
                          className="expression-preset-picker__preview"
                          src={preset.previewUrl}
                          alt=""
                          loading="lazy"
                          draggable={false}
                        />
                        <span className="expression-preset-picker__card-copy">
                          <strong>{preset.label[locale]}</strong>
                          <small>{preset.description[locale]}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <div className={cn("generation-composer-shortcuts", "generation-composer-shortcuts--single", className)}>
        <button
          ref={triggerRef}
          type="button"
          className="generation-composer-shortcuts__button"
          title={copy.triggerTitle}
          aria-label={copy.triggerTitle}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Smile size={15} aria-hidden="true" />
          <span>{copy.triggerLabel}</span>
        </button>
      </div>
      {dialog}
    </>
  );
}
