// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireCanvasVideoElement, prepareCanvasVideoElement, CANVAS_VIDEO_IDLE_LIMIT, CANVAS_VIDEO_IDLE_TTL_MS, evictCanvasVideoElement } from "./canvasVideoElementPool";

const owners: { document: Document; owner: object }[] = [];
function owner(document: Document = globalThis.document) {
  const value = {};
  owners.push({ document, owner: value });
  return value;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
});

afterEach(() => {
  for (const entry of owners) evictCanvasVideoElement(entry.document, entry.owner);
  owners.length = 0;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("canvas video element warm pool", () => {
  it("prepares metadata without granting playback and hands the same element to hover", () => {
    const key = owner();
    const prepared = prepareCanvasVideoElement(document, key, "/prepared.mp4")!;
    expect(prepared.video.getAttribute("src")).toBe("/prepared.mp4");
    expect(prepared.video.preload).toBe("metadata");
    expect(prepared.video.isConnected).toBe(false);
    expect(prepared.isIdle()).toBe(true);
    prepared.video.dispatchEvent(new Event("play"));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    const acquired = acquireCanvasVideoElement(document, key, "/prepared.mp4");
    expect(acquired.video).toBe(prepared.video);
    expect(prepared.isIdle()).toBe(false);
    prepared.cancel();
    expect(acquired.isCurrent()).toBe(true);
    expect(acquired.video.hasAttribute("src")).toBe(true);
    acquired.release();
    prepared.cancel();
    expect(acquired.video.hasAttribute("src")).toBe(true);
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();
  });

  it("does not replace an active hover source or prepare while hidden", () => {
    const key = owner(), active = acquireCanvasVideoElement(document, key, "/active.mp4");
    expect(prepareCanvasVideoElement(document, key, "/new.mp4")).toBeNull();
    expect(active.video.getAttribute("src")).toBe("/active.mp4");
    expect(active.isCurrent()).toBe(true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const create = vi.spyOn(document, "createElement");
    expect(prepareCanvasVideoElement(document, owner(), "/hidden.mp4")).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("counts prepared media toward idle capacity and expires or cancels unused preparations", () => {
    const prepared = Array.from({ length: CANVAS_VIDEO_IDLE_LIMIT + 1 }, () =>
      prepareCanvasVideoElement(document, owner(), "/prepared.mp4")!);
    expect(prepared[0].isIdle()).toBe(false);
    expect(prepared[0].video.hasAttribute("src")).toBe(false);
    expect(prepared.slice(1).every(value => value.isIdle())).toBe(true);
    prepared[1].cancel();
    expect(prepared[1].video.hasAttribute("src")).toBe(false);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS);
    expect(prepared.every(value => !value.isIdle() && !value.video.hasAttribute("src"))).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("isolates cancelled preparations from a newer preparation of the same owner", () => {
    const key = owner();
    const old = prepareCanvasVideoElement(document, key, "/prepared.mp4")!;
    const current = prepareCanvasVideoElement(document, key, "/prepared.mp4")!;
    expect(current.video).toBe(old.video);
    old.cancel();
    expect(current.isIdle()).toBe(true);
    current.cancel();
    expect(current.isIdle()).toBe(false);
    expect(current.video.hasAttribute("src")).toBe(false);
  });
  it("reuses the owner's real video without resetting its source or buffered playback position", () => {
    const key = owner();
    const source = "https://media.example/video.mp4?signature=exact-value";
    const first = acquireCanvasVideoElement(document, key, source);
    const video = first.video;
    expect(video).toBeInstanceOf(HTMLVideoElement);
    expect(video.getAttribute("src")).toBe(source);
    expect(video.playsInline).toBe(true);
    expect(video.preload).toBe("metadata");
    expect(video.controls).toBe(false);
    expect(video.draggable).toBe(false);
    document.body.append(video);
    video.currentTime = 12;
    const setSource = vi.spyOn(video, "src", "set");

    first.release();
    expect(first.isCurrent()).toBe(false);
    expect(video.pause).toHaveBeenCalledTimes(1);
    expect(video.isConnected).toBe(false);
    expect(video.getAttribute("src")).toBe(source);
    expect(video.load).not.toHaveBeenCalled();

    const second = acquireCanvasVideoElement(document, key, source);
    expect(second.video).toBe(video);
    expect(second.isCurrent()).toBe(true);
    expect(video.currentTime).toBe(12);
    expect(setSource).not.toHaveBeenCalled();
    expect(video.load).not.toHaveBeenCalled();
  });

  it("destroys the old video when the complete signed source changes", () => {
    const key = owner();
    const first = acquireCanvasVideoElement(document, key, "https://media.example/video.mp4?signature=first");
    const oldLoad = vi.spyOn(first.video, "load");
    document.body.append(first.video);
    const second = acquireCanvasVideoElement(document, key, "https://media.example/video.mp4?signature=second");
    expect(second.video).not.toBe(first.video);
    expect(first.isCurrent()).toBe(false);
    expect(first.video.hasAttribute("src")).toBe(false);
    expect(first.video.isConnected).toBe(false);
    expect(oldLoad).toHaveBeenCalledTimes(1);
    expect(second.video.getAttribute("src")).toBe("https://media.example/video.mp4?signature=second");
    first.release({ retain: false });
    expect(second.isCurrent()).toBe(true);
    expect(second.video.hasAttribute("src")).toBe(true);
  });

  it.each([
    { memory: .5, limit: 8 },
    { memory: 2, limit: 8 },
    { memory: 2.1, limit: 12 },
    { memory: 4, limit: 12 },
    { memory: 4.1, limit: 24 },
    { memory: 8, limit: 24 },
    { memory: undefined, limit: 12 },
    { memory: NaN, limit: 12 },
    { memory: Infinity, limit: 12 },
    { memory: 0, limit: 12 },
    { memory: -1, limit: 12 },
    { memory: "8", limit: 12 }
  ])("retains $limit recently used idle videos for deviceMemory=$memory without counting active leases", ({ memory, limit }) => {
    const deviceDocument = document.implementation.createHTMLDocument();
    vi.spyOn(deviceDocument, "hidden", "get").mockReturnValue(false);
    vi.spyOn(deviceDocument, "defaultView", "get").mockReturnValue(
      { navigator: { deviceMemory: memory } } as unknown as NonNullable<Document["defaultView"]>
    );
    const create = vi.spyOn(deviceDocument, "createElement");
    const add = vi.spyOn(deviceDocument, "addEventListener");
    const remove = vi.spyOn(deviceDocument, "removeEventListener");
    const active = acquireCanvasVideoElement(deviceDocument, owner(deviceDocument), "/active.mp4");
    expect(create).toHaveBeenCalledTimes(1);
    const keys = Array.from({ length: limit }, () => owner(deviceDocument));
    const retained = keys.map(key => {
      const lease = acquireCanvasVideoElement(deviceDocument, key, "/video.mp4");
      lease.release();
      expect(vi.getTimerCount()).toBe(1);
      return lease;
    });
    expect(retained.every(lease => lease.video.hasAttribute("src"))).toBe(true);
    const touched = acquireCanvasVideoElement(deviceDocument, keys[0], "/video.mp4");
    expect(touched.video).toBe(retained[0].video);
    touched.release();
    const newest = acquireCanvasVideoElement(deviceDocument, owner(deviceDocument), "/newest.mp4");
    newest.release();
    expect(retained[1].video.hasAttribute("src")).toBe(false);
    expect(retained[0].video.hasAttribute("src")).toBe(true);
    expect(retained.slice(2).every(lease => lease.video.hasAttribute("src"))).toBe(true);
    expect(newest.video.hasAttribute("src")).toBe(true);
    expect(active.video.hasAttribute("src")).toBe(true);
    expect(active.isCurrent()).toBe(true);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(limit + 2);
    expect(vi.getTimerCount()).toBe(1);
    expect(add.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS);
    expect(retained.every(lease => !lease.video.hasAttribute("src"))).toBe(true);
    expect(newest.video.hasAttribute("src")).toBe(false);
    expect(active.isCurrent()).toBe(true);
    expect(active.video.hasAttribute("src")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(limit + 1);
    active.release({ retain: false });
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange")).toEqual(
      add.mock.calls.filter(([type]) => type === "visibilitychange")
    );
  });

  it("uses the default budget for a document without a window instead of the global device memory", () => {
    vi.spyOn(window, "navigator", "get").mockReturnValue({ deviceMemory: 8 } as unknown as Navigator);
    const detachedDocument = document.implementation.createHTMLDocument();
    vi.spyOn(detachedDocument, "hidden", "get").mockReturnValue(false);
    expect(detachedDocument.defaultView).toBeNull();
    const videos = Array.from({ length: 13 }, () => {
      const lease = acquireCanvasVideoElement(detachedDocument, owner(detachedDocument), "/video.mp4");
      lease.release();
      return lease.video;
    });
    expect(videos[0].hasAttribute("src")).toBe(false);
    expect(videos.slice(1).every(video => video.hasAttribute("src"))).toBe(true);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("expires each idle video after 60 seconds using one timer and starts a fresh TTL after reuse", () => {
    const first = acquireCanvasVideoElement(document, owner(), "/first.mp4");
    expect(vi.getTimerCount()).toBe(0);
    first.release();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1000);
    const key = owner();
    const second = acquireCanvasVideoElement(document, key, "/second.mp4");
    second.release();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS - 1001);
    expect(first.video.hasAttribute("src")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(first.video.hasAttribute("src")).toBe(false);
    expect(second.video.hasAttribute("src")).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    const reused = acquireCanvasVideoElement(document, key, "/second.mp4");
    expect(reused.video).toBe(second.video);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS + 1);
    expect(reused.isCurrent()).toBe(true);
    reused.release();
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS - 1);
    expect(reused.video.hasAttribute("src")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(reused.video.hasAttribute("src")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears idle sources on document hide and releases its one visibility listener after the last resource", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const activeKey = owner();
    const active = acquireCanvasVideoElement(document, activeKey, "/active.mp4");
    const idle = acquireCanvasVideoElement(document, owner(), "/idle.mp4");
    idle.release();
    const visibilityCalls = add.mock.calls.filter(([type]) => type === "visibilitychange");
    expect(visibilityCalls).toHaveLength(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(idle.video.hasAttribute("src")).toBe(true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(idle.video.hasAttribute("src")).toBe(false);
    expect(active.isCurrent()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(0);
    active.release();
    expect(active.video.hasAttribute("src")).toBe(false);
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange")).toEqual(visibilityCalls);
    evictCanvasVideoElement(document, activeKey);
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  });

  it("pauses late native play events while idle and lets the next lease play the reused element", () => {
    const key = owner();
    const first = acquireCanvasVideoElement(document, key, "/video.mp4");
    const pause = vi.spyOn(first.video, "pause");
    first.release();
    pause.mockClear();
    first.video.dispatchEvent(new Event("play"));
    first.video.dispatchEvent(new Event("playing"));
    expect(pause).toHaveBeenCalledTimes(2);
    const second = acquireCanvasVideoElement(document, key, "/video.mp4");
    pause.mockClear();
    second.video.dispatchEvent(new Event("play"));
    second.video.dispatchEvent(new Event("playing"));
    expect(pause).not.toHaveBeenCalled();
    expect(second.isCurrent()).toBe(true);
  });

  it("does not reuse an expired idle element when the browser delayed its timer", () => {
    const key = owner();
    const first = acquireCanvasVideoElement(document, key, "/video.mp4");
    first.release();
    vi.setSystemTime(Date.now() + CANVAS_VIDEO_IDLE_TTL_MS + 1);
    const second = acquireCanvasVideoElement(document, key, "/video.mp4");
    expect(second.video).not.toBe(first.video);
    expect(first.video.hasAttribute("src")).toBe(false);
    expect(second.isCurrent()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("replaces a cached element that developed a media error while idle", () => {
    const key = owner();
    const first = acquireCanvasVideoElement(document, key, "/video.mp4");
    first.release();
    Object.defineProperty(first.video, "error", { configurable: true, value: { code: 2, message: "network error" } });
    const second = acquireCanvasVideoElement(document, key, "/video.mp4");
    expect(second.video).not.toBe(first.video);
    expect(first.video.hasAttribute("src")).toBe(false);
    expect(first.video.load).toHaveBeenCalledTimes(1);
    expect(second.video.error).toBeFalsy();
    expect(second.isCurrent()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores stale lease release and late play promises after the element has a new lease", () => {
    const key = owner();
    const first = acquireCanvasVideoElement(document, key, "/video.mp4");
    const pause = vi.spyOn(first.video, "pause");
    first.release();
    first.pauseIfIdle();
    expect(pause).toHaveBeenCalledTimes(2);
    const second = acquireCanvasVideoElement(document, key, "/video.mp4");
    document.body.append(second.video);
    pause.mockClear();
    first.release({ retain: false });
    first.pauseIfIdle();
    second.pauseIfIdle();
    expect(second.isCurrent()).toBe(true);
    expect(second.video.isConnected).toBe(true);
    expect(second.video.hasAttribute("src")).toBe(true);
    expect(pause).not.toHaveBeenCalled();
    const third = acquireCanvasVideoElement(document, key, "/video.mp4");
    expect(second.isCurrent()).toBe(false);
    second.release({ retain: false });
    second.pauseIfIdle();
    expect(third.isCurrent()).toBe(true);
    expect(pause).not.toHaveBeenCalled();
    evictCanvasVideoElement(document, key);
    pause.mockClear();
    first.pauseIfIdle();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(third.isCurrent()).toBe(false);
  });

  it("isolates videos by owner and document even for an identical signed source", () => {
    const otherDocument = document.implementation.createHTMLDocument();
    vi.spyOn(otherDocument, "hidden", "get").mockReturnValue(false);
    const firstKey = owner();
    owners.push({ document: otherDocument, owner: firstKey });
    const source = "https://media.example/video.mp4?signature=same";
    const first = acquireCanvasVideoElement(document, firstKey, source);
    const otherOwner = acquireCanvasVideoElement(document, owner(), source);
    const otherDoc = acquireCanvasVideoElement(otherDocument, firstKey, source);
    expect(new Set([first.video, otherOwner.video, otherDoc.video]).size).toBe(3);
    expect(otherDoc.video.ownerDocument).toBe(otherDocument);
    first.release(); otherOwner.release(); otherDoc.release();
    evictCanvasVideoElement(document, firstKey);
    expect(first.video.hasAttribute("src")).toBe(false);
    expect(otherOwner.video.hasAttribute("src")).toBe(true);
    expect(otherDoc.video.hasAttribute("src")).toBe(true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(otherOwner.video.hasAttribute("src")).toBe(false);
    expect(otherDoc.video.hasAttribute("src")).toBe(true);
    expect(acquireCanvasVideoElement(otherDocument, firstKey, source).video).toBe(otherDoc.video);
  });

  it("immediately unloads an opted-out release and makes repeat release or eviction harmless", () => {
    const key = owner();
    const lease = acquireCanvasVideoElement(document, key, "/video.mp4");
    document.body.append(lease.video);
    lease.release({ retain: false });
    expect(lease.isCurrent()).toBe(false);
    expect(lease.video.isConnected).toBe(false);
    expect(lease.video.hasAttribute("src")).toBe(false);
    expect(lease.video.load).toHaveBeenCalledTimes(1);
    lease.release(); evictCanvasVideoElement(document, key);
    expect(lease.video.load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(acquireCanvasVideoElement(document, key, "/video.mp4").video).not.toBe(lease.video);
  });

  it("bounds warm videos, timers and listeners while passing over 500 owners", () => {
    const addDocument = vi.spyOn(document, "addEventListener");
    const removeDocument = vi.spyOn(document, "removeEventListener");
    const addMedia = vi.spyOn(HTMLMediaElement.prototype, "addEventListener");
    const removeMedia = vi.spyOn(HTMLMediaElement.prototype, "removeEventListener");
    const videos: HTMLVideoElement[] = [];
    const keys = Array.from({ length: 500 }, () => owner());
    for (const key of keys) {
      const lease = acquireCanvasVideoElement(document, key, "/video.mp4");
      lease.release();
      videos.push(lease.video);
      expect(vi.getTimerCount()).toBe(1);
    }
    expect(new Set(videos).size).toBe(500);
    expect(videos.filter(video => video.hasAttribute("src"))).toHaveLength(CANVAS_VIDEO_IDLE_LIMIT);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(500 - CANVAS_VIDEO_IDLE_LIMIT);
    expect(addDocument.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
    expect(removeDocument.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(0);
    for (const type of ["play", "playing"]) {
      expect(addMedia.mock.calls.filter(([event]) => event === type).length -
        removeMedia.mock.calls.filter(([event]) => event === type).length).toBe(CANVAS_VIDEO_IDLE_LIMIT);
    }
    for (const key of keys) evictCanvasVideoElement(document, key);
    expect(vi.getTimerCount()).toBe(0);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(500);
    expect(removeDocument.mock.calls.filter(([type]) => type === "visibilitychange")).toEqual(
      addDocument.mock.calls.filter(([type]) => type === "visibilitychange")
    );
    expect(removeMedia.mock.calls).toHaveLength(addMedia.mock.calls.length);
  });
});
