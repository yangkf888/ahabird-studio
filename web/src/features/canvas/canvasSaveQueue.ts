export type CanvasSaveRunner = () => Promise<boolean>;
export type CanvasSaveKind = "save" | "refresh" | "reload";

export type CanvasSaveQueue = {
  requestSave: (runSave: CanvasSaveRunner, kind?: CanvasSaveKind) => Promise<boolean>;
  pending: () => Promise<boolean> | null;
  cancelPending: () => void;
  reset: () => void;
};

export function createCanvasSaveQueue(): CanvasSaveQueue {
  type Batch = { promise: Promise<boolean>; cancelled: boolean };
  let inFlight: Batch | null = null;
  // All document operations remain serialized, but only requests with the
  // same purpose can replace each other before running.
  const queued = new Map<CanvasSaveKind, CanvasSaveRunner>();

  const runQueuedSaves = async (batch: Batch) => {
    let allSavesSucceeded = true;
    try {
      while (queued.size && inFlight === batch) {
        const [kind, runSave] = queued.entries().next().value!;
        queued.delete(kind);
        const saveSucceeded = await runSave();
        allSavesSucceeded = allSavesSucceeded && saveSucceeded;
      }
      return allSavesSucceeded && !batch.cancelled;
    } finally {
      // Release ownership in the very same turn that observes an empty queue.
      // A later Promise.finally leaves a window where new requests join a
      // completed batch without ever being executed.
      if (inFlight === batch) inFlight = null;
    }
  };

  return {
    pending: () => inFlight?.promise ?? null,
    requestSave(runSave, kind = "save") {
      queued.set(kind, runSave);
      if (inFlight) return inFlight.promise;
      // A runner can publish state synchronously and re-enter requestSave.
      // Install its shared promise before invoking it, without delaying I/O.
      let start!: (result: Promise<boolean>) => void;
      const promise = new Promise<boolean>(resolve => { start = resolve; });
      const batch = { promise, cancelled: false };
      inFlight = batch;
      start(runQueuedSaves(batch));
      return promise;
    },
    cancelPending() {
      if (queued.size && inFlight) inFlight.cancelled = true;
      queued.clear();
    },
    reset() {
      queued.clear();
      if (inFlight) inFlight.cancelled = true;
      inFlight = null;
    }
  };
}
