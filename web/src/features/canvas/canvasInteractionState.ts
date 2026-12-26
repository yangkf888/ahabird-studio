import type { CanvasSnapshot } from "./types";

const snapshotFields = new Set(["nodes", "edges", "updatedAt", "viewport"]);
const interactionFields = new Set(["selected", "dragging", "measured"]);

function sameFields(left: object, right: object, ignored: Set<string>) {
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
  return Object.keys(a).every(key => ignored.has(key) || a[key] === b[key]) &&
    Object.keys(b).every(key => ignored.has(key) || a[key] === b[key]);
}

/** Selection and DOM measurement are presentation; explicit geometry stays durable. */
export function isCanvasInteractionOnlyChange(previous: CanvasSnapshot, next: CanvasSnapshot) {
  return previous === next || sameFields(previous, next, snapshotFields) &&
    previous.nodes.length === next.nodes.length && previous.edges.length === next.edges.length &&
    previous.nodes.every((node, index) => node === next.nodes[index] || sameFields(node, next.nodes[index], interactionFields)) &&
    previous.edges.every((edge, index) => edge === next.edges[index] || sameFields(edge, next.edges[index], interactionFields));
}

const layoutFields = new Set([...interactionFields, "position", "positionAbsolute", "width", "height", "measured", "resizing", "style"]);

/** Node placement is durable, but does not need a write after each drag. */
export function isCanvasLayoutOnlyChange(previous: CanvasSnapshot, next: CanvasSnapshot) {
  return sameFields(previous, next, snapshotFields) &&
    previous.nodes.length === next.nodes.length && previous.edges.length === next.edges.length &&
    previous.nodes.every((node, index) => node === next.nodes[index] || sameFields(node, next.nodes[index], layoutFields)) &&
    previous.edges.every((edge, index) => edge === next.edges[index] || sameFields(edge, next.edges[index], interactionFields));
}
