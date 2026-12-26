import { hasReusableCanvasVideoElement, prepareCanvasVideoElement, type CanvasVideoPreparation } from "./canvasVideoElementPool";

const SETTLE_DELAY_MS = 300;
const PREPARATION_TIMEOUT_MS = 10_000;
const CANDIDATE_LIMIT = 4;
const CONCURRENT_LIMIT = 2;

export type CanvasVideoPrewarmCandidate = {
  owner: object;
  element: HTMLElement;
  src: string;
  selected: boolean;
};
type Candidate = CanvasVideoPrewarmCandidate & {
  state: "eligible" | "pending" | "ready" | "failed";
  preparation: CanvasVideoPreparation | null;
};
type Pending = { candidate: Candidate; preparation: CanvasVideoPreparation; cleanup: () => void };

/** Stage-local, speculative metadata preparation. Nodes only register references;
 * one settled pass measures visible cards and chooses at most four of them. */
export function createCanvasVideoPrewarm(root: HTMLElement) {
  const document = root.ownerDocument, window = document.defaultView;
  const candidates = new Map<object, Candidate>();
  const pending = new Map<object, Pending>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pointer: { x: number; y: number } | null = null;
  let blocked = false, disposed = false;
  let hoverOwner: object | null = null;

  const clearTimer = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const paused = () => disposed || blocked || document.hidden || hoverOwner !== null || !root.isConnected;
  const discardPreparation = (candidate: Candidate) => {
    const preparation = candidate.preparation;
    candidate.preparation = null;
    const speculative = Boolean(preparation?.isIdle());
    // A preparation loses ownership permanently when hover acquires its element.
    // Its later ordinary warm cache must survive speculative selection changes.
    if (speculative) preparation?.cancel();
    return speculative;
  };
  const cancelPending = (except?: object) => {
    for (const [owner, work] of pending) {
      if (owner === except) continue;
      pending.delete(owner);
      work.cleanup();
      work.candidate.state = discardPreparation(work.candidate) ? "eligible" : "ready";
    }
  };
  const schedule = (delay = SETTLE_DELAY_MS, replace = true) => {
    if (paused() || !candidates.size) return;
    if (!replace && timer !== null) return;
    clearTimer();
    timer = setTimeout(() => { timer = null; run(); }, delay);
  };

  const choose = () => {
    const bounds = root.getBoundingClientRect();
    const left = Math.max(0, bounds.left), top = Math.max(0, bounds.top);
    const right = Math.min(bounds.right, window?.innerWidth ?? bounds.right);
    const bottom = Math.min(bounds.bottom, window?.innerHeight ?? bounds.bottom);
    if (right <= left || bottom <= top) return [];
    const point = pointer && pointer.x >= left && pointer.x <= right && pointer.y >= top && pointer.y <= bottom
      ? pointer : { x: (left + right) / 2, y: (top + bottom) / 2 };
    const visible: { candidate: Candidate; distance: number }[] = [];
    for (const candidate of candidates.values()) {
      if (!candidate.src || !candidate.element.isConnected || !root.contains(candidate.element)) continue;
      const rect = candidate.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.right <= left || rect.left >= right || rect.bottom <= top || rect.top >= bottom) continue;
      const dx = Math.max(rect.left - point.x, 0, point.x - rect.right);
      const dy = Math.max(rect.top - point.y, 0, point.y - rect.bottom);
      visible.push({ candidate, distance: dx * dx + dy * dy });
    }
    visible.sort((a, b) => Number(b.candidate.selected) - Number(a.candidate.selected) || a.distance - b.distance);
    return visible.slice(0, CANDIDATE_LIMIT).map(item => item.candidate);
  };

  const finish = (work: Pending, succeeded: boolean) => {
    if (pending.get(work.candidate.owner) !== work) return;
    pending.delete(work.candidate.owner);
    work.cleanup();
    work.candidate.state = succeeded ? "ready" : "failed";
    if (!succeeded) discardPreparation(work.candidate);
    // Fill an available slot without overriding a newer pointer-settle timer.
    schedule(0, false);
  };

  function run() {
    if (paused()) return;
    const selected = choose(), selectedOwners = new Set(selected.map(candidate => candidate.owner));
    for (const [owner, work] of pending) {
      if (selectedOwners.has(owner)) continue;
      pending.delete(owner); work.cleanup();
      work.candidate.state = discardPreparation(work.candidate) ? "eligible" : "ready";
    }
    for (const candidate of candidates.values()) {
      if (!selectedOwners.has(candidate.owner) && discardPreparation(candidate)) candidate.state = "eligible";
    }
    for (const candidate of selected) {
      if (pending.size >= CONCURRENT_LIMIT) break;
      // Expiry and LRU eviction do not need a polling loop. Reconcile only the
      // next event's chosen candidates, keeping valid ordinary warm media intact.
      if (candidate.state === "ready" && !hasReusableCanvasVideoElement(document, candidate.owner, candidate.src)) {
        discardPreparation(candidate);
        candidate.state = "eligible";
      }
      if (candidate.state !== "eligible") continue;
      const preparation = prepareCanvasVideoElement(document, candidate.owner, candidate.src);
      candidate.preparation = preparation;
      if (!preparation || preparation.video.readyState >= 1) { candidate.state = "ready"; continue; }
      const video = preparation.video;
      candidate.state = "pending";
      const onReady = () => finish(work, true);
      const onError = () => finish(work, false);
      const timeout = setTimeout(onError, PREPARATION_TIMEOUT_MS);
      const work: Pending = { candidate, preparation, cleanup: () => {
        clearTimeout(timeout);
        video.removeEventListener("loadedmetadata", onReady);
        video.removeEventListener("loadeddata", onReady);
        video.removeEventListener("error", onError);
      } };
      pending.set(candidate.owner, work);
      video.addEventListener("loadedmetadata", onReady);
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("error", onError);
    }
  }

  const onPointerMove = (event: Event) => {
    const mouse = event as MouseEvent;
    pointer = { x: mouse.clientX, y: mouse.clientY };
    schedule();
  };
  const onResize = () => schedule();
  const onVisibility = () => {
    if (document.hidden) {
      clearTimer(); cancelPending();
      // The pool releases its idle entries while hidden; prepare again on return.
      for (const candidate of candidates.values()) {
        discardPreparation(candidate);
        if (candidate.state === "ready") candidate.state = "eligible";
      }
    } else schedule();
  };
  root.addEventListener("pointermove", onPointerMove, { passive: true });
  window?.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);

  return {
    register(value: CanvasVideoPrewarmCandidate) {
      if (disposed) return () => {};
      const previous = pending.get(value.owner);
      if (previous) { pending.delete(value.owner); previous.cleanup(); }
      const previousCandidate = candidates.get(value.owner);
      if (previousCandidate) discardPreparation(previousCandidate);
      const candidate: Candidate = { ...value, state: "eligible", preparation: null };
      candidates.set(value.owner, candidate);
      schedule();
      return () => {
        if (candidates.get(value.owner) !== candidate) return;
        candidates.delete(value.owner);
        if (hoverOwner === value.owner) hoverOwner = null;
        const work = pending.get(value.owner);
        if (work) { pending.delete(value.owner); work.cleanup(); }
        discardPreparation(candidate);
        if (!candidates.size) clearTimer();
        else schedule();
      };
    },
    setBlocked(value: boolean) {
      if (disposed || blocked === value) return;
      blocked = value;
      if (blocked) { clearTimer(); cancelPending(); }
      else schedule();
    },
    prioritizeHover(owner: object) {
      if (disposed) return;
      hoverOwner = owner;
      clearTimer(); cancelPending(owner);
    },
    releaseHover(owner: object) {
      if (hoverOwner !== owner) return;
      hoverOwner = null; schedule();
    },
    dispose() {
      if (disposed) return;
      disposed = true; clearTimer(); cancelPending();
      for (const candidate of candidates.values()) discardPreparation(candidate);
      candidates.clear(); hoverOwner = null;
      root.removeEventListener("pointermove", onPointerMove);
      window?.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

export type CanvasVideoPrewarm = ReturnType<typeof createCanvasVideoPrewarm>;
