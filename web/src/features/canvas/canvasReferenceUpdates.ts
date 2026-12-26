import {
  getCanvasExplicitImageReferenceUrls,
  getCanvasMediaReferenceUrls
} from "./canvasImageReferences";
import { applyCanvasEdgeChanges, getCanvasConnectionMediaUrl } from "./canvasConnections";
import { updateCanvasNodeData } from "./canvasState";
import { replaceCanvasReferenceSlotEntries, resolveCanvasReferenceEntries, resolveCanvasReferenceSlotEntries,
  type CanvasReferenceEntry } from "./canvasReferenceEntries";
import type { CanvasSnapshot } from "./types";

export type CanvasReferenceMediaSlot = {
  key: string;
  mediaType: "image" | "video" | "audio";
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function getStringList(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => normalizeString(item));
}

function incomingSourceIds(snapshot: CanvasSnapshot, targetNodeId: string) {
  return snapshot.edges.filter(edge => edge.target === targetNodeId).map(edge => edge.source);
}

function removeReferenceEdges(
  snapshot: CanvasSnapshot,
  targetNodeId: string,
  sourceNodeIds: string[]
) {
  const sourceNodeIdSet = new Set(sourceNodeIds.filter(Boolean));
  if (sourceNodeIdSet.size === 0) {
    return snapshot;
  }

  const changes = snapshot.edges
    .filter((edge) => edge.target === targetNodeId && sourceNodeIdSet.has(edge.source))
    .map((edge) => ({ id: edge.id, type: "remove" as const }));

  return changes.length > 0 ? applyCanvasEdgeChanges(snapshot, changes) : snapshot;
}

function reorderReferenceEntries(
  entries: CanvasReferenceEntry[],
  orderedUrls: string[]
) {
  const entriesByUrl = new Map<string, CanvasReferenceEntry[]>();
  entries.forEach((entry) => {
    const key = entry.url.toLowerCase();
    const matches = entriesByUrl.get(key) || [];
    matches.push(entry);
    entriesByUrl.set(key, matches);
  });

  const reordered: CanvasReferenceEntry[] = [];
  const used = new Set<CanvasReferenceEntry>();
  getStringList(orderedUrls).forEach((url) => {
    const match = entriesByUrl.get(url.toLowerCase())?.find((entry) => !used.has(entry));
    if (match) {
      reordered.push(match);
      used.add(match);
    }
  });
  entries.forEach((entry) => {
    if (!used.has(entry)) {
      reordered.push(entry);
    }
  });
  return reordered;
}

export function reorderCanvasReferenceImages(
  snapshot: CanvasSnapshot,
  nodeId: string,
  orderedUrls: string[]
): CanvasSnapshot {
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return snapshot;
  }

  const currentUrls = getCanvasExplicitImageReferenceUrls(node.data);
  const currentAssetIds = getStringList(node.data.referenceAssetIds);
  const entries = resolveCanvasReferenceEntries({ urls: currentUrls, assetIds: currentAssetIds,
    nodeIds: getStringList(node.data.referenceNodeIds), nodes: snapshot.nodes, getNodeUrl: getCanvasConnectionMediaUrl,
    preferredNodeIds: incomingSourceIds(snapshot, nodeId) });
  const nextEntries = reorderReferenceEntries(
    entries,
    orderedUrls
  );
  const nextUrls = nextEntries.map((entry) => entry.url);
  const mediaUrl = normalizeString(node.data.mediaUrl);
  const shouldUpdateMediaUrl =
    Boolean(mediaUrl) && currentUrls.some((url) => url.toLowerCase() === mediaUrl.toLowerCase());

  return updateCanvasNodeData(snapshot, nodeId, {
    imageUrls: nextUrls,
    image_urls: nextUrls,
    referenceAssetIds: nextEntries.map((entry) => entry.assetId),
    referenceNodeIds: nextEntries.map((entry) => entry.nodeId),
    referenceImageUrl: nextUrls[0] || "",
    reference_image_url: nextUrls[0] || "",
    ...(shouldUpdateMediaUrl ? { mediaUrl: nextUrls[0] || "" } : {}),
    errorMessage: ""
  });
}

