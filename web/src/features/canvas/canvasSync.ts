import { getCanvasExplicitImageReferenceUrls } from "./canvasImageReferences";
import { buildCanvasNodeInputFromAsset, type CanvasAssetSelection } from "./hooks/useCanvasAssetActions";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import { normalizeCanvasTaskErrorMessage } from "./canvasTaskErrors";
import { canvasMediaPreviewPatch } from "./canvasMediaPreview";
import { canvasGenerationOutputReset } from "./canvasNodeGeneration";
import { getTaskDownloadUrl, getTaskError, getTaskPreviewUrl, getTaskSourceUrl } from "../tasks/utils";
import type { WorkspaceTask } from "../tasks/types";
import type { AssetItem } from "../assets/types";
import type { CanvasMediaType, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";

export type CanvasSyncedTask = WorkspaceTask & {
  canvasDocumentId?: string | null;
  canvasNodeId?: string | null;
};

function getCanvasTaskId(task: CanvasSyncedTask): string {
  return String(task.taskId || task.id || "").trim();
}

function getCanvasTaskNodeId(task: CanvasSyncedTask): string {
  return String(task.canvasNodeId || "").trim();
}

function getCanvasTaskMediaId(task: CanvasSyncedTask): string {
  return String(task.mediaId || task.media_id || task.media?.mediaId || "").trim();
}

function getCanvasTaskAssetId(task: CanvasSyncedTask): string {
  return String(
    task.assetId ||
      task.asset_id ||
      task.media?.assetId ||
      task.media?.asset_id ||
      getCanvasTaskMediaId(task) ||
      ""
  ).trim();
}

function getCanvasTaskCreatedTime(task: CanvasSyncedTask): number {
  const createdAt = new Date(String(task.createdAt || "")).getTime();
  return Number.isFinite(createdAt) ? createdAt : 0;
}

function shouldPreferCanvasTask(candidate: CanvasSyncedTask, current: CanvasSyncedTask | undefined): boolean {
  if (!current) {
    return true;
  }
  const candidateCreatedAt = getCanvasTaskCreatedTime(candidate);
  const currentCreatedAt = getCanvasTaskCreatedTime(current);
  if (candidateCreatedAt && currentCreatedAt && candidateCreatedAt !== currentCreatedAt) {
    return candidateCreatedAt > currentCreatedAt;
  }
  return false;
}

function isCanvasAssetMediaNode(data: CanvasNodeData | null | undefined): boolean {
  if (!data) {
    return false;
  }
  const kind = String(data.kind || "").trim();
  if (kind !== "image" && kind !== "video" && kind !== "audio") {
    return false;
  }
  const assetId = String(data.assetId || "").trim();
  if (!assetId) {
    return false;
  }
  const durableId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
  const taskId = String(data.taskId || "").trim();
  const mediaId = String(data.mediaId || data.media_id || "").trim();
  // Editable generation nodes retain their input prompt, but their completed
  // Task/Media/Asset identity is also a valid source for renewing the preview.
  if ([assetId, taskId, mediaId].every(id => durableId.test(id))) {
    return !["queued", "running"].includes(String(data.status));
  }
  const source = String(data.source || "").trim();
  if (source === "narrative-subject" && durableId.test(assetId) && !taskId) {
    return !["queued", "running"].includes(String(data.status));
  }
  if (data.canvasRole === "output") return true;
  // Asset-picker references retain the Asset's generated provenance, even
  // though the node itself is not an editable generation task.
  if (data.canvasRole === "reference" && !taskId &&
    (source === "canvas" || (source === "generated" && durableId.test(assetId)))) {
    return !["queued", "running"].includes(String(data.status));
  }
  if (source === "asset" || source === "upload" || source === "uploaded") {
    return true;
  }
  if (source === "generated" || source === "canvas") {
    return false;
  }

  return !String(data.prompt || "").trim() && !String(data.taskId || "").trim();
}

function normalizeCanvasTaskStatus(task: CanvasSyncedTask): CanvasNodeData["status"] {
  const status = String(task.statusNormalized || task.status || "").trim().toLowerCase();
  if (["success", "succeeded", "completed", "done"].includes(status)) {
    return "success";
  }
  if (["failed", "fail", "error", "canceled", "cancelled"].includes(status)) {
    return "failed";
  }
  if (["queued", "pending", "waiting"].includes(status)) {
    return "queued";
  }
  return "running";
}

function normalizeCanvasTaskProgress(value: unknown): number | undefined {
  const progress = Number(value);
  if (!Number.isFinite(progress)) {
    return undefined;
  }
  return Math.min(100, Math.max(0, Math.round(progress)));
}

export function isActiveCanvasRemoteTaskNode(data: CanvasNodeData): boolean {
  const status = String(data.status || "").trim();
  return data.kind !== "text" &&
    Boolean(String(data.taskId || "").trim()) &&
    ["queued", "running"].includes(status);
}

export function getCanvasRemoteTaskRefreshKey(documentId: string | null | undefined, snapshot: CanvasSnapshot): string {
  const taskIds = snapshot.nodes
    .filter((node) => node.data.kind !== "text")
    .map((node) => String(node.data.taskId || "").trim())
    .filter(Boolean)
    .sort();

  if (!documentId || taskIds.length === 0) {
    return "";
  }

  return `${documentId}:${taskIds.join(",")}`;
}

function normalizeCanvasUrlKey(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

function setCanvasUrlReplacement(
  replacements: Map<string, string>,
  from: unknown,
  to: unknown
) {
  const fromUrl = String(from || "").trim();
  const toUrl = String(to || "").trim();
  if (!fromUrl || !toUrl || fromUrl === toUrl) {
    return;
  }
  replacements.set(normalizeCanvasUrlKey(fromUrl), toUrl);
}

function replaceCanvasReferenceUrl(value: unknown, replacements: Map<string, string>): string {
  const url = String(value || "").trim();
  return replacements.get(normalizeCanvasUrlKey(url)) || url;
}

function replaceCanvasReferenceUrlList(value: unknown, replacements: Map<string, string>): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  return value
    .map((item) => replaceCanvasReferenceUrl(item, replacements))
    .filter((url) => {
      const key = normalizeCanvasUrlKey(url);
      if (!url || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function replaceCanvasReferenceUrlRecord(
  value: unknown,
  replacements: Map<string, string>
): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([key, urls]) => [key, replaceCanvasReferenceUrlList(urls, replacements)] as const)
      .filter(([, urls]) => urls.length > 0)
  );
}

function replaceCanvasNodeReferenceUrls(
  data: CanvasNodeData,
  replacements: Map<string, string>
): Partial<CanvasNodeData> {
  const patch: Partial<CanvasNodeData> = {};
  const imageUrls = replaceCanvasReferenceUrlList(data.imageUrls, replacements);
  const image_urls = replaceCanvasReferenceUrlList(data.image_urls, replacements);
  const referenceImageUrl = replaceCanvasReferenceUrl(data.referenceImageUrl, replacements);
  const reference_image_url = replaceCanvasReferenceUrl(data.reference_image_url, replacements);
  const referenceMediaUrlsBySlot = replaceCanvasReferenceUrlRecord(data.referenceMediaUrlsBySlot, replacements);

  if (imageUrls.length > 0 && JSON.stringify(imageUrls) !== JSON.stringify(data.imageUrls || [])) {
    patch.imageUrls = imageUrls;
  }
  if (image_urls.length > 0 && JSON.stringify(image_urls) !== JSON.stringify(data.image_urls || [])) {
    patch.image_urls = image_urls;
  }
  if (referenceImageUrl && referenceImageUrl !== String(data.referenceImageUrl || "").trim()) {
    patch.referenceImageUrl = referenceImageUrl;
  }
  if (reference_image_url && reference_image_url !== String(data.reference_image_url || "").trim()) {
    patch.reference_image_url = reference_image_url;
  }
  if (
    Object.keys(referenceMediaUrlsBySlot).length > 0 &&
    JSON.stringify(referenceMediaUrlsBySlot) !== JSON.stringify(data.referenceMediaUrlsBySlot || {})
  ) {
    patch.referenceMediaUrlsBySlot = referenceMediaUrlsBySlot;
  }

  return patch;
}

function normalizeCanvasStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => String(item || "").trim()).filter(Boolean);
}

