import { getCanvasNodeIndex } from "./canvasGraphIndex";
import { getCanvasReferenceSlotKeys } from "./canvasImageReferences";
import type { CanvasNode, CanvasNodeData } from "./types";

export type CanvasReferenceEntry = { nodeId: string; assetId: string; url: string };
const text = (value: unknown) => String(value || "").trim();

/** Reference identity/order survives missing or renewed response-only previews.
 * Node-bound lists may include pending nodes whose Asset/URL lists are shorter. */
export function resolveCanvasReferenceEntries({ nodeIds = [], assetIds = [], urls = [], nodes = [], getNodeUrl, preferredNodeIds = [] }: {
  nodeIds?: readonly string[]; assetIds?: readonly string[]; urls?: readonly string[];
  nodes?: readonly CanvasNode[]; getNodeUrl?: (node: CanvasNode) => string;
  preferredNodeIds?: readonly string[];
}): CanvasReferenceEntry[] {
  const media = getCanvasNodeIndex(nodes).media;
  const preferred = new Set(preferredNodeIds);
  const chooseSource = (candidates: readonly CanvasNode[] = []) => candidates.find(node => preferred.has(node.id)) || candidates[0];
  const result: CanvasReferenceEntry[] = [];
  const usedAssetIndices = new Set<number>(), usedUrlIndices = new Set<number>();
  const append = (entry: CanvasReferenceEntry) => {
    if (!entry.nodeId && !entry.assetId && !entry.url) return;
    if (result.some(current => entry.nodeId && current.nodeId === entry.nodeId ||
      entry.assetId && current.assetId === entry.assetId || !entry.nodeId && !entry.assetId && !current.nodeId && !current.assetId && current.url === entry.url)) return;
    result.push(entry);
  };
  nodeIds.forEach((rawNodeId, index) => {
    const nodeId = text(rawNodeId);
    if (!nodeId) return;
    const source = media.byId.get(nodeId);
    const sourceAssetId = text(source?.data.assetId);
    const sourceUrl = source && getNodeUrl ? getNodeUrl(source) : "";
    const matchedAssetIndex = sourceAssetId ? assetIds.indexOf(sourceAssetId) : -1;
    const matchedUrlIndex = sourceUrl ? urls.indexOf(sourceUrl) : -1;
    const assetIndex = matchedAssetIndex >= 0 ? matchedAssetIndex
      : matchedUrlIndex >= 0 && assetIds.length === urls.length ? matchedUrlIndex
      : assetIds.length === nodeIds.length ? index : -1;
    const urlIndex = urls.length === nodeIds.length ? index
      : assetIndex >= 0 && urls.length === assetIds.length ? assetIndex : -1;
    // A stale extra node ID cannot claim the next live source's shorter URL list.
    if (!source && nodes.length > 0 && assetIndex < 0 && urlIndex < 0 && urls.length > 0) return;
    if (assetIndex >= 0) usedAssetIndices.add(assetIndex);
    if (urlIndex >= 0) usedUrlIndices.add(urlIndex);
    append({ nodeId, assetId: sourceAssetId || text(assetIds[assetIndex]),
      url: sourceUrl || text(urls[urlIndex]) });
  });
  assetIds.forEach((rawAssetId, index) => {
    const assetId = text(rawAssetId);
    if (!assetId || usedAssetIndices.has(index)) return;
    const source = chooseSource(media.byAssetId.get(assetId));
    const urlIndex = urls.length === assetIds.length ? index : -1;
    if (urlIndex >= 0) usedUrlIndices.add(urlIndex);
    append({ nodeId: source?.id || "", assetId,
      url: source && getNodeUrl ? getNodeUrl(source) || text(urls[urlIndex]) : text(urls[urlIndex]) });
  });
  urls.forEach((rawUrl, index) => {
    const url = text(rawUrl);
    if (!url || usedUrlIndices.has(index)) return;
    const source = chooseSource(media.byUrl.get(url.toLowerCase()));
    append({ nodeId: source?.id || "", assetId: text(source?.data.assetId), url });
  });
  return result;
}

export function upsertCanvasReferenceEntry(entries: CanvasReferenceEntry[], incoming: CanvasReferenceEntry) {
  const index = entries.findIndex(entry => incoming.nodeId && entry.nodeId === incoming.nodeId ||
    incoming.assetId && entry.assetId === incoming.assetId || !entry.nodeId && !incoming.nodeId &&
    !entry.assetId && !incoming.assetId && entry.url && entry.url === incoming.url);
  return index < 0 ? [...entries, incoming]
    : entries.map((entry, position) => position === index ? incoming : entry);
}

/** Existing slot aliases and the current slot share one ordered input list. */
export function resolveCanvasReferenceSlotEntries(data: CanvasNodeData, slotKey: string,
  options: Pick<Parameters<typeof resolveCanvasReferenceEntries>[0], "nodes" | "getNodeUrl" | "preferredNodeIds"> = {}) {
  let entries: CanvasReferenceEntry[] = [];
  // Mention numbering and server input preparation consume sorted slot keys.
  for (const key of [...getCanvasReferenceSlotKeys(slotKey)].sort()) {
    for (const entry of resolveCanvasReferenceEntries({ nodeIds: data.referenceMediaNodeIdsBySlot?.[key],
      assetIds: data.referenceMediaAssetIdsBySlot?.[key], urls: data.referenceMediaUrlsBySlot?.[key], ...options })) {
      if (!entries.some(current => current.nodeId && current.nodeId === entry.nodeId || current.assetId && current.assetId === entry.assetId))
        entries = upsertCanvasReferenceEntry(entries, entry);
    }
  }
  return entries;
}

/** Move aliases into the current slot atomically so later edits cannot revive them. */
export function replaceCanvasReferenceSlotEntries(data: CanvasNodeData, slotKey: string, entries: CanvasReferenceEntry[]) {
  const aliases = new Set(getCanvasReferenceSlotKeys(slotKey));
  const replace = (record: Record<string, string[]> | undefined, values: string[]) => ({
    ...Object.fromEntries(Object.entries(record || {}).filter(([key]) => !aliases.has(key))), [slotKey]: values
  });
  return {
    referenceMediaUrlsBySlot: replace(data.referenceMediaUrlsBySlot, entries.map(entry => entry.url)),
    referenceMediaAssetIdsBySlot: replace(data.referenceMediaAssetIdsBySlot, entries.map(entry => entry.assetId)),
    referenceMediaNodeIdsBySlot: replace(data.referenceMediaNodeIdsBySlot, entries.map(entry => entry.nodeId))
  };
}
