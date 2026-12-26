import { createContext } from "react";
import type { CanvasNode, CanvasNodeData } from "./types";

/** Ephemeral render data has a separate owner from durable document content. */
export function createCanvasRuntimeMediaStore(initial: CanvasNode[] = []) {
  let nodes = new Map(initial.map(node => [node.id, node.data]));
  const listeners = new Map<string, Set<() => void>>();
  return {
    getNode: (id: string): CanvasNodeData | null => nodes.get(id) ?? null,
    getActiveNode: (id: string): CanvasNodeData | null => {
      const data = nodes.get(id);
      return data && (data.__promptEditor as { selected?: boolean } | undefined)?.selected ? data : null;
    },
    subscribe(id: string, listener: () => void) {
      const subscribers = listeners.get(id) ?? new Set();
      subscribers.add(listener); listeners.set(id, subscribers);
      return () => { subscribers.delete(listener); if (!subscribers.size) listeners.delete(id); };
    },
    publish(next: CanvasNode[]) {
      const previous = nodes;
      nodes = new Map(next.map(node => [node.id, node.data]));
      for (const [id, subscribers] of listeners) {
        if (previous.get(id) !== nodes.get(id)) for (const listener of subscribers) listener();
      }
    }
  };
}

export type CanvasRuntimeMediaStore = ReturnType<typeof createCanvasRuntimeMediaStore>;
export const CanvasRuntimeMediaContext = createContext<CanvasRuntimeMediaStore | null>(null);
