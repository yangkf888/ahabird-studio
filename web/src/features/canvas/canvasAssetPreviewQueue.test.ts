import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCanvasAssetPreviewQueue } from "./canvasAssetPreviewQueue";

type Response = { previewPending?: boolean; url?: string };
const deferred = () => { let resolve!: (value: Response) => void; const promise = new Promise<Response>(done => { resolve = done; }); return { promise, resolve }; };
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
const flush = () => vi.advanceTimersByTimeAsync(0);

it("limits initial and pending work to six concurrent requests and never refreshes already known ready IDs on ensure", async () => {
  const calls = new Map<string, ReturnType<typeof deferred>>(), request = vi.fn((id: string) => {
    const work = deferred(); calls.set(id, work); return work.promise;
  });
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept: vi.fn() });
  const initial = queue.ensure(Array.from({ length: 10 }, (_, i) => String(i)));
  await flush(); expect(request).toHaveBeenCalledTimes(6);
  calls.get("0")!.resolve({}); await flush(); expect(request).toHaveBeenCalledTimes(7);
  for (const pending of calls.values()) pending.resolve({}); await flush();
  for (const pending of calls.values()) pending.resolve({}); await initial;
  await queue.ensure(["0", "1"]); expect(request).toHaveBeenCalledTimes(10);
  queue.dispose();
});

it("retries only pending resources at bounded 1/2/4/8/15/30 second intervals and stops at ready", async () => {
  const request = vi.fn().mockResolvedValueOnce({ previewPending: true }).mockResolvedValueOnce({ previewPending: true }).mockResolvedValue({});
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept: vi.fn() });
  await queue.ensure(["a"]); await vi.advanceTimersByTimeAsync(999); expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1); expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1999); expect(request).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1); expect(request).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(180000); expect(request).toHaveBeenCalledTimes(3); queue.dispose();
});

it("stops a continuously pending resource after a finite two-to-three-minute retry budget", async () => {
  const request = vi.fn(async () => ({ previewPending: true }));
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept: vi.fn() });
  await queue.ensure(["a"]); await vi.advanceTimersByTimeAsync(180000);
  expect(request).toHaveBeenCalledTimes(10); expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(600000); expect(request).toHaveBeenCalledTimes(10); queue.dispose();
});

it("does not start an expired background retry after a slow request releases a concurrency slot", async () => {
  const slow = deferred(), request = vi.fn((id: string) => id === "a" ? Promise.resolve({ previewPending: true }) : slow.promise);
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept: vi.fn(), concurrency: 1 });
  await queue.ensure(["a"]); const second = queue.ensure(["b"]); await flush();
  await vi.advanceTimersByTimeAsync(180001); slow.resolve({}); await second; await flush();
  expect(request.mock.calls.map(([id]) => id)).toEqual(["a", "b"]); queue.dispose();
});

it("coalesces a manual refresh with an in-flight background request so an older response cannot overwrite a newer one", async () => {
  const pending = deferred(), accept = vi.fn(), request = vi.fn().mockResolvedValueOnce({ previewPending: true }).mockReturnValueOnce(pending.promise);
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept });
  await queue.ensure(["a"]); await vi.advanceTimersByTimeAsync(1000);
  const manual = queue.refresh(["a"]); await flush(); expect(request).toHaveBeenCalledTimes(2);
  pending.resolve({ url: "ready" }); await manual; await flush();
  expect(accept).toHaveBeenLastCalledWith("a", { url: "ready" }, true);
  expect(vi.getTimerCount()).toBe(0); queue.dispose();
});

it("cancels timers and rejects late results/requeues from a disposed scope", async () => {
  const pending = deferred(), accept = vi.fn(), queue = createCanvasAssetPreviewQueue({ request: () => pending.promise, isRelevant: () => true, accept });
  const first = queue.ensure(["a"]); await flush(); queue.dispose(); await first;
  pending.resolve({ previewPending: true }); await flush();
  expect(accept).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
});

it("drops removed Assets, including a late response followed by readding the same ID", async () => {
  let relevant = true; const old = deferred(), fresh = deferred(), accept = vi.fn();
  const request = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => relevant, accept });
  const first = queue.ensure(["a"]); await flush(); relevant = false; queue.prune(); await first;
  relevant = true; const next = queue.ensure(["a"]); await flush(); fresh.resolve({ url: "new" }); await next;
  old.resolve({ url: "old", previewPending: true }); await flush();
  expect(accept).toHaveBeenCalledTimes(1); expect(accept.mock.calls[0][1]).toEqual({ url: "new" }); queue.dispose();
});

it.each([false, true])("stops terminal failures and retries only known-pending retryable errors: %s", async retryable => {
  const request = vi.fn().mockResolvedValueOnce({ previewPending: true }).mockRejectedValueOnce({ retryable }).mockResolvedValue({});
  const queue = createCanvasAssetPreviewQueue({ request, isRelevant: () => true, accept: vi.fn() });
  await queue.ensure(["a"]); await vi.advanceTimersByTimeAsync(180000);
  expect(request).toHaveBeenCalledTimes(retryable ? 3 : 2); expect(vi.getTimerCount()).toBe(0); queue.dispose();
});

