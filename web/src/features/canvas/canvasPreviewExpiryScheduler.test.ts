import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCanvasPreviewExpiryScheduler } from "./canvasPreviewExpiryScheduler";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-16T00:00:00.000Z"));
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

const expiresIn = (milliseconds: number) => new Date(Date.now() + milliseconds).toISOString();

it("renews a ready preview across successive five-minute leases", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => {
    refreshed.push(ids);
    ids.forEach(id => scheduler.schedule(id, expiresIn(300000)));
  } });
  scheduler.schedule("image", expiresIn(300000));
  vi.advanceTimersByTime(269999);
  expect(refreshed).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(refreshed).toEqual([["image"]]);
  vi.advanceTimersByTime(270000);
  expect(refreshed).toEqual([["image"], ["image"]]);
  scheduler.dispose();
});

it("batches simultaneous expiries and removes them before requesting a new lease", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => refreshed.push(ids) });
  scheduler.schedule("image", expiresIn(300000));
  scheduler.schedule("video", expiresIn(300000));
  vi.advanceTimersByTime(270000);
  expect(refreshed).toEqual([["image", "video"]]);
  vi.advanceTimersByTime(600000);
  expect(refreshed).toEqual([["image", "video"]]);
  expect(vi.getTimerCount()).toBe(0);
  scheduler.dispose();
});

it("keeps the original renewal time when polling repeats the same lease", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => refreshed.push(ids) });
  const expiry = expiresIn(100000);
  scheduler.schedule("image", expiry);
  vi.advanceTimersByTime(50000);
  scheduler.schedule("image", expiry);
  vi.advanceTimersByTime(40000);
  expect(refreshed).toEqual([["image"]]);
  scheduler.dispose();
});

it("removes invalid or expired leases without an immediate refresh loop", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => refreshed.push(ids) });
  scheduler.schedule("invalid", expiresIn(300000));
  scheduler.schedule("invalid", "invalid");
  scheduler.schedule("missing", undefined);
  scheduler.schedule("past", expiresIn(-1000));
  scheduler.schedule("expired", expiresIn(0));
  vi.advanceTimersByTime(600000);
  expect(refreshed).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  scheduler.dispose();
});

it("leaves short leases at least ninety percent of their lifetime and waits a minimum second", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => refreshed.push(ids) });
  scheduler.schedule("short", expiresIn(10000));
  scheduler.schedule("tiny", expiresIn(500));
  vi.advanceTimersByTime(999);
  expect(refreshed).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(refreshed).toEqual([["tiny"]]);
  vi.advanceTimersByTime(7999);
  expect(refreshed).toEqual([["tiny"]]);
  vi.advanceTimersByTime(1);
  expect(refreshed).toEqual([["tiny"], ["short"]]);
  scheduler.dispose();
});

it("checks elapsed leases immediately after returning to the foreground", () => {
  let clock = Date.now();
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ now: () => clock, isRelevant: () => true,
    refresh: ids => refreshed.push(ids) });
  scheduler.schedule("image", expiresIn(300000));
  scheduler.schedule("video", expiresIn(300000));
  clock += 360000;
  scheduler.check();
  expect(refreshed).toEqual([["image", "video"]]);
  expect(vi.getTimerCount()).toBe(0);
  scheduler.dispose();
});

it("prunes removed assets and ignores all work after disposal", () => {
  const relevant = new Set(["image", "video"]), refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: id => relevant.has(id), refresh: ids => refreshed.push(ids) });
  scheduler.schedule("image", expiresIn(300000));
  scheduler.schedule("video", expiresIn(300000));
  relevant.delete("image");
  scheduler.prune();
  vi.advanceTimersByTime(270000);
  expect(refreshed).toEqual([["video"]]);
  scheduler.schedule("video", expiresIn(300000));
  scheduler.dispose();
  scheduler.schedule("video", expiresIn(300000));
  scheduler.check();
  vi.advanceTimersByTime(600000);
  expect(refreshed).toEqual([["video"]]);
  expect(vi.getTimerCount()).toBe(0);
});

it("caps distant timer delays and rearms without refreshing the lease early", () => {
  const refreshed: string[][] = [];
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, refresh: ids => refreshed.push(ids) });
  scheduler.schedule("future", "2099-01-01T00:00:00.000Z");
  vi.advanceTimersByTime(2147483647);
  expect(refreshed).toEqual([]);
  expect(vi.getTimerCount()).toBe(1);
  scheduler.dispose();
});

it("holds offscreen leases without spinning and renews once when a node returns", () => {
  let visible = false;
  const refresh = vi.fn();
  const scheduler = createCanvasPreviewExpiryScheduler({ isRelevant: () => true, shouldRefresh: () => visible, refresh });
  scheduler.schedule("outside", expiresIn(300000));
  vi.advanceTimersByTime(600000);
  expect(refresh).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  visible = true;
  scheduler.check();
  scheduler.check();
  expect(refresh.mock.calls).toEqual([[["outside"]]]);
  scheduler.dispose();
});