function normalizeCanvasStringRecord(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .map(([key, items]) => [key, normalizeCanvasStringList(items)] as const)
      .filter(([, items]) => items.length > 0)
  );
}

function replaceCanvasReferencesForSourceNode(
  data: CanvasNodeData,
  sourceNodeId: string,
  asset: CanvasAssetSelection,
  previousAssetId?: string
): Partial<CanvasNodeData> {
  const mediaUrl = String(asset.url || asset.publicUrl || asset.thumbnailUrl || "").trim();
  const assetId = String(asset.assetId || asset.id || "").trim();
  if (!mediaUrl && !assetId) return {};
  // Bind the replacement independently of its preview. Compact Asset lists
  // can omit pending sources, so prefer the old identity over a guessed index.
  const replaceIds = (nodes: string[], ids: string[]) => {
    if (nodes.length !== ids.length && previousAssetId && ids.includes(previousAssetId)) {
      return ids.map(id => id === previousAssetId ? assetId : id).filter(Boolean);
    }
    return nodes.map((nodeId, index) => nodeId === sourceNodeId ? assetId : ids[index]).filter(Boolean);
  };
  const replaceUrls = (nodes: string[], urls: string[]) => {
    const next = nodes.map((nodeId, index) => nodeId === sourceNodeId ? mediaUrl : urls[index]);
    return next.every(Boolean) ? next : [];
  };
  const mediaType: CanvasMediaType = asset.type === "video" || asset.type === "audio" ? asset.type : "image";
  const title = String(asset.title || asset.originalName || "").trim();
  const patch: Partial<CanvasNodeData> = {};
  const referenceNodeIds = normalizeCanvasStringList(data.referenceNodeIds);
  if (referenceNodeIds.includes(sourceNodeId)) {
    const imageUrls = normalizeCanvasStringList(data.imageUrls).length > 0
      ? normalizeCanvasStringList(data.imageUrls)
      : normalizeCanvasStringList(data.image_urls);
    const referenceAssetIds = normalizeCanvasStringList(data.referenceAssetIds);
    const nextImageUrls = replaceUrls(referenceNodeIds, imageUrls);
    patch.imageUrls = nextImageUrls;
    patch.image_urls = nextImageUrls;
    patch.referenceImageUrl = nextImageUrls[0] || "";
    patch.reference_image_url = nextImageUrls[0] || "";
    patch.referenceAssetIds = replaceIds(referenceNodeIds, referenceAssetIds);
  }

  const referenceMediaNodeIdsBySlot = normalizeCanvasStringRecord(data.referenceMediaNodeIdsBySlot);
  if (Object.keys(referenceMediaNodeIdsBySlot).length > 0) {
    const currentUrlsBySlot = normalizeCanvasStringRecord(data.referenceMediaUrlsBySlot);
    const currentAssetIdsBySlot = normalizeCanvasStringRecord(data.referenceMediaAssetIdsBySlot);
    for (const [slot, nodeIds] of Object.entries(referenceMediaNodeIdsBySlot)) {
      if (!nodeIds.includes(sourceNodeId)) continue;
      patch.referenceMediaUrlsBySlot ??= { ...data.referenceMediaUrlsBySlot };
      patch.referenceMediaAssetIdsBySlot ??= { ...data.referenceMediaAssetIdsBySlot };
      patch.referenceMediaUrlsBySlot[slot] = replaceUrls(nodeIds, currentUrlsBySlot[slot] || []);
      patch.referenceMediaAssetIdsBySlot[slot] = replaceIds(nodeIds, currentAssetIdsBySlot[slot] || []);
    }
  }

  if (Array.isArray(data.sourceMedia)) {
    const nextSourceMedia = data.sourceMedia.map((item) =>
      String(item?.nodeId || "").trim() === sourceNodeId
        ? {
            ...item,
            mediaType,
            url: mediaUrl,
            ...(assetId ? { assetId } : {}),
            ...(title ? { title } : {})
          }
        : item
    );
    if (JSON.stringify(nextSourceMedia) !== JSON.stringify(data.sourceMedia)) {
      patch.sourceMedia = nextSourceMedia;
      patch.sourceMediaNodeIds = nextSourceMedia.map((item) => item.nodeId).filter(Boolean);
    }
  }

  return patch;
}

