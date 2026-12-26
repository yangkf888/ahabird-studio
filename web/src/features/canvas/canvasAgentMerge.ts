import type { CanvasSnapshot } from "./types";
import { buildV2CanvasSafeSnapshot } from "./v2-canvas-document-adapter";
import { hydrateCanvasCachedReferencePreviews } from "./canvasSync";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === "object" && !Array.isArray(v));
function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  if (object(base) && object(local) && object(remote)) return Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])]
    .map(key => [key, mergeValue(base[key], local[key], remote[key])]).filter(([, v]) => v !== undefined));
  return local;
}
function mergeRecords<T extends { id: string }>(base: T[], local: T[], remote: T[]): T[] {
  const b = new Map(base.map(v => [v.id, v])), l = new Map(local.map(v => [v.id, v])), r = new Map(remote.map(v => [v.id, v]));
  return [...new Set([...remote.map(v => v.id), ...local.map(v => v.id)])].flatMap(id => {
    if (!l.has(id) && b.has(id)) return [];
    if (!r.has(id) && same(l.get(id), b.get(id))) return [];
    return [b.has(id) ? mergeValue(b.get(id), l.get(id), r.get(id)) as T : l.get(id) ?? r.get(id)!];
  });
}
export function mergeCanvasAgentSnapshot(base: CanvasSnapshot, local: CanvasSnapshot, remote: CanvasSnapshot): CanvasSnapshot {
  const safe = buildV2CanvasSafeSnapshot(local) as { nodes: { id: string; data: Record<string, unknown> }[] };
  const persisted = new Map(safe.nodes.map(n => [n.id, n.data]));
  const localById = new Map(local.nodes.map(n => [n.id, n]));
  const nodes = mergeRecords(base.nodes, local.nodes, remote.nodes).map(mergedNode => {
    // Node selection is local interaction state, excluded from saved documents.
    // Never let a sanitized remote refresh deselect an editor the user is using.
    const node = { ...mergedNode, selected: localById.get(mergedNode.id)?.selected ?? false };
    const before = localById.get(node.id);
    const sameTaskNewAsset = before?.data.taskId && before.data.taskId === node.data.taskId && !before.data.assetId;
    if (!before || (before.data.assetId !== node.data.assetId && !sameTaskNewAsset) || before.data.taskId !== node.data.taskId) return node;
    // Signed previews and runtime Task status never belong in durable snapshots.
    // Keep them while the same Asset/Task identity survives a remote refresh.
    const transient = Object.fromEntries(Object.entries(before.data).filter(([key]) => !Object.hasOwn(persisted.get(node.id) ?? {}, key)));
    return { ...node, data: { ...transient, ...node.data } };
  });
  const ids = new Set(nodes.map(n => n.id));
  const edges = mergeRecords(base.edges, local.edges, remote.edges).filter(e => ids.has(e.source) && ids.has(e.target));
  const edgeIds = new Set(edges.map(e => e.id));
  const groups = mergeRecords(base.groups ?? [], local.groups ?? [], remote.groups ?? []).map(g => ({ ...g,
    nodeIds: g.nodeIds.filter(id => ids.has(id)), edgeIds: g.edgeIds.filter(id => edgeIds.has(id)) }));
  // Agent tasks bind existing Assets without adding new asset IDs. Reuse the
  // already hydrated previews instead of waiting for another network refresh.
  return hydrateCanvasCachedReferencePreviews({ ...remote, nodes, edges, groups, viewport: local.viewport });
}
