// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { observeCanvasMediaVisibility, watchCanvasMediaVisibility } from "./canvasMediaVisibility";

class VisibilityObserver {
  static instances: VisibilityObserver[] = [];
  readonly observe = vi.fn();
  readonly unobserve = vi.fn();
  readonly disconnect = vi.fn();
  readonly callback: IntersectionObserverCallback;
  readonly options: IntersectionObserverInit;
  constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
    this.callback = callback; this.options = options;
    VisibilityObserver.instances.push(this);
  }
  emit(target: Element, visible: boolean, time = performance.now()) {
    this.callback([{ target, isIntersecting: visible, time } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

const disposers: (() => void)[] = [];
const watch = (element: HTMLElement, callback: (visible: boolean) => void) => {
  const stop = watchCanvasMediaVisibility(element, callback); disposers.push(stop); return stop;
};
function scene() {
  const root = document.createElement("div"); root.className = "react-flow";
  const first = document.createElement("div"), second = document.createElement("div");
  root.append(first, second); document.body.append(root); return { root, first, second };
}
beforeEach(() => { VisibilityObserver.instances = []; vi.stubGlobal("IntersectionObserver", VisibilityObserver); });
afterEach(() => { disposers.splice(0).forEach(stop => stop()); document.body.replaceChildren(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("reports both entering and exiting repeatedly without publishing duplicate visibility", () => {
  const { first } = scene(), changed = vi.fn(); watch(first, changed);
  const observer = VisibilityObserver.instances[0];
  observer.emit(first, false); observer.emit(first, false);
  observer.emit(first, true); observer.emit(first, true);
  observer.emit(first, false); observer.emit(first, true);
  expect(changed.mock.calls).toEqual([[false], [true], [false], [true]]);
  expect(observer.unobserve).not.toHaveBeenCalled();
});

it("shares one observer per Flow root and keeps other targets and subscribers alive during cleanup", () => {
  const { root, first, second } = scene(), one = vi.fn(), peer = vi.fn(), two = vi.fn();
  const stopOne = watch(first, one), stopPeer = watch(first, peer), stopTwo = watch(second, two);
  expect(VisibilityObserver.instances).toHaveLength(1);
  const observer = VisibilityObserver.instances[0];
  expect(observer.options).toMatchObject({ root, rootMargin: "160px", threshold: 0 });
  expect(observer.observe.mock.calls).toEqual([[first], [second]]);
  observer.emit(first, true); observer.emit(second, false);
  stopOne(); observer.emit(first, false);
  expect(one.mock.calls).toEqual([[true]]);
  expect(peer.mock.calls).toEqual([[true], [false]]);
  expect(observer.unobserve).not.toHaveBeenCalled();
  stopPeer(); expect(observer.unobserve).toHaveBeenCalledWith(first);
  observer.emit(first, true); observer.emit(second, true);
  expect(peer.mock.calls).toEqual([[true], [false]]);
  expect(two.mock.calls).toEqual([[false], [true]]);
  expect(observer.disconnect).not.toHaveBeenCalled();
  stopTwo(); expect(observer.disconnect).toHaveBeenCalledTimes(1);
  stopOne(); stopPeer(); stopTwo();
  expect(observer.disconnect).toHaveBeenCalledTimes(1);
});

it("does not deliver a queued result from a removed observation to a new subscription on the same element", () => {
  const { first, second } = scene(), old = vi.fn(), replacement = vi.fn();
  const now = vi.spyOn(performance, "now").mockReturnValue(10);
  const stop = watch(first, old); watch(second, vi.fn());
  const observer = VisibilityObserver.instances[0];
  stop(); now.mockReturnValue(20); watch(first, replacement);
  observer.emit(first, true, 11);
  expect(old).not.toHaveBeenCalled(); expect(replacement).not.toHaveBeenCalled();
  observer.emit(first, false, 21); observer.emit(first, true, 22); observer.emit(first, false, 21);
  expect(replacement.mock.calls).toEqual([[false], [true]]);
});

it("gives a later subscriber the current visibility without disturbing existing subscribers", () => {
  const { first } = scene(), original = vi.fn(), added = vi.fn();
  watch(first, original); const observer = VisibilityObserver.instances[0];
  observer.emit(first, true); watch(first, added); observer.emit(first, true);
  expect(original.mock.calls).toEqual([[true]]); expect(added.mock.calls).toEqual([[true]]);
  observer.emit(first, false);
  expect(original.mock.calls).toEqual([[true], [false]]); expect(added.mock.calls).toEqual([[true], [false]]);
  expect(observer.observe).toHaveBeenCalledTimes(1);
});

it("ignores callbacks from a disconnected observer after the same card is watched again", () => {
  const { first } = scene(), old = vi.fn(), current = vi.fn();
  const stop = watch(first, old), oldObserver = VisibilityObserver.instances[0]; stop();
  watch(first, current); const nextObserver = VisibilityObserver.instances[1];
  oldObserver.emit(first, true); nextObserver.emit(first, false);
  expect(old).not.toHaveBeenCalled(); expect(current.mock.calls).toEqual([[false]]);
});

it("respects subscription removal from another callback in the same observer delivery", () => {
  const { first } = scene(), removed = vi.fn(); let removePeer = () => {};
  watch(first, () => removePeer()); removePeer = watch(first, removed);
  VisibilityObserver.instances[0].emit(first, true);
  expect(removed).not.toHaveBeenCalled();
});

it("isolates Flow roots and shares the document viewport for cards without a Flow root", () => {
  const firstScene = scene(), secondScene = scene();
  const outside = document.createElement("div"), otherOutside = document.createElement("div");
  document.body.append(outside, otherOutside);
  watch(firstScene.first, vi.fn()); watch(secondScene.first, vi.fn());
  watch(outside, vi.fn()); watch(otherOutside, vi.fn());
  expect(VisibilityObserver.instances.map(observer => observer.options.root)).toEqual([firstScene.root, secondScene.root, null]);
});

it("preserves the existing one-shot panorama contract alongside continuous media watchers", () => {
  const { first } = scene(), once = vi.fn(), changed = vi.fn();
  disposers.push(observeCanvasMediaVisibility(first, once)); watch(first, changed);
  const onceObserver = VisibilityObserver.instances[0], continuous = VisibilityObserver.instances[1];
  for (const visible of [false, true, false, true]) { onceObserver.emit(first, visible); continuous.emit(first, visible); }
  expect(once).toHaveBeenCalledTimes(1);
  expect(onceObserver.unobserve).toHaveBeenCalledWith(first);
  expect(changed.mock.calls).toEqual([[false], [true], [false], [true]]);
  expect(continuous.unobserve).not.toHaveBeenCalled();
});

it("fails open once when native IntersectionObserver is unavailable", () => {
  vi.stubGlobal("IntersectionObserver", undefined);
  const { first } = scene(), changed = vi.fn(); const stop = watch(first, changed); stop(); stop();
  expect(changed.mock.calls).toEqual([[true]]);
});
