import type { CanvasConnectionOptions, CanvasConnectionTargetOptions } from "./canvasConnections";
import type { CanvasMediaType, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";
import { resolveCanvasReferenceEntries } from "./canvasReferenceEntries";
import { getCanvasExplicitImageReferenceUrls } from "./canvasImageReferences";
import { getCanvasEdgeIndex, getCanvasNodeIndex } from "./canvasGraphIndex";

type Reference = { nodeId: string; assetId: string; url: string; mediaType: CanvasMediaType };
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const list = (value: unknown): string[] => Array.isArray(value) ? value.map(text) : [];
const kindOf = (node: CanvasNode | undefined): CanvasMediaType | null => {
  const kind = node?.data.mediaType || node?.data.kind;
  return kind === "image" || kind === "video" || kind === "audio" ? kind : null;
};
const sourceUrl = (node: CanvasNode) => text(["crop", "grid-split", "annotation"].includes(text(node.data.source))
  ? node.data.mediaUrl || node.data.downloadUrl : node.data.sourceUrl || node.data.downloadUrl || node.data.mediaUrl);
const sameReference = (left: Reference, right: Reference) => left.mediaType === right.mediaType && Boolean(
  left.nodeId && left.nodeId === right.nodeId || left.assetId && left.assetId === right.assetId ||
  !left.nodeId && !right.nodeId && !left.assetId && !right.assetId && left.url && left.url === right.url);
const labels = { image: "图片", video: "视频", audio: "音频" };

function collectReferences(snapshot: CanvasSnapshot, target: CanvasNode, options: CanvasConnectionTargetOptions): Reference[] {
  const byId = getCanvasNodeIndex(snapshot.nodes).nodesById;
  const result: Reference[] = [];
  const append = (item: Reference) => {
    if (!item.nodeId && !item.assetId && !item.url) return;
    if (result.some(current => sameReference(current, item))) return;
    result.push(item);
  };
  const appendLists = (nodeIds: string[], assetIds: string[], urls: string[], mediaType: CanvasMediaType) => {
    for (const entry of resolveCanvasReferenceEntries({ nodeIds, assetIds, urls, nodes: snapshot.nodes, getNodeUrl: sourceUrl }))
      append({ ...entry, mediaType: kindOf(byId.get(entry.nodeId)) || mediaType });
  };
  const data = target.data;
  const keys = [...new Set([...Object.keys(data.referenceMediaNodeIdsBySlot || {}), ...Object.keys(data.referenceMediaAssetIdsBySlot || {}),
    ...Object.keys(data.referenceMediaUrlsBySlot || {})])].sort();
  for (const key of keys) appendLists(list(data.referenceMediaNodeIdsBySlot?.[key]), list(data.referenceMediaAssetIdsBySlot?.[key]),
    list(data.referenceMediaUrlsBySlot?.[key]), options.mediaSlots?.find(slot => slot.key === key)?.mediaType ||
    (/video/u.test(key) ? "video" : /audio/u.test(key) ? "audio" : "image"));
  appendLists(list(data.referenceNodeIds), list(data.referenceAssetIds), getCanvasExplicitImageReferenceUrls(data), "image");
  for (const edge of getCanvasEdgeIndex(snapshot.edges).incomingEdgesByTarget.get(target.id) || []) {
    const node = byId.get(edge.source), mediaType = kindOf(node);
    if (node && mediaType && !node.data.artifactReference) append({ nodeId: node.id, assetId: text(node.data.assetId), url: sourceUrl(node), mediaType });
  }
  return result;
}

export function countCanvasConnectionReferences(snapshot: CanvasSnapshot, target: CanvasNode) {
  const counts = { image: 0, video: 0, audio: 0 };
  for (const ref of collectReferences(snapshot, target, {})) counts[ref.mediaType]++;
  return counts;
}

function capacityError(target: CanvasNode, references: Reference[], options: CanvasConnectionTargetOptions): string | null {
  if (options.referenceCapabilityKnown === false && references.length) return "模型信息未加载，暂不能连接参考素材。";
  if (target.data.kind === "text") return references.some(ref => ref.mediaType === "audio") ? "文本节点不支持音频参考。" : null;
  for (const kind of ["image", "video", "audio"] as const) {
    const count = references.filter(ref => ref.mediaType === kind).length;
    if (!count) continue;
    const slots = options.mediaSlots?.filter(slot => slot.mediaType === kind);
    const limit = options.mediaSlots ? (slots || []).reduce((sum, slot) => sum + Math.max(0, Number(slot.limit ?? 1)), 0)
      : kind === "image" && ["image", "video", "director"].includes(target.data.kind) ? options.imageReferenceLimit : 0;
    if (typeof limit === "number" && count > limit) return limit === 0
      ? `当前模型的可用模式不支持${labels[kind]}参考。`
      : `${labels[kind]}参考最多 ${limit} 个，本次连接后共 ${count} 个；请减少选择。`;
  }
  if (typeof options.referenceTotalLimit === "number" && references.length > options.referenceTotalLimit)
    return `参考素材合计最多 ${options.referenceTotalLimit} 个，本次连接后共 ${references.length} 个；请减少选择。`;
  return null;
}

function migrateReferences(data: CanvasNodeData, references: Reference[], options: CanvasConnectionTargetOptions): CanvasNodeData {
  if (!options.mediaSlots) return data;
  const urls: Record<string, string[]> = {}, assets: Record<string, string[]> = {}, nodes: Record<string, string[]> = {};
  for (const reference of references) {
    const slot = options.mediaSlots.find(item => item.mediaType === reference.mediaType && (nodes[item.key]?.length || 0) < Number(item.limit ?? 1));
    if (!slot) continue; // Capacity was checked for the complete set before migration.
    (urls[slot.key] ||= []).push(reference.url);
    (assets[slot.key] ||= []).push(reference.assetId);
    (nodes[slot.key] ||= []).push(reference.nodeId);
  }
  const images = references.filter(ref => ref.mediaType === "image");
  return { ...data, referenceMediaUrlsBySlot: urls, referenceMediaAssetIdsBySlot: assets, referenceMediaNodeIdsBySlot: nodes,
    imageUrls: images.map(ref => ref.url), image_urls: images.map(ref => ref.url), referenceImageUrl: images[0]?.url || "",
    reference_image_url: images[0]?.url || "", referenceNodeIds: [], referenceAssetIds: [] };
}

const referenceModes = ["multimodal", "reference", "REFERENCE_2_VIDEO"];
// Prompt text and task payloads are shared by reference across a mode patch.
// Only changed reference collections need a structural comparison.
const sameData = (left: CanvasNodeData, right: CanvasNodeData) => Object.entries(left)
  .every(([key, value]) => value === right[key] || JSON.stringify(value) === JSON.stringify(right[key]));
function migrateTarget(target: CanvasNode, references: Reference[], options: CanvasConnectionTargetOptions): CanvasNode {
  const data = migrateReferences(target.data, references, options);
  return sameData(data, target.data)
    ? target : { ...target, data };
}

function referenceModeTargets(target: CanvasNode, options?: CanvasConnectionOptions): CanvasNode[] {
  return (options?.getTargetVariants
    ? options.getTargetVariants(target).map(patch => ({ ...target, data: { ...target.data, ...patch } })) : [target])
    .filter(candidate => referenceModes.includes(String(candidate.data.generationMode)))
    .sort((a, b) => referenceModes.indexOf(String(a.data.generationMode)) - referenceModes.indexOf(String(b.data.generationMode)));
}

function preferredReferenceTarget(target: CanvasNode, references: Reference[], existing: Reference[], options?: CanvasConnectionOptions,
  candidates = referenceModeTargets(target, options)): CanvasNode | null {
  if (target.data.kind !== "video" || !references.length) return null;
  for (const candidate of candidates) {
    const candidateOptions = options?.getTargetOptions?.(candidate) || {};
    if (!capacityError(candidate, references, candidateOptions)) {
      const migrated = migrateTarget(candidate, existing, candidateOptions);
      return sameData(migrated.data, target.data)
        ? target : migrated;
    }
  }
  return null;
}

/** Reopening and parameter edits obey the same capability and reference order as new links. */
export function normalizeCanvasVideoReferenceMode(snapshot: CanvasSnapshot, target: CanvasNode,
  options?: CanvasConnectionOptions): CanvasNode {
  if (target.data.kind !== "video") return target;
  target = options?.resolveVideoDefaults?.(snapshot, target) ?? target;
  const currentOptions = options?.getTargetOptions?.(target) || {};
  if (currentOptions.referenceCapabilityKnown === false) return target;
  const references = collectReferences(snapshot, target, currentOptions);
  return preferredReferenceTarget(target, references, references, options) || target;
}

type CanvasConnectionAdmission = { target: CanvasNode } | { error: string; referenceModeRequired?: boolean };

/** Read-only menu preflight. Its references, mode candidates and migrations are
 * scoped to this one immutable snapshot; committing always creates a fresh one. */
export function createCanvasConnectionAdmissionPreflight(snapshot: CanvasSnapshot, target: CanvasNode,
  options?: CanvasConnectionOptions): (sources: CanvasNode[]) => CanvasConnectionAdmission {
  if (target.data.kind === "video") target = options?.resolveVideoDefaults?.(snapshot, target) ?? target;
  const optionCache = new Map<CanvasNode, CanvasConnectionTargetOptions>();
  const targetOptions = (node: CanvasNode) => {
    let value = optionCache.get(node);
    if (!value) { value = options?.getTargetOptions?.(node) || {}; optionCache.set(node, value); }
    return value;
  };
  const currentOptions = targetOptions(target);
  const existing = collectReferences(snapshot, target, currentOptions);
  let variants: CanvasNode[] | undefined;
  const targetVariants = () => variants ||= (options?.getTargetVariants?.(target) || [])
    .map(patch => ({ ...target, data: { ...target.data, ...patch } }));
  let referenceTargets: CanvasNode[] | undefined;
  const referenceCandidates = () => referenceTargets ||= (options?.getTargetVariants ? targetVariants() : [target])
    .filter(candidate => referenceModes.includes(String(candidate.data.generationMode)))
    .sort((a, b) => referenceModes.indexOf(String(a.data.generationMode)) - referenceModes.indexOf(String(b.data.generationMode)));
  const migrations = new Map<CanvasNode, CanvasNode>();
  const migratedTarget = (candidate: CanvasNode) => {
    let migrated = migrations.get(candidate);
    if (!migrated) {
      migrated = migrateTarget(candidate, existing, targetOptions(candidate));
      if (sameData(migrated.data, target.data)) migrated = target;
      migrations.set(candidate, migrated);
    }
    return migrated;
  };
  const capacity = (candidate: CanvasConnectionTargetOptions) => Math.min(candidate.referenceTotalLimit ?? Infinity,
    candidate.mediaSlots?.reduce((sum, slot) => sum + Math.max(0, Number(slot.limit ?? 1)), 0) ?? candidate.imageReferenceLimit ?? Infinity);

  return sources => {
    const references = [...existing];
    for (const source of sources) {
      const mediaType = kindOf(source);
      if (!mediaType) continue;
      const reference = { nodeId: source.id, assetId: text(source.data.assetId), url: sourceUrl(source), mediaType };
      if (!references.some(ref => sameReference(ref, reference))) references.push(reference);
    }
    const currentError = capacityError(target, references, currentOptions);
    if (currentOptions.referenceCapabilityKnown === false && currentError) return { error: currentError };
    const candidates = target.data.kind === "video" && references.length ? referenceCandidates() : [];
    for (const candidate of candidates) {
      if (!capacityError(candidate, references, targetOptions(candidate))) return { target: migratedTarget(candidate) };
    }
    if (candidates.length) return { error: capacityError(candidates[0], references, targetOptions(candidates[0])) ||
      "当前模型的参考模式无法容纳所选素材。", referenceModeRequired: true };
    if (!currentError) return { target };
    let bestError = currentError, bestCapacity = capacity(currentOptions);
    for (const candidate of targetVariants()) {
      const candidateOptions = targetOptions(candidate), error = capacityError(candidate, references, candidateOptions);
      if (error) {
        if (capacity(candidateOptions) > bestCapacity) { bestError = error; bestCapacity = capacity(candidateOptions); }
        continue;
      }
      return { target: migratedTarget(candidate) };
    }
    return { error: bestError };
  };
}

/** One admission decision for an entire gesture, including all already-bound references. */
export function admitCanvasConnectionSelection(snapshot: CanvasSnapshot, target: CanvasNode, sources: CanvasNode[], options?: CanvasConnectionOptions):
  CanvasConnectionAdmission {
  return createCanvasConnectionAdmissionPreflight(snapshot, target, options)(sources);
}