export function replaceCanvasMediaNodeWithAsset(
  snapshot: CanvasSnapshot,
  nodeId: string,
  asset: CanvasAssetSelection,
  catalog: CanvasCatalog = defaultCanvasCatalog
): CanvasSnapshot {
  const node = snapshot.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return snapshot;
  }

  const input = buildCanvasNodeInputFromAsset(asset, catalog);
  const nextTitle = node.data.titleEdited === true ? node.data.title : input.title;
  const inputData = input.data || {};
  const nextMediaUrl = String(inputData.mediaUrl || "").trim();
  const replacements = new Map<string, string>();
  setCanvasUrlReplacement(replacements, node.data.mediaUrl, nextMediaUrl);
  setCanvasUrlReplacement(replacements, node.data.sourceUrl, nextMediaUrl);
  setCanvasUrlReplacement(replacements, node.data.downloadUrl, nextMediaUrl);

  return {
    ...snapshot,
    nodes: snapshot.nodes.map((item) => {
      if (item.id === nodeId) {
        return {
          ...item,
          type: input.kind,
          data: {
            ...item.data,
            ...canvasGenerationOutputReset,
            ...inputData,
            kind: input.kind,
            title: nextTitle,
            status: nextMediaUrl ? "success" : "idle",
            progress: nextMediaUrl ? 100 : undefined,
            errorMessage: ""
          }
        };
      }

      const urlPatch = replacements.size > 0 ? replaceCanvasNodeReferenceUrls(item.data, replacements) : {};
      const sourcePatch = replaceCanvasReferencesForSourceNode(item.data, nodeId, {
        ...asset,
        title: nextTitle,
        url: nextMediaUrl || asset.url
      }, node.data.assetId);
      return Object.keys(urlPatch).length > 0 || Object.keys(sourcePatch).length > 0
        ? {
            ...item,
            data: {
              ...item.data,
              ...urlPatch,
              ...sourcePatch,
              errorMessage: ""
            }
          }
        : item;
    }),
    updatedAt: new Date().toISOString()
  };
}

