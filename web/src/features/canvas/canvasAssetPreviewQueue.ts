import { ASSET_PAGE_SIZE } from "../assets/utils";
import { createCanvasPreviewBudget, type CanvasPreviewBudget } from "./canvasPreviewBudget";

const BACKOFF = [1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000, 30000] as const;
export type CanvasPreviewResult<T> = { id: string; result: T; background: boolean };
type Entry = { id: string; due: number | null; started: number; retry: number; pending: boolean; running: boolean;
  interactive: boolean; limited: boolean; background: boolean; waiting: boolean; promise: Promise<void>; resolve: () => void };

/** One scope owns one queue. Queue progress never enters React/document state. */
export function createCanvasAssetPreviewQueue<Result extends { previewPending?: boolean }>({
  request, requestBatch, isRelevant, accept, acceptBatch, concurrency = 6, now = Date.now, budget = createCanvasPreviewBudget(now),
  isVisible = () => true, isPaused = () => false
}: { request: (id: string) => Promise<Result>; isRelevant: (id: string) => boolean;
  requestBatch?: (ids: readonly string[]) => Promise<ReadonlyMap<string, Result>>;
  acceptBatch?: (results: CanvasPreviewResult<Result>[]) => void;
  accept: (id: string, result: Result, background: boolean) => void; concurrency?: number; now?: () => number;
  budget?: CanvasPreviewBudget; isVisible?: (id: string) => boolean; isPaused?: () => boolean }) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 6) throw new TypeError("Invalid preview concurrency");
  const slots = requestBatch ? Math.min(2, concurrency) : concurrency;
  const entries = new Map<string, Entry>();
  let active = 0, disposed = false, timer: ReturnType<typeof setTimeout> | null = null;
  const current = (entry: Entry) => !disposed && entries.get(entry.id) === entry && isRelevant(entry.id);
  const settleWait = (entry: Entry) => { entry.waiting = false; entry.resolve(); };
  const wait = (entry: Entry) => {
    if (!entry.waiting) { entry.waiting = true; entry.promise = new Promise(resolve => { entry.resolve = resolve; }); }
    return entry.promise;
  };
  const remove = (entry: Entry) => { if (entries.get(entry.id) === entry) entries.delete(entry.id); settleWait(entry); };
  const retry = (entry: Entry) => {
    const delay = BACKOFF[entry.retry++], due = delay === undefined ? Infinity : now() + delay;
    if (entry.pending && due - entry.started <= 180000) { entry.due = due; entry.background = true; }
  };
  const start = (group: Entry[]) => {
    active++;
    const deferred = new Set<Entry>();
    for (const entry of group) {
      entry.running = true; entry.due = null; wait(entry);
      if (!entry.background) entry.started = now();
    }
    const run = async () => {
      const live = group.filter(current);
      if (!live.length) return;
      if (isPaused()) {
        for (const entry of live) { entry.due = now(); deferred.add(entry); }
        return;
      }
      let responses: ReadonlyMap<string, Result>;
      try {
        responses = requestBatch && live.length > 1
          ? await requestBatch(live.map(entry => entry.id))
          : new Map([[live[0].id, await request(live[0].id)]]);
      } catch (cause) {
        const relevant = live.filter(current);
        if (!relevant.length) return;
        if (budget.backoff(cause)) {
          // Retry the affected views together once. Never replay a generation.
          for (const entry of relevant) {
            if (entry.limited) continue;
            entry.limited = true; entry.interactive = false; entry.due = now();
            deferred.add(entry);
          }
        } else if (cause && typeof cause === "object" && "retryable" in cause && cause.retryable === true) {
          for (const entry of relevant) retry(entry);
        }
        return;
      }
      const ready: CanvasPreviewResult<Result>[] = [];
      for (const entry of live) {
        const result = responses.get(entry.id);
        if (!current(entry) || !result) continue;
        entry.pending = result.previewPending === true;
        ready.push({ id: entry.id, result, background: entry.background });
        retry(entry);
      }
      if (!ready.length) return;
      if (acceptBatch) acceptBatch(ready);
      else for (const row of ready) accept(row.id, row.result, row.background);
    };
    void Promise.resolve().then(run).catch(() => {
      // A failed local merge cannot start an unbounded retry loop.
      for (const entry of group) entry.due = null;
    }).finally(() => {
      active--;
      for (const entry of group) {
        entry.running = false;
        if (!deferred.has(entry)) { entry.interactive = false; entry.limited = false; settleWait(entry); }
      }
      pump();
    });
  };
  const pump = () => {
    if (timer !== null) clearTimeout(timer); timer = null;
    if (disposed || isPaused() || active >= slots) return;
    const interactive: Entry[] = [], visible: Entry[] = [], background: Entry[] = [];
    let wake = Infinity;
    const time = now();
    for (const entry of entries.values()) {
      if (!isRelevant(entry.id)) { remove(entry); continue; }
      if (entry.running || entry.due === null) continue;
      if (entry.background && time - entry.started > 180000) { entry.due = null; settleWait(entry); continue; }
      if (entry.due > time) { wake = Math.min(wake, entry.due); continue; }
      if (entry.interactive) interactive.push(entry);
      else if (isVisible(entry.id)) visible.push(entry);
      else background.push(entry);
    }
    const ordered = [...interactive, ...visible, ...background];
    const batchSize = requestBatch ? ASSET_PAGE_SIZE : 1;
    for (let offset = 0; offset < ordered.length; offset += batchSize) {
      if (active >= slots) return;
      const priority = offset < interactive.length ? "interactive"
        : offset < interactive.length + visible.length ? "visible" : "background";
      const delay = budget.take(priority);
      if (delay) { wake = Math.min(wake, time + delay); break; }
      start(ordered.slice(offset, offset + batchSize));
    }
    if (Number.isFinite(wake)) timer = setTimeout(pump, Math.max(1, Math.min(2147483647, wake - now())));
  };
  const enqueue = (ids: readonly string[], force: boolean, interactive = false) => {
    const promises: Promise<void>[] = [];
    if (disposed) return Promise.resolve();
    for (const id of new Set(ids)) {
      if (!isRelevant(id)) continue;
      let entry = entries.get(id);
      if (!entry) {
        entry = { id, due: now(), started: now(), retry: 0, pending: false, running: false, background: false, interactive, limited: false,
          waiting: false, promise: Promise.resolve(), resolve: () => {} };
        entries.set(id, entry); promises.push(wait(entry));
      } else if (force) {
        entry.started = now(); entry.retry = 0;
        if (!entry.running) { entry.due = now(); entry.background = false; entry.interactive ||= interactive; }
        // Manual and automatic refreshes share an already running request.
        promises.push(wait(entry));
      } else if (entry.running || entry.waiting) promises.push(entry.promise);
    }
    pump(); return Promise.all(promises).then(() => undefined);
  };
  return {
    ensure: (ids: readonly string[]) => enqueue(ids, false),
    refresh: (ids: readonly string[]) => enqueue(ids, true),
    prioritize: (ids: readonly string[]) => enqueue(ids, true, true),
    prune() { for (const entry of entries.values()) if (!isRelevant(entry.id)) remove(entry); pump(); },
    dispose() { disposed = true; if (timer !== null) clearTimeout(timer); timer = null;
      for (const entry of entries.values()) settleWait(entry); entries.clear(); }
  };
}
