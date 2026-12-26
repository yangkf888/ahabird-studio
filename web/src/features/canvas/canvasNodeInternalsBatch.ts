type Update = (ids: string | string[]) => void;
type Batch = { requests: Map<string, Set<object>>; update: Update };
const batches = new WeakMap<object, Batch>();

/** React Flow measures the handles in RAF. Share one update per committed
 * render rather than scheduling a separate React Flow measurement per node. */
export function scheduleCanvasNodeInternals(store: object, id: string, update: Update): () => void {
  let batch = batches.get(store);
  if (!batch) {
    batch = { requests: new Map(), update }; batches.set(store, batch);
    const queued = batch;
    queueMicrotask(() => {
      if (batches.get(store) !== queued) return;
      batches.delete(store);
      const ids = [...queued.requests].filter(([, requests]) => requests.size > 0).map(([id]) => id);
      if (ids.length) queued.update(ids.length === 1 ? ids[0] : ids);
    });
  }
  const token = {}, requests = batch.requests.get(id) ?? new Set();
  requests.add(token); batch.requests.set(id, requests);
  return () => { requests.delete(token); };
}