export function reorderCanvasReferenceMedia(
  snapshot: CanvasSnapshot,
  nodeId: string,
  slot: CanvasReferenceMediaSlot,
  mediaSlots: CanvasReferenceMediaSlot[],
  orderedUrls: string[]
): CanvasSnapshot {
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return snapshot;
  }

  const entries = resolveCanvasReferenceSlotEntries(node.data, slot.key, {
    nodes: snapshot.nodes, getNodeUrl: getCanvasConnectionMediaUrl, preferredNodeIds: incomingSourceIds(snapshot, nodeId) });
  const nextEntries = reorderReferenceEntries(
    entries,
    orderedUrls
  );
  const { referenceMediaUrlsBySlot: nextBySlot, referenceMediaAssetIdsBySlot: nextAssetIdsBySlot,
    referenceMediaNodeIdsBySlot: nextNodeIdsBySlot } = replaceCanvasReferenceSlotEntries(node.data, slot.key, nextEntries);
  const nextMediaUrls = getCanvasMediaReferenceUrls(
    {
      ...node.data,
      referenceMediaUrlsBySlot: nextBySlot
    },
    mediaSlots
  );

  return updateCanvasNodeData(snapshot, nodeId, {
    referenceMediaUrlsBySlot: nextBySlot,
    referenceMediaAssetIdsBySlot: nextAssetIdsBySlot,
    referenceMediaNodeIdsBySlot: nextNodeIdsBySlot,
    imageUrls: nextMediaUrls.imageUrls,
    image_urls: nextMediaUrls.imageUrls,
    referenceImageUrl: nextMediaUrls.imageUrls[0] || "",
    reference_image_url: nextMediaUrls.imageUrls[0] || "",
    errorMessage: ""
  });
}

export function removeCanvasReferenceImage(
  snapshot: CanvasSnapshot,
  nodeId: string,
  imageUrl?: string
): CanvasSnapshot {
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return snapshot;
  }

  const targetUrl = normalizeString(imageUrl).toLowerCase();
  const currentUrls = getCanvasExplicitImageReferenceUrls(node.data);
  const currentAssetIds = Array.isArray(node.data.referenceAssetIds)
    ? node.data.referenceAssetIds.map((id) => normalizeString(id))
    : [];
  const currentEntries = resolveCanvasReferenceEntries({ urls: currentUrls, assetIds: currentAssetIds,
    nodeIds: getStringList(node.data.referenceNodeIds), nodes: snapshot.nodes, getNodeUrl: getCanvasConnectionMediaUrl,
    preferredNodeIds: incomingSourceIds(snapshot, nodeId) });
  const removedNodeIds = currentEntries
    .filter((entry) => targetUrl ? entry.url.toLowerCase() === targetUrl : true)
    .map((entry) => entry.nodeId);
  const nextEntries = currentEntries
    .filter((entry) => targetUrl ? entry.url.toLowerCase() !== targetUrl : false);
  const nextUrls = nextEntries.map((entry) => entry.url);
  const nextAssetIds = nextEntries.map((entry) => entry.assetId);
  const nextNodeIds = nextEntries.map((entry) => entry.nodeId);
  const mediaUrl = normalizeString(node.data.mediaUrl);
  const mediaUrlKey = mediaUrl.toLowerCase();
  const shouldClearMediaUrl =
    Boolean(mediaUrl) &&
    (
      (targetUrl ? mediaUrlKey === targetUrl : false) ||
      (!targetUrl && currentUrls.some((item) => item.toLowerCase() === mediaUrlKey))
    );

  return updateCanvasNodeData(removeReferenceEdges(snapshot, nodeId, removedNodeIds), nodeId, {
    imageUrls: nextUrls,
    image_urls: nextUrls,
    referenceAssetIds: nextAssetIds,
    referenceNodeIds: nextNodeIds,
    referenceImageUrl: nextUrls[0] || "",
    reference_image_url: nextUrls[0] || "",
    ...(shouldClearMediaUrl ? { mediaUrl: nextUrls[0] || "" } : {}),
    errorMessage: ""
  });
}

