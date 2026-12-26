import { describe, expect, it, vi } from "vitest";
import { createCanvasSaveQueue } from "./canvasSaveQueue";

describe("canvasSaveQueue", () => {
  it("does not strand a save requested between draining the queue and notifying the first caller", async () => {
    const queue = createCanvasSaveQueue();
    const first = queue.requestSave(async () => true);
    await Promise.resolve();
    const latest = vi.fn(async () => true);
    const second = queue.requestSave(latest);
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(latest).toHaveBeenCalledOnce();
  });

  it("serializes a save requested synchronously by a saving-state subscriber", async () => {
    const queue = createCanvasSaveQueue();
    const order: string[] = [];
    const first = queue.requestSave(async () => {
      order.push("start");
      void queue.requestSave(async () => { order.push("second"); return true; });
      await Promise.resolve();
      order.push("finish");
      return true;
    });
    await first;
    expect(order).toEqual(["start", "finish", "second"]);
  });

  it("cancels pending document operations without releasing the active save", async () => {
    let finishFirst!: (value: boolean) => void;
    const queue = createCanvasSaveQueue();
    const first = queue.requestSave(() => new Promise<boolean>(resolve => { finishFirst = resolve; }));
    const cancelledSave = vi.fn(async () => true);
    const cancelledRefresh = vi.fn(async () => true);
    const pending = queue.requestSave(cancelledSave);
    queue.requestSave(cancelledRefresh, "refresh");
    queue.cancelPending();
    const subsequent = vi.fn(async () => true);
    const next = queue.requestSave(subsequent);
    expect(subsequent).not.toHaveBeenCalled();
    finishFirst(true);
    await expect(Promise.all([first, pending, next])).resolves.toEqual([false, false, false]);
    expect(cancelledSave).not.toHaveBeenCalled();
    expect(cancelledRefresh).not.toHaveBeenCalled();
    expect(subsequent).toHaveBeenCalledTimes(1);
  });

  it("coalesces saves while preserving the order and execution of refresh and reload requests", async () => {
    let finishFirst!: (value: boolean) => void;
    const order: string[] = [];
    const queue = createCanvasSaveQueue();
    const first = queue.requestSave(() => new Promise<boolean>(resolve => { order.push("first"); finishFirst = resolve; }));
    const refresh = queue.requestSave(async () => { order.push("refresh"); return true; }, "refresh");
    const replacedSave = vi.fn(async () => { order.push("replaced"); return true; });
    const second = queue.requestSave(replacedSave);
    const latest = queue.requestSave(async () => { order.push("latest"); return true; });
    const reload = queue.requestSave(async () => { order.push("reload"); return true; }, "reload");
    expect(order).toEqual(["first"]);
    finishFirst(true);
    expect(await Promise.all([first, refresh, second, latest, reload])).toEqual([true, true, true, true, true]);
    expect(order).toEqual(["first", "refresh", "latest", "reload"]);
    expect(replacedSave).not.toHaveBeenCalled();
  });

  it("serializes overlapping save requests and reruns once for queued changes", async () => {
    let resolveFirstSave: (value: boolean) => void = () => undefined;
    let saveCount = 0;
    const queue = createCanvasSaveQueue();
    const runSave = async () => {
      saveCount += 1;
      if (saveCount === 1) {
        return new Promise<boolean>((resolve) => {
          resolveFirstSave = resolve;
        });
      }
      return true;
    };

    const firstSave = queue.requestSave(runSave);
    const secondSave = queue.requestSave(runSave);

    expect(saveCount).toBe(1);

    resolveFirstSave(true);

    await expect(secondSave).resolves.toBe(true);
    await expect(firstSave).resolves.toBe(true);
    expect(saveCount).toBe(2);
  });

  it("returns false when any save in the queued batch fails", async () => {
    let resolveFirstSave: (value: boolean) => void = () => undefined;
    let saveCount = 0;
    const queue = createCanvasSaveQueue();
    const runSave = async () => {
      saveCount += 1;
      if (saveCount === 1) {
        return new Promise<boolean>((resolve) => {
          resolveFirstSave = resolve;
        });
      }
      return true;
    };

    const firstSave = queue.requestSave(runSave);
    const secondSave = queue.requestSave(runSave);

    resolveFirstSave(false);

    await expect(secondSave).resolves.toBe(false);
    await expect(firstSave).resolves.toBe(false);
    expect(saveCount).toBe(2);
  });
});
