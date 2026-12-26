import type { CanvasSnapshot } from "./types";
import { canvasDocumentContentEqual } from "./canvasDocumentProjection";
import { canvasPromptSemanticsEqual, type CanvasMentionConnectionOptions } from "./canvasMentionReferences";

type Entry = { before: CanvasSnapshot; after: CanvasSnapshot; key?: string; time: number };
type AcceptHistory = (candidate: CanvasSnapshot, historical: CanvasSnapshot, edited: CanvasSnapshot) => boolean | CanvasSnapshot;
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const historyValue = (key: string, value: unknown) => ["selected", "dragging", "measured", "updatedAt"].includes(key) ? undefined : value;
const equal = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a, historyValue) === JSON.stringify(b, historyValue);

// Undo only the fields this edit still owns. Remote/Agent additions and later
// changes to other fields survive, including changes received during a save.
function inverse(before: unknown, after: unknown, current: unknown): unknown {
  if (equal(before, after)) return current;
  if (equal(current, after)) return before;
  if (!object(before) || !object(after) || !object(current)) return current;
  const next = { ...current };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const value = inverse(before[key], after[key], current[key]);
    if (value === undefined) delete next[key]; else next[key] = value;
  }
  return next;
}

function inverseRecords<T extends { id: string }>(before: T[], after: T[], current: T[]): T[] {
  const old = new Map(before.map(record => [record.id, record]));
  const edited = new Map(after.map(record => [record.id, record]));
  const result = new Map(current.map(record => [record.id, record]));
  for (const id of new Set([...old.keys(), ...edited.keys()])) {
    const value = inverse(old.get(id), edited.get(id), result.get(id)) as T | undefined;
    if (value === undefined) result.delete(id); else result.set(id, value);
  }
  const ids = (records: T[]) => records.map(record => record.id);
  if (equal(ids(current), ids(after))) {
    return [...before.flatMap(record => result.has(record.id) ? [result.get(record.id)!] : []),
      ...[...result.values()].filter(record => !old.has(record.id))];
  }
  return [...result.values()];
}

export function undoCanvasEdit(entry: Pick<Entry, "before" | "after">, current: CanvasSnapshot,
  connectionOptions?: CanvasMentionConnectionOptions): CanvasSnapshot {
  const edited = new Map(entry.after.nodes.map(node => [node.id, node]));
  const latest = new Map(current.nodes.map(node => [node.id, node]));
  const beforeNodes = entry.before.nodes.map(node => {
    const after = edited.get(node.id), now = latest.get(node.id);
    if (!after || !now || node.data.prompt === after.data.prompt || now.data.prompt !== after.data.prompt ||
      canvasPromptSemanticsEqual(entry.after, current, node.id, String(after.data.prompt ?? ""), String(now.data.prompt ?? ""), connectionOptions)) return node;
    // Remote references can change a token's meaning without editing its text.
    // Treat that prompt as remotely owned before recursively inverting fields.
    return { ...node, data: { ...node.data, prompt: after.data.prompt } };
  });
  const nodes = inverseRecords(beforeNodes, entry.after.nodes, current.nodes);
  const ids = new Set(nodes.map(node => node.id));
  const edges = inverseRecords(entry.before.edges, entry.after.edges, current.edges)
    .filter(edge => ids.has(edge.source) && ids.has(edge.target));
  const edgeIds = new Set(edges.map(edge => edge.id));
  const groups = inverseRecords(entry.before.groups ?? [], entry.after.groups ?? [], current.groups ?? [])
    .map(group => ({ ...group, nodeIds: group.nodeIds.filter(id => ids.has(id)), edgeIds: group.edgeIds.filter(id => edgeIds.has(id)) }));
  return { ...current, nodes, edges, groups };
}

/** Text sessions share one undo entry; every edit is still saved immediately. */
export function createCanvasEditHistory(limit = 80, idleMs = 1000) {
  let entries: Entry[] = [], redoEntries: Entry[] = [], boundary = true;
  return {
    get size() { return entries.length; },
    get redoSize() { return redoEntries.length; },
    clear() { entries = []; redoEntries = []; boundary = true; },
    endGroup() { boundary = true; },
    endComposition(now = Date.now()) {
      const previous = entries.at(-1);
      // Browsers can deliver the final input after compositionend, with
      // isComposing already false. Anchor the idle window to that end event.
      if (!boundary && previous?.key) previous.time = now;
    },
    record(before: CanvasSnapshot, after: CanvasSnapshot, options: { key?: string; now?: number; composing?: boolean } = {}) {
      redoEntries = [];
      const time = options.now ?? Date.now(), previous = entries.at(-1);
      const sameContent = previous && canvasDocumentContentEqual(previous.after, before);
      if (!boundary && options.key && previous?.key === options.key && sameContent &&
        (options.composing || time - previous.time < idleMs)) {
        if (previous.after !== before) previous.before = undoCanvasEdit(previous, before);
        previous.after = after; previous.time = time;
      } else {
        entries.push({ before, after, key: options.key, time });
        if (entries.length > limit) entries.shift();
      }
      boundary = !options.key;
    },
    undo(current: CanvasSnapshot, accept?: AcceptHistory, connectionOptions?: CanvasMentionConnectionOptions) {
      boundary = true;
      const entry = entries.at(-1);
      if (!entry) return null;
      let candidate = undoCanvasEdit(entry, current, connectionOptions);
      // Capacity admission and document validation may reject this candidate.
      // Consume history only after its caller has successfully committed it.
      const accepted = accept?.(candidate, entry.before, entry.after);
      if (accepted === false) return null;
      if (accepted && typeof accepted === "object") candidate = accepted;
      entries.pop();
      // Reverse only the edit that actually survived ownership checks. A
      // field already overwritten by an Agent must not be reclaimed by redo.
      if (!canvasDocumentContentEqual(current, candidate)) redoEntries.push({ before: current, after: candidate, time: Date.now() });
      return candidate;
    },
    redo(current: CanvasSnapshot, accept?: AcceptHistory, connectionOptions?: CanvasMentionConnectionOptions) {
      boundary = true;
      const entry = redoEntries.at(-1);
      if (!entry) return null;
      let candidate = undoCanvasEdit(entry, current, connectionOptions);
      const accepted = accept?.(candidate, entry.before, entry.after);
      if (accepted === false) return null;
      if (accepted && typeof accepted === "object") candidate = accepted;
      redoEntries.pop();
      // Agent changes can also arrive after undo. The next undo only owns
      // fields successfully reapplied by this redo, never the skipped fields.
      if (!canvasDocumentContentEqual(current, candidate)) {
        entries.push({ before: current, after: candidate, time: Date.now() });
        if (entries.length > limit) entries.shift();
      }
      return candidate;
    }
  };
}
