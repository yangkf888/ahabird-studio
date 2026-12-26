import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type ActionNotice = { scope: unknown; message: string; dismissAfter: number | null; blockedBySync: boolean };
const inactiveScope = Symbol("inactive canvas notice");

/** An action owns its notice and timeout; older work cannot clear newer feedback. */
export function useCanvasActionNotice(scope: unknown) {
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const activeScope = useRef(scope);
  useLayoutEffect(() => {
    activeScope.current = scope;
    return () => { if (activeScope.current === scope) activeScope.current = inactiveScope; };
  }, [scope]);
  const publish = useCallback((message: string, dismissAfter: number | null, blockedBySync = false) => {
    if (activeScope.current !== scope) return null;
    const next = message ? { scope, message, dismissAfter, blockedBySync } : null;
    setNotice(next);
    return next;
  }, [scope]);
  const setActionNotice = useCallback((message: string) => publish(message, null), [publish]);
  const showTransientNotice = useCallback((message: string) => publish(message, 4000), [publish]);
  const showSyncBlockedNotice = useCallback((message: string) => publish(message, 4000, true), [publish]);
  const dismissActionNotice = useCallback((ownedNotice?: ActionNotice | null) => {
    setNotice(current => current?.scope === scope && (!ownedNotice || current === ownedNotice) ? null : current);
  }, [scope]);
  useEffect(() => {
    if (!notice || notice.scope !== scope || notice.dismissAfter === null) return;
    const timer = window.setTimeout(() => setNotice(current => current === notice ? null : current), notice.dismissAfter);
    return () => window.clearTimeout(timer);
  }, [notice, scope]);
  const active = notice?.scope === scope ? notice : null;
  return { actionNotice: active?.message ?? "", blockedBySync: active?.blockedBySync ?? false,
    setActionNotice, showTransientNotice, showSyncBlockedNotice, dismissActionNotice };
}