function getCanvasReferenceMediaAssetIds(data: CanvasNodeData | null | undefined): string[] {
  const value = data?.referenceMediaAssetIdsBySlot;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }
  return Object.values(value)
    .flatMap((ids) => Array.isArray(ids) ? ids : [])
    .map((id) => String(id || "").trim())
    .filter(Boolean);
}

export function getCanvasReferenceAssetIds(data: CanvasNodeData | null | undefined): string[] {
  if (!data) {
    return [];
  }
  const ids = Array.isArray(data.referenceAssetIds) ? data.referenceAssetIds : [];
  const fallbackAssetId = String(data.assetId || "").trim();
  return Array.from(new Set([
    ...ids.map((id) => String(id || "").trim()).filter(Boolean),
    ...getCanvasReferenceMediaAssetIds(data),
    ...(fallbackAssetId ? [fallbackAssetId] : [])
  ]));
}

function getCanvasReferenceMediaUrlCount(data: CanvasNodeData | null | undefined): number {
  const value = data?.referenceMediaUrlsBySlot;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return 0;
  }
  return Object.values(value)
    .flatMap((urls) => Array.isArray(urls) ? urls : [])
    .map((url) => String(url || "").trim())
    .filter(Boolean)
    .length;
}

export function getCanvasReferenceAssetRefreshKey(documentId: string | null | undefined, snapshot: CanvasSnapshot): string {
  const assetIds = snapshot.nodes
    .filter((node) =>
      isCanvasAssetMediaNode(node.data) ||
      getCanvasExplicitImageReferenceUrls(node.data).length > 0 ||
      getCanvasReferenceMediaUrlCount(node.data) > 0
    )
    .flatMap((node) => getCanvasReferenceAssetIds(node.data))
    .filter(Boolean)
    .sort();

  if (!documentId || assetIds.length === 0) {
    return "";
  }

  return `${documentId}:${Array.from(new Set(assetIds)).join(",")}`;
}

function getCanvasAssetPreviewUrl(asset: AssetItem): string {
  return String(asset.publicUrl || asset.thumbnailUrl || "").trim();
}

