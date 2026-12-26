import type { CanvasSnapshot } from "./types";
import type { V2CanvasNodeGenerationItem } from "./v2-canvas-node-generation-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const BACKOFF = [1000, 2000, 4000, 8000, 15000] as const;
const identity = (nodeId: string, taskId: string) => `${nodeId}:${taskId}`;
type Entry = { key: string; attempts: number; due: number | null };

/** Task views carry Media URLs, while the exact Canvas Generation owns the Asset identity. */
export function createCanvasGenerationResultRecovery({ readSnapshot, read, accept }: {
  readSnapshot: () => CanvasSnapshot;
  read: () => Promise<readonly V2CanvasNodeGenerationItem[]>;
  accept: (items: readonly V2CanvasNodeGenerationItem[]) => void;
}) {
  const entries = new Map<string, Entry>();
  let disposed = false, running = false, timer: ReturnType<typeof setTimeout> | null = null;
  const candidates = (nodes = readSnapshot().nodes) => new Set(nodes.filter(({ data }) =>
    ["image", "video", "audio"].includes(data.kind) && data.status === "success" && UUID.test(String(data.taskId)) &&
    (!UUID.test(String(data.assetId)) || !UUID.test(String(data.mediaId || data.media_id)) ||
      data.kind === "image" && (data.imageCount ?? 1) > 1 && data.imageResultsAppliedTaskId !== data.taskId))
    .map(node => identity(node.id, String(node.data.taskId))));
  let previousSize = 0;
  const ensure = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const { nodes } = readSnapshot();
    const wanted = candidates(nodes);
    if (nodes.length < previousSize) {
      // A completed batch can outlive a full board. Retry it when slots become available.
      for (const node of nodes) {
        if (node.data.kind === "image" && (node.data.imageCount ?? 1) > 1) entries.delete(identity(node.id, String(node.data.taskId)));
      }
    }
    previousSize = nodes.length;
    for (const key of entries.keys()) if (!wanted.has(key)) entries.delete(key);
    for (const key of wanted) if (!entries.has(key)) entries.set(key, { key, attempts: 0, due: Date.now() });
    if (running) return;
    const batch = [...entries.values()].filter(entry => entry.due !== null && entry.due <= Date.now());
    if (batch.length) {
      running = true;
      for (const entry of batch) { entry.attempts++; entry.due = null; }
      void Promise.resolve().then(read).then(items => {
        if (disposed) return;
        const current = candidates();
        const requested = new Set(batch.filter(entry => entries.get(entry.key) === entry && current.has(entry.key)).map(entry => entry.key));
        accept(items.filter(item => requested.has(identity(item.nodeId, item.taskId))));
      }).catch(() => { /* A later bounded read can recover a transient API/replica delay. */ }).finally(() => {
        if (disposed) return;
        running = false;
        for (const entry of batch) {
          const delay = BACKOFF[entry.attempts - 1];
          if (entries.get(entry.key) === entry && delay !== undefined) entry.due = Date.now() + delay;
        }
        ensure();
      });
      return;
    }
    const due = [...entries.values()].flatMap(entry => entry.due === null ? [] : [entry.due]);
    if (due.length) timer = setTimeout(ensure, Math.max(0, Math.min(...due) - Date.now()));
  };
  return { ensure, dispose() { disposed = true; if (timer !== null) clearTimeout(timer); entries.clear(); } };
}
