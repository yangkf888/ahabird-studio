export type CanvasLayoutReader = (element: Element) => DOMRect;
type Measurement = (read: CanvasLayoutReader) => (() => void) | undefined;
type Entry = { measure: Measurement; active: boolean };
const pending = new Map<Measurement, Entry>();
let frame: number | null = null;

export function createCanvasLayoutReader(): CanvasLayoutReader {
  const rectangles = new Map<Element, DOMRect>();
  return element => {
    let rect = rectangles.get(element);
    if (!rect) { rect = element.getBoundingClientRect(); rectangles.set(element, rect); }
    return rect;
  };
}

/** One read phase followed by one write phase for all active Canvas overlays. */
export function scheduleCanvasLayout(measure: Measurement): () => void {
  let entry = pending.get(measure);
  if (!entry) { entry = { measure, active: true }; pending.set(measure, entry); }
  const scheduled = entry;
  if (frame === null) frame = requestAnimationFrame(() => {
    frame = null;
    const entries = [...pending.values()]; pending.clear();
    const read = createCanvasLayoutReader();
    const writes = entries.filter(item => item.active).map(item => ({ item, write: item.measure(read) }));
    for (const { item, write } of writes) if (item.active) write?.();
  });
  return () => {
    scheduled.active = false;
    if (pending.get(measure) === scheduled) pending.delete(measure);
    if (!pending.size && frame !== null) { cancelAnimationFrame(frame); frame = null; }
  };
}
