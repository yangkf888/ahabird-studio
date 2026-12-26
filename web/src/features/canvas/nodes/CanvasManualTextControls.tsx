import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CanvasCatalog } from "../../../localization/catalogs/canvas";

type CanvasTextNodeCopy = CanvasCatalog["textNode"];

export function CanvasManualTextExpandedEditor({
  copy,
  title,
  value,
  readOnly = false,
  loading = false,
  error,
  onRetry,
  onChange,
  onClose
}: {
  copy: CanvasTextNodeCopy;
  title: string;
  value: string;
  readOnly?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null), editor = useRef<HTMLTextAreaElement>(null), close = useRef(onClose);
  const editorLabel = readOnly ? `${copy.resultAria} · ${title}` : copy.expandedEditorAria(title);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    editor.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); close.current(); return;
      }
      if (event.key !== "Tab") return;
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled),textarea:not(:disabled)") ?? []);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => { window.removeEventListener("keydown", handleKeyDown); if (previous?.isConnected) previous.focus(); };
  }, []);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="canvas-manual-text-dialog"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        ref={panel}
        className="canvas-manual-text-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-label={editorLabel}
      >
        <header className="canvas-manual-text-dialog__header">
          <strong>{title}</strong>
          <button
            type="button"
            aria-label={copy.closeExpandedEditor}
            data-canvas-tooltip={copy.closeExpandedEditor}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <textarea
          ref={editor}
          className="canvas-manual-text-dialog__editor"
          aria-label={editorLabel}
          value={value}
          readOnly={readOnly}
          aria-busy={loading}
          placeholder={loading ? copy.loadingFullText : error ? "" : copy.manualPlaceholder}
          spellCheck
          onChange={(event) => { if (!readOnly) onChange(event.target.value); }}
        />
        <footer>{error ? <span role="alert">{error} {onRetry && <button type="button" onClick={onRetry}>{copy.retryFullText}</button>}</span>
          : loading ? <span role="status">{copy.loadingFullText}</span> : copy.characterCount(value.length)}</footer>
      </section>
    </div>,
    document.body
  );
}

export function CanvasArtifactTextExpandedPreview({ nodeId, copy, title, readContent, onClose }: {
  nodeId: string; copy: CanvasTextNodeCopy; title: string;
  readContent: (nodeId: string) => Promise<{ title: string; text: string }>; onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ nodeId, readContent, attempt }), [nodeId, readContent, attempt]);
  const [settled, setSettled] = useState<{ request: typeof request; content: { title: string; text: string } | null } | null>(null);
  useEffect(() => {
    let current = true;
    void request.readContent(request.nodeId).then(content => { if (current) setSettled({ request, content }); })
      .catch(() => { if (current) setSettled({ request, content: null }); });
    return () => { current = false; };
  }, [request]);
  const result = settled?.request === request ? settled : null;
  return <CanvasManualTextExpandedEditor copy={copy} title={result?.content?.title ?? title} value={result?.content?.text ?? ""} readOnly
    loading={!result} error={result && !result.content ? copy.fullTextLoadFailed : undefined} onRetry={() => setAttempt(value => value + 1)}
    onChange={() => undefined} onClose={onClose} />;
}
