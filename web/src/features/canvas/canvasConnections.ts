import { admitCanvasConnectionSelection, createCanvasConnectionAdmissionPreflight } from "./canvasConnectionAdmission";
import { getCanvasEdgeIndex, getCanvasNodeIndex } from "./canvasGraphIndex";
import {
  applyEdgeChanges,
  type EdgeChange
} from "@xyflow/react";
import {
  getCanvasExplicitImageReferenceUrls,
  getCanvasMediaReferenceUrls
} from "./canvasImageReferences";
import { reconcileCanvasGroups } from "./canvasGroups";
import { replaceCanvasReferenceSlotEntries, resolveCanvasReferenceEntries, resolveCanvasReferenceSlotEntries,
  upsertCanvasReferenceEntry } from "./canvasReferenceEntries";
import type {
  CanvasEdge,
  CanvasMediaType,
  CanvasNode,
  CanvasNodeData,
  CanvasSnapshot,
  CanvasSourceMediaReference
} from "./types";

export type CanvasConnectionMediaSlot = {
  key: string;
  mediaType: CanvasMediaType;
  limit?: number | null;
};

export type CanvasConnectionTargetOptions = {
  imageReferenceLimit?: number | null;
  referenceTotalLimit?: number | null;
  referenceCapabilityKnown?: boolean;
  mediaSlots?: CanvasConnectionMediaSlot[];
};

export type CanvasConnectionInput = {
  source?: string | null;
  target?: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type CanvasConnectionOptions = {
  resolveVideoDefaults?: (snapshot: CanvasSnapshot, node: CanvasNode) => CanvasNode;
  getTargetOptions?: (node: CanvasNode) => CanvasConnectionTargetOptions;
  preserveTaskInputs?: boolean;
  getTargetVariants?: (node: CanvasNode) => Partial<CanvasNodeData>[];
  onConnectionRejected?: (message: string) => void;
};

type CanvasConnectionSource =
  | {
      type: "media";
      mediaType: CanvasMediaType;
      url: string;
      assetId: string;
    }
  | {
      type: "text";
      text: string;
      title: string;
    };

const targetKinds = new Set(["text", "image", "video", "audio", "director"]);

function nowIso() {
  return new Date().toISOString();
}

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

export function getCanvasConnectionSourceNodeIds(
  connection: CanvasConnectionInput,
  selectedNodeIds: string[] = []
): string[] {
  const sourceNodeId = normalizeString(connection.source);
  if (!sourceNodeId) {
    return [];
  }

  const targetNodeId = normalizeString(connection.target);
  const selectedSourceNodeIds = selectedNodeIds
    .map((nodeId) => normalizeString(nodeId))
    .filter((nodeId, index, nodeIds) => Boolean(nodeId) && nodeId !== targetNodeId && nodeIds.indexOf(nodeId) === index);

  if (!selectedSourceNodeIds.includes(sourceNodeId) || selectedSourceNodeIds.length < 2) {
    return [sourceNodeId];
  }

  return selectedSourceNodeIds;
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => normalizeString(item));
}

function normalizeStringRecord(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, items]) => [
      key,
      normalizeStringList(items)
    ])
  );
}

function isCanvasTextSourceMediaType(value: unknown): value is Extract<CanvasMediaType, "image" | "video"> {
  return value === "image" || value === "video";
}

function normalizeSourceMediaReference(value: unknown): CanvasSourceMediaReference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const item = value as Record<string, unknown>;
  const mediaType = normalizeString(item.mediaType || item.media_type || item.kind);
  const url = normalizeString(item.url || item.mediaUrl || item.media_url || item.sourceUrl);
  if (!isCanvasTextSourceMediaType(mediaType) || !url) {
    return null;
  }

  return {
    nodeId: normalizeString(item.nodeId || item.node_id || item.id),
    mediaType,
    url,
    ...(normalizeString(item.assetId || item.asset_id) ? { assetId: normalizeString(item.assetId || item.asset_id) } : {}),
    ...(normalizeString(item.title || item.name) ? { title: normalizeString(item.title || item.name) } : {})
  };
}

