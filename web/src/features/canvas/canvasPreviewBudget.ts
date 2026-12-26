import { createPreviewRequestBudget as createCanvasPreviewBudget } from "../media/previewRequestBudget";

export { createCanvasPreviewBudget };
export type CanvasPreviewBudget = ReturnType<typeof createCanvasPreviewBudget>;

export type CanvasPreviewScope = { budget: CanvasPreviewBudget; signal: AbortSignal };

// Task previews have their own server backoff. Cached views, asset batches,
// task status reads and downloads stay independent.
export async function requestCanvasTaskView<T>({ budget, signal }: CanvasPreviewScope, request: () => Promise<T>): Promise<T> {
  let retried = false;
  for (;;) {
    signal.throwIfAborted();
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    const delay = hidden ? 0 : budget.take("visible");
    if (hidden || delay) {
      await new Promise<void>((resolve, reject) => {
        const timer = hidden ? null : setTimeout(resume, Math.min(delay, 2147483647));
        function resume() {
          signal.removeEventListener("abort", cancel);
          resolve();
        }
        function cancel() {
          if (timer !== null) clearTimeout(timer);
          if (hidden) document.removeEventListener("visibilitychange", resume);
          reject(signal.reason);
        }
        if (hidden) document.addEventListener("visibilitychange", resume, { once: true });
        signal.addEventListener("abort", cancel, { once: true });
      });
      continue;
    }
    try {
      return await request();
    } catch (error) {
      if (signal.aborted || !budget.backoff(error) || retried) throw error;
      retried = true;
    }
  }
}