it("batches 215 assets on open and renewal without a minute gate, while bounding in-flight work", async () => {
  const ids = Array.from({ length: 215 }, (_, i) => String(i));
  let active = 0, peak = 0;
  const requestBatch = vi.fn(async (batch: readonly string[]) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return new Map(batch.map(id => [id, {}]));
  });
  const accept = vi.fn();
  const request = vi.fn();
  const queue = createCanvasAssetPreviewQueue({ isRelevant: () => true, accept, request, requestBatch });
  for (const renew of [false, true]) {
    const done = renew ? queue.refresh(ids) : queue.ensure(ids);
    await flush();
    expect(accept).toHaveBeenCalledTimes(renew ? 430 : 215);
    expect(requestBatch).toHaveBeenCalledTimes(renew ? 18 : 9);
    await done;
  }
  expect(peak).toBeLessThanOrEqual(2);
  expect(request).not.toHaveBeenCalled();
  expect(requestBatch.mock.calls.flatMap(([batch]) => batch)).toEqual([...ids, ...ids]);
  queue.dispose();
});

it("respects a 429 for the entire queue, then recovers the first preview and the unstarted ones", async () => {
  const request = vi.fn().mockRejectedValueOnce({ status: 429, retryable: true, retryAfterSeconds: 12 })
    .mockResolvedValue({});
  const accept = vi.fn();
  const queue = createCanvasAssetPreviewQueue({ request, accept, isRelevant: () => true, concurrency: 1 });
  const done = queue.ensure(["a", "b", "c"]);
  await vi.advanceTimersByTimeAsync(11999);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1001);
  expect(accept.mock.calls.map(([id]) => id).sort()).toEqual(["a", "b", "c"]);
  await done;
  queue.dispose();
});

it("prioritizes the visible area and new uploads, and pauses dispatch while the tab is hidden", async () => {
  let hidden = true;
  const requests: string[] = [];
  const queue = createCanvasAssetPreviewQueue({
    isRelevant: () => true, accept: vi.fn(), isPaused: () => hidden, isVisible: id => id === "visible",
    request: async id => { requests.push(id); return {}; }
  });
  const initial = queue.ensure([...Array.from({ length: 215 }, (_, i) => String(i)), "visible"]);
  await vi.advanceTimersByTimeAsync(300000);
  expect(requests).toHaveLength(0);
  hidden = false;
  queue.prune();
  await flush();
  expect(requests[0]).toBe("visible");
  expect(requests.length).toBeLessThan(100);
  await queue.prioritize(["upload"]);
  expect(requests.at(-1)).toBe("upload");
  queue.dispose();
  await initial;
  expect(vi.getTimerCount()).toBe(0);
});

it("bounds retries on persistent 429 and never retries deleted or disposed work", async () => {
  const request = vi.fn().mockRejectedValue({ status: 429, retryAfterSeconds: 2 });
  let keep = true;
  const queue = createCanvasAssetPreviewQueue({ request, accept: vi.fn(), isRelevant: id => keep || id !== "removed" });
  const done = queue.ensure(["removed", "keep"]);
  await flush();
  keep = false;
  queue.prune();
  await vi.advanceTimersByTimeAsync(120000);
  await done;
  expect(request.mock.calls.map(([id]) => id)).toEqual(["removed", "keep", "keep"]);
  const pending = queue.ensure(["another"]);
  await flush(); queue.dispose(); await pending;
  await vi.advanceTimersByTimeAsync(120000);
  expect(request).toHaveBeenCalledTimes(4);
});

it("defers a throttled batch together, skips removed nodes and polls just the pending derivative", async () => {
  const relevant = new Set(["a", "b", "c", "d"]);
  const accept = vi.fn();
  const request = vi.fn().mockResolvedValue({ url: "final" });
  const requestBatch = vi.fn().mockRejectedValueOnce({ status: 429, retryAfterSeconds: 4 })
    .mockResolvedValueOnce(new Map([
      ["a", { url: "a" }], ["b", { url: "b", previewPending: true }], ["c", { url: "removed" }]
    ]));
  const queue = createCanvasAssetPreviewQueue({ request, requestBatch, accept, isRelevant: id => relevant.has(id) });
  const ready = queue.ensure(["a", "b", "c", "d", "a"]);
  await flush();
  relevant.delete("c");
  queue.prune();
  await vi.advanceTimersByTimeAsync(4000);
  expect(requestBatch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(250);
  await ready;
  expect(requestBatch.mock.calls.map(([ids]) => ids)).toEqual([["a", "b", "c", "d"], ["a", "b", "d"]]);
  expect(accept.mock.calls.map(([id]) => id)).toEqual(["a", "b"]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(request).toHaveBeenCalledExactlyOnceWith("b");
  expect(accept).toHaveBeenLastCalledWith("b", { url: "final" }, true);
  expect(vi.getTimerCount()).toBe(0);
  queue.dispose();
});

it("discards a batch arriving after disposal without publishing results or scheduling renewals", async () => {
  let finish!: (rows: Map<string, Response>) => void;
  const requestBatch = vi.fn(() => new Promise<Map<string, Response>>(resolve => { finish = resolve; }));
  const accept = vi.fn();
  const queue = createCanvasAssetPreviewQueue({ request: vi.fn(), requestBatch, accept, isRelevant: () => true });
  const ready = queue.ensure(["a", "b"]);
  await flush();
  queue.dispose();
  await ready;
  finish(new Map([["a", { previewPending: true }], ["b", { url: "old" }]]));
  await flush();
  expect(accept).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
