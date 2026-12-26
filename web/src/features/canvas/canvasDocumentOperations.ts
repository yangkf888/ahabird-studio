import type { V2CanvasSafeSnapshot } from "./v2-canvas-document-client";
import type { CanvasSnapshot } from "./types";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";

export type CanvasDocumentNode = Readonly<Record<string, unknown> & {
  id: string; type: string; position: Readonly<{ x: number; y: number }>; data: Readonly<Record<string, unknown>>;
}>;
export type CanvasDocumentEdge = Readonly<Record<string, unknown> & { id: string; source: string; target: string }>;
export type CanvasDocumentGroup = Readonly<Record<string, unknown> & { id: string; title: string; nodeIds: readonly string[]; edgeIds: readonly string[] }>;
export type CanvasDocumentViewport = Readonly<{ x: number; y: number; zoom: number }>;
export type CanvasDocumentCommand =
  | Readonly<{ type: "createNode" | "updateNode"; node: CanvasDocumentNode }>
  | Readonly<{ type: "deleteNode"; nodeId: string }>
  | Readonly<{ type: "moveNodes"; positions: readonly Readonly<{ nodeId: string; x: number; y: number }>[] }>
  | Readonly<{ type: "upsertEdge"; edge: CanvasDocumentEdge }>
  | Readonly<{ type: "deleteEdge"; edgeId: string }>
  | Readonly<{ type: "upsertGroup"; group: CanvasDocumentGroup }>
  | Readonly<{ type: "deleteGroup"; groupId: string }>
  | Readonly<{ type: "setOrder"; nodes: readonly string[]; edges: readonly string[]; groups: readonly string[] }>
  | Readonly<{ type: "setViewport"; viewport: CanvasDocumentViewport }>;
export type CanvasDocumentOperations = Readonly<{ version: 1; commands: readonly CanvasDocumentCommand[] }>;
export type CanvasDocumentChangeSet = Readonly<{
  kind: "content" | "layout" | "interaction";
  affectedNodeIds?: readonly string[];
  affectedEdgeIds?: readonly string[];
  affectedGroupIds?: readonly string[];
}>;
const resolvedChange = Symbol("complete-canvas-change-set");
export type ResolvedCanvasDocumentChangeSet = CanvasDocumentChangeSet & Readonly<{
  affectedNodeIds: readonly string[]; affectedEdgeIds: readonly string[]; affectedGroupIds: readonly string[];
  [resolvedChange]: true;
}>;
export type CanvasDocumentTransition = Readonly<{
  before: CanvasSnapshot; after: CanvasSnapshot;
  changes: ResolvedCanvasDocumentChangeSet; operations: CanvasDocumentOperations;
}>;

function changedRecords<T extends { id: string }>(before: readonly T[], after: readonly T[], hints: readonly string[] = []) {
  const changed = new Set(hints);
  if (before === after) return [...changed];
  const previous = new Map(before.map(item => [item.id, item]));
  for (const item of after) { if (previous.get(item.id) !== item) changed.add(item.id); previous.delete(item.id); }
  for (const id of previous.keys()) changed.add(id);
  return [...changed];
}

/** UI hints are advisory. Reference changes (including connected-node updates)
 * complete the set without reading any unchanged node's manuscript. */
export function resolveCanvasDocumentChanges(before: CanvasSnapshot, after: CanvasSnapshot,
  hints: CanvasDocumentChangeSet = { kind: "content" }): ResolvedCanvasDocumentChangeSet {
  const affectedNodeIds = changedRecords(before.nodes, after.nodes, hints.affectedNodeIds);
  const affectedEdgeIds = changedRecords(before.edges, after.edges, hints.affectedEdgeIds);
  const affectedGroupIds = new Set(changedRecords(before.groups ?? [], after.groups ?? [], hints.affectedGroupIds));
  const nodes = new Set(affectedNodeIds), edges = new Set(affectedEdgeIds);
  // Safe projection removes group members whose node/edge was removed. Its raw
  // group object can still be shared, so membership dependencies also count.
  for (const group of [...(before.groups ?? []), ...(after.groups ?? [])]) {
    if (group.nodeIds.some(id => nodes.has(id)) || group.edgeIds.some(id => edges.has(id))) affectedGroupIds.add(group.id);
  }
  return { kind: hints.kind, affectedNodeIds, affectedEdgeIds, affectedGroupIds: [...affectedGroupIds], [resolvedChange]: true };
}