export function removeCanvasReferenceMedia(
  snapshot: CanvasSnapshot,
  nodeId: string,
  slot: CanvasReferenceMediaSlot,
  mediaSlots: CanvasReferenceMediaSlot[],
  mediaUrl?: string
): CanvasSnapshot {
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return snapshot;
  }

  const targetUrl = normalizeString(mediaUrl).toLowerCase();
  const currentEntries = resolveCanvasReferenceSlotEntries(node.data, slot.key, {
    nodes: snapshot.nodes, getNodeUrl: getCanvasConnectionMediaUrl,
    preferredNodeIds: incomingSourceIds(snapshot, nodeId) });
  const removedEntries = currentEntries.filter((entry) => targetUrl ? entry.url.toLowerCase() === targetUrl : true);
  const removedNodeIds = removedEntries.map((entry) => entry.nodeId);
  const nextEntries = currentEntries
    .filter((entry) => targetUrl ? entry.url.toLowerCase() !== targetUrl : false);
  const { referenceMediaUrlsBySlot: nextBySlot, referenceMediaAssetIdsBySlot: nextAssetIdsBySlot,
    referenceMediaNodeIdsBySlot: nextNodeIdsBySlot } = replaceCanvasReferenceSlotEntries(node.data, slot.key, nextEntries);
  // Slot image URLs are mirrored in the direct fields. Remove those mirrors
  // before an empty image slot can fall back to them, preserving independent
  // legacy references and leaving image fallback untouched for audio/video.
  const fallbackImages = slot.mediaType === "image" ? resolveCanvasReferenceEntries({
    urls: getCanvasExplicitImageReferenceUrls(node.data), assetIds: getStringList(node.data.referenceAssetIds),
    nodeIds: getStringList(node.data.referenceNodeIds), nodes: snapshot.nodes, getNodeUrl: getCanvasConnectionMediaUrl,
    preferredNodeIds: incomingSourceIds(snapshot, nodeId)
  }).filter(entry => !removedEntries.some(removed => entry.nodeId && entry.nodeId === removed.nodeId ||
    entry.assetId && entry.assetId === removed.assetId ||
    !(entry.assetId && removed.assetId && entry.assetId !== removed.assetId) &&
    !(entry.nodeId && removed.nodeId && entry.nodeId !== removed.nodeId) &&
    entry.url && entry.url.toLowerCase() === removed.url.toLowerCase())) : null;
  const fallbackUrls = fallbackImages?.map(entry => entry.url) || [];
  const fallbackPatch = fallbackImages ? {
    imageUrls: fallbackUrls, image_urls: fallbackUrls,
    referenceImageUrl: fallbackUrls[0] || "", reference_image_url: fallbackUrls[0] || "",
    ...(node.data.referenceNodeIds?.length ? { referenceNodeIds: fallbackImages.map(entry => entry.nodeId) } : {}),
    ...(node.data.referenceAssetIds?.length ? { referenceAssetIds: fallbackImages.map(entry => entry.assetId) } : {})
  } : {};
  const nextMediaUrls = getCanvasMediaReferenceUrls(
    {
      ...node.data,
      ...fallbackPatch,
      referenceMediaUrlsBySlot: nextBySlot
    },
    mediaSlots
  );

  return updateCanvasNodeData(removeReferenceEdges(snapshot, nodeId, removedNodeIds), nodeId, {
    ...fallbackPatch,
    referenceMediaUrlsBySlot: nextBySlot,
    referenceMediaAssetIdsBySlot: nextAssetIdsBySlot,
    referenceMediaNodeIdsBySlot: nextNodeIdsBySlot,
    imageUrls: nextMediaUrls.imageUrls,
    image_urls: nextMediaUrls.imageUrls,
    referenceImageUrl: nextMediaUrls.imageUrls[0] || "",
    reference_image_url: nextMediaUrls.imageUrls[0] || "",
    errorMessage: ""
  });
}