function getCanvasReferenceMediaAssetIdByUrl(data: CanvasNodeData): Map<string, string> {
  const urlsBySlot = data.referenceMediaUrlsBySlot;
  const idsBySlot = data.referenceMediaAssetIdsBySlot;
  const assetIdByUrl = new Map<string, string>();
  if (
    !urlsBySlot ||
    typeof urlsBySlot !== "object" ||
    Array.isArray(urlsBySlot) ||
    !idsBySlot ||
    typeof idsBySlot !== "object" ||
    Array.isArray(idsBySlot)
  ) {
    return assetIdByUrl;
  }

  Object.entries(urlsBySlot).forEach(([slotKey, urls]) => {
    const assetIds = idsBySlot[slotKey];
    if (!Array.isArray(urls) || !Array.isArray(assetIds)) {
      return;
    }
    urls.forEach((url, index) => {
      const normalizedUrl = String(url || "").trim();
      const assetId = String(assetIds[index] || "").trim();
      if (normalizedUrl && assetId) {
        assetIdByUrl.set(normalizeCanvasUrlKey(normalizedUrl), assetId);
      }
    });
  });

  return assetIdByUrl;
}

function refreshCanvasReferenceMediaUrlsBySlot(
  data: CanvasNodeData,
  assetUrlById: Map<string, string>,
  nodeById: Map<string, CanvasNode>
): Record<string, string[]> | null {
  const urlsBySlot = data.referenceMediaUrlsBySlot;
  const idsBySlot = normalizeCanvasStringRecord(data.referenceMediaAssetIdsBySlot);
  const nodeIdsBySlot = normalizeCanvasStringRecord(data.referenceMediaNodeIdsBySlot);
  const slots = [...new Set([...Object.keys(idsBySlot), ...Object.keys(nodeIdsBySlot)])];
  if (!slots.length) return null;

  let changed = false;
  const nextBySlot: Record<string, string[]> = { ...urlsBySlot };
  slots.forEach(slotKey => {
    const assetIds = idsBySlot[slotKey] || [];
    const urls = urlsBySlot?.[slotKey] || [];
    const sourceNodes = (nodeIdsBySlot[slotKey] || []).map(id => nodeById.get(id));
    const nodeUrls = sourceNodes.some(Boolean) ? sourceNodes.map(source => source && (assetUrlById.get(String(source.data.assetId || "")) ||
      String(source.data.mediaUrl || source.data.downloadUrl || "").trim()) || "") : null;
    const resolved = assetIds.map(id => assetUrlById.get(id) || "");
    // Never compress a partially resolved list: URL indices must match the
    // admitted Asset order, including during independent preview requests.
    const nextUrls = nodeUrls ? nodeUrls.every(Boolean) ? nodeUrls : [] : resolved.length > 0 && resolved.every(Boolean) ? resolved : urls
      .map((url, index) => {
        const currentUrl = String(url || "").trim();
        const assetId = Array.isArray(assetIds) ? String(assetIds[index] || "").trim() : "";
        const nextUrl = assetUrlById.get(assetId) || currentUrl;
        return nextUrl;
      })
      .filter(Boolean);
    if (JSON.stringify(nextUrls) !== JSON.stringify(urls)) changed = true;
    if (nextUrls.length > 0 || nodeUrls) {
      nextBySlot[slotKey] = nextUrls;
    }
  });

  return changed ? nextBySlot : null;
}

export function hydrateCanvasCachedReferencePreviews(snapshot: CanvasSnapshot): CanvasSnapshot {
  const assets = snapshot.nodes.filter(node => isCanvasAssetMediaNode(node.data)).flatMap(node => {
    const url = String(node.data.mediaUrl || node.data.downloadUrl || "").trim();
    return url ? [{ id: String(node.data.assetId), type: String(node.data.mediaType || node.data.kind), publicUrl: url,
      thumbnailUrl: node.data.thumbnailUrl, thumbnailWidth: node.data.thumbnailWidth, thumbnailHeight: node.data.thumbnailHeight,
      posterUrl: node.data.posterUrl, previewVariants: node.data.previewVariants,
      playbackUrl: node.data.playbackSourceUrl === url ? node.data.playbackUrl : undefined }] : [];
  });
  return applyCanvasAssetReferenceUpdates(snapshot, assets);
}

