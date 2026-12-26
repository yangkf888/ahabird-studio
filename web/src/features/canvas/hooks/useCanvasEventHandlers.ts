import { useLayoutEffect, useRef, useState } from "react";

/** Event commands stay stable while reading the latest committed editor scope.
 * Render-time selectors must stay outside this bridge so their dependencies remain explicit.
 */
export function useCanvasEventHandlers<T extends Record<string, (...args: any[]) => any>>(handlers: T): T {
  const latest = useRef(handlers);
  useLayoutEffect(() => { latest.current = handlers; });
  const [commands] = useState(() => Object.fromEntries(Object.keys(handlers).map(key =>
    [key, (...args: unknown[]) => latest.current[key](...args)])) as T);
  return commands;
}