export function combineCanvasDocumentChanges(changes: readonly ResolvedCanvasDocumentChangeSet[]): ResolvedCanvasDocumentChangeSet {
  return { kind: changes.some(item => item.kind === "content") ? "content" : changes.some(item => item.kind === "layout") ? "layout" : "interaction",
    affectedNodeIds: [...new Set(changes.flatMap(item => item.affectedNodeIds))],
    affectedEdgeIds: [...new Set(changes.flatMap(item => item.affectedEdgeIds))],
    affectedGroupIds: [...new Set(changes.flatMap(item => item.affectedGroupIds))], [resolvedChange]: true };
}

export function createCanvasDocumentTransition(before: CanvasSnapshot, after: CanvasSnapshot, hints?: CanvasDocumentChangeSet): CanvasDocumentTransition {
  const changes = resolveCanvasDocumentChanges(before, after, hints);
  return { before, after, changes, operations: buildCanvasDocumentOperations(getCanvasDocumentProjection(before).safeSnapshot,
    getCanvasDocumentProjection(after).safeSnapshot, changes) };
}

function fail(): never { throw new TypeError("Canvas document operations are invalid"); }
function conflict(): never { throw Object.assign(new Error("Canvas operation target changed"), { code: "CANVAS_DOCUMENT_CONFLICT" }); }
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" &&
  !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);
// Match the existing snapshot/server readNodeId contract, including legacy
// Unicode IDs and internal spaces. Length is UTF-16 units, not code points.
const identifier = (value: unknown): value is string => typeof value === "string" && value.length > 0 &&
  value.length <= 128 && value === value.trim() && Array.from(value).every(character => {
    const point = character.codePointAt(0) ?? 0;
    return point > 31 && point !== 127;
  });
const coordinate = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1_000_000;
const exact = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const ids = (value: unknown, maximum: number): value is readonly string[] => Array.isArray(value) && value.length <= maximum &&
  Array.from(value).every(identifier) && new Set(value).size === value.length;
const viewport = (value: unknown): value is CanvasDocumentViewport => plain(value) && exact(value, ["x", "y", "zoom"]) &&
  coordinate(value.x) && coordinate(value.y) && typeof value.zoom === "number" && Number.isFinite(value.zoom) && value.zoom >= 0.01 && value.zoom <= 8;

function readNode(value: unknown, omitMeasured = false): CanvasDocumentNode {
  if (!plain(value) || !identifier(value.id) || typeof value.type !== "string" || !plain(value.data) ||
    !plain(value.position) || !exact(value.position, ["x", "y"]) || !coordinate(value.position.x) || !coordinate(value.position.y)) fail();
  const node = Object.fromEntries(Object.entries(value).filter(([key]) => key !== "selected" && key !== "dragging" && (!omitMeasured || key !== "measured")));
  return node as CanvasDocumentNode;
}
function readEdge(value: unknown): CanvasDocumentEdge {
  if (!plain(value) || !identifier(value.id) || !identifier(value.source) || !identifier(value.target)) fail();
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "selected")) as CanvasDocumentEdge;
}
function readGroup(value: unknown): CanvasDocumentGroup {
  if (!plain(value) || !identifier(value.id) || typeof value.title !== "string" || !ids(value.nodeIds, 500) || !ids(value.edgeIds, 1000)) fail();
  return value as CanvasDocumentGroup;
}
function records<T extends { id: string }>(value: unknown, maximum: number, read: (entry: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > maximum) fail();
  const result = Array.from(value, entry => read(entry));
  if (new Set(result.map(item => item.id)).size !== result.length) fail();
  return result;
}
function readGraph(snapshot: V2CanvasSafeSnapshot) {
  if (!plain(snapshot) || snapshot.version !== 1 || !viewport(snapshot.viewport)) fail();
  return { version: 1 as const, nodes: records(snapshot.nodes, 500, readNode), edges: records(snapshot.edges, 1000, readEdge),
    groups: records(snapshot.groups ?? [], 100, readGroup), viewport: snapshot.viewport };
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>, keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}
const orderedIds = (items: readonly { id: string }[]) => items.map(item => item.id);
function orderAfterDiff<T extends { id: string }>(before: readonly T[], next: readonly T[]) {
  const old = new Set(orderedIds(before)), current = new Set(orderedIds(next));
  return [...before.filter(item => current.has(item.id)), ...next.filter(item => !old.has(item.id))].map(item => item.id);
}

/** Diff canonical safe snapshots, using structural sharing before comparing data.
 * updateNode replaces the complete safe record, so omitted fields are deleted.
 */
