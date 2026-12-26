import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Library, X } from "lucide-react";
import { SubjectLibrarySelector, type SubjectLibrarySelection } from "../../subjects/SubjectLibrarySelector";
import type { CanvasMediaType } from "../types";

export function CanvasSubjectMentionDialog({ allowedTypes, onSelect, onClose }: {
  allowedTypes: readonly CanvasMediaType[];
  onSelect: (selection: SubjectLibrarySelection) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => { if (origin?.isConnected) origin.focus(); };
  }, []);
  return createPortal(<div className="fixed inset-0 z-[1600] flex items-center justify-center p-4"
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="absolute inset-0 bg-black/40" onClick={onClose} />
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId}
      className="relative flex max-h-[80dvh] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--panel)] text-[var(--text)] shadow-2xl"
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
        if (event.key !== "Tab") return;
        const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
        <h2 id={titleId} className="flex items-center gap-2 font-medium"><Library size={18} />引用主体</h2>
        <button type="button" aria-label="关闭主体库" className="rounded-lg p-2 hover:bg-[var(--panel-soft)]" onClick={onClose}><X size={18} /></button>
      </div>
      <div className="min-h-0 overflow-auto p-4"><SubjectLibrarySelector allowedTypes={allowedTypes} onSelect={onSelect} /></div>
    </div>
  </div>, document.body);
}
