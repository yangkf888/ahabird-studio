import { createContext, useCallback, useLayoutEffect, useMemo, useRef } from "react";

type Route = { pathname: string; session: object };

export type CanvasDestination = { action: string; proceed: () => void };
type LeaveHandler = (destination: CanvasDestination) => boolean;
type CanvasNavigation = {
  canFinishNavigation: () => boolean;
  register: (handler: LeaveHandler) => () => void;
  defer: LeaveHandler;
};
export const CanvasNavigationContext = createContext<CanvasNavigation | null>(null);

/** The app shell survives route changes. Only a committed navigation with the
 * same local workspace can finish a departing editor's queued save. */
export function useCanvasNavigation({ pathname, session }: Route) {
  const current = useRef<Route | null>(null);
  const active = useRef<LeaveHandler | null>(null);
  useLayoutEffect(() => {
    current.current = { pathname, session };
    return () => { current.current = null; };
  }, [pathname, session]);
  const canFinishNavigation = useCallback(() => {
    const next = current.current;
    return Boolean(next && next.pathname !== pathname &&
      next.session === session);
  }, [pathname, session]);
  // Keep the editor and its UI in the canvas bundle. The shell only knows
  // how to ask the active workspace to defer an explicit navigation.
  return useMemo<CanvasNavigation>(() => ({
    canFinishNavigation,
    register(handler) {
      active.current = handler;
      return () => { if (active.current === handler) active.current = null; };
    },
    defer: destination => active.current?.(destination) ?? false
  }), [canFinishNavigation]);
}
