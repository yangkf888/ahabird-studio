import type { XYPosition } from "@xyflow/react";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasEdge, type CanvasGroup, type CanvasNode, type CanvasSnapshot, type CanvasTextBackground } from "./types";
import { getCanvasMediaNodeLayoutSize } from "./canvasMediaGeometry";
import { getCanvasNodeIndex } from "./canvasGraphIndex";

const createCanvasGroupId = () =>
  `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const nowIso = () => new Date().toISOString();
const defaultCopyOffset = { x: 48, y: 48 };
const groupFramePadding = 32;
const defaultNodeSize = { width: 280, height: 180 };

type CanvasGroupCopyIdKind = "group" | "node" | "edge";
export type CanvasGroupFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function normalizeTitle(value: string | null | undefined) {
  return String(value || "").trim() || "Untitled group";
}

function normalizeNodeIds(snapshot: CanvasSnapshot, nodeIds: string[]) {
  const selected = new Set(nodeIds.map((id) => String(id || "").trim()).filter(Boolean));
  return snapshot.nodes.map((node) => node.id).filter((id) => selected.has(id));
}

export function getCanvasGroupInternalEdgeIds(snapshot: CanvasSnapshot, nodeIds: string[]) {
  const selected = new Set(nodeIds);
  return snapshot.edges
    .filter((edge) => selected.has(edge.source) && selected.has(edge.target))
    .map((edge) => edge.id);
}

function touchSnapshot(snapshot: CanvasSnapshot): CanvasSnapshot {
  return {
    ...snapshot,
    updatedAt: nowIso()
  };
}

function findCanvasGroup(snapshot: CanvasSnapshot, groupId: string) {
  return (snapshot.groups || []).find((group) => group.id === groupId) || null;
}

export function getCanvasNodeSize(node: CanvasNode) {
  if (node.data.kind === "image" || node.data.kind === "video") return getCanvasMediaNodeLayoutSize(node);
  const measured = node.measured;
  const width = Number(measured?.width || node.width || defaultNodeSize.width);
  const height = Number(measured?.height || node.height || defaultNodeSize.height);
  return {
    width: Number.isFinite(width) && width > 0 ? width : defaultNodeSize.width,
    height: Number.isFinite(height) && height > 0 ? height : defaultNodeSize.height
  };
}

function getCanvasNodesFrameWithPadding(nodes: CanvasNode[], padding: number, readSize = getCanvasNodeSize): CanvasGroupFrame | null {
  if (nodes.length === 0) {
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  nodes.forEach((node) => {
    const size = readSize(node);
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + size.width);
    maxY = Math.max(maxY, node.position.y + size.height);
  });

  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2
  };
}

export function createCanvasGroupFromSelection(
  snapshot: CanvasSnapshot,
  input: {
    title: string;
    nodeIds: string[];
    createId?: () => string;
  }
): CanvasSnapshot {
  const nodeIds = normalizeNodeIds(snapshot, input.nodeIds);
  if (nodeIds.length < 2) {
    return snapshot;
  }

  const group: CanvasGroup = {
    id: input.createId?.() || createCanvasGroupId(),
    title: normalizeTitle(input.title),
    nodeIds,
    edgeIds: getCanvasGroupInternalEdgeIds(snapshot, nodeIds)
  };

  return {
    ...snapshot,
    groups: [...(snapshot.groups || []), group],
    updatedAt: nowIso()
  };
}

export function renameCanvasGroup(snapshot: CanvasSnapshot, groupId: string, title: string): CanvasSnapshot {
  if (!findCanvasGroup(snapshot, groupId)) {
    return snapshot;
  }

  return touchSnapshot({
    ...snapshot,
    groups: (snapshot.groups || []).map((group) =>
      group.id === groupId ? { ...group, title: normalizeTitle(title) } : group
    )
  });
}

export function setCanvasGroupBackground(snapshot: CanvasSnapshot, groupId: string, background: CanvasTextBackground): CanvasSnapshot {
  const group = findCanvasGroup(snapshot, groupId);
  if (!group || !CANVAS_TEXT_BACKGROUNDS.includes(background) || (group.background ?? "default") === background) return snapshot;
  return touchSnapshot({
    ...snapshot,
    groups: (snapshot.groups || []).map(item => item.id === groupId ? { ...item, background } : item)
  });
}

export function moveCanvasGroup(snapshot: CanvasSnapshot, groupId: string, delta: XYPosition): CanvasSnapshot {
  const group = findCanvasGroup(snapshot, groupId);
  if (!group) {
    return snapshot;
  }

  const memberIds = new Set(group.nodeIds);
  return touchSnapshot({
    ...snapshot,
    nodes: snapshot.nodes.map((node) =>
      memberIds.has(node.id)
        ? {
            ...node,
            position: {
              x: node.position.x + delta.x,
              y: node.position.y + delta.y
            }
          }
        : node
    )
  });
}

export function ungroupCanvasGroup(snapshot: CanvasSnapshot, groupId: string): CanvasSnapshot {
  const group = findCanvasGroup(snapshot, groupId);
  if (!group) {
    return snapshot;
  }

  return touchSnapshot({
    ...snapshot,
    groups: (snapshot.groups || []).filter((item) => item.id !== groupId)
  });
}

export function copyCanvasGroup(
  snapshot: CanvasSnapshot,
  groupId: string,
  options: {
    offset?: XYPosition;
    createId?: (kind: CanvasGroupCopyIdKind, sourceId: string) => string;
  } = {}
): CanvasSnapshot {
  const group = findCanvasGroup(snapshot, groupId);
  if (!group) {
    return snapshot;
  }

  const offset = options.offset || defaultCopyOffset;
  const createId = options.createId || ((kind: CanvasGroupCopyIdKind) => createCanvasGroupId().replace("group", kind));
  const memberIds = new Set(group.nodeIds);
  const sourceNodes = snapshot.nodes.filter((node) => memberIds.has(node.id));
  if (sourceNodes.some(node => node.data.artifactReference !== undefined)) return snapshot;
  if (sourceNodes.length === 0) {
    return snapshot;
  }

  const nodeIdMap = new Map<string, string>();
  const copiedNodes: CanvasNode[] = sourceNodes.map((node) => {
    const nextId = createId("node", node.id);
    nodeIdMap.set(node.id, nextId);
    return {
      ...node,
      id: nextId,
      selected: false,
      position: {
        x: node.position.x + offset.x,
        y: node.position.y + offset.y
      }
    };
  });

  const sourceEdgeIds = new Set(getCanvasGroupInternalEdgeIds(snapshot, group.nodeIds));
  const copiedEdges: CanvasEdge[] = snapshot.edges
    .filter((edge) => sourceEdgeIds.has(edge.id) && nodeIdMap.has(edge.source) && nodeIdMap.has(edge.target))
    .map((edge) => ({
      ...edge,
      id: createId("edge", edge.id),
      source: nodeIdMap.get(edge.source) || edge.source,
      target: nodeIdMap.get(edge.target) || edge.target,
      selected: false
    }));

  const copiedGroup: CanvasGroup = {
    ...group,
    id: createId("group", group.id),
    title: `${group.title} copy`,
    nodeIds: copiedNodes.map((node) => node.id),
    edgeIds: copiedEdges.map((edge) => edge.id)
  };

  return touchSnapshot({
    ...snapshot,
    nodes: [...snapshot.nodes, ...copiedNodes],
    edges: [...snapshot.edges, ...copiedEdges],
    groups: [...(snapshot.groups || []), copiedGroup]
  });
}

export function reconcileCanvasGroups(snapshot: CanvasSnapshot): CanvasSnapshot {
  if (!snapshot.groups) {
    return snapshot;
  }

  const existingNodeIds = new Set(snapshot.nodes.map((node) => node.id));
  return touchSnapshot({
    ...snapshot,
    groups: snapshot.groups
      .map((group) => {
        const nodeIds = group.nodeIds.filter((nodeId) => existingNodeIds.has(nodeId));
        return {
          ...group,
          nodeIds,
          edgeIds: getCanvasGroupInternalEdgeIds(snapshot, nodeIds)
        };
      })
      .filter((group) => group.nodeIds.length > 0)
  });
}

export function getCanvasGroupFrame(
  snapshot: CanvasSnapshot,
  group: CanvasGroup | null | undefined
): CanvasGroupFrame | null {
  return createCanvasGroupFrameResolver(snapshot.nodes)(group);
}

type GroupGeometry = { x: number; y: number; width: number; height: number };
const nodeGeometries = new WeakMap<CanvasNode, GroupGeometry>();
function getGroupNodeGeometry(node: CanvasNode): GroupGeometry {
  const cached = nodeGeometries.get(node);
  if (cached) return cached;
  const value = { x: node.position.x, y: node.position.y, ...getCanvasNodeSize(node) };
  nodeGeometries.set(node, value);
  return value;
}
const sameGeometry = (left: GroupGeometry, right: GroupGeometry) => left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height;

/** Keep one resolver per layer. Reverse membership invalidates only groups
 * touched by member geometry; rename, selection, text and array order do not. */
export function createCanvasGroupFrameResolver(nodes: CanvasNode[]) {
  let currentNodes = nodes, currentGroups: readonly CanvasGroup[] | undefined;
  type Entry = { nodeIds: readonly string[]; members: Set<string>; dirty: boolean; frame: CanvasGroupFrame | null };
  const entries = new Map<string, Entry>(), memberships = new Map<string, Set<string>>();
  const unregister = (id: string, entry: Entry) => {
    for (const member of entry.members) {
      const groups = memberships.get(member);
      groups?.delete(id);
      if (!groups?.size) memberships.delete(member);
    }
  };
  const register = (group: CanvasGroup): Entry => {
    const previous = entries.get(group.id);
    if (previous?.nodeIds === group.nodeIds) return previous;
    const members = new Set(group.nodeIds);
    if (previous && previous.members.size === members.size && [...members].every(id => previous.members.has(id))) {
      previous.nodeIds = group.nodeIds;
      return previous;
    }
    if (previous) unregister(group.id, previous);
    for (const id of members) {
      const groups = memberships.get(id);
      if (groups) groups.add(group.id); else memberships.set(id, new Set([group.id]));
    }
    const entry = { nodeIds: group.nodeIds, members, dirty: true, frame: previous?.frame ?? null };
    entries.set(group.id, entry);
    return entry;
  };
  const resolve = (group: CanvasGroup | null | undefined): CanvasGroupFrame | null => {
    if (!group) return null;
    const entry = register(group);
    if (entry.dirty) {
      const byId = getCanvasNodeIndex(currentNodes).nodesById;
      const members = [...entry.members].flatMap(id => { const node = byId.get(id); return node ? [node] : []; });
      entry.frame = getCanvasNodesFrameWithPadding(members, groupFramePadding, getGroupNodeGeometry);
      entry.dirty = false;
    }
    return entry.frame;
  };
  return Object.assign(resolve, { update(nextNodes: CanvasNode[], groups?: readonly CanvasGroup[]) {
    if (groups && currentGroups !== groups) {
      const nextIds = new Set(groups.map(group => group.id));
      for (const [id, entry] of entries) if (!nextIds.has(id)) { unregister(id, entry); entries.delete(id); }
      groups.forEach(register);
      currentGroups = groups;
    }
    if (nextNodes === currentNodes) return;
    // Empty layers build no node index. Geometry checks touch only group members.
    if (memberships.size) {
      const previous = getCanvasNodeIndex(currentNodes).nodesById, next = getCanvasNodeIndex(nextNodes).nodesById;
      for (const [id, groupIds] of memberships) {
        const before = previous.get(id), after = next.get(id);
        if (before === after || before && after && sameGeometry(getGroupNodeGeometry(before), getGroupNodeGeometry(after))) continue;
        for (const groupId of groupIds) entries.get(groupId)!.dirty = true;
      }
    }
    currentNodes = nextNodes;
  } });
}
