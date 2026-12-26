// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireCanvasVideoElement, CANVAS_VIDEO_IDLE_TTL_MS, evictCanvasVideoElement } from "./canvasVideoElementPool";
import { createCanvasVideoPrewarm } from "./canvasVideoPrewarm";

type Candidate = { owner: object; element: HTMLElement; src: string; selected: boolean };
const owners: object[] = [];
let root: HTMLElement;
let videos: HTMLVideoElement[];
let manager: ReturnType<typeof createCanvasVideoPrewarm>;
let hidden = false;
const rect = (x: number, y: number, width = 80, height = 80) => ({
  x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({})
});
function candidate(name: string, x = 10, y = 10, selected = false): Candidate {
  const owner = {}; owners.push(owner);
  const element = document.createElement("div");
  element.getBoundingClientRect = () => rect(x, y);
  root.append(element);
  return { owner, element, src: `https://media.example/${name}.mp4`, selected };
}
function ready(video: HTMLVideoElement) {
  Object.defineProperty(video, "readyState", { configurable: true, value: 1 });
  video.dispatchEvent(new Event("loadedmetadata"));
  vi.advanceTimersByTime(0);
}
function pointer(x: number, y: number) {
  root.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
}
beforeEach(() => {
  vi.useFakeTimers(); hidden = false; videos = [];
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  root = document.createElement("div");
  root.getBoundingClientRect = () => rect(0, 0, 500, 500);
  document.body.append(root);
  const create = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((...args: Parameters<Document["createElement"]>) => {
    const element = create(...args);
    if (element instanceof HTMLVideoElement) videos.push(element);
    return element;
  });
  manager = createCanvasVideoPrewarm(root);
});
afterEach(() => {
  manager.dispose();
  for (const owner of owners) evictCanvasVideoElement(document, owner);
  owners.length = 0;
  document.body.replaceChildren();
  vi.restoreAllMocks(); vi.useRealTimers();
});

