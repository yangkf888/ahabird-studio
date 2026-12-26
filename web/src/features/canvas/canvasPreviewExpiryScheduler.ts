const MIN_DELAY = 1000;
const MAX_DELAY = 2147483647;

/** One media scope owns the pending leases and one shared renewal timer. */
export function createCanvasPreviewExpiryScheduler({ refresh, isRelevant, shouldRefresh = () => true, now = Date.now }: {
  refresh: (ids: string[]) => void; isRelevant: (id: string) => boolean; shouldRefresh?: (id: string) => boolean; now?: () => number;
}) {
  const leases = new Map<string, { expiresAt: number; due: number }>();
  let timer: ReturnType<typeof setTimeout> | null = null, disposed = false;
  const arm = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (disposed || leases.size === 0) return;
    // Keep offscreen leases for the next viewport change without waking a timer for them.
    let due = Infinity;
    for (const [id, lease] of leases) if (lease.due < due && shouldRefresh(id)) due = lease.due;
    if (!Number.isFinite(due)) return;
    const delay = Math.max(MIN_DELAY, due - now());
    timer = setTimeout(check, Math.min(MAX_DELAY, delay));
  };
  const check = () => {
    if (disposed) return;
    const current = now(), ids: string[] = [];
    for (const [id, lease] of leases) {
      if (!isRelevant(id)) leases.delete(id);
      else if (lease.due <= current && shouldRefresh(id)) { leases.delete(id); ids.push(id); }
    }
    arm();
    // Remove the old leases before refresh: a synchronous response may schedule
    // a replacement lease, and a failed request must not create an instant loop.
    if (ids.length) refresh(ids);
  };
  return {
    schedule(id: string, expiresAt: string | undefined) {
      if (disposed) return;
      const current = now(), expiry = Date.parse(expiresAt ?? ""), remaining = expiry - current;
      if (!isRelevant(id) || !Number.isFinite(remaining) || remaining <= 0) leases.delete(id);
      else if (leases.get(id)?.expiresAt !== expiry) leases.set(id, {
        expiresAt: expiry, due: current + Math.max(MIN_DELAY, remaining - Math.min(30000, remaining * 0.1))
      });
      arm();
    },
    prune() {
      if (disposed) return;
      for (const id of leases.keys()) if (!isRelevant(id)) leases.delete(id);
      arm();
    },
    check,
    dispose() {
      disposed = true; leases.clear();
      if (timer !== null) clearTimeout(timer);
      timer = null;
    }
  };
}
