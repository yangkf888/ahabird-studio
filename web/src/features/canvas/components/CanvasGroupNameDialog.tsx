import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from "react";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export interface CanvasGroupNameDialogProps {
  title: string;
  initialValue: string;
  fieldLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "modal" | "popover";
  className?: string;
  style?: CSSProperties;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

function stopDialogPointer(event: ReactPointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function CanvasGroupNameDialog({
  title,
  initialValue,
  fieldLabel,
  confirmLabel,
  cancelLabel,
  variant = "modal",
  className = "",
  style,
  onSubmit,
  onCancel
}: CanvasGroupNameDialogProps) {
  const copy = (useCatalog("canvas") || defaultCanvasCatalog).groupDialog;
  const resolvedFieldLabel = fieldLabel || copy.fieldLabel;
  const resolvedConfirmLabel = confirmLabel || copy.save;
  const resolvedCancelLabel = cancelLabel || copy.cancel;
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(initialValue);

  useEffect(() => {
    setName(initialValue);
  }, [initialValue]);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(name.trim());
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  };

  return (
    <form
      role="dialog"
      aria-label={title}
      aria-modal={variant === "modal"}
      className={[
        "canvas-group-name-dialog",
        `canvas-group-name-dialog--${variant}`,
        className,
        "nodrag",
        "nopan"
      ].filter(Boolean).join(" ")}
      style={style}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      onPointerDown={stopDialogPointer}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="canvas-group-name-dialog__header">{title}</div>
      <label className="canvas-group-name-dialog__field" htmlFor={inputId}>
        <span>{resolvedFieldLabel}</span>
        <input
          ref={inputRef}
          id={inputId}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="canvas-group-name-dialog__actions">
        <button type="button" className="canvas-group-name-dialog__button" onClick={onCancel}>
          {resolvedCancelLabel}
        </button>
        <button type="submit" className="canvas-group-name-dialog__button canvas-group-name-dialog__button--primary">
          {resolvedConfirmLabel}
        </button>
      </div>
    </form>
  );
}