describe("bounded canvas video metadata preparation", () => {
  it("registers 500 lightweight candidates and prepares only four with at most two pending requests", () => {
    for (let i = 0; i < 500; i += 1) manager.register(candidate(String(i)));
    expect(videos).toHaveLength(0);
    vi.advanceTimersByTime(299); expect(videos).toHaveLength(0);
    vi.advanceTimersByTime(1); expect(videos).toHaveLength(2);
    expect(videos.every(video => video.preload === "metadata" && !video.isConnected)).toBe(true);
    ready(videos[0]); expect(videos).toHaveLength(3);
    ready(videos[1]); expect(videos).toHaveLength(4);
    ready(videos[2]); ready(videos[3]);
    vi.advanceTimersByTime(5_000); expect(videos).toHaveLength(4);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("prioritizes selected visible nodes, then distance from the pointer", () => {
    manager.register(candidate("center", 210, 210));
    manager.register(candidate("near-pointer", 10, 10));
    manager.register(candidate("selected", 400, 400, true));
    manager.register(candidate("offscreen-selected", -200, 0, true));
    pointer(20, 20);
    vi.advanceTimersByTime(300);
    expect(videos.map(video => video.getAttribute("src"))).toEqual([
      "https://media.example/selected.mp4", "https://media.example/near-pointer.mp4"
    ]);
  });

  it("uses the actual clipped viewport and rejects offscreen, empty, or disconnected cards", () => {
    manager.register(candidate("left", -100, 20));
    manager.register(candidate("right", 510, 20));
    const empty = candidate("empty"); empty.element.getBoundingClientRect = () => rect(0, 0, 0, 0);
    manager.register(empty);
    const detached = candidate("detached"); manager.register(detached); detached.element.remove();
    manager.register(candidate("partial", -30, 20));
    vi.advanceTimersByTime(300);
    expect(videos.map(video => video.getAttribute("src"))).toEqual(["https://media.example/partial.mp4"]);
  });

  it("lets hover take the same element immediately and ignores stale hover releases", () => {
    const target = candidate("target", 200, 200), other = candidate("other", 210, 210);
    manager.register(target); manager.register(other); manager.register(candidate("third", 220, 220));
    vi.advanceTimersByTime(300);
    const targetVideo = videos[0], otherVideo = videos[1];
    manager.prioritizeHover(target.owner);
    expect(targetVideo.hasAttribute("src")).toBe(true);
    expect(otherVideo.hasAttribute("src")).toBe(false);
    const lease = acquireCanvasVideoElement(document, target.owner, target.src);
    expect(lease.video).toBe(targetVideo);
    manager.prioritizeHover(other.owner);
    manager.releaseHover(target.owner);
    vi.advanceTimersByTime(11_000);
    expect(videos).toHaveLength(2);
    expect(lease.isCurrent()).toBe(true);
    expect(targetVideo.getAttribute("src")).toBe(target.src);
    manager.releaseHover(other.owner);
    vi.advanceTimersByTime(300);
    expect(videos.length).toBeGreaterThan(2);
    lease.release();
  });

  it("cancels pending work during movement but preserves ready pool entries", () => {
    const first = candidate("first", 200, 200);
    manager.register(first); manager.register(candidate("second", 210, 210));
    vi.advanceTimersByTime(300); ready(videos[0]);
    manager.setBlocked(true);
    expect(videos[0].getAttribute("src")).toBe(first.src);
    expect(videos[1].hasAttribute("src")).toBe(false);
    vi.advanceTimersByTime(1_000); expect(videos).toHaveLength(2);
    manager.setBlocked(false); vi.advanceTimersByTime(300);
    expect(videos).toHaveLength(3);
    const lease = acquireCanvasVideoElement(document, first.owner, first.src);
    expect(lease.video).toBe(videos[0]); lease.release();
  });

  it("waits for a visible document and cancels unfinished work when hidden", () => {
    hidden = true; manager.register(candidate("hidden"));
    vi.advanceTimersByTime(1_000); expect(videos).toHaveLength(0);
    hidden = false; document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(300); expect(videos).toHaveLength(1);
    hidden = true; document.dispatchEvent(new Event("visibilitychange"));
    expect(videos[0].hasAttribute("src")).toBe(false);
    vi.advanceTimersByTime(1_000); expect(videos).toHaveLength(1);
  });

  it("does not retry errored or timed-out candidates in a background loop", () => {
    manager.register(candidate("error")); manager.register(candidate("timeout"));
    vi.advanceTimersByTime(300);
    videos[0].dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(10_000);
    expect(videos.every(video => !video.hasAttribute("src"))).toBe(true);
    pointer(30, 30); vi.advanceTimersByTime(300);
    manager.setBlocked(true); manager.setBlocked(false); vi.advanceTimersByTime(300);
    expect(videos).toHaveLength(2);
  });

  it("debounces pointer changes and cancels pending cards that leave the selected four", () => {
    for (let i = 0; i < 8; i += 1) manager.register(candidate(String(i), i < 4 ? 10 : 400, i % 4 * 100));
    pointer(20, 20); vi.advanceTimersByTime(300);
    const old = [...videos];
    pointer(480, 400); vi.advanceTimersByTime(200);
    pointer(480, 450); vi.advanceTimersByTime(299); expect(videos).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(old.every(video => !video.hasAttribute("src"))).toBe(true);
    expect(videos).toHaveLength(4);
  });

  it("unregisters and disposes without letting late metadata create new work", () => {
    const remove = manager.register(candidate("remove"));
    manager.register(candidate("dispose"));
    vi.advanceTimersByTime(300);
    remove(); remove(); manager.dispose(); manager.dispose();
    expect(videos.every(video => !video.hasAttribute("src"))).toBe(true);
    for (const video of videos) ready(video);
    pointer(200, 200); window.dispatchEvent(new Event("resize"));
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(20_000);
    expect(videos).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not leave the scheduler suspended after its hovered candidate unmounts", () => {
    const hovered = candidate("hovered");
    const remove = manager.register(hovered);
    manager.register(candidate("remaining"));
    manager.prioritizeHover(hovered.owner);
    remove();
    vi.advanceTimersByTime(300);
    expect(videos.map(video => video.getAttribute("src"))).toEqual(["https://media.example/remaining.mp4"]);
  });

  it("evicts ready speculative entries when the pointer chooses a different four", () => {
    for (let i = 0; i < 8; i += 1) manager.register(candidate(String(i), i < 4 ? 10 : 400, i % 4 * 100));
    pointer(20, 20); vi.advanceTimersByTime(300);
    for (let i = 0; i < 4; i += 1) ready(videos[i]);
    const old = [...videos];
    pointer(480, 450); vi.advanceTimersByTime(300);
    expect(old.every(video => !video.hasAttribute("src"))).toBe(true);
    expect(videos.filter(video => video.hasAttribute("src"))).toHaveLength(2);
  });

  it("preserves a prepared element that hover acquired and returned to the ordinary warm pool", () => {
    const target = candidate("hovered", 10, 10);
    manager.register(target);
    for (let i = 0; i < 4; i += 1) manager.register(candidate(String(i), 400, i * 100));
    pointer(20, 20); vi.advanceTimersByTime(300);
    const prepared = videos[0]; ready(prepared);
    manager.prioritizeHover(target.owner);
    const lease = acquireCanvasVideoElement(document, target.owner, target.src);
    expect(lease.video).toBe(prepared);
    lease.release(); manager.releaseHover(target.owner);
    pointer(480, 450); vi.advanceTimersByTime(300);
    expect(prepared.getAttribute("src")).toBe(target.src);
    manager.dispose();
    expect(prepared.getAttribute("src")).toBe(target.src);
    const second = acquireCanvasVideoElement(document, target.owner, target.src);
    expect(second.video).toBe(prepared); second.release();
  });

  it("releases ready speculative entries on unregister and dispose", () => {
    const remove = manager.register(candidate("unregister"));
    manager.register(candidate("dispose-ready"));
    vi.advanceTimersByTime(300);
    ready(videos[0]); ready(videos[1]);
    remove();
    expect(videos[0].hasAttribute("src")).toBe(false);
    expect(videos[1].hasAttribute("src")).toBe(true);
    manager.dispose();
    expect(videos[1].hasAttribute("src")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not take over ordinary warm media when hover started before background preparation", () => {
    const target = candidate("cold-hover");
    manager.register(target);
    manager.prioritizeHover(target.owner);
    const lease = acquireCanvasVideoElement(document, target.owner, target.src);
    const video = lease.video; ready(video);
    lease.release(); manager.releaseHover(target.owner);
    vi.advanceTimersByTime(300);
    manager.dispose();
    expect(video.getAttribute("src")).toBe(target.src);
    const second = acquireCanvasVideoElement(document, target.owner, target.src);
    expect(second.video).toBe(video); second.release();
  });

  it("prepares expired ready candidates again only after a new settled pointer event", () => {
    for (let i = 0; i < 4; i += 1) manager.register(candidate(String(i)));
    vi.advanceTimersByTime(300);
    for (let i = 0; i < 4; i += 1) ready(videos[i]);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS);
    expect(videos.every(video => !video.hasAttribute("src"))).toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(videos).toHaveLength(4);
    pointer(30, 30); vi.advanceTimersByTime(299);
    expect(videos).toHaveLength(4);
    vi.advanceTimersByTime(1);
    expect(videos).toHaveLength(6);
    ready(videos[4]); ready(videos[5]); ready(videos[6]); ready(videos[7]);
    expect(videos.filter(video => video.hasAttribute("src"))).toHaveLength(4);
  });

  it("keeps valid ordinary warm media and prepares its replacement only after expiry", () => {
    const target = candidate("ordinary-warm"); manager.register(target);
    const lease = acquireCanvasVideoElement(document, target.owner, target.src);
    const original = lease.video; ready(original); lease.release();
    vi.advanceTimersByTime(300);
    pointer(20, 20); vi.advanceTimersByTime(300);
    expect(videos).toHaveLength(1);
    expect(original.getAttribute("src")).toBe(target.src);
    vi.advanceTimersByTime(CANVAS_VIDEO_IDLE_TTL_MS);
    expect(original.hasAttribute("src")).toBe(false);
    expect(videos).toHaveLength(1);
    pointer(30, 30); vi.advanceTimersByTime(300);
    expect(videos).toHaveLength(2);
    expect(videos[1].getAttribute("src")).toBe(target.src);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
});