export function buildCanvasDocumentOperations(base: V2CanvasSafeSnapshot, next: V2CanvasSafeSnapshot,
  changes?: ResolvedCanvasDocumentChangeSet): CanvasDocumentOperations {
  const before = readGraph(base), after = readGraph(next), commands: CanvasDocumentCommand[] = [];
  // Only locally resolved change sets may narrow the comparison. Untrusted or
  // deserialized metadata falls back to the complete graph for correctness.
  const affected = changes?.[resolvedChange] === true ? {
    nodes: new Set(changes.affectedNodeIds.map(id => id.trim())),
    edges: new Set(changes.affectedEdgeIds.map(id => id.trim())),
    groups: new Set(changes.affectedGroupIds.map(id => id.trim()))
  } : null;
  const nextNodeIds = new Set(orderedIds(after.nodes)), nextEdgeIds = new Set(orderedIds(after.edges)), nextGroupIds = new Set(orderedIds(after.groups));
  for (const edge of before.edges) if (!nextEdgeIds.has(edge.id)) commands.push({ type: "deleteEdge", edgeId: edge.id });
  for (const group of before.groups) if (!nextGroupIds.has(group.id)) commands.push({ type: "deleteGroup", groupId: group.id });
  for (const node of before.nodes) if (!nextNodeIds.has(node.id)) commands.push({ type: "deleteNode", nodeId: node.id });
  const nodesById = new Map(before.nodes.map(item => [item.id, item]));
  const positions: Array<{ nodeId: string; x: number; y: number }> = [];
  for (const candidate of after.nodes) {
    // Canonical membership can change when a formerly invalid reference becomes
    // valid. Newly projected records must never be suppressed by raw UI hints.
    if (affected && !affected.nodes.has(candidate.id) && nodesById.has(candidate.id)) continue;
    const node = readNode(candidate, true), previous = nodesById.get(node.id);
    if (!previous) { commands.push({ type: "createNode", node }); continue; }
    const old = readNode(previous, true);
    if (sameValue(old, node)) continue;
    if (sameValue({ ...old, position: undefined }, { ...node, position: undefined })) positions.push({ nodeId: node.id, ...node.position });
    else commands.push({ type: "updateNode", node });
  }
  if (positions.length) commands.push({ type: "moveNodes", positions });
  const edgesById = new Map(before.edges.map(item => [item.id, item]));
  for (const edge of after.edges) if ((!edgesById.has(edge.id) || !affected || affected.edges.has(edge.id)) && !sameValue(edgesById.get(edge.id), edge)) commands.push({ type: "upsertEdge", edge });
  const groupsById = new Map(before.groups.map(item => [item.id, item]));
  for (const group of after.groups) if ((!groupsById.has(group.id) || !affected || affected.groups.has(group.id)) && !sameValue(groupsById.get(group.id), group)) commands.push({ type: "upsertGroup", group });
  if (!sameValue(before.viewport, after.viewport)) commands.push({ type: "setViewport", viewport: after.viewport });
  if (!sameValue(orderAfterDiff(before.nodes, after.nodes), orderedIds(after.nodes)) ||
    !sameValue(orderAfterDiff(before.edges, after.edges), orderedIds(after.edges)) ||
    !sameValue(orderAfterDiff(before.groups, after.groups), orderedIds(after.groups))) {
    commands.push({ type: "setOrder", nodes: orderedIds(after.nodes), edges: orderedIds(after.edges), groups: orderedIds(after.groups) });
  }
  return { version: 1, commands };
}

function assertJson(value: unknown, ancestors = new Set<object>(), depth = 0): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number" && Number.isFinite(value)) return;
  if (!value || typeof value !== "object" || depth > 64 || ancestors.has(value) || (!Array.isArray(value) && !plain(value))) fail();
  ancestors.add(value);
  if (Array.isArray(value) && Array.from({ length: value.length }, (_, index) => Object.hasOwn(value, index)).some(present => !present)) fail();
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (Array.isArray(value) && key === "length") continue;
    if (!["__proto__", "constructor", "prototype"].includes(key) && "value" in descriptor) assertJson(descriptor.value, ancestors, depth + 1);
    else fail();
  }
  ancestors.delete(value);
}