export function applyCanvasAssetReferenceUpdates(snapshot: CanvasSnapshot, assets: AssetItem[],
  options: { referenceAssets?: readonly AssetItem[] } = {}): CanvasSnapshot {
  const assetUrlById = new Map<string, string>();
  const assetById = new Map(assets.map(asset => [asset.id, asset]));
  assets.forEach((asset) => {
    const id = String(asset.id || "").trim();
    const url = getCanvasAssetPreviewUrl(asset);
    if (id && url) {
      assetUrlById.set(id, url);
    }
  });
  const referenceUrlById = options.referenceAssets ? new Map(options.referenceAssets.flatMap(asset => {
    const url = getCanvasAssetPreviewUrl(asset); return url ? [[asset.id, url] as const] : [];
  })) : assetUrlById;
  if (options.referenceAssets) {
    // Progressive responses can fill ID-only reference slots together. Cached
    // reference URLs cannot roll back a newer displayed source or its thumbnail.
    for (const node of snapshot.nodes) {
      const id = String(node.data.assetId || "").trim(), url = String(node.data.mediaUrl || node.data.downloadUrl || "").trim();
      if (id && url && referenceUrlById.has(id)) referenceUrlById.set(id, url);
    }
    for (const [id, url] of assetUrlById) referenceUrlById.set(id, url);
  }
  if (referenceUrlById.size === 0 && !snapshot.nodes.some(node => node.data.referenceNodeIds?.length ||
    Object.values(node.data.referenceMediaNodeIdsBySlot || {}).some(ids => ids.length))) {
    return snapshot;
  }

  const nodeById = new Map(snapshot.nodes.map(node => [node.id, node]));

  let changed = false;
  const nodes = snapshot.nodes.map((node) => {
    const explicitUrls = getCanvasExplicitImageReferenceUrls(node.data);
    const nextReferenceMediaUrlsBySlot = refreshCanvasReferenceMediaUrlsBySlot(node.data, referenceUrlById, nodeById);
    const nodeAssetId = String(node.data.assetId || "").trim();
    const nextPrimaryMediaUrl = isCanvasAssetMediaNode(node.data)
      ? assetUrlById.get(nodeAssetId) || ""
      : "";
    const nodeSource = String(node.data.source || "").trim();
    const preserveSourceImageLineage =
      nodeSource === "crop" || nodeSource === "grid-split" || nodeSource === "annotation";
    const sourceAsset = nextPrimaryMediaUrl ? assetById.get(nodeAssetId) : undefined;
    const previewPatch = sourceAsset ? Object.fromEntries(Object.entries(canvasMediaPreviewPatch(sourceAsset, nextPrimaryMediaUrl,
      node.data.mediaType ?? (node.data.kind === "video" || node.data.kind === "audio" ? node.data.kind : "image")))
      .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(node.data[key]))) : {};
    const primaryMediaPatch =
      nextPrimaryMediaUrl && nextPrimaryMediaUrl !== String(node.data.mediaUrl || "").trim()
        ? {
            mediaUrl: nextPrimaryMediaUrl,
            downloadUrl: nextPrimaryMediaUrl,
            ...(preserveSourceImageLineage ? {} : { sourceUrl: nextPrimaryMediaUrl })
          }
        : {};
    const referenceAssetIds = Array.isArray(node.data.referenceAssetIds)
      ? node.data.referenceAssetIds.map((id) => String(id || "").trim())
      : [];
    const mediaAssetIdByUrl = getCanvasReferenceMediaAssetIdByUrl(node.data);
    const referenceNodeIds = normalizeCanvasStringList(node.data.referenceNodeIds);
    const sourceNodes = referenceNodeIds.map(id => nodeById.get(id));
    const hasNodeReferences = referenceNodeIds.length > 0 && sourceNodes.some(Boolean);
    const sourceUrls = sourceNodes.map(source => source && (referenceUrlById.get(String(source.data.assetId || "")) ||
      String(source.data.mediaUrl || source.data.downloadUrl || "").trim()) || "");
    const resolved = referenceAssetIds.map(id => referenceUrlById.get(id) || "");
    // Node references own their ordering. Pending nodes leave the entire input
    // strip unhydrated rather than letting a compressed Asset list shift N.
    const nextUrls = hasNodeReferences ? sourceUrls.every(Boolean) ? sourceUrls.filter((_url, index) => sourceNodes[index]?.type === "image") : []
      : resolved.length > 0 && resolved.every(Boolean) ? resolved : explicitUrls.map((url, index) => {
      const assetId = referenceAssetIds[index] || mediaAssetIdByUrl.get(normalizeCanvasUrlKey(url)) || "";
      return referenceUrlById.get(assetId) || url;
    });

    if (
      JSON.stringify(nextUrls) === JSON.stringify(explicitUrls) &&
      !nextReferenceMediaUrlsBySlot &&
      Object.keys(primaryMediaPatch).length === 0 && Object.keys(previewPatch).length === 0
    ) {
      return node;
    }

    changed = true;
    const imageUrlPatch = nextUrls.length > 0 || hasNodeReferences
      ? {
          imageUrls: nextUrls,
          image_urls: nextUrls,
          referenceImageUrl: nextUrls[0] || "",
          reference_image_url: nextUrls[0] || ""
        }
      : {};
    return {
      ...node,
      data: {
        ...node.data,
        ...primaryMediaPatch,
        ...previewPatch,
        ...imageUrlPatch,
        ...(nextReferenceMediaUrlsBySlot ? { referenceMediaUrlsBySlot: nextReferenceMediaUrlsBySlot } : {})
      }
    };
  });

  return changed ? { ...snapshot, nodes, updatedAt: new Date().toISOString() } : snapshot;
}

