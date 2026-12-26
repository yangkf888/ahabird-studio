import { useEffect, useState } from "react";

/** Start a media preview when its card approaches the viewport, once per identity. */
export function useMediaVisibility<Element extends HTMLElement>(identity: string, enabled = true) {
  const [element, ref] = useState<Element | null>(null);
  const [visibleIdentity, setVisibleIdentity] = useState<string | null>(null);
  const canObserve = typeof IntersectionObserver !== "undefined";
  const visible = enabled && (!canObserve || visibleIdentity === identity);

  useEffect(() => {
    if (!enabled || visible || !element?.isConnected || !canObserve) return;
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (!active || !entries.some(entry => entry.isIntersecting)) return;
      setVisibleIdentity(identity);
      observer.disconnect();
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => { active = false; observer.disconnect(); };
  }, [canObserve, element, enabled, identity, visible]);

  return { ref, visible };
}