function uniqueSourceMediaReferences(entries: CanvasSourceMediaReference[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const nodeId = normalizeString(entry.nodeId);
    const url = normalizeString(entry.url);
    if (!url || !isCanvasTextSourceMediaType(entry.mediaType)) {
      return false;
    }
    const key = nodeId ? `node:${nodeId}` : `url:${url.toLowerCase()}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function normalizeSourceMediaReferences(value: unknown): CanvasSourceMediaReference[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return uniqueSourceMediaReferences(
    value
      .map((item) => normalizeSourceMediaReference(item))
      .filter((item): item is CanvasSourceMediaReference => Boolean(item))
  );
}

function resolveCanvasMediaType(data: CanvasNodeData): CanvasMediaType | "" {
  const mediaType = normalizeString(data.mediaType || data.kind);
  return mediaType === "video" || mediaType === "audio" || mediaType === "image" ? mediaType : "";
}

function resolveCanvasMediaUrl(data: CanvasNodeData): string {
  const source = normalizeString(data.source);
  if (source === "crop" || source === "grid-split" || source === "annotation") {
    return normalizeString(data.mediaUrl || data.downloadUrl);
  }
  return normalizeString(data.sourceUrl || data.downloadUrl || data.mediaUrl);
}

function resolveConnectionSource(node: CanvasNode): CanvasConnectionSource | null {
  if (node.data.artifactReference !== undefined) return null;
  if (node.data.kind === "text") {
    const text = normalizeString(node.data.outputText);
    return text
      ? {
          type: "text",
          text,
          title: normalizeString(node.data.title)
        }
      : null;
  }

  const mediaType = resolveCanvasMediaType(node.data);
  const url = resolveCanvasMediaUrl(node.data);
  return mediaType && url
    ? {
        type: "media",
        mediaType,
        url,
        assetId: normalizeString(node.data.assetId)
      }
      : null;
}

/** Input drafts do not change a media node's exported reference. Text prompts
 * still participate in legacy prompt ownership, and media titles label text
 * references, so both belong to this semantic comparison. */
export function hasCanvasConnectionSourceChanged(previous: CanvasNode, next: CanvasNode): boolean {
  if (previous.id !== next.id || previous.data.kind !== next.data.kind ||
    (previous.data.artifactReference !== undefined) !== (next.data.artifactReference !== undefined)) return true;
  const before = resolveConnectionSource(previous), after = resolveConnectionSource(next);
  // Unavailable text can still own legacy downstream prompts/context to clear.
  if (!before || !after) return before !== after || previous.data.kind === "text";
  if (before.type === "text" && after.type === "text") return before.text !== after.text || before.title !== after.title ||
    normalizeString(previous.data.prompt) !== normalizeString(next.data.prompt);
  if (before.type === "media" && after.type === "media") return before.mediaType !== after.mediaType ||
    before.url !== after.url || before.assetId !== after.assetId ||
    normalizeString(previous.data.title) !== normalizeString(next.data.title);
  return true;
}

export function getCanvasConnectionMediaUrl(node: CanvasNode) {
  const source = resolveConnectionSource(node);
  return source?.type === "media" ? source.url : "";
}

function createSourceMediaReference(
  sourceNode: CanvasNode,
  source: Extract<CanvasConnectionSource, { type: "media" }>
): CanvasSourceMediaReference | null {
  if (!isCanvasTextSourceMediaType(source.mediaType) || !source.url) {
    return null;
  }

  return {
    nodeId: sourceNode.id,
    mediaType: source.mediaType,
    url: source.url,
    ...(source.assetId ? { assetId: source.assetId } : {}),
    ...(normalizeString(sourceNode.data.title) ? { title: normalizeString(sourceNode.data.title) } : {})
  };
}

export function getCanvasTextSourceMedia(
  snapshot: CanvasSnapshot,
  nodeId: string
): CanvasSourceMediaReference[] {
  const targetNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(nodeId);
  if (!targetNode || targetNode.data.kind !== "text") {
    return [];
  }

  const connectedMedia = (getCanvasEdgeIndex(snapshot.edges).incomingEdgesByTarget.get(nodeId) ?? [])
    .map((edge) => {
      const sourceNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(edge.source);
      if (!sourceNode) {
        return null;
      }
      const source = resolveConnectionSource(sourceNode);
      return source?.type === "media" ? createSourceMediaReference(sourceNode, source) : null;
    })
    .filter((item): item is CanvasSourceMediaReference => Boolean(item));

  return uniqueSourceMediaReferences([
    ...connectedMedia,
    ...normalizeSourceMediaReferences(targetNode.data.sourceMedia)
  ]);
}

function resolveTargetOptions(node: CanvasNode, options: CanvasConnectionOptions | undefined) {
  return options?.getTargetOptions?.(node) || {};
}

function findCompatibleSlot(
  mediaType: CanvasMediaType,
  targetOptions: CanvasConnectionTargetOptions
) {
  return (targetOptions.mediaSlots || []).find((slot) => slot.mediaType === mediaType) || null;
}

function canAttachMediaToTarget(
  target: CanvasNode,
  source: Extract<CanvasConnectionSource, { type: "media" }>,
  targetOptions: CanvasConnectionTargetOptions
) {
  if (target.data.kind === "text") {
    return source.mediaType === "image" || source.mediaType === "video";
  }
  if (target.data.kind === "image") {
    return source.mediaType === "image";
  }
  if (target.data.kind === "video") {
    return source.mediaType === "image" || Boolean(findCompatibleSlot(source.mediaType, targetOptions));
  }
  if (target.data.kind === "audio") {
    return Boolean(findCompatibleSlot(source.mediaType, targetOptions));
  }
  if (target.data.kind === "director") {
    return source.mediaType === "image";
  }
  return false;
}

function canConnectSourceKindToTarget(source: CanvasNode, target: CanvasNode) {
  const sourceKind = source.data.kind;
  const targetKind = target.data.kind;

  if (sourceKind === "text") {
    return targetKinds.has(targetKind);
  }
  if (sourceKind === "image") {
    return targetKind === "text" || targetKind === "image" || targetKind === "video" || targetKind === "director";
  }
  if (sourceKind === "video") {
    return targetKind === "text" || targetKind === "video";
  }
  if (sourceKind === "audio") {
    return targetKind === "audio" || targetKind === "video";
  }
  return false;
}

function canConnectEmptySourceToTarget(
  source: CanvasNode,
  target: CanvasNode,
  targetOptions: CanvasConnectionTargetOptions
) {
  const mediaType = resolveCanvasMediaType(source.data);
  return canConnectSourceKindToTarget(source, target) || Boolean(mediaType && findCompatibleSlot(mediaType, targetOptions));
}

export function isCanvasConnectionValid(
  snapshot: CanvasSnapshot,
  connection: CanvasConnectionInput,
  options?: CanvasConnectionOptions
) {
  if (!connection.source || !connection.target || connection.source === connection.target) {
    return false;
  }

  const sourceNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(connection.source ?? "");
  const targetNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(connection.target ?? "");
  return areCanvasConnectionNodesValid(sourceNode, targetNode, options);
}

function areCanvasConnectionNodesValid(sourceNode: CanvasNode | undefined, targetNode: CanvasNode | undefined,
  options?: CanvasConnectionOptions) {
  if (sourceNode?.data.artifactReference !== undefined || targetNode?.data.artifactReference !== undefined) return false;
  if (!sourceNode || !targetNode || !targetKinds.has(targetNode.data.kind)) {
    return false;
  }

  const targetOptions = resolveTargetOptions(targetNode, options);
  const source = resolveConnectionSource(sourceNode);
  if (targetNode.data.kind === "director") {
    return source?.type === "media" && source.mediaType === "image";
  }
  if (!source) {
    return canConnectEmptySourceToTarget(sourceNode, targetNode, targetOptions);
  }

  if (source.type === "text") {
    return true;
  }

  return canAttachMediaToTarget(targetNode, source, targetOptions);
}

function buildCanvasConnectionEdge(
  sourceNode: CanvasNode,
  targetNode: CanvasNode,
  source: CanvasConnectionSource | null,
  connection: CanvasConnectionInput
): CanvasEdge {
  const sourceHandle = normalizeString(connection.sourceHandle) || "source";
  const targetHandle = normalizeString(connection.targetHandle) || "target";
  const id = `edge-${sourceNode.id}-${sourceHandle}-${targetNode.id}-${targetHandle}`;
  const sourceMediaType = source?.type === "media" ? source.mediaType : resolveCanvasMediaType(sourceNode.data);

  return {
    id,
    source: sourceNode.id,
    target: targetNode.id,
    sourceHandle,
    targetHandle,
    type: "canvasBezier",
    className: "canvas-edge canvas-edge--reference canvas-edge--bezier",
    data: {
      canvasConnection: true,
      sourceKind: sourceNode.data.kind,
      targetKind: targetNode.data.kind,
      ...(sourceMediaType ? { sourceMediaType } : {})
    }
  };
}

function buildDirectImageReferencePatch(
  data: CanvasNodeData,
  sourceNodeId: string,
  source: Extract<CanvasConnectionSource, { type: "media" }>,
  limit: number | null | undefined,
  nodes: readonly CanvasNode[]
): Partial<CanvasNodeData> {
  const currentUrls = getCanvasExplicitImageReferenceUrls(data);
  const currentAssetIds = normalizeStringList(data.referenceAssetIds);
  const currentNodeIds = normalizeStringList(data.referenceNodeIds);
  const nextEntries = upsertCanvasReferenceEntry(
    resolveCanvasReferenceEntries({ urls: currentUrls, assetIds: currentAssetIds, nodeIds: currentNodeIds, nodes, getNodeUrl: getCanvasConnectionMediaUrl }),
    {
      url: source.url,
      assetId: source.assetId,
      nodeId: sourceNodeId
    }
  );
  const limitedEntries = limit ? nextEntries.slice(-Math.max(1, limit)) : nextEntries;
  const nextUrls = limitedEntries.map((entry) => entry.url);

  return {
    imageUrls: nextUrls,
    image_urls: nextUrls,
    referenceImageUrl: nextUrls[0] || "",
    reference_image_url: nextUrls[0] || "",
    referenceAssetIds: limitedEntries.map((entry) => entry.assetId),
    referenceNodeIds: limitedEntries.map((entry) => entry.nodeId)
  };
}

function buildSlotReferencePatch(
  data: CanvasNodeData,
  sourceNodeId: string,
  source: Extract<CanvasConnectionSource, { type: "media" }>,
  slot: CanvasConnectionMediaSlot,
  mediaSlots: CanvasConnectionMediaSlot[],
  nodes: readonly CanvasNode[]
): Partial<CanvasNodeData> {
  const currentEntries = resolveCanvasReferenceSlotEntries(data, slot.key, { nodes, getNodeUrl: getCanvasConnectionMediaUrl });
  const hasImageSlots = mediaSlots.filter(item => item.mediaType === "image").some(item =>
    resolveCanvasReferenceSlotEntries(data, item.key, { nodes, getNodeUrl: getCanvasConnectionMediaUrl }).length > 0);
  const migrateDirect = slot.mediaType === "image" && !hasImageSlots;
  const directEntries = migrateDirect ? resolveCanvasReferenceEntries({
    urls: getCanvasExplicitImageReferenceUrls(data), assetIds: normalizeStringList(data.referenceAssetIds),
    nodeIds: normalizeStringList(data.referenceNodeIds), nodes, getNodeUrl: getCanvasConnectionMediaUrl
  }) : [];
  const nextEntries = upsertCanvasReferenceEntry(
    directEntries.length > 0 ? directEntries : currentEntries,
    {
      url: source.url,
      assetId: source.assetId,
      nodeId: sourceNodeId
    }
  );
  const limitedEntries = nextEntries.slice(-Math.max(1, Number(slot.limit || 1)));
  let referencePatch = replaceCanvasReferenceSlotEntries(data, slot.key, limitedEntries);
  if (directEntries.length > 0) {
    // Older documents store one image list. Migrate that entire ordered list
    // across the model's slots before appending, rather than truncating it to
    // the first slot (which may hold only one first-frame image).
    const imageSlots = mediaSlots.filter(item => item.mediaType === "image" && Number(item.limit ?? 1) > 0);
    const capacity = imageSlots.reduce((sum, item) => sum + Number(item.limit ?? 1), 0);
    if (nextEntries.length <= capacity) {
      let offset = 0;
      let migrated = data;
      for (const imageSlot of imageSlots) {
        const entries = nextEntries.slice(offset, offset + Number(imageSlot.limit ?? 1));
        offset += entries.length;
        referencePatch = replaceCanvasReferenceSlotEntries(migrated, imageSlot.key, entries);
        migrated = { ...migrated, ...referencePatch };
      }
    }
  }
  const { referenceMediaUrlsBySlot, referenceMediaAssetIdsBySlot, referenceMediaNodeIdsBySlot } = referencePatch;
  const mediaUrls = getCanvasMediaReferenceUrls(
    {
      ...data,
      referenceMediaUrlsBySlot
    },
    mediaSlots
  );

  return {
    referenceMediaUrlsBySlot,
    referenceMediaAssetIdsBySlot,
    referenceMediaNodeIdsBySlot,
    ...(directEntries.length > 0 ? { referenceNodeIds: [], referenceAssetIds: [] } : {}),
    ...(mediaUrls.imageUrls.length > 0 || slot.mediaType === "image"
      ? {
          imageUrls: mediaUrls.imageUrls,
          image_urls: mediaUrls.imageUrls,
          referenceImageUrl: mediaUrls.imageUrls[0] || "",
          reference_image_url: mediaUrls.imageUrls[0] || ""
        }
      : {})
  };
}

function attachMediaReference(
  target: CanvasNode,
  sourceNodeId: string,
  source: Extract<CanvasConnectionSource, { type: "media" }>,
  targetOptions: CanvasConnectionTargetOptions,
  nodes: readonly CanvasNode[]
) {
  const compatibleSlots = (targetOptions.mediaSlots || []).filter(slot => slot.mediaType === source.mediaType && Number(slot.limit ?? 1) > 0);
  const slotEntries = (key: string) => resolveCanvasReferenceSlotEntries(target.data, key, { nodes, getNodeUrl: getCanvasConnectionMediaUrl });
  const matchingSlot = compatibleSlots.find(slot => slotEntries(slot.key).some(entry => entry.nodeId === sourceNodeId ||
    source.assetId && entry.assetId === source.assetId)) ||
    compatibleSlots.find(slot => slotEntries(slot.key).length < Number(slot.limit ?? 1));
  if (matchingSlot) {
    return buildSlotReferencePatch(
      target.data,
      sourceNodeId,
      source,
      matchingSlot,
      targetOptions.mediaSlots || [],
      nodes
    );
  }

  if (
    (target.data.kind === "image" || target.data.kind === "video" || target.data.kind === "director") &&
    source.mediaType === "image"
  ) {
    return buildDirectImageReferencePatch(
      target.data,
      sourceNodeId,
      source,
      targetOptions.imageReferenceLimit,
      nodes
    );
  }

  return {};
}

function normalizeContextItems(value: unknown): NonNullable<CanvasNodeData["contextItems"]> {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const record = item as Record<string, unknown>;
      const nodeId = normalizeString(record.nodeId);
      const text = normalizeString(record.text);
      if (!nodeId || !text) {
        return null;
      }
      return {
        nodeId,
        title: normalizeString(record.title),
        text
      };
    })
    .filter((item): item is { nodeId: string; title: string; text: string } => Boolean(item));
}

function formatContextText(items: NonNullable<CanvasNodeData["contextItems"]>) {
  return items
    .map((item) => {
      const title = normalizeString(item.title);
      return title ? `${title}:\n${item.text}` : item.text;
    })
    .join("\n\n");
}

function buildContextPatch(items: NonNullable<CanvasNodeData["contextItems"]>): Partial<CanvasNodeData> {
  return {
    contextItems: items,
    contextNodeIds: items.map((item) => item.nodeId),
    contextText: formatContextText(items)
  };
}

function attachTextContext(
  target: CanvasNode,
  sourceNode: CanvasNode,
  source: Extract<CanvasConnectionSource, { type: "text" }>
): Partial<CanvasNodeData> {
  const sourceNodeId = sourceNode.id;
  const currentPrompt = normalizeString(target.data.prompt);
  const promptSourceNodeId = normalizeString(target.data.promptSourceNodeId);
  const staleSourcePrompt = normalizeString(sourceNode.data.prompt);
  const promptBelongsToSource =
    !currentPrompt ||
    promptSourceNodeId === sourceNodeId ||
    (!promptSourceNodeId && staleSourcePrompt && currentPrompt === staleSourcePrompt);

  if (promptBelongsToSource) {
    const currentItems = normalizeContextItems(target.data.contextItems);
    const nextItems = currentItems.filter((item) => item.nodeId !== sourceNodeId);
    const contextPatch = nextItems.length !== currentItems.length ? buildContextPatch(nextItems) : {};

    return {
      ...contextPatch,
      prompt: source.text,
      promptSourceNodeId: sourceNodeId
    };
  }

  const nextItems = [
    ...normalizeContextItems(target.data.contextItems).filter((item) => item.nodeId !== sourceNodeId),
    {
      nodeId: sourceNodeId,
      title: source.title,
      text: source.text
    }
  ];

  return buildContextPatch(nextItems);
}

function attachMediaSourceToText(
  target: CanvasNode,
  sourceNode: CanvasNode,
  source: Extract<CanvasConnectionSource, { type: "media" }>
): Partial<CanvasNodeData> {
  const sourceMedia = createSourceMediaReference(sourceNode, source);
  if (!sourceMedia) {
    return {};
  }

  const nextItems = uniqueSourceMediaReferences([
    ...normalizeSourceMediaReferences(target.data.sourceMedia),
    sourceMedia
  ]);

  return {
    sourceMedia: nextItems,
    sourceMediaNodeIds: nextItems.map((item) => item.nodeId)
  };
}

function buildTargetPatch(
  target: CanvasNode,
  sourceNode: CanvasNode,
  source: CanvasConnectionSource,
  targetOptions: CanvasConnectionTargetOptions,
  nodes: readonly CanvasNode[]
): Partial<CanvasNodeData> {
  if (target.data.kind === "text" && source.type === "media") {
    return attachMediaSourceToText(target, sourceNode, source);
  }

  const connectionPatch =
    source.type === "text"
      ? attachTextContext(target, sourceNode, source)
      : attachMediaReference(target, sourceNode.id, source, targetOptions, nodes);

  const previewFields = new Set(["imageUrls", "image_urls", "referenceImageUrl", "reference_image_url", "referenceMediaUrlsBySlot"]);
  const inputPatch = source.type === "media" && source.assetId
    ? Object.fromEntries(Object.entries(connectionPatch).filter(([key]) => !previewFields.has(key)))
    : connectionPatch;
  const durableId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
  const completedMedia = ["image", "video"].includes(target.data.kind) &&
    !["queued", "running"].includes(String(target.data.status)) &&
    [target.data.taskId, target.data.mediaId || target.data.media_id, target.data.assetId]
      .every(id => durableId.test(String(id || "")));
  // URL renewal changes presentation, not the admitted generation. Keep a
  // completed output addressable while the user edits its next input as well.
  if (!hasPatchChanges(target.data, inputPatch) || completedMedia) return connectionPatch;

  return {
    ...connectionPatch,
    taskId: undefined,
    status: "idle",
    errorMessage: ""
  };
}

function hasPatchChanges(data: CanvasNodeData, patch: Partial<CanvasNodeData>) {
  return Object.entries(patch).some(([key, value]) => {
    const currentValue = data[key];
    if (currentValue === value) {
      return false;
    }

    return JSON.stringify(currentValue) !== JSON.stringify(value);
  });
}

export function syncCanvasConnectedSourceTargets(
  snapshot: CanvasSnapshot,
  sourceNodeId: string,
  options?: CanvasConnectionOptions
): CanvasSnapshot {
  const sourceNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(sourceNodeId);
  if (!sourceNode) {
    return snapshot;
  }

  const targetIds = new Set(
    snapshot.edges
      .filter((edge) => edge.source === sourceNodeId)
      .map((edge) => edge.target)
  );
  if (options?.preserveTaskInputs) {
    for (const node of snapshot.nodes) {
      const boundAssets = node.data.referenceAssetIds?.length ||
        Object.values(node.data.referenceMediaAssetIdsBySlot || {}).some(ids => ids.length > 0);
      const boundNodes = node.data.referenceNodeIds?.length ||
        Object.values(node.data.referenceMediaNodeIdsBySlot || {}).some(ids => ids.length > 0);
      // Refresh renews previews; it cannot reorder already-bound subjects or
      // evict them using whichever model/default happened to load first.
      if (boundNodes || node.data.taskId && boundAssets) targetIds.delete(node.id);
    }
  }
  if (targetIds.size === 0) {
    return snapshot;
  }

  const source = resolveConnectionSource(sourceNode);
  if (!source) {
    if (sourceNode.data.kind !== "text") {
      return snapshot;
    }

    let changed = false;
    const nodes = snapshot.nodes.map((node) => {
      if (!targetIds.has(node.id) || !targetKinds.has(node.data.kind)) {
        return node;
      }

      const targetPatch = removeTextContext(node.data, sourceNodeId);
      if (!hasPatchChanges(node.data, targetPatch)) {
        return node;
      }

      changed = true;
      return {
        ...node,
        data: {
          ...node.data,
          ...targetPatch
        }
      };
    });

    return changed ? { ...snapshot, nodes, updatedAt: nowIso() } : snapshot;
  }

  let changed = false;
  const nodes = snapshot.nodes.map((node) => {
    if (!targetIds.has(node.id) || !targetKinds.has(node.data.kind)) {
      return node;
    }

    const targetPatch = buildTargetPatch(
      node,
      sourceNode,
      source,
      resolveTargetOptions(node, options),
      snapshot.nodes
    );
    if (!hasPatchChanges(node.data, targetPatch)) {
      return node;
    }

    changed = true;
    return {
      ...node,
      data: {
        ...node.data,
        ...targetPatch
      }
    };
  });

  return changed ? { ...snapshot, nodes, updatedAt: nowIso() } : snapshot;
}

export function connectCanvasNodes(
  snapshot: CanvasSnapshot,
  connection: CanvasConnectionInput,
  options?: CanvasConnectionOptions
): CanvasSnapshot {
  const sourceNode = getCanvasNodeIndex(snapshot.nodes).nodesById.get(connection.source ?? "");
  const originalTarget = getCanvasNodeIndex(snapshot.nodes).nodesById.get(connection.target ?? "");
  if (!sourceNode || !originalTarget) {
    return snapshot;
  }
  // Public gestures use atomic admission. This lower-level operation retains
  // its historical capacity slicing when called directly, while sharing any
  // legal mode negotiation with the public entry points.
  const admitted = admitCanvasConnectionSelection(snapshot, originalTarget, [sourceNode], options);
  if ("error" in admitted && admitted.referenceModeRequired) return snapshot;
  const targetNode = "target" in admitted ? admitted.target : originalTarget;
  const prepared = targetNode === originalTarget ? snapshot : { ...snapshot,
    nodes: snapshot.nodes.map(node => node.id === targetNode.id ? targetNode : node) };
  if (!isCanvasConnectionValid(prepared, connection, options)) return snapshot;

  const source = resolveConnectionSource(sourceNode);
  const edge = buildCanvasConnectionEdge(sourceNode, targetNode, source, connection);
  const nextEdges = snapshot.edges.some((item) => item.id === edge.id)
    ? snapshot.edges
    : [...snapshot.edges, edge];

  if (!source) {
    return reconcileCanvasGroups({
      ...prepared,
      edges: nextEdges,
      updatedAt: nowIso()
    });
  }

  const targetOptions = resolveTargetOptions(targetNode, options);
  const targetPatch = buildTargetPatch(targetNode, sourceNode, source, targetOptions, prepared.nodes);

  return reconcileCanvasGroups({
    ...prepared,
    nodes: prepared.nodes.map((node) =>
      node.id === targetNode.id
        ? {
            ...node,
            data: {
              ...node.data,
              ...targetPatch
            }
          }
        : node
    ),
    edges: nextEdges,
    updatedAt: nowIso()
  });
}

/** Validate and apply the whole selection; failure leaves both inputs and edges untouched. */
export function connectCanvasNodesFromSelection(
  snapshot: CanvasSnapshot,
  connection: CanvasConnectionInput,
  selectedNodeIds: string[] = [],
  options?: CanvasConnectionOptions
): CanvasSnapshot {
  const sourceIds = getCanvasConnectionSourceNodeIds(connection, selectedNodeIds);
  const index = getCanvasNodeIndex(snapshot.nodes).nodesById;
  const target = index.get(connection.target || "");
  const sources = sourceIds.map(id => index.get(id)).filter((node): node is CanvasNode => Boolean(node));
  if (!target || sources.length !== sourceIds.length || !sources.length || target.data.artifactReference ||
    sources.some(source => source.data.artifactReference || source.id === target.id)) return snapshot;
  const admitted = admitCanvasConnectionSelection(snapshot, target, sources, options);
  if ("error" in admitted) { options?.onConnectionRejected?.(admitted.error); return snapshot; }
  const prepared = admitted.target === target ? snapshot : { ...snapshot,
    nodes: snapshot.nodes.map(node => node.id === target.id ? admitted.target : node) };
  if (!sourceIds.every(source => isCanvasConnectionValid(prepared, { ...connection, source }, options))) {
    options?.onConnectionRejected?.("所选素材包含当前节点不支持的类型，未添加连接。");
    return snapshot;
  }
  return sourceIds.reduce((current, source) => connectCanvasNodes(current,
    { ...connection, source, sourceHandle: normalizeString(connection.sourceHandle) || "source" }, options), prepared);
}

/** Share admission work while a menu reads many independent sources. Never
 * retain this evaluator for a later mutation; drop/selection validates afresh. */
export function createCanvasConnectionSelectionPreflight(snapshot: CanvasSnapshot, target: CanvasNode,
  options?: CanvasConnectionOptions): (source: CanvasNode) => string | null {
  const admit = createCanvasConnectionAdmissionPreflight(snapshot, target, options);
  return source => {
    if (target.data.artifactReference || source.id === target.id || source.data.artifactReference)
      return "所选节点不能建立此连接。";
    const admitted = admit([source]);
    if ("error" in admitted) return admitted.error;
    return areCanvasConnectionNodesValid(source, admitted.target, options)
      ? null : "所选素材包含当前节点不支持的类型，未添加连接。";
  };
}

/** Hover/drop share the same decision; only drop displays the returned error. */
export function getCanvasSelectionConnectionError(snapshot: CanvasSnapshot, connection: CanvasConnectionInput,
  selectedNodeIds: string[] = [], options?: CanvasConnectionOptions): string | null {
  const index = getCanvasNodeIndex(snapshot.nodes).nodesById;
  const target = index.get(connection.target || "");
  const sourceIds = getCanvasConnectionSourceNodeIds(connection, selectedNodeIds);
  const sources = sourceIds.map(id => index.get(id)).filter((node): node is CanvasNode => Boolean(node));
  if (!target || !sources.length || sources.length !== sourceIds.length || target.data.artifactReference ||
    sources.some(source => source.id === target.id || source.data.artifactReference)) return "所选节点不能建立此连接。";
  const admitted = admitCanvasConnectionSelection(snapshot, target, sources, options);
  if ("error" in admitted) return admitted.error;
  const prepared = admitted.target === target ? snapshot : { ...snapshot,
    nodes: snapshot.nodes.map(node => node.id === target.id ? admitted.target : node) };
  return sourceIds.every(source => isCanvasConnectionValid(prepared, { ...connection, source }, options))
    ? null : "所选素材包含当前节点不支持的类型，未添加连接。";
}

export function isCanvasSelectionConnectionValid(snapshot: CanvasSnapshot, connection: CanvasConnectionInput,
  selectedNodeIds: string[] = [], options?: CanvasConnectionOptions): boolean {
  return getCanvasSelectionConnectionError(snapshot, connection, selectedNodeIds, options) === null;
}

// Durable node and Asset lists may be longer than the signed previews, or
// shorter than each other while a source is pending. Never rebuild them by URL.
function withoutMediaSource(nodeIds: string[], assetIds: string[], urls: string[],
  sourceId: string, sourceAsset: string, sourceUrl: string) {
  const bound = nodeIds.includes(sourceId);
  if (!bound && nodeIds.length && nodeIds.every(Boolean)) return null;
  const urlKey = sourceUrl.toLowerCase();
  const withoutSource = (values: string[], match: (value: string, index: number) => boolean) =>
    values.filter((value, i) => values.length === nodeIds.length && nodeIds[i]
      ? nodeIds[i] !== sourceId : !match(value, i));
  const nextNodes = nodeIds.filter(id => id !== sourceId);
  const nextAssets = withoutSource(assetIds, (id, i) => sourceAsset ? id === sourceAsset :
    Boolean(urlKey && urls.length === assetIds.length && urls[i].toLowerCase() === urlKey));
  const nextUrls = withoutSource(urls, (url, i) => Boolean(urlKey && url.toLowerCase() === urlKey ||
    sourceAsset && urls.length === assetIds.length && assetIds[i] === sourceAsset));
  if (!bound && nextAssets.length === assetIds.length && nextUrls.length === urls.length) return null;
  return { nodeIds: nextNodes, assetIds: nextAssets, urls: nextUrls };
}

function removeMediaReferences(data: CanvasNodeData, sourceId: string, sourceAsset: string, sourceUrl: string): Partial<CanvasNodeData> {
  const patch: Partial<CanvasNodeData> = {};
  const direct = withoutMediaSource(normalizeStringList(data.referenceNodeIds), normalizeStringList(data.referenceAssetIds),
    getCanvasExplicitImageReferenceUrls(data), sourceId, sourceAsset, sourceUrl);
  if (direct) {
    patch.referenceNodeIds = direct.nodeIds;
    patch.referenceAssetIds = direct.assetIds;
    patch.imageUrls = patch.image_urls = direct.urls;
    patch.referenceImageUrl = patch.reference_image_url = direct.urls[0] || "";
  }
  const urls = normalizeStringRecord(data.referenceMediaUrlsBySlot);
  const assets = normalizeStringRecord(data.referenceMediaAssetIdsBySlot);
  const nodes = normalizeStringRecord(data.referenceMediaNodeIdsBySlot);
  for (const key of new Set([...Object.keys(urls), ...Object.keys(assets), ...Object.keys(nodes)])) {
    const next = withoutMediaSource(nodes[key] || [], assets[key] || [], urls[key] || [], sourceId, sourceAsset, sourceUrl);
    if (!next) continue;
    nodes[key] = next.nodeIds;
    assets[key] = next.assetIds;
    urls[key] = next.urls;
    patch.referenceMediaNodeIdsBySlot = nodes;
    patch.referenceMediaAssetIdsBySlot = assets;
    patch.referenceMediaUrlsBySlot = urls;
  }
  return patch;
}

function removeTextContext(data: CanvasNodeData, sourceNodeId: string): Partial<CanvasNodeData> {
  const currentItems = normalizeContextItems(data.contextItems);
  const nextItems = currentItems.filter((item) => item.nodeId !== sourceNodeId);
  const contextPatch: Partial<CanvasNodeData> = nextItems.length !== currentItems.length ? buildContextPatch(nextItems) : {};
  // Only contextNodeIds survive a cloud round trip.
  if (data.contextNodeIds?.includes(sourceNodeId)) contextPatch.contextNodeIds = data.contextNodeIds.filter(id => id !== sourceNodeId);
  const promptOwnedBySource = normalizeString(data.promptSourceNodeId) === sourceNodeId;

  return promptOwnedBySource
    ? {
        ...contextPatch,
        prompt: "",
        promptSourceNodeId: undefined
      }
    : contextPatch;
}

function removeTextSourceMedia(
  data: CanvasNodeData,
  sourceNodeId: string,
  sourceUrl: string
): Partial<CanvasNodeData> {
  const sourceUrlKey = sourceUrl.toLowerCase();
  const nextItems = normalizeSourceMediaReferences(data.sourceMedia).filter((entry) => {
    if (entry.nodeId) {
      return entry.nodeId !== sourceNodeId;
    }
    return entry.url.toLowerCase() !== sourceUrlKey;
  });

  return {
    sourceMedia: nextItems,
    sourceMediaNodeIds: nextItems.map((item) => item.nodeId)
  };
}

/** A copied target can still refer to a source without a visible edge.
 * Detach explicit live inputs as well, leaving createdFromNodeIds as history. */
function detachCanvasInputs(snapshot: CanvasSnapshot, removedEdges: CanvasEdge[], removedNodes?: ReadonlySet<string>) {
  if (!removedEdges.length && !removedNodes?.size) return snapshot.nodes;
  const sources = getCanvasNodeIndex(snapshot.nodes).nodesById;
  const byTarget = new Map<string, Set<string>>();
  for (const edge of removedEdges) {
    const ids = byTarget.get(edge.target) ?? new Set<string>();
    ids.add(edge.source);
    byTarget.set(edge.target, ids);
  }
  return snapshot.nodes.map(node => {
    if (removedNodes?.has(node.id)) return node;
    let data = node.data;
    const ids = byTarget.get(node.id) ?? new Set<string>();
    if (removedNodes?.size) {
      for (const id of [...data.referenceNodeIds ?? [], ...data.contextNodeIds ?? [],
        ...Object.values(data.referenceMediaNodeIdsBySlot ?? {}).flat(), ...data.sourceMediaNodeIds ?? [], data.promptSourceNodeId]) {
        if (id && removedNodes.has(id)) ids.add(id);
      }
    }
    if (!ids.size) return node;
    for (const id of ids) {
      const source = sources.get(id);
      const url = source ? getCanvasConnectionMediaUrl(source) : "";
      data = { ...data, ...removeTextContext(data, id),
        ...removeMediaReferences(data, id, normalizeString(source?.data.assetId), url),
        ...(data.kind === "text" && source?.type !== "text" ? removeTextSourceMedia(data, id, url) : {}),
        errorMessage: "" };
    }
    return { ...node, data };
  });
}

export function applyCanvasEdgeChanges(
  snapshot: CanvasSnapshot,
  changes: EdgeChange<CanvasEdge>[],
  removedNodes?: ReadonlySet<string>
): CanvasSnapshot {
  const removed = new Set(changes.filter(change => change.type === "remove").map(change => change.id));
  const removedEdges = removed.size ? snapshot.edges.filter(edge => removed.has(edge.id)) : [];
  return {
    ...snapshot,
    nodes: detachCanvasInputs(snapshot, removedEdges, removedNodes),
    edges: applyEdgeChanges(changes, snapshot.edges),
    updatedAt: nowIso()
  };
}
