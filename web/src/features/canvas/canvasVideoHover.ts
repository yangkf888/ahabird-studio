export const CANVAS_VIDEO_HOVER_DELAY_MS = 150;

export type CanvasVideoHoverSession = {
  isCurrent: () => boolean;
  isInteractingWithControls: () => boolean;
  dispose: () => void;
};

type HoverOwner = { cancel: () => void };
const owners = new WeakMap<Document, HoverOwner>();

export function isCanvasVideoControlTarget(frame: HTMLElement, target: EventTarget | null): boolean {
  if (!target || !("nodeType" in target)) return false;
  const node = target as Node;
  if (!frame.contains(node)) return false;
  const element = node.nodeType === 1 ? node as Element : node.parentElement;
  const controls = element?.closest("[data-canvas-video-controls]");
  return Boolean(controls && frame.contains(controls));
}

/** One pending or playing preview per document; idle cards allocate no listeners. */
export function beginCanvasVideoHover(
  frame: HTMLElement,
  pointer: { clientX: number; clientY: number },
  start: () => void,
  stop: () => void
): CanvasVideoHoverSession {
  const document = frame.ownerDocument;
  cancelCanvasVideoHover(document);

  let clientX = pointer.clientX, clientY = pointer.clientY;
  // The entry event already hit the frame. Native moves refine this fallback
  // in environments without a layout hit-test API.
  let lastTarget: EventTarget | null = frame;
  let controlGesture = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners: (() => void)[] = [];
  const listen = (target: EventTarget, type: string, listener: EventListener) => {
    target.addEventListener(type, listener, true);
    listeners.push(() => target.removeEventListener(type, listener, true));
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    controlGesture = false;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    for (const remove of listeners) remove();
    listeners.length = 0;
    if (owners.get(document) === owner) owners.delete(document);
  };
  const owner: HoverOwner = {
    cancel: () => {
      if (disposed) return;
      // stop may dispose this session or cancel the document again.
      dispose();
      stop();
    }
  };
  const isCurrent = () => {
    if (disposed || owners.get(document) !== owner || !frame.isConnected || document.hidden) return false;
    // A range thumb can be dragged outside its frame while pointer capture keeps
    // the control active. The release event restores the physical hit check.
    if (controlGesture) return true;
    const hit = typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(clientX, clientY)
      : lastTarget;
    return Boolean(hit && "nodeType" in hit && frame.contains(hit as Node));
  };
  const updatePointer = (event: Event) => {
    const mouse = event as MouseEvent;
    clientX = mouse.clientX; clientY = mouse.clientY;
    lastTarget = event.target;
  };
  const handleMove = (event: Event) => {
    updatePointer(event);
    if (((event as MouseEvent).buttons > 0 && !controlGesture) || !isCurrent()) owner.cancel();
  };
  const handlePointerDown = (event: Event) => {
    updatePointer(event);
    controlGesture = false;
    if (isCanvasVideoControlTarget(frame, event.target) && isCurrent()) controlGesture = true;
    else owner.cancel();
  };
  const handlePointerUp = (event: Event) => {
    if (!controlGesture) return;
    updatePointer(event);
    controlGesture = false;
    if (!isCurrent()) owner.cancel();
  };
  const handleWheel = (event: Event) => {
    const wheel = event as WheelEvent;
    if ((wheel.deltaX || wheel.deltaY || wheel.deltaZ) && !isCanvasVideoControlTarget(frame, event.target)) owner.cancel();
  };
  const handleRootLeave = (event: Event) => {
    if (!controlGesture && (event.target === document.documentElement || event.target === document)) owner.cancel();
  };
  const handleVisibility = () => { if (document.hidden) owner.cancel(); };
  const handleWindowBlur = (event: Event) => {
    // This listener belongs to the window, but capture also sees child blur.
    if (event.target === event.currentTarget) owner.cancel();
  };

  owners.set(document, owner);
  for (const type of ["pointermove", "mousemove", "mouseover"]) listen(document, type, handleMove);
  listen(document, "pointerdown", handlePointerDown);
  listen(document, "pointerup", handlePointerUp);
  listen(document, "pointercancel", owner.cancel);
  listen(document, "wheel", handleWheel);
  listen(document, "pointerleave", handleRootLeave);
  listen(document, "visibilitychange", handleVisibility);
  if (document.defaultView) listen(document.defaultView, "blur", handleWindowBlur);
  timer = setTimeout(() => {
    timer = null;
    if (isCurrent()) start();
    else owner.cancel();
  }, CANVAS_VIDEO_HOVER_DELAY_MS);
  return { isCurrent, isInteractingWithControls: () => controlGesture && isCurrent(), dispose };
}

export function cancelCanvasVideoHover(document: Document): void {
  owners.get(document)?.cancel();
}
