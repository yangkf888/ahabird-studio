import type { CanvasNode } from "./types";
import type { CanvasPromptEditor } from "./components/CanvasStage";

function shallowEqual(left: object, right: object) {
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && Object.is(a[key], b[key]));
}

// Only small derived runtime records are compared. Durable node data keeps its
// immutable references; this never serializes or walks the document/content.
function retainRuntimeValue(previous: unknown, next: unknown): unknown {
  if (Object.is(previous, next)) return previous;
  if (!previous || !next || typeof previous !== "object" || typeof next !== "object" ||
    Array.isArray(previous) !== Array.isArray(next)) return next;
  const before = previous as Record<string, unknown>, after = next as Record<string, unknown>;
  const keys = Object.keys(after);
  if (keys.length !== Object.keys(before).length) return next;
  return keys.every(key => Object.hasOwn(before, key) && retainRuntimeValue(before[key], after[key]) === before[key]) ? previous : next;
}

const derivedFields = new Set(["sourceMedia", "sourceMediaNodeIds", "referenceMediaDurationSecondsBySlot",
  "referenceImageOriginalUrls", "referenceMediaOriginalUrlsBySlot"]);

/** One cache per mounted Stage; discarded nodes and prior documents are not retained. */
export function createCanvasRuntimeProjection() {
  let previousNodes: CanvasNode[] = [];
  let configs = new Map<string, { node: CanvasNode; getConfig: CanvasPromptEditor["getConfig"]; value: ReturnType<CanvasPromptEditor["getConfig"]> }>();
  const projections = new Map<string, { node: CanvasNode; dependencies: readonly unknown[]; value: CanvasNode }>();
  return {
    project(node: CanvasNode, dependencies: readonly unknown[], build: () => CanvasNode) {
      const previous = projections.get(node.id);
      if (previous?.node === node && dependencies.length === previous.dependencies.length &&
        dependencies.every((value, index) => Object.is(value, previous.dependencies[index]))) return previous.value;
      const value = build();
      projections.set(node.id, { node, dependencies, value });
      return value;
    },
    getConfig(node: CanvasNode, getConfig: CanvasPromptEditor["getConfig"]) {
      const cached = configs.get(node.id);
      if (cached?.node === node && cached.getConfig === getConfig) return cached.value;
      const value = getConfig(node.data.kind, node);
      configs.set(node.id, { node, getConfig, value });
      return value;
    },
    reconcile(nodes: CanvasNode[]) {
      const previousById = new Map(previousNodes.map(node => [node.id, node]));
      const next = nodes.map(node => {
        const previous = previousById.get(node.id);
        if (previous === node) return previous;
        if (!previous) return node;
        const data = { ...node.data };
        for (const key of Object.keys(data)) {
          if (key.startsWith("__") || derivedFields.has(key)) data[key] = retainRuntimeValue(previous.data[key], data[key]);
        }
        const projected = { ...node, data: shallowEqual(previous.data, data) ? previous.data : data };
        return shallowEqual(previous, projected) ? previous : projected;
      });
      const ids = new Set(nodes.map(node => node.id));
      for (const id of projections.keys()) if (!ids.has(id)) projections.delete(id);
      configs = new Map([...configs].filter(([id]) => ids.has(id)));
      if (next.length === previousNodes.length && next.every((node, index) => node === previousNodes[index])) return previousNodes;
      previousNodes = next;
      return next;
    }
  };
}
