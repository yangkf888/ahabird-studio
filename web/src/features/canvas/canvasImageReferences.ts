import type { CanvasNodeData, CanvasSnapshot } from "./types";

import { getCanvasNodeIndex, type CanvasDurationReference } from "./canvasGraphIndex";

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function normalizeStringList(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  return value
    .map((item) => normalizeString(item))
    .filter((item) => {
      const key = item.toLowerCase();
      if (!item || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

export function getCanvasExplicitImageReferenceUrls(data: CanvasNodeData | null | undefined) {
  if (!data) {
    return [];
  }

  return uniqueStrings([
    ...normalizeStringList(data.imageUrls),
    ...normalizeStringList(data.image_urls),
    normalizeString(data.referenceImageUrl),
    normalizeString(data.reference_image_url)
  ]);
}

// A generation target's mediaUrl is its output. Only bound inputs count,
// including saved assets whose preview URLs have not loaded yet.
export function getCanvasImageInputs(data: CanvasNodeData) {
  const urls = getCanvasExplicitImageReferenceUrls(data);
  return { urls, count: Math.max(urls.length, data.referenceAssetIds?.length ?? 0) };
}

/** Legacy source assets may expose only a preview. Never use this fallback for a generation target. */
export function getCanvasImageReferenceUrls(data: CanvasNodeData | null | undefined) {
  if (!data) {
    return [];
  }

  const normalizedExplicitUrls = getCanvasExplicitImageReferenceUrls(data);
  if (normalizedExplicitUrls.length > 0) {
    return normalizedExplicitUrls;
  }

  const mediaUrl = normalizeString(data.mediaUrl);
  const mediaType = normalizeString(data.mediaType || (data.kind === "image" ? "image" : ""));
  if (mediaUrl && mediaType === "image") {
    return [mediaUrl];
  }

  return [];
}

function getCanvasMediaReferencesBySlot(data: CanvasNodeData | null | undefined) {
  const value = data?.referenceMediaUrlsBySlot;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

export function getCanvasReferenceUrlsForSlot(data: CanvasNodeData | null | undefined, slotKey: string) {
  const slotUrls = readCanvasReferenceSlot(getCanvasMediaReferencesBySlot(data), slotKey);
  return normalizeStringList(slotUrls);
}

const referenceSlotAliases: Record<string, readonly string[]> = {
  "configured-frames": ["seedance-first-last-frames", "happyhorse-image-input", "image_urls"],
  "configured-image": ["seedance-reference-images", "happyhorse-reference-images", "happyhorse-image-input", "image_urls"],
  "configured-video": ["seedance-reference-videos", "reference_video_urls"],
  "configured-audio": ["seedance-reference-audios", "reference_audio_urls"]
};
export function getCanvasReferenceSlotKeys(slotKey: string): readonly string[] {
  return [slotKey, ...(referenceSlotAliases[slotKey] ?? [])];
}
function readCanvasReferenceSlot(record: Record<string, unknown>, slotKey: string) {
  if (Object.hasOwn(record, slotKey)) return record[slotKey];
  return (referenceSlotAliases[slotKey] ?? []).flatMap(key => normalizeStringList(record[key]));
}
export function getCanvasReferenceAssetIdsForSlot(data: CanvasNodeData | null | undefined, slotKey: string) {
  return normalizeStringList(readCanvasReferenceSlot(getStringListRecord(data?.referenceMediaAssetIdsBySlot), slotKey));
}

// The Canvas owner merges saved slots in key order and bills each distinct Asset once.
// Temporary preview URLs can be missing or renewed independently of those bindings.
export function getCanvasVideoReferences(data: CanvasNodeData, slots: readonly { key: string; mediaType: string }[], urls: string[]) {
  const keys = slots.filter(slot => slot.mediaType === "video").flatMap(slot => getCanvasReferenceSlotKeys(slot.key)).sort();
  const ids = normalizeStringList(keys.flatMap(key => data.referenceMediaAssetIdsBySlot?.[key] ?? []));
  const assets = ids.length >= urls.length ? ids : normalizeStringList([...ids,
    ...(data.sourceMedia ?? []).filter(item => item.mediaType === "video").map(item => item.assetId)]);
  const references = assets.map(id => `ahabird-asset:${id}`);
  return references.length >= urls.length ? references : urls.map((url, index) => references[index] ?? url);
}

function normalizePositiveDurationSeconds(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function getStringListRecord(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, items]) => [
      key,
      Array.isArray(items) ? items.map(normalizeString) : []
    ])
  );
}

export function getCanvasReferenceDurationSecondsForSlot(
  snapshot: CanvasSnapshot,
  data: CanvasNodeData | null | undefined,
  slotKey: string
) {
  if (!data || !slotKey) {
    return undefined;
  }

  const runtimeDuration = normalizePositiveDurationSeconds(
    data.referenceMediaDurationSecondsBySlot?.[slotKey]
  );
  if (runtimeDuration) {
    return runtimeDuration;
  }

  const nodeIds = getStringListRecord(data.referenceMediaNodeIdsBySlot)[slotKey] || [];
  const assetIds = getStringListRecord(data.referenceMediaAssetIdsBySlot)[slotKey] || [];
  const urls = getCanvasReferenceUrlsForSlot(data, slotKey);
  const index = getCanvasNodeIndex(snapshot.nodes).media;
  let first: CanvasDurationReference | undefined;
  const consider = (candidate: CanvasDurationReference | undefined) => {
    if (candidate && (!first || candidate.order < first.order)) first = candidate;
  };
  for (const id of nodeIds) consider(index.durationByNodeId.get(id));
  for (const id of assetIds) consider(index.durationByAssetId.get(id));
  for (const url of urls) consider(index.durationByUrl.get(url.toLowerCase()));
  return first?.durationSeconds;
}

export function buildCanvasReferenceDurationSecondsBySlot(
  snapshot: CanvasSnapshot,
  data: CanvasNodeData | null | undefined
) {
  if (!data) {
    return {};
  }
  const slotKeys = new Set([
    ...Object.keys(getStringListRecord(data.referenceMediaNodeIdsBySlot)),
    ...Object.keys(getStringListRecord(data.referenceMediaAssetIdsBySlot)),
    ...Object.keys(getCanvasMediaReferencesBySlot(data))
  ]);
  const durations: Record<string, number> = {};
  for (const slotKey of slotKeys) {
    const durationSeconds = getCanvasReferenceDurationSecondsForSlot(snapshot, data, slotKey);
    if (durationSeconds) {
      durations[slotKey] = durationSeconds;
    }
  }
  return durations;
}

function resolveCanvasReferenceOriginalUrl(data: CanvasNodeData | null | undefined) {
  if (!data) {
    return "";
  }
  const source = normalizeString(data.source);
  if (source === "crop" || source === "grid-split" || source === "annotation") {
    return normalizeString(data.downloadUrl || data.mediaUrl);
  }
  return normalizeString(data.downloadUrl || data.sourceUrl || data.mediaUrl);
}

function getCanvasReferenceOriginalUrls(
  snapshot: CanvasSnapshot,
  urls: string[],
  nodeIds: string[],
  targetNodeId = ""
) {
  if (!urls.length) return [];
  // A stage builds references for every node. Share one index per immutable node array.
  const { byId, byUrl } = getCanvasNodeIndex(snapshot.nodes).media;
  return urls.map((url, index) => {
    const sourceNode = byId.get(normalizeString(nodeIds[index])) ||
      byUrl.get(normalizeString(url).toLowerCase())?.find(node => normalizeString(node.id) !== targetNodeId);
    return resolveCanvasReferenceOriginalUrl(sourceNode?.data) || url;
  });
}

export function buildCanvasImageReferenceOriginalUrls(
  snapshot: CanvasSnapshot,
  data: CanvasNodeData | null | undefined,
  targetNodeId = ""
) {
  if (!data) {
    return [];
  }
  return getCanvasReferenceOriginalUrls(
    snapshot,
    getCanvasExplicitImageReferenceUrls(data),
    Array.isArray(data.referenceNodeIds) ? data.referenceNodeIds.map(normalizeString) : [],
    targetNodeId
  );
}

export function buildCanvasReferenceOriginalUrlsBySlot(
  snapshot: CanvasSnapshot,
  data: CanvasNodeData | null | undefined,
  targetNodeId = ""
) {
  if (!data) {
    return {};
  }
  const urlsBySlot = getStringListRecord(data.referenceMediaUrlsBySlot);
  const nodeIdsBySlot = getStringListRecord(data.referenceMediaNodeIdsBySlot);
  return Object.fromEntries(
    Object.entries(urlsBySlot).map(([slotKey, urls]) => [
      slotKey,
      getCanvasReferenceOriginalUrls(snapshot, urls, nodeIdsBySlot[slotKey] || [], targetNodeId)
    ])
  );
}

export function getCanvasMediaReferenceUrls(
  data: CanvasNodeData | null | undefined,
  slots: Array<{ key: string; mediaType: "image" | "video" | "audio" }>
) {
  const byType: Record<"image" | "video" | "audio", string[]> = {
    image: [],
    video: [],
    audio: []
  };

  for (const slot of slots) {
    byType[slot.mediaType].push(...getCanvasReferenceUrlsForSlot(data, slot.key));
  }

  if (byType.image.length === 0) {
    byType.image = getCanvasExplicitImageReferenceUrls(data);
  }

  return {
    imageUrls: uniqueStrings(byType.image),
    videoUrls: uniqueStrings(byType.video),
    audioUrls: uniqueStrings(byType.audio)
  };
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  return values.filter((url) => {
    const key = url.toLowerCase();
    if (!url || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