export function buildCanvasTaskNodePatch(
  task: CanvasSyncedTask,
  fallback: CanvasNodeData,
  catalog?: CanvasCatalog,
): Partial<CanvasNodeData> {
  const status = normalizeCanvasTaskStatus(task);
  // Signed views can arrive out of order. Keep the editable image node on the
  // same delivery as the generation owner while its preview is being signed.
  const images = fallback.kind === "image" ? task.mediaItems?.filter(item => item.type === "image" && item.status === "available") : null;
  const primary = images && images.length > 1 ? images[0] : undefined;
  const mediaTask = primary ? { media: primary } : task;
  const mediaUrl = getTaskPreviewUrl(mediaTask);
  const downloadUrl = getTaskDownloadUrl(mediaTask);
  const sourceUrl = getTaskSourceUrl(mediaTask);
  const mediaId = primary ? primary.mediaId || primary.id : getCanvasTaskMediaId(task);
  const assetId = primary ? primary.assetId : getCanvasTaskAssetId(task);
  const progress = normalizeCanvasTaskProgress(task.progress);
  const savingResult = task.publicStatus === "media_processing";
  const rawErrorMessage = getTaskError(task) || fallback.errorMessage || "";
  const model = String(task.model || fallback.model || "").trim();
  const providerId = String(task.provider || fallback.providerId || "").trim();
  const credentialLabel = String(task.credentialLabel || fallback.credentialLabel || "").trim();
  const nextData: Partial<CanvasNodeData> = {
    status,
    taskId: getCanvasTaskId(task) || fallback.taskId,
    progress: savingResult ? undefined : progress ?? (status === "success" ? 100 : fallback.progress),
    progressLabel: savingResult ? (catalog ?? defaultCanvasCatalog).mediaNode.status.savingResult : undefined,
    errorMessage: status === "failed" ? normalizeCanvasTaskErrorMessage(task.type, rawErrorMessage, fallback, catalog) : ""
  };

  if (model) {
    nextData.model = model;
  }
  if (providerId) {
    nextData.providerId = providerId;
  }
  if (credentialLabel) {
    nextData.credentialLabel = credentialLabel;
  }

  if (mediaUrl) {
    nextData.mediaUrl = mediaUrl;
    nextData.mediaType = fallback.mediaType || "image";
    nextData.completedAt = status === "success"
      ? String(fallback.completedAt || "").trim() || new Date().toISOString()
      : fallback.completedAt;
  }
  if (downloadUrl) {
    nextData.downloadUrl = downloadUrl;
  }
  if (sourceUrl) {
    nextData.sourceUrl = sourceUrl;
  }
  if (mediaId) {
    nextData.mediaId = mediaId;
    nextData.media_id = mediaId;
  }
  if (assetId) {
    nextData.assetId = assetId;
  }

  return nextData;
}

export type ApplyCanvasTaskUpdateOptions = {
  preserveCompletedMedia?: boolean;
  catalog?: CanvasCatalog;
  redactPrivateRouting?: boolean;
};

