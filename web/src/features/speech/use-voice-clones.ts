import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createVoiceCloneClient, type VoiceClone } from "./voice-clone-client";

type WithAccessToken = <T>(action: (token: string) => Promise<T>) => Promise<T>;
const EMPTY: readonly VoiceClone[] = [];
export function useVoiceClones({ enabled, scopeKey, withAccessToken }: {
  enabled: boolean; scopeKey: string; withAccessToken: WithAccessToken;
}) {
  const client = useMemo(() => createVoiceCloneClient(), []);
  const [snapshot, setSnapshot] = useState<{ key: string; items: readonly VoiceClone[]; error: string }>({ key: "", items: [], error: "" });
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const pending = useRef<{ key: string; fingerprint: string } | null>(null);
  const inFlight = useRef(false);
  const currentScope = useRef({ key: scopeKey });
  useLayoutEffect(() => {
    const scope = { key: scopeKey };
    currentScope.current = scope;
    pending.current = null;
    return () => { if (currentScope.current === scope) currentScope.current = { key: "" }; };
  }, [scopeKey]);
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const scope = currentScope.current;
    if (scope.key !== scopeKey) return;
    try {
      const items = await withAccessToken(token => client.list(token));
      if (currentScope.current === scope) setSnapshot({ key: scopeKey, items, error: "" });
    } catch (error) {
      if (currentScope.current === scope) setSnapshot(value => ({ key: scopeKey, items: value.key === scopeKey ? value.items : [],
        error: error instanceof Error ? error.message : "音色列表暂时不可用" }));
    }
  }, [client, enabled, scopeKey, withAccessToken]);
  useEffect(() => { void refresh(); }, [refresh]);
  const create = useCallback(async (input: { name: string; assetId: string }) => {
    if (!enabled || inFlight.current) return null;
    const scope = currentScope.current;
    if (scope.key !== scopeKey) return null;
    const fingerprint = JSON.stringify([scopeKey, input]);
    const command = pending.current?.fingerprint === fingerprint ? pending.current : { key: crypto.randomUUID(), fingerprint };
    pending.current = command;
    inFlight.current = true;
    setCreatingKey(scopeKey);
    try {
      const item = await withAccessToken(token => client.create(token, input, command.key));
      if (currentScope.current !== scope) return null;
      pending.current = ["creating", "uncertain"].includes(item.status) ? command : null;
      setSnapshot(value => ({ key: scopeKey, error: "", items: [item, ...(value.key === scopeKey ? value.items : []).filter(existing => existing.id !== item.id)] }));
      return item;
    } catch (error) {
      if (currentScope.current === scope) setSnapshot(value => ({ key: scopeKey, items: value.key === scopeKey ? value.items : [],
        error: error instanceof Error ? error.message : "克隆音色未创建，请重试" }));
      return null;
    } finally { inFlight.current = false; setCreatingKey(null); }
  }, [client, enabled, scopeKey, withAccessToken]);
  return { items: enabled && snapshot.key === scopeKey ? snapshot.items : EMPTY,
    error: enabled && snapshot.key === scopeKey ? snapshot.error : "", creating: creatingKey === scopeKey, create, refresh };
}
