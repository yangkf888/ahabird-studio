type Subscription = { active: boolean; visible: () => void };
type Observer = { observer: IntersectionObserver; targets: Map<Element, Set<Subscription>> };
const observers = new WeakMap<object, Observer>();

/** Share a native visibility observer per React Flow viewport. Never download a
 * remote video merely because its offscreen node was mounted. */
export function observeCanvasMediaVisibility(element: HTMLElement, visible: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") { visible(); return () => {}; }
  const root = element.closest(".react-flow"), key = root ?? element.ownerDocument;
  let shared = observers.get(key);
  if (!shared) {
    const targets = new Map<Element, Set<Subscription>>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const subscriptions = targets.get(entry.target);
        targets.delete(entry.target); observer.unobserve(entry.target);
        for (const subscription of subscriptions ?? []) if (subscription.active) subscription.visible();
      }
    }, { root, rootMargin: "320px", threshold: 0 });
    shared = { observer, targets }; observers.set(key, shared);
  }
  const subscription = { active: true, visible }, targets = shared.targets.get(element) ?? new Set<Subscription>();
  targets.add(subscription); shared.targets.set(element, targets); shared.observer.observe(element);
  const current = shared;
  return () => {
    subscription.active = false; targets.delete(subscription);
    if (!targets.size) { current.targets.delete(element); current.observer.unobserve(element); }
    if (!current.targets.size) { current.observer.disconnect(); if (observers.get(key) === current) observers.delete(key); }
  };
}

type WatchSubscription = { active: boolean; changed: (visible: boolean) => void };
type WatchTarget = { subscriptions: Set<WatchSubscription>; visible?: boolean; observedAt: number };
type WatchObserver = { observer: IntersectionObserver; targets: Map<Element, WatchTarget>; closed: boolean };
const watchObservers = new WeakMap<object, WatchObserver>();

/** Watch a retained media card continuously so leaving the viewport can release
 * its decoder. Unlike the panorama observer above, exits are significant. */
export function watchCanvasMediaVisibility(element: HTMLElement, changed: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === "undefined") { changed(true); return () => {}; }
  const root = element.closest(".react-flow"), key = root ?? element.ownerDocument;
  let shared = watchObservers.get(key);
  if (!shared) {
    const targets = new Map<Element, WatchTarget>();
    const current: WatchObserver = { observer: null as unknown as IntersectionObserver, targets, closed: false };
    current.observer = new IntersectionObserver(entries => {
      if (current.closed) return;
      for (const entry of entries) {
        const target = targets.get(entry.target);
        // An entry queued before unobserve can arrive after the same DOM card
        // acquires a new source/subscription. It belongs to the old observation.
        if (!target || entry.time < target.observedAt) continue;
        if (Number.isFinite(entry.time)) target.observedAt = entry.time;
        if (target.visible === entry.isIntersecting) continue;
        target.visible = entry.isIntersecting;
        for (const subscription of [...target.subscriptions]) if (subscription.active) subscription.changed(target.visible);
      }
    }, { root, rootMargin: "160px", threshold: 0 });
    shared = current; watchObservers.set(key, current);
  }
  const current = shared, subscription: WatchSubscription = { active: true, changed };
  let target = current.targets.get(element);
  if (!target) {
    target = { subscriptions: new Set(), observedAt: performance.now() }; current.targets.set(element, target);
    current.observer.observe(element);
  }
  const watched = target;
  watched.subscriptions.add(subscription);
  if (watched.visible !== undefined) changed(watched.visible);
  return () => {
    if (!subscription.active) return;
    subscription.active = false; watched.subscriptions.delete(subscription);
    if (!watched.subscriptions.size) { current.targets.delete(element); current.observer.unobserve(element); }
    if (!current.targets.size) {
      current.closed = true; current.observer.disconnect();
      if (watchObservers.get(key) === current) watchObservers.delete(key);
    }
  };
}