export function applyCanvasTaskUpdates(
  snapshot: CanvasSnapshot,
  tasks: CanvasSyncedTask[],
  options: ApplyCanvasTaskUpdateOptions = {}
): CanvasSnapshot {
  const taskByNodeId = new Map<string, CanvasSyncedTask>();
  const taskByTaskId = new Map<string, CanvasSyncedTask>();
  tasks.forEach((task) => {
    const taskId = getCanvasTaskId(task);
    const nodeId = getCanvasTaskNodeId(task);
    if (nodeId) {
      const currentTask = taskByNodeId.get(nodeId);
      if (shouldPreferCanvasTask(task, currentTask)) {
        taskByNodeId.set(nodeId, task);
      }
    }
    if (taskId) {
      taskByTaskId.set(taskId, task);
    }
  });

  let changed = false;
  const replacements = new Map<string, string>();
  let nodes = snapshot.nodes.map((node) => {
    if (node.data.kind === "text") {
      return node;
    }
    const task =
      taskByNodeId.get(node.id) ||
      taskByTaskId.get(String(node.data.taskId || "").trim());
    if (!task) {
      return node;
    }

    const incomingStatus = normalizeCanvasTaskStatus(task);
    const currentTaskId = String(node.data.taskId || "").trim();
    const incomingTaskId = getCanvasTaskId(task);
    const shouldPreserveCompletedMedia =
      options.preserveCompletedMedia &&
      node.data.status === "success" &&
      incomingStatus === "success" &&
      Boolean(String(node.data.mediaUrl || "").trim()) &&
      (!currentTaskId || !incomingTaskId || currentTaskId === incomingTaskId);
    const taskPatch = buildCanvasTaskNodePatch(task, node.data, options.catalog);
    // Do not replace a completed preview when a later task update has no media.
    const nextData = shouldPreserveCompletedMedia
      ? {} : taskPatch;
    if (!shouldPreserveCompletedMedia && options.redactPrivateRouting) {
      nextData.providerId = undefined;
      nextData.credentialLabel = undefined;
      // The V2 Task projection has no Asset identity. Never infer one from its
      // Media id, but retain the document's existing association for the same Task.
      const existingAssetId = String(node.data.assetId || "").trim();
      nextData.assetId = currentTaskId === incomingTaskId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(existingAssetId)
        ? existingAssetId : undefined;
      if (!String(task.model || "").trim()) nextData.model = undefined;
    }
    if (!shouldPreserveCompletedMedia && (node.data.playbackUrl || node.data.playbackSourceUrl)) {
      // A Task can renew the original signature independently of Asset access.
      // Rebind only while its exact durable media identity is still unchanged.
      const sameMedia = currentTaskId === incomingTaskId && Boolean(node.data.assetId) &&
        nextData.assetId === node.data.assetId && Boolean(nextData.mediaId) &&
        nextData.mediaId === (node.data.mediaId || node.data.media_id);
      const keepPlayback = sameMedia && node.data.playbackSourceUrl === node.data.mediaUrl && node.data.playbackUrl;
      nextData.playbackUrl = keepPlayback ? node.data.playbackUrl : undefined;
      nextData.playbackSourceUrl = keepPlayback ? nextData.mediaUrl || node.data.mediaUrl : undefined;
    }
    setCanvasUrlReplacement(replacements, node.data.mediaUrl, nextData.mediaUrl);

    const hasChanges = Object.entries(nextData).some(
      ([key, value]) => node.data[key] !== value
    );
    if (!hasChanges) {
      return node;
    }
    changed = true;
    return {
      ...node,
      data: {
        ...node.data,
        ...nextData
      }
    };
  });

  if (replacements.size > 0) {
    nodes = nodes.map((node) => {
      const referencePatch = replaceCanvasNodeReferenceUrls(node.data, replacements);
      const hasReferenceChanges = Object.entries(referencePatch).some(
        ([key, value]) => node.data[key] !== value
      );
      if (!hasReferenceChanges) {
        return node;
      }
      changed = true;
      return {
        ...node,
        data: {
          ...node.data,
          ...referencePatch
        }
      };
    });
  }

  // A newly completed Subject may have no prior URL to replace. Resolve its
  // dependent previews by node identity now, without waiting for a reload or
  // turning this runtime refresh into a fresh connection/model decision.
  return changed ? applyCanvasAssetReferenceUpdates({ ...snapshot, nodes, updatedAt: new Date().toISOString() }, []) : snapshot;
}
