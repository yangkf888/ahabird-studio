import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../components/ui/button";

export function CanvasAlertDialog({ title, message, action, onClose }: {
  title: string;
  message: string;
  action?: { label: string; onClick: () => void };
  onClose: () => void;
}) {
  const titleId = useId(), descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.querySelector("button")?.focus();
    return () => { if (origin?.isConnected) origin.focus(); };
  }, []);
  return createPortal(<div className="fixed inset-0 z-[1600] flex items-center justify-center p-4">
    <div className="product-confirm-backdrop absolute inset-0 bg-black/40" onClick={onClose} />
    <div ref={panel} className="product-confirm-dialog relative w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-6 shadow-2xl"
      role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); onClose(); }
        if (event.key === "Tab") {
          const buttons = event.currentTarget.querySelectorAll("button");
          const first = buttons[0], last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
      <h3 id={titleId} className="text-lg font-bold">{title}</h3>
      <p id={descriptionId} className="mt-2 text-sm leading-relaxed">{message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" onClick={onClose}>知道了</Button>
        {action && <Button type="button" variant="primary" onClick={action.onClick}>{action.label}</Button>}
      </div>
    </div>
  </div>, document.body);
}