/** Wire validation rejects empty batches; local checkpoint replay may allow a no-op. */
export function assertCanvasDocumentOperations(value: unknown, allowEmpty = false): asserts value is CanvasDocumentOperations {
  assertJson(value);
  if (!plain(value) || !exact(value, ["version", "commands"]) || value.version !== 1 || !Array.isArray(value.commands) ||
    value.commands.length < (allowEmpty ? 0 : 1) || value.commands.length > 4000) fail();
  for (const raw of value.commands) {
    if (!plain(raw)) fail();
    const shape = (...fields: string[]) => { if (!exact(raw, ["type", ...fields])) fail(); };
    switch (raw.type) {
      case "createNode": case "updateNode": shape("node"); readNode(raw.node); break;
      case "deleteNode": shape("nodeId"); if (!identifier(raw.nodeId)) fail(); break;
      case "deleteEdge": shape("edgeId"); if (!identifier(raw.edgeId)) fail(); break;
      case "deleteGroup": shape("groupId"); if (!identifier(raw.groupId)) fail(); break;
      case "moveNodes": {
        shape("positions");
        if (!Array.isArray(raw.positions) || raw.positions.length < 1 || raw.positions.length > 500) fail();
        const seen = new Set<string>();
        for (const position of raw.positions) {
          if (!plain(position) || !exact(position, ["nodeId", "x", "y"]) || !identifier(position.nodeId) ||
            !coordinate(position.x) || !coordinate(position.y) || seen.has(position.nodeId)) fail();
          seen.add(position.nodeId);
        }
        break;
      }
      case "upsertEdge": shape("edge"); readEdge(raw.edge); break;
      case "upsertGroup": shape("group"); readGroup(raw.group); break;
      case "setOrder": shape("nodes", "edges", "groups"); if (!ids(raw.nodes, 500) || !ids(raw.edges, 1000) || !ids(raw.groups, 100)) fail(); break;
      case "setViewport": shape("viewport"); if (!viewport(raw.viewport)) fail(); break;
      default: fail();
    }
  }
}

/** Deterministic transaction reducer. Never mutates its baseline or command body. */
export function applyCanvasDocumentOperations(snapshot: V2CanvasSafeSnapshot, operations: CanvasDocumentOperations): V2CanvasSafeSnapshot {
  assertCanvasDocumentOperations(operations, true);
  const base = readGraph(snapshot);
  let nodes = new Map(base.nodes.map(node => [node.id, node])), edges = new Map(base.edges.map(edge => [edge.id, edge])),
    groups = new Map(base.groups.map(group => [group.id, group])), nextViewport = base.viewport;
  const deleted = new Set<string>();
  const requireExisting = (items: ReadonlyMap<string, unknown>, id: string) => { if (!items.has(id)) conflict(); };
  const reorder = <T,>(items: Map<string, T>, order: readonly string[]) => {
    if (items.size !== order.length || order.some(id => !items.has(id))) fail();
    return new Map(order.map(id => [id, items.get(id)!]));
  };
  for (const command of operations.commands) {
    switch (command.type) {
      case "createNode": if (nodes.has(command.node.id)) conflict(); nodes.set(command.node.id, readNode(command.node)); break;
      case "updateNode": requireExisting(nodes, command.node.id); nodes.set(command.node.id, readNode(command.node)); break;
      case "deleteNode": requireExisting(nodes, command.nodeId); nodes.delete(command.nodeId); deleted.add(command.nodeId); break;
      case "moveNodes":
        for (const { nodeId, x, y } of command.positions) { requireExisting(nodes, nodeId); nodes.set(nodeId, { ...nodes.get(nodeId)!, position: { x, y } }); }
        break;
      case "upsertEdge": edges.set(command.edge.id, readEdge(command.edge)); break;
      case "deleteEdge": requireExisting(edges, command.edgeId); edges.delete(command.edgeId); break;
      case "upsertGroup": groups.set(command.group.id, readGroup(command.group)); break;
      case "deleteGroup": requireExisting(groups, command.groupId); groups.delete(command.groupId); break;
      case "setViewport": nextViewport = command.viewport; break;
      case "setOrder": nodes = reorder(nodes, command.nodes); edges = reorder(edges, command.edges); groups = reorder(groups, command.groups); break;
    }
    if (nodes.size > 500 || edges.size > 1000 || groups.size > 100) fail();
  }
  for (const edge of edges.values()) if (!nodes.has(edge.source) || !nodes.has(edge.target)) fail();
  for (const group of groups.values()) if (group.nodeIds.some(id => !nodes.has(id)) || group.edgeIds.some(id => !edges.has(id))) fail();
  for (const { data } of nodes.values()) {
    const references = [data.referenceNodeIds, data.contextNodeIds, ...Object.values(plain(data.referenceMediaNodeIdsBySlot) ? data.referenceMediaNodeIdsBySlot : {})];
    for (const list of references) if (Array.isArray(list) && list.some(id => deleted.has(id) && !nodes.has(id))) fail();
  }
  return { version: 1, nodes: [...nodes.values()], edges: [...edges.values()], groups: [...groups.values()], viewport: nextViewport };
}
