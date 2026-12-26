import type { CanvasEdge, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";

export type CanvasDurationReference = Readonly<{ nodeId: string; order: number; durationSeconds: number }>;
export type CanvasMediaReferenceIndex = Readonly<{
  byId: ReadonlyMap<string, CanvasNode>;
  byUrl: ReadonlyMap<string, readonly CanvasNode[]>;
  byAssetId: ReadonlyMap<string, readonly CanvasNode[]>;
  durationByNodeId: ReadonlyMap<string, CanvasDurationReference>;
  durationByAssetId: ReadonlyMap<string, CanvasDurationReference>;
  durationByUrl: ReadonlyMap<string, CanvasDurationReference>;
}>;
export type CanvasNodeIndex = Readonly<{
  nodesById: ReadonlyMap<string, CanvasNode>;
  orderByNode: ReadonlyMap<CanvasNode, number>;
  media: CanvasMediaReferenceIndex;
}>;
export type CanvasEdgeIndex = Readonly<{ incomingEdgesByTarget: ReadonlyMap<string, readonly CanvasEdge[]> }>;

const nodeIndexes = new WeakMap<readonly CanvasNode[], CanvasNodeIndex>();
const edgeIndexes = new WeakMap<readonly CanvasEdge[], CanvasEdgeIndex>();
const normalize = (value: unknown) => String(value || "").trim();
function append(map: Map<string, CanvasNode[]>, key: string, node: CanvasNode) {
  if (!key) return;
  const values = map.get(key);
  if (values) values.push(node); else map.set(key, [node]);
}

/** Shared per immutable node array. Media lookups are lazy so gesture/group
 * geometry never pays for URL, Asset or duration indexing it does not use. */
export function getCanvasNodeIndex(nodes: readonly CanvasNode[]): CanvasNodeIndex {
  const cached = nodeIndexes.get(nodes);
  if (cached) return cached;
  const nodesById = new Map<string, CanvasNode>(), orderByNode = new Map<CanvasNode, number>();
  nodes.forEach((node, order) => { if (!nodesById.has(node.id)) nodesById.set(node.id, node); if (!orderByNode.has(node)) orderByNode.set(node, order); });
  let media: CanvasMediaReferenceIndex | undefined;
  const index: CanvasNodeIndex = { nodesById, orderByNode, get media() {
    if (media) return media;
    const byId = new Map<string, CanvasNode>(), byUrl = new Map<string, CanvasNode[]>(), byAssetId = new Map<string, CanvasNode[]>();
    const durationByNodeId = new Map<string, CanvasDurationReference>(), durationByAssetId = new Map<string, CanvasDurationReference>(),
      durationByUrl = new Map<string, CanvasDurationReference>();
    nodes.forEach((node, order) => {
      const id = normalize(node.id), assetId = normalize(node.data.assetId);
      byId.set(id, node);
      append(byAssetId, assetId, node);
      for (const url of new Set([node.data.mediaUrl, node.data.sourceUrl, node.data.downloadUrl].map(value => normalize(value).toLowerCase()).filter(Boolean))) append(byUrl, url, node);
      const durationSeconds = Number(node.data.durationSeconds);
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
      const value = { nodeId: node.id, order, durationSeconds };
      const url = normalize(node.data.sourceUrl || node.data.downloadUrl || node.data.mediaUrl).toLowerCase();
      // The old scan selected the first positive duration in document order.
      if (!durationByNodeId.has(id)) durationByNodeId.set(id, value);
      if (assetId && !durationByAssetId.has(assetId)) durationByAssetId.set(assetId, value);
      if (url && !durationByUrl.has(url)) durationByUrl.set(url, value);
    });
    media = { byId, byUrl, byAssetId, durationByNodeId, durationByAssetId, durationByUrl };
    return media;
  } };
  nodeIndexes.set(nodes, index);
  return index;
}

/** Preserve incoming edge order; only a changed immutable edge array rebuilds. */
export function getCanvasEdgeIndex(edges: readonly CanvasEdge[]): CanvasEdgeIndex {
  const cached = edgeIndexes.get(edges);
  if (cached) return cached;
  const incomingEdgesByTarget = new Map<string, CanvasEdge[]>();
  for (const edge of edges) {
    const incoming = incomingEdgesByTarget.get(edge.target);
    if (incoming) incoming.push(edge); else incomingEdgesByTarget.set(edge.target, [edge]);
  }
  const index = { incomingEdgesByTarget };
  edgeIndexes.set(edges, index);
  return index;
}

const noEdges: readonly CanvasEdge[] = [];
const noDependencies = Object.freeze({});
type NodeDependency = { id: string; data: CanvasNodeData };
type DependencyEntry = { sources: NodeDependency[]; edges: readonly CanvasEdge[]; token: object };
const dependencyTokens = new WeakMap<CanvasNodeData, Map<string, DependencyEntry>>();
const stringList = (value: unknown): string[] => Array.isArray(value) ? value.map(normalize).filter(Boolean) : [];
const slotValues = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? Object.values(value).flatMap(stringList) : [];

/** Rendering dependencies exclude source position/selection, but include source
 * data, ordered incoming edges, and all matching URL/Asset candidates. This
 * catches late hydration, source deletion and URL/duration winner changes. */
export function getCanvasNodeDependencyToken(snapshot: CanvasSnapshot, node: CanvasNode): object {
  const data = node.data, index = getCanvasNodeIndex(snapshot.nodes);
  const edges = getCanvasEdgeIndex(snapshot.edges).incomingEdgesByTarget.get(node.id) ?? noEdges;
  const sourceMedia = Array.isArray(data.sourceMedia) ? data.sourceMedia.filter(item => item && typeof item === "object") : [];
  const sourceNodeIds = [...stringList(data.referenceNodeIds), ...stringList(data.contextNodeIds),
    ...slotValues(data.referenceMediaNodeIdsBySlot), ...sourceMedia.map(item => normalize(item.nodeId))];
  const assetIds = [...stringList(data.referenceAssetIds), ...slotValues(data.referenceMediaAssetIdsBySlot),
    ...sourceMedia.map(item => normalize(item.assetId)).filter(Boolean)];
  const urls = [...stringList(data.imageUrls), ...stringList(data.image_urls), normalize(data.referenceImageUrl), normalize(data.reference_image_url),
    ...slotValues(data.referenceMediaUrlsBySlot), ...sourceMedia.map(item => normalize(item.url)),
    ...(data.kind === "image" || data.mediaType === "image" ? [normalize(data.mediaUrl)] : [])].filter(Boolean);
  if (!edges.length && !sourceNodeIds.length && !assetIds.length && !urls.length) return noDependencies;
  const sources = new Set<CanvasNode>();
  for (const id of [...edges.map(edge => edge.source), ...sourceNodeIds]) {
    const source = index.nodesById.get(id);
    if (source) sources.add(source);
  }
  if (assetIds.length || urls.length) {
    for (const id of assetIds) for (const source of index.media.byAssetId.get(normalize(id)) ?? []) sources.add(source);
    for (const url of urls) for (const source of index.media.byUrl.get(normalize(url).toLowerCase()) ?? []) sources.add(source);
  }
  const ordered = [...sources].sort((a, b) => index.orderByNode.get(a)! - index.orderByNode.get(b)!)
    .map(source => ({ id: source.id, data: source.data }));
  let entries = dependencyTokens.get(data);
  const previous = entries?.get(node.id);
  if (previous && previous.sources.length === ordered.length && previous.sources.every((source, i) => source.id === ordered[i].id && source.data === ordered[i].data) &&
    previous.edges.length === edges.length && previous.edges.every((edge, i) => edge === edges[i] || edge.id === edges[i].id &&
      edge.source === edges[i].source && edge.target === edges[i].target && edge.sourceHandle === edges[i].sourceHandle &&
      edge.targetHandle === edges[i].targetHandle && edge.data === edges[i].data)) return previous.token;
  if (!entries) { entries = new Map(); dependencyTokens.set(data, entries); }
  const token = Object.freeze({});
  entries.set(node.id, { sources: ordered, edges, token });
  return token;
}
