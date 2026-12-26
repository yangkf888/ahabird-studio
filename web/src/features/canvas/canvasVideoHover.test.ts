// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginCanvasVideoHover, cancelCanvasVideoHover, CANVAS_VIDEO_HOVER_DELAY_MS, isCanvasVideoControlTarget } from "./canvasVideoHover";

const originalElementFromPoint = Object.getOwnPropertyDescriptor(document, "elementFromPoint");

function scene() {
  const frame = document.createElement("div"), poster = document.createElement("img"), outside = document.createElement("div");
  frame.append(poster); document.body.append(frame, outside);
  return { frame, poster, outside };
}

function move(target: EventTarget, type = "pointermove", clientX = 20, clientY = 30, buttons = 0) {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY, buttons }));
}

function controls(frame: HTMLElement) {
  const bar = document.createElement("div"), button = document.createElement("button"), seek = document.createElement("input");
  bar.dataset.canvasVideoControls = "";
  seek.type = "range";
  bar.append(button, seek); frame.append(bar);
  return { bar, button, seek };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cancelCanvasVideoHover(document);
  document.body.replaceChildren();
  if (originalElementFromPoint) Object.defineProperty(document, "elementFromPoint", originalElementFromPoint);
  else delete (document as Partial<Document>).elementFromPoint;
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe("canvas video hover ownership", () => {
  it("recognizes only controls contained by the current frame", () => {
    const { frame, poster, outside } = scene(), { bar, button } = controls(frame);
    const foreign = controls(outside), text = document.createTextNode("Play");
    button.append(text);
    expect(isCanvasVideoControlTarget(frame, bar)).toBe(true);
    expect(isCanvasVideoControlTarget(frame, button)).toBe(true);
    expect(isCanvasVideoControlTarget(frame, text)).toBe(true);
    expect(isCanvasVideoControlTarget(frame, poster)).toBe(false);
    expect(isCanvasVideoControlTarget(frame, foreign.button)).toBe(false);
    expect(isCanvasVideoControlTarget(frame, null)).toBe(false);
    expect(isCanvasVideoControlTarget(frame, window)).toBe(false);
    outside.dataset.canvasVideoControls = "";
    outside.append(frame);
    expect(isCanvasVideoControlTarget(frame, poster)).toBe(false);
  });

  it("keeps the playing preview mounted when clicking its controls", () => {
    const { frame } = scene(), { button } = controls(frame), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    vi.advanceTimersByTime(150);
    button.addEventListener("pointerdown", event => event.stopPropagation());
    move(button, "pointerdown", 30, 40, 1);
    move(button, "pointerup", 30, 40);
    button.click();
    expect(session.isCurrent()).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
  });

  it("preserves playback when focus moves between controls but cancels on window blur", () => {
    const { frame } = scene(), { button, seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    vi.advanceTimersByTime(150);
    button.focus();
    move(seek, "pointerdown", 20, 30, 1);
    // Native focus changes send a non-bubbling child blur through window capture.
    seek.focus();
    expect(document.activeElement).toBe(seek);
    expect(session.isCurrent()).toBe(true);
    expect(session.isInteractingWithControls()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    move(seek, "pointerup", 20, 30);
    expect(session.isCurrent()).toBe(true);
    window.dispatchEvent(new FocusEvent("blur"));
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("exposes control interaction only for the lifetime of a valid gesture", () => {
    const { frame } = scene(), { seek } = controls(frame);
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), vi.fn());
    expect(session.isInteractingWithControls()).toBe(false);
    move(seek, "pointerdown", 20, 30, 1);
    expect(session.isInteractingWithControls()).toBe(true);
    move(seek, "pointerup", 20, 30);
    expect(session.isInteractingWithControls()).toBe(false);
    move(seek, "pointerdown", 20, 30, 1);
    expect(session.isInteractingWithControls()).toBe(true);
    session.dispose();
    expect(session.isInteractingWithControls()).toBe(false);
  });

  it.each(["pointermove", "mousemove", "mouseover"])("allows a control seek to leave the frame during %s, then cancels on release outside", type => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    let hit: Element | null = seek;
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => hit });
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    vi.advanceTimersByTime(150);
    move(seek, "pointerdown", 20, 30, 1);
    hit = outside;
    // Pointer capture retains an inside target after the thumb is dragged outside.
    move(seek, type, 900, 900, 1);
    expect(session.isCurrent()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    move(seek, "pointerup", 900, 900);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("rechecks release coordinates and retains playback when a seek ends inside", () => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true, value: (x: number, y: number) => x === 25 && y === 35 ? seek : outside
    });
    const session = beginCanvasVideoHover(frame, { clientX: 25, clientY: 35 }, vi.fn(), stop);
    vi.advanceTimersByTime(150);
    move(seek, "pointerdown", 25, 35, 1);
    move(seek, "pointermove", 900, 900, 1);
    expect(session.isCurrent()).toBe(true);
    move(outside, "pointerup", 25, 35);
    expect(session.isCurrent()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    move(outside, "pointermove", 900, 900);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("updates the release target without a layout hit-test API", () => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, "pointerdown", 20, 30, 1);
    move(outside, "pointermove", 900, 900, 1);
    expect(session.isCurrent()).toBe(true);
    move(seek, "pointerup", 20, 30);
    expect(session.isCurrent()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
  });

  it.each(["pointercancel", "blur", "hidden", "replacement"])("cancels an active control gesture on %s", reason => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    vi.advanceTimersByTime(150);
    move(seek, "pointerdown", 20, 30, 1);
    move(outside, "pointermove", 900, 900, 1);
    expect(session.isCurrent()).toBe(true);
    if (reason === "pointercancel") move(seek, "pointercancel");
    else if (reason === "blur") window.dispatchEvent(new Event("blur"));
    else if (reason === "hidden") {
      vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
    } else beginCanvasVideoHover(outside, { clientX: 900, clientY: 900 }, vi.fn(), vi.fn());
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("preserves a seek dragged beyond the document until release", () => {
    const { frame } = scene(), { seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, "pointerdown", 20, 30, 1);
    document.documentElement.dispatchEvent(new MouseEvent("pointerleave"));
    expect(session.isCurrent()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    move(document.documentElement, "pointerup", -20, -30);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(["pointermove", "mousemove", "mouseover"])("does not start a control gesture from a %s with buttons already pressed", type => {
    const { frame } = scene(), { seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, type, 20, 30, 1);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(["media body", "other node", "foreign controls"])("cancels instead of granting a control gesture when pointerdown targets %s", targetName => {
    const { frame, poster, outside } = scene(), foreign = controls(outside), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    const target = targetName === "media body" ? poster : targetName === "other node" ? outside : foreign.seek;
    move(target, "pointerdown", 20, 30, 1);
    move(target, "pointermove", 40, 50, 1);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("does not grant a gesture to a captured control target that is physically outside", () => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => outside });
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, "pointerdown", 900, 900, 1);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("keeps playback for wheel input on its controls and cancels on other content", () => {
    const { frame, outside } = scene(), { seek } = controls(frame), foreign = controls(outside), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    vi.advanceTimersByTime(150);
    seek.addEventListener("wheel", event => event.stopPropagation());
    seek.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 10 }));
    expect(session.isCurrent()).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    foreign.seek.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 10 }));
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("ends control drag permission on pointerup so a later media drag still cancels", () => {
    const { frame, poster } = scene(), { seek } = controls(frame), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, "pointerdown", 20, 30, 1);
    move(seek, "pointerup", 20, 30);
    expect(session.isCurrent()).toBe(true);
    move(poster, "pointermove", 25, 35, 1);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("disposes an active gesture and removes its pointerup listener", () => {
    const { frame, outside } = scene(), { seek } = controls(frame), stop = vi.fn();
    const addDocument = vi.spyOn(document, "addEventListener"), removeDocument = vi.spyOn(document, "removeEventListener");
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(seek, "pointerdown", 20, 30, 1);
    move(outside, "pointermove", 900, 900, 1);
    expect(session.isCurrent()).toBe(true);
    session.dispose();
    expect(session.isCurrent()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const pointerUp = addDocument.mock.calls.find(([type]) => type === "pointerup");
    expect(pointerUp).toBeDefined();
    expect(removeDocument).toHaveBeenCalledWith(...pointerUp!);
    move(outside, "pointerup", 900, 900);
    expect(stop).not.toHaveBeenCalled();
  });

  it("waits for a sustained hover before starting and starts only once", () => {
    const { frame } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    expect(session.isCurrent()).toBe(true);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS - 1);
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(start).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["pointermove", "mousemove", "mouseover"])("cancels a brief pass from the native %s target without a synthetic leave", type => {
    const { frame, outside } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    move(outside, type, 900, 900);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(start).not.toHaveBeenCalled();
  });

  it("stops after the replaced poster receives a detached mouseout and the pointer moves outside", () => {
    const { frame, poster, outside } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    frame.replaceChildren(document.createElement("video"));
    poster.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: outside }));
    expect(session.isCurrent()).toBe(true);
    move(outside, "mouseover", 900, 900);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("replaces the current owner immediately and prevents a stale disposer from cancelling its replacement", () => {
    const first = scene(), next = scene(), stopFirst = vi.fn(), stopNext = vi.fn(), startNext = vi.fn();
    const previous = beginCanvasVideoHover(first.frame, { clientX: 20, clientY: 30 }, vi.fn(), stopFirst);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    const current = beginCanvasVideoHover(next.frame, { clientX: 40, clientY: 50 }, startNext, stopNext);
    expect(stopFirst).toHaveBeenCalledTimes(1);
    expect(previous.isCurrent()).toBe(false);
    previous.dispose();
    expect(current.isCurrent()).toBe(true);
    expect(stopNext).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    expect(startNext).toHaveBeenCalledTimes(1);
  });

  it("checks the actual hit before starting when layout or an overlay moved without a pointer event", () => {
    const { frame, poster, outside } = scene(), start = vi.fn(), stop = vi.fn();
    const elementFromPoint = vi.fn().mockReturnValue(poster);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: elementFromPoint });
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    elementFromPoint.mockReturnValue(outside);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    expect(start).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(session.isCurrent()).toBe(false);
  });

  it("rechecks the last coordinates during buffering and follows physical hits despite pointer capture", () => {
    const { frame, poster, outside } = scene(), stop = vi.fn();
    let hit: Element | null = poster;
    const elementFromPoint = vi.fn(() => hit);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: elementFromPoint });
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    move(poster, "pointermove", 70, 80);
    hit = outside;
    expect(session.isCurrent()).toBe(false);
    expect(elementFromPoint).toHaveBeenLastCalledWith(70, 80);
    // Captured events keep an inside target even when the actual pointer is outside.
    move(poster, "pointermove", 900, 900);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(["pointerdown", "pointercancel", "wheel"])("cancels pending intent synchronously on captured %s", type => {
    const { frame, outside } = scene(), start = vi.fn(), stop = vi.fn();
    outside.addEventListener(type, event => event.stopPropagation());
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    if (type === "wheel") outside.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 1 }));
    else move(outside, type);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(start).not.toHaveBeenCalled();
  });

  it("preserves an intent on a wheel event with no scroll delta", () => {
    const { frame } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    frame.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    expect(session.isCurrent()).toBe(true);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
  });

  it("ignores pointerleave from children and cancels when the pointer leaves the document root", () => {
    const { frame, poster } = scene(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    poster.dispatchEvent(new MouseEvent("pointerleave"));
    expect(session.isCurrent()).toBe(true);
    document.documentElement.dispatchEvent(new MouseEvent("pointerleave"));
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it.each(["blur", "hidden"])("cancels when the window becomes %s", reason => {
    const { frame } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    if (reason === "blur") window.dispatchEvent(new Event("blur"));
    else {
      vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
    }
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(start).not.toHaveBeenCalled();
  });

  it("invalidates removed frames and drops the pending start", () => {
    const { frame } = scene(), start = vi.fn(), stop = vi.fn();
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    frame.remove();
    expect(session.isCurrent()).toBe(false);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    expect(start).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("disposes a changed source without invoking stop and fully releases timers and listeners", () => {
    const { frame, outside } = scene(), start = vi.fn(), stop = vi.fn();
    const addDocument = vi.spyOn(document, "addEventListener"), removeDocument = vi.spyOn(document, "removeEventListener");
    const addWindow = vi.spyOn(window, "addEventListener"), removeWindow = vi.spyOn(window, "removeEventListener");
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, start, stop);
    expect(session.isCurrent()).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(addDocument.mock.calls.length).toBeGreaterThan(0);
    expect(addWindow.mock.calls.length).toBeGreaterThan(0);
    session.dispose(); session.dispose();
    expect(session.isCurrent()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    for (const [type, listener, capture] of addDocument.mock.calls) expect(removeDocument).toHaveBeenCalledWith(type, listener, capture);
    for (const [type, listener, capture] of addWindow.mock.calls) expect(removeWindow).toHaveBeenCalledWith(type, listener, capture);
    move(outside); move(outside, "pointerdown"); window.dispatchEvent(new Event("blur"));
    cancelCanvasVideoHover(document);
    vi.advanceTimersByTime(1000);
    expect(start).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });

  it("releases ownership before stop so cancellation can safely reenter", () => {
    const { frame } = scene();
    const stop = vi.fn(() => cancelCanvasVideoHover(document));
    const session = beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    cancelCanvasVideoHover(document); cancelCanvasVideoHover(document);
    expect(session.isCurrent()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("removes captured listeners before an event invokes stop", () => {
    const { frame } = scene();
    const addDocument = vi.spyOn(document, "addEventListener"), removeDocument = vi.spyOn(document, "removeEventListener");
    const addWindow = vi.spyOn(window, "addEventListener"), removeWindow = vi.spyOn(window, "removeEventListener");
    const stop = vi.fn(() => {
      expect(vi.getTimerCount()).toBe(0);
      for (const [type, listener, capture] of addDocument.mock.calls) expect(removeDocument).toHaveBeenCalledWith(type, listener, capture);
      for (const [type, listener, capture] of addWindow.mock.calls) expect(removeWindow).toHaveBeenCalledWith(type, listener, capture);
    });
    beginCanvasVideoHover(frame, { clientX: 20, clientY: 30 }, vi.fn(), stop);
    move(frame, "pointerdown");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("keeps one pending timer and one listener group when passing over 500 candidates", () => {
    const { frame } = scene(), start = vi.fn(), stop = vi.fn();
    const addDocument = vi.spyOn(document, "addEventListener"), removeDocument = vi.spyOn(document, "removeEventListener");
    const addWindow = vi.spyOn(window, "addEventListener"), removeWindow = vi.spyOn(window, "removeEventListener");
    for (let index = 0; index < 500; index += 1) {
      beginCanvasVideoHover(frame, { clientX: index, clientY: 30 }, start, stop);
    }
    expect(vi.getTimerCount()).toBe(1);
    expect(stop).toHaveBeenCalledTimes(499);
    for (const type of new Set(addDocument.mock.calls.map(call => call[0]))) {
      expect(addDocument.mock.calls.filter(call => call[0] === type).length -
        removeDocument.mock.calls.filter(call => call[0] === type).length).toBe(1);
    }
    expect(addWindow.mock.calls.length - removeWindow.mock.calls.length).toBe(1);
    vi.advanceTimersByTime(CANVAS_VIDEO_HOVER_DELAY_MS);
    expect(start).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
