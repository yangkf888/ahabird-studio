import { useEffect, useRef, useState } from "react";

const greetingDuration = 6000;
const idleInterval = 45000;
const reminderDuration = 4000;
const interactionQuietTime = 600;

export function useCanvasAgentHint(open: boolean) {
  const [pageVisible, setPageVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const [automaticHint, setAutomaticHint] = useState(!open && pageVisible);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const hintRef = useRef(automaticHint), pauseRef = useRef(false);
  const previousOpen = useRef<boolean | null>(null), greetingUntil = useRef(0);

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    const publishHint = (value: boolean) => {
      if (hintRef.current !== value) { hintRef.current = value; setAutomaticHint(value); }
    };
    const publishPause = (value: boolean) => {
      if (pauseRef.current !== value) { pauseRef.current = value; setInteractionPaused(value); }
    };
    const justMinimized = previousOpen.current === null || previousOpen.current;
    previousOpen.current = open;
    if (open || !pageVisible) {
      greetingUntil.current = 0;
      publishHint(false); publishPause(false);
      return;
    }
    if (justMinimized) greetingUntil.current = Date.now() + greetingDuration;

    let hideTimer: number | null = null, idleTimer: number | null = null, quietTimer: number | null = null;
    let kind: "greeting" | "reminder" | null = null;
    let windowActive = true, composing = false;
    const pointers = new Set<number>(), keys = new Set<string>();
    const canResume = () => windowActive && !pointers.size && !keys.size && !composing;
    const hideHint = () => {
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = null; kind = null; greetingUntil.current = 0;
      publishHint(false);
    };
    const showHint = (duration: number, nextKind: typeof kind) => {
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      kind = nextKind; publishHint(true);
      hideTimer = window.setTimeout(hideHint, duration);
    };
    const scheduleIdle = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        idleTimer = null;
        if (!canResume() || pauseRef.current) return;
        showHint(reminderDuration, "reminder");
        scheduleIdle();
      }, idleInterval);
    };
    const activity = (pause: boolean, cancelGreeting = true) => {
      if (cancelGreeting || kind === "reminder") hideHint();
      scheduleIdle();
      if (!pause) return;
      publishPause(true);
      if (quietTimer !== null) window.clearTimeout(quietTimer);
      quietTimer = window.setTimeout(() => {
        quietTimer = null;
        if (canResume()) publishPause(false);
      }, interactionQuietTime);
    };
    const pointerDown = (event: PointerEvent) => { pointers.add(event.pointerId); activity(true); };
    const pointerUp = (event: PointerEvent) => { pointers.delete(event.pointerId); activity(true); };
    const pointerMove = (event: PointerEvent) => {
      const dragging = pointers.size > 0 || event.buttons > 0;
      activity(dragging, dragging);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") keys.add(event.code || event.key);
      activity(event.key !== "Tab");
    };
    const keyUp = (event: KeyboardEvent) => {
      keys.delete(event.code || event.key);
      activity(event.key !== "Tab");
    };
    const input = () => activity(true);
    const compositionStart = () => { composing = true; activity(true); };
    const compositionEnd = () => { composing = false; activity(true); };
    const blur = () => {
      windowActive = false; pointers.clear(); keys.clear(); composing = false;
      hideHint(); publishPause(true);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (quietTimer !== null) window.clearTimeout(quietTimer);
      idleTimer = null; quietTimer = null;
    };
    const focus = () => { windowActive = true; publishPause(false); scheduleIdle(); };

    publishPause(false);
    const greetingRemaining = greetingUntil.current - Date.now();
    if (greetingRemaining > 0) showHint(greetingRemaining, "greeting");
    else publishHint(false);
    scheduleIdle();
    // Capture activity before the canvas or editors consume their own events.
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointermove", pointerMove, { capture: true, passive: true });
    window.addEventListener("pointerup", pointerUp, true);
    window.addEventListener("pointercancel", pointerUp, true);
    document.addEventListener("wheel", input, { capture: true, passive: true });
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    document.addEventListener("input", input, true);
    document.addEventListener("compositionstart", compositionStart, true);
    document.addEventListener("compositionend", compositionEnd, true);
    window.addEventListener("blur", blur);
    window.addEventListener("focus", focus);
    return () => {
      for (const timer of [hideTimer, idleTimer, quietTimer]) if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointermove", pointerMove, true);
      window.removeEventListener("pointerup", pointerUp, true);
      window.removeEventListener("pointercancel", pointerUp, true);
      document.removeEventListener("wheel", input, true);
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      document.removeEventListener("input", input, true);
      document.removeEventListener("compositionstart", compositionStart, true);
      document.removeEventListener("compositionend", compositionEnd, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("focus", focus);
    };
  }, [open, pageVisible]);

  return { automaticHint, interactionPaused, pageVisible };
}
