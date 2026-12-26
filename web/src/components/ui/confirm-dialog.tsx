import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, HelpCircle } from "lucide-react";
import { cn } from "../../lib/cn";
import { Button } from "./button";

export type ConfirmOptions = {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "primary" | "ghost";
  signal?: AbortSignal;
};

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

type ConfirmContextType = {
  confirm: ConfirmFn;
};

const ConfirmContext = createContext<ConfirmContextType | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    id: number;
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);
  const pending = useRef<typeof state>(null);
  const sequence = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  const confirm = useCallback((options: ConfirmOptions) => {
    if (options.signal?.aborted) return Promise.resolve(false);
    pending.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { id: ++sequence.current, options, resolve };
      pending.current = next;
      setState(next);
    });
  }, []);

  const handleClose = useCallback((id: number, value: boolean) => {
    if (pending.current?.id !== id) return;
    pending.current.resolve(value);
    pending.current = null;
    setState(previous => previous?.id === id ? null : previous);
  }, []);

  useEffect(() => () => {
    pending.current?.resolve(false);
    pending.current = null;
  }, []);

  useEffect(() => {
    if (!state) return;
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>("[data-confirm-cancel]")?.focus();
    const abort = () => handleClose(state.id, false);
    state.options.signal?.addEventListener("abort", abort, { once: true });
    if (state.options.signal?.aborted) abort();
    return () => {
      state.options.signal?.removeEventListener("abort", abort);
      if (origin?.isConnected) origin.focus();
    };
  }, [state, handleClose]);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {state ? createPortal(
        <div className="fixed inset-0 z-[1600] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="product-confirm-backdrop absolute inset-0 bg-black/40 backdrop-blur-md" onClick={() => handleClose(state.id, false)} />

          <div ref={dialogRef} className="product-confirm-dialog relative w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-6 shadow-2xl animate-in zoom-in-95 duration-200"
            role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
            onKeyDown={event => {
              event.stopPropagation();
              if (event.key === "Escape") { event.preventDefault(); handleClose(state.id, false); return; }
              if (event.key !== "Tab") return;
              const controls = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
              if (!controls?.length) return;
              const first = controls[0], last = controls[controls.length - 1];
              if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
              else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            }}>
            <div className="flex items-start gap-4">
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                  state.options.variant === "danger"
                    ? "bg-red-100 text-red-600 dark:bg-red-900/30"
                    : "bg-[color-mix(in_srgb,var(--primary)_16%,var(--panel))] text-[color-mix(in_srgb,var(--primary)_86%,var(--text))] dark:bg-[color-mix(in_srgb,var(--primary)_18%,var(--panel))]"
                )}
              >
                {state.options.variant === "danger" ? <AlertCircle size={24} /> : <HelpCircle size={24} />}
              </div>

              <div className="grid gap-1">
                <h3 id={titleId} className="text-lg font-bold text-[var(--foreground)]">{state.options.title}</h3>
                <p id={descriptionId} className="ui-empty-copy max-h-[48dvh] overflow-y-auto whitespace-pre-line break-words text-sm leading-relaxed">
                  {state.options.description}
                </p>
              </div>
            </div>

            <div className="mt-8 flex justify-end gap-3">
              <Button data-confirm-cancel variant="ghost" onClick={() => handleClose(state.id, false)} className="min-w-[80px]">
                {state.options.cancelText || "取消"}
              </Button>
              <Button
                variant={state.options.variant || "primary"}
                onClick={() => handleClose(state.id, true)}
                className="min-w-[80px]"
              >
                {state.options.confirmText || "确定"}
              </Button>
            </div>
          </div>
        </div>, document.body
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm must be used within a ConfirmProvider");
  }
  return ctx.confirm;
}
