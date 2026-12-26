export const CANVAS_VIDEO_IDLE_LIMIT = 12;
export const CANVAS_VIDEO_IDLE_TTL_MS = 60_000;

function getCanvasVideoIdleLimit(document: Document): number {
  const navigator = document.defaultView?.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  const memory = navigator?.deviceMemory;
  if (typeof memory !== "number" || !Number.isFinite(memory) || memory <= 0) return CANVAS_VIDEO_IDLE_LIMIT;
  return memory <= 2 ? 8 : memory <= 4 ? 12 : 24;
}

export type CanvasVideoLease = {
  video: HTMLVideoElement;
  isCurrent(): boolean;
  release(options?: { retain?: boolean }): void;
  pauseIfIdle(): void;
};

type Entry = {
  video: HTMLVideoElement;
  src: string;
  token: object | null;
  preparationToken: object | null;
  hasPlaybackLease: boolean;
  expiresAt: number;
  guard: () => void;
};
type Pool = {
  entries: Map<object, Entry>;
  idle: Map<object, Entry>;
  timer: ReturnType<typeof setTimeout> | null;
  removeVisibility: (() => void) | null;
};
const pools = new WeakMap<Document, Pool>();

// All idle videos in a document share one expiry timer and visibility listener.
function scheduleExpiry(document: Document, pool: Pool): void {
  if (pool.timer !== null) clearTimeout(pool.timer);
  pool.timer = null;
  const oldest = pool.idle.values().next().value;
  if (!oldest) return;
  pool.timer = setTimeout(() => {
    pool.timer = null;
    const now = Date.now();
    for (const [owner, entry] of pool.idle) {
      if (entry.expiresAt <= now) evictCanvasVideoElement(document, owner);
    }
    scheduleExpiry(document, pool);
  }, Math.max(0, oldest.expiresAt - Date.now()));
}

function syncResources(document: Document, pool: Pool): void {
  scheduleExpiry(document, pool);
  if (pool.entries.size && !pool.removeVisibility) {
    const onVisibility = () => {
      if (document.hidden) {
        for (const owner of pool.idle.keys()) evictCanvasVideoElement(document, owner);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    pool.removeVisibility = () => document.removeEventListener("visibilitychange", onVisibility);
  } else if (!pool.entries.size) {
    pool.removeVisibility?.();
    pool.removeVisibility = null;
  }
}

function getPool(document: Document): Pool {
  let pool = pools.get(document);
  if (!pool) {
    pool = { entries: new Map(), idle: new Map(), timer: null, removeVisibility: null };
    pools.set(document, pool);
  }
  return pool;
}

function getEntry(document: Document, pool: Pool, owner: object, src: string): Entry {
  let entry = pool.entries.get(owner);
  // Signed URLs are compared verbatim; changing any query parameter changes the source.
  if (entry && (entry.src !== src || entry.video.error || (!entry.token && entry.expiresAt <= Date.now()))) {
    evictCanvasVideoElement(document, owner);
    entry = undefined;
  }
  if (!entry) {
    const video = document.createElement("video");
    video.playsInline = true;
    video.preload = "metadata";
    video.draggable = false;
    video.controls = false;
    video.src = src;
    const created: Entry = { video, src, token: null, preparationToken: null, hasPlaybackLease: false, expiresAt: 0, guard: () => {
      if (!created.token) video.pause();
    } };
    entry = created;
    video.addEventListener("play", created.guard);
    video.addEventListener("playing", created.guard);
    pool.entries.set(owner, entry);
  }
  return entry;
}

function retainIdle(document: Document, pool: Pool, owner: object, entry: Entry): void {
  entry.expiresAt = Date.now() + CANVAS_VIDEO_IDLE_TTL_MS;
  pool.idle.delete(owner);
  pool.idle.set(owner, entry);
  const idleLimit = getCanvasVideoIdleLimit(document);
  while (pool.idle.size > idleLimit) {
    const oldest = pool.idle.keys().next().value;
    if (oldest) evictCanvasVideoElement(document, oldest);
  }
  syncResources(document, pool);
}

export type CanvasVideoPreparation = {
  video: HTMLVideoElement;
  isIdle(): boolean;
  cancel(): void;
};

/** A settled scheduler can notice TTL/LRU eviction without keeping videos alive. */
export function hasReusableCanvasVideoElement(document: Document, owner: object, src: string): boolean {
  const entry = pools.get(document)?.entries.get(owner);
  return Boolean(entry && entry.src === src && !entry.video.error && (entry.token || entry.expiresAt > Date.now()));
}

/** Prepare metadata in the bounded idle pool without granting a playback lease.
 * Acquiring the element transfers it to hover and invalidates this preparation. */
export function prepareCanvasVideoElement(document: Document, owner: object, src: string): CanvasVideoPreparation | null {
  if (document.hidden) return null;
  const pool = getPool(document);
  const existing = pool.entries.get(owner);
  if (existing?.token) return null;
  // Background scheduling must never take ownership of an ordinary warm
  // player and evict it merely because another candidate became closer.
  if (existing?.hasPlaybackLease && existing.src === src && !existing.video.error && existing.expiresAt > Date.now()) return null;
  const entry = getEntry(document, pool, owner, src);
  const preparationToken = {};
  entry.preparationToken = preparationToken;
  retainIdle(document, pool, owner, entry);
  const isIdle = () => pool.entries.get(owner) === entry && !entry.token && entry.preparationToken === preparationToken;
  return { video: entry.video, isIdle, cancel: () => { if (isIdle()) evictCanvasVideoElement(document, owner); } };
}

export function acquireCanvasVideoElement(document: Document, owner: object, src: string): CanvasVideoLease {
  const pool = getPool(document);
  const entry = getEntry(document, pool, owner, src);
  pool.idle.delete(owner);
  syncResources(document, pool);
  const current = entry;
  const token = {};
  current.token = token;
  current.preparationToken = null;
  current.hasPlaybackLease = true;
  const isCurrent = () => current.token === token;
  return {
    video: current.video,
    isCurrent,
    release: (options) => {
      if (!isCurrent()) return;
      // Invalidate ownership before native pause events or old play promises settle.
      current.token = null;
      current.video.pause();
      current.video.remove();
      if (options?.retain === false || document.hidden) evictCanvasVideoElement(document, owner);
      else retainIdle(document, pool, owner, current);
    },
    // A stale promise may stop its old idle element, but never a newer lease of it.
    pauseIfIdle: () => { if (!current.token) current.video.pause(); }
  };
}

export function evictCanvasVideoElement(document: Document, owner: object): void {
  const pool = pools.get(document);
  const entry = pool?.entries.get(owner);
  if (!entry) return;
  pool?.entries.delete(owner);
  pool?.idle.delete(owner);
  entry.token = null;
  entry.preparationToken = null;
  entry.video.pause();
  entry.video.remove();
  entry.video.removeAttribute("src");
  entry.video.load();
  entry.video.removeEventListener("play", entry.guard);
  entry.video.removeEventListener("playing", entry.guard);
  if (pool) syncResources(document, pool);
}
