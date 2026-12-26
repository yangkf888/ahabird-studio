import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function AgentDialog({ title, onClose, children, className = "" }: {
  title: string; onClose: () => void; children: ReactNode; className?: string;
}) {
  const layer = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = layer.current;
    if (dialog && !dialog.open) dialog.showModal();
    const root = panel.current;
    root?.querySelector<HTMLElement>("input,button,[tabindex='0']")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelectorAll("[data-agent-dialog]").item(document.querySelectorAll("[data-agent-dialog]").length - 1) !== root) return;
      if (event.key === "Escape") { event.preventDefault(); close.current(); return; }
      if (event.key !== "Tab" || !root) return;
      const targets = [...root.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex='0']")];
      const first = targets[0]; const last = targets.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { dialog?.close(); document.removeEventListener("keydown", onKey); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return createPortal(<dialog ref={layer} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();close.current()}} className="agent-dialog-backdrop studio-creative-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panel} data-agent-dialog aria-labelledby={titleId} className={`agent-dialog studio-agent-dialog ${className}`}>
      <header className="agent-dialog-heading"><div><h2 id={titleId}>{title}</h2></div>
        <button type="button" className="agent-icon-button" aria-label={`关闭${title}`} onClick={onClose}><X size={19} /></button></header>
      <div className="studio-agent-dialog-body">{children}</div>
    </section>
  </dialog>, document.body);
}
