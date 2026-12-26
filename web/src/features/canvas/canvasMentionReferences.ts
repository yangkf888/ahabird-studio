import { connectCanvasNodesFromSelection, createCanvasConnectionSelectionPreflight, getCanvasConnectionMediaUrl, getCanvasSelectionConnectionError,
  type CanvasConnectionOptions, type CanvasConnectionTargetOptions } from "./canvasConnections";
import { getCanvasExplicitImageReferenceUrls } from "./canvasImageReferences";
import { getCanvasEdgeIndex, getCanvasNodeIndex } from "./canvasGraphIndex";
import { buildCanvasNodeInputFromAsset } from "./hooks/useCanvasAssetActions";
import { addCanvasNode, updateCanvasNodeData } from "./canvasState";
import { applyPromptMentionSuggestion, type PromptMentionCommit, type PromptMentionCommitContext, type PromptMentionQuery } from "../../lib/prompt-mentions";
import type { SubjectLibrarySelection } from "../subjects/SubjectLibrarySelector";
import type { CanvasMediaType, CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";

export type CanvasMentionConnectionOptions = Omit<CanvasConnectionOptions, "getTargetOptions"> & {
  getTargetOptions?: (node: CanvasNode) => CanvasConnectionTargetOptions & {
    referenceTotalLimit?: number | null; referenceCapabilityKnown?: boolean;
  };
  includeUnavailable?: boolean;
};
export type CanvasMentionSuggestion = {
  id: string; value: string; label: string; title: string; description: string;
  aliases?: string[];
  previewUrl?: string; mediaType: CanvasMediaType; sourceNodeId: string; assetId?: string;
  group?: "connected" | "image" | "video" | "audio";
  groupLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
};
type MentionInput = { snapshot: CanvasSnapshot; targetNodeId: string; sourceNodeId: string;
  connectionOptions?: CanvasMentionConnectionOptions };
export type CanvasMentionReferenceResult = { snapshot: CanvasSnapshot; suggestion: CanvasMentionSuggestion };
const labels = { image: "图片", video: "视频", audio: "音频" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const list = (value: unknown): string[] => Array.isArray(value) ? value.map(text) : [];
const mediaKind = (node: CanvasNode | undefined): CanvasMediaType | null => node &&
  ["image", "video", "audio"].includes(node.type || "") && node.data.kind === node.type &&
  !node.data.artifactReference && (!node.data.mediaType || node.data.mediaType === node.type)
  ? node.type as CanvasMediaType : null;
type ConnectedReference = { sourceNodeId: string; assetId: string; previewUrl: string; mediaType: CanvasMediaType; title: string };
const identity = (item: ConnectedReference | CanvasMentionSuggestion) => `${item.mediaType}:${item.assetId ? `asset:${item.assetId}`
  : item.sourceNodeId ? `node:${item.sourceNodeId}` : `url:${item.previewUrl || ""}`}`;
const numericMentionPattern = /(?<![A-Za-z0-9_.%+@-])@(图片|视频|音频|主体|subject|image|video|audio)[1-9]\d*(?![A-Za-z0-9_]|\.[A-Za-z0-9])/gu;

/** Match the owner order: sorted media slots, then direct references; images also include incoming edges. */
function connectedReferences(snapshot: CanvasSnapshot, targetNodeId: string, options?: CanvasMentionConnectionOptions): ConnectedReference[] {
  const index = getCanvasNodeIndex(snapshot.nodes), byId = index.nodesById;
  const target = byId.get(targetNodeId);
  if (!target) return [];
  const incoming = (getCanvasEdgeIndex(snapshot.edges).incomingEdgesByTarget.get(targetNodeId) || [])
    .filter(edge => edge.data?.canvasConnection === true)
    .map(edge => byId.get(edge.source)).filter((node): node is CanvasNode => Boolean(node));
  const incomingOrder = new Map<CanvasNode, number>();
  incoming.forEach((node, order) => { if (!incomingOrder.has(node)) incomingOrder.set(node, order); });
  const chooseSource = (nodes: readonly CanvasNode[] | undefined, kind: CanvasMediaType, url?: string) => {
    let chosen: CanvasNode | undefined, order = Infinity;
    for (const node of nodes || []) {
      if (node.id === targetNodeId || mediaKind(node) !== kind || url && getCanvasConnectionMediaUrl(node) !== url) continue;
      const candidateOrder = incomingOrder.get(node) ?? Infinity;
      if (!chosen || candidateOrder < order) { chosen = node; order = candidateOrder; }
    }
    return chosen;
  };
  const indexedMedia = () => index.media;
  const slots = options?.getTargetOptions?.(target).mediaSlots || [];
  const result: ConnectedReference[] = [], seen = new Set<string>();
  const append = (node: CanvasNode | undefined, kind: CanvasMediaType, assetId = "", url = "") => {
    if (node && (node.id === targetNodeId || !mediaKind(node))) return;
    const item = { sourceNodeId: node?.id || "", assetId: text(node?.data.assetId) || assetId,
      previewUrl: node ? getCanvasConnectionMediaUrl(node) || url : url, mediaType: mediaKind(node) || kind,
      title: node?.data.title || `${labels[kind]}参考素材` };
    if ((!item.sourceNodeId && !item.assetId && !item.previewUrl) || seen.has(identity(item))) return;
    seen.add(identity(item)); result.push(item);
  };
  const appendEntries = (nodeIds: string[], assetIds: string[], urls: string[], kind: CanvasMediaType) => {
    for (let index = 0; index < Math.max(nodeIds.length, assetIds.length, urls.length); index += 1) {
      const source = byId.get(nodeIds[index]);
      if (source) {
        // Durable Asset lists can be shorter than node lists while a Subject
        // has not generated yet. A node identity must never borrow the next
        // ready Subject's Asset or preview just because it shares an index.
        const assetIndex = assetIds.indexOf(text(source.data.assetId));
        append(source, kind, "", assetIndex >= 0 ? urls[assetIndex] || "" : "");
        continue;
      }
      append(assetIds[index] && chooseSource(indexedMedia().byAssetId.get(assetIds[index]), kind) ||
        urls[index] && chooseSource(indexedMedia().byUrl.get(urls[index].toLowerCase()), kind, urls[index]) || undefined,
      kind, assetIds[index] || "", urls[index] || "");
    }
  };
  const data = target.data;
  const slotKeys = [...new Set([...Object.keys(data.referenceMediaNodeIdsBySlot || {}),
    ...Object.keys(data.referenceMediaAssetIdsBySlot || {}), ...Object.keys(data.referenceMediaUrlsBySlot || {})])].sort();
  for (const key of slotKeys) {
    const kind = slots.find(slot => slot.key === key)?.mediaType || (/audio/u.test(key) ? "audio" : /video/u.test(key) ? "video" : "image");
    appendEntries(list(data.referenceMediaNodeIdsBySlot?.[key]), list(data.referenceMediaAssetIdsBySlot?.[key]), list(data.referenceMediaUrlsBySlot?.[key]), kind);
  }
  appendEntries(list(data.referenceNodeIds), list(data.referenceAssetIds), getCanvasExplicitImageReferenceUrls(data), "image");
  if (target.type === "image" || target.type === "text") incoming.forEach(node => append(node, mediaKind(node) || "image"));
  return result;
}

export function getCanvasConnectedMentionSuggestions(snapshot: CanvasSnapshot, targetNodeId: string,
  connectionOptions?: CanvasMentionConnectionOptions): CanvasMentionSuggestion[] {
  const counts = { image: 0, video: 0, audio: 0 };
  return connectedReferences(snapshot, targetNodeId, connectionOptions).map(item => {
    const { mediaType, sourceNodeId, assetId, previewUrl, title } = item;
    const index = ++counts[mediaType], value = `@${labels[mediaType]}${index}`;
    const aliases = (mediaType === "image" ? ["主体", "subject", "image"] : [mediaType]).map(label => `@${label}${index}`);
    return { id: sourceNodeId ? `canvas-node-${sourceNodeId}` : `canvas-reference-${identity(item)}`,
      sourceNodeId, value, aliases, label: value, title, description: title, mediaType,
      ...(previewUrl ? { previewUrl } : {}), ...(assetId ? { assetId } : {}) };
  });
}

function descendantsOf(snapshot: CanvasSnapshot, targetNodeId: string): Set<string> {
  const edges = new Map<string, string[]>();
  for (const edge of snapshot.edges) {
    const targets = edges.get(edge.source) || [];
    targets.push(edge.target); edges.set(edge.source, targets);
  }
  const visited = new Set<string>(), pending = [targetNodeId];
  while (pending.length) {
    const nodeId = pending.pop()!;
    if (visited.has(nodeId)) continue;
    visited.add(nodeId);
    pending.push(...(edges.get(nodeId) || []));
  }
  return visited;
}

function referenceUnavailableReason(snapshot: CanvasSnapshot, target: CanvasNode, source: CanvasNode,
  connectionOptions?: CanvasMentionConnectionOptions,
  descendants = descendantsOf(snapshot, target.id),
  getConnectionError?: (source: CanvasNode) => string | null): string | null {
  const kind = mediaKind(source), sourceNodeId = source.id, targetNodeId = target.id;
  const limits = connectionOptions?.getTargetOptions?.(target) || {};
  if (limits.referenceCapabilityKnown === false) return "模型信息未加载，暂不能添加引用";
  if (!kind) return "此节点不能作为媒体参考";
  if (descendants.has(sourceNodeId)) return "此引用会形成循环连接";
  const durableSource = UUID.test(text(source.data.assetId)) ||
    UUID.test(text(source.data.taskId)) && UUID.test(text(source.data.mediaId || source.data.media_id));
  if (!durableSource || !getCanvasConnectionMediaUrl(source)) return "素材尚未就绪，请稍后再试";
  const error = getConnectionError ? getConnectionError(source)
    : getCanvasSelectionConnectionError(snapshot, { source: sourceNodeId, target: targetNodeId }, [], connectionOptions);
  if (!error) return null;
  // Keep the concise mention-menu reasons while using the same negotiated
  // capability and combined-capacity decision as drag and batch connections.
  const capacity = error.match(/^(图片|视频|音频)参考最多 (\d+) 个/u);
  if (capacity) return `${capacity[1]}参考数量已满（最多 ${capacity[2]} 个）`;
  return error.includes("不支持") ? `当前模型不支持${labels[kind]}参考` : error;
}

export function applyCanvasMentionReference({ snapshot, targetNodeId, sourceNodeId,
  connectionOptions }: MentionInput): CanvasMentionReferenceResult | null {
  const source = snapshot.nodes.find(node => node.id === sourceNodeId);
  const target = snapshot.nodes.find(node => node.id === targetNodeId);
  const kind = mediaKind(source);
  if (!source || !target || !kind || sourceNodeId === targetNodeId) return null;
  const current = getCanvasConnectedMentionSuggestions(snapshot, targetNodeId, connectionOptions);
  const existing = current.find(item => item.sourceNodeId === sourceNodeId || item.assetId && item.assetId === source.data.assetId);
  if (existing) return { snapshot, suggestion: existing };
  if (referenceUnavailableReason(snapshot, target, source, connectionOptions)) return null;
  const next = connectCanvasNodesFromSelection(snapshot, { source: sourceNodeId, target: targetNodeId }, [], connectionOptions);
  const suggestion = getCanvasConnectedMentionSuggestions(next, targetNodeId, connectionOptions)
    .find(item => item.sourceNodeId === sourceNodeId || item.assetId && item.assetId === source.data.assetId);
  return suggestion ? { snapshot: next, suggestion } : null;
}

/** Listing runs only the shared preflight; the selected source is connected exactly once on selection. */
export function getCanvasMentionSuggestions(snapshot: CanvasSnapshot, targetNodeId: string,
  connectionOptions?: CanvasMentionConnectionOptions): CanvasMentionSuggestion[] {
  const target = snapshot.nodes.find(node => node.id === targetNodeId);
  if (!target) return [];
  // Listing may inspect hundreds of sources against the same few mode
  // candidates. Cache capability work for this one synchronous menu read only.
  const targetOptions = new Map<CanvasNode, CanvasConnectionTargetOptions>();
  const targetVariants = new Map<CanvasNode, Partial<CanvasNodeData>[]>();
  const cachedOptions: CanvasMentionConnectionOptions = { ...connectionOptions,
    ...(connectionOptions?.getTargetOptions ? { getTargetOptions: (node: CanvasNode) => {
      if (!targetOptions.has(node)) targetOptions.set(node, connectionOptions.getTargetOptions!(node));
      return targetOptions.get(node)!;
    } } : {}),
    ...(connectionOptions?.getTargetVariants ? { getTargetVariants: (node: CanvasNode) => {
      if (!targetVariants.has(node)) targetVariants.set(node, connectionOptions.getTargetVariants!(node));
      return targetVariants.get(node)!;
    } } : {}) };
  const connected = getCanvasConnectedMentionSuggestions(snapshot, targetNodeId, cachedOptions);
  const descendants = descendantsOf(snapshot, targetNodeId);
  const getConnectionError = createCanvasConnectionSelectionPreflight(snapshot, target, cachedOptions);
  const known = new Set(connected.map(identity));
  const suggestions = connected.map(item => ({ ...item, group: "connected" as const, groupLabel: "已连接" }));
  const available: CanvasMentionSuggestion[] = [];
  for (const node of snapshot.nodes) {
    const mediaType = mediaKind(node);
    if (!mediaType || node.id === targetNodeId) continue;
    const candidate = { id: `canvas-node-${node.id}`, sourceNodeId: node.id, assetId: text(node.data.assetId),
      value: "", label: node.data.title, title: node.data.title, description: `画布${labels[mediaType]}`,
      mediaType, previewUrl: getCanvasConnectionMediaUrl(node), group: mediaType, groupLabel: `画布${labels[mediaType]}` };
    if (known.has(identity(candidate))) continue;
    const reason = referenceUnavailableReason(snapshot, target, node, cachedOptions, descendants, getConnectionError);
    if (reason && !connectionOptions?.includeUnavailable) continue;
    known.add(identity(candidate));
    available.push({ ...candidate, ...(reason ? { disabled: true, disabledReason: reason } : {}) });
  }
  return [...suggestions, ...available];
}

/** Reordering updates known numeric tokens simultaneously; removed sources cannot silently change identity. */
export function remapCanvasPromptMentions(before: CanvasSnapshot, after: CanvasSnapshot, targetNodeId: string,
  connectionOptions?: CanvasMentionConnectionOptions): string {
  const previousPrompt = String(before.nodes.find(node => node.id === targetNodeId)?.data.prompt ?? "");
  const nextPrompt = String(after.nodes.find(node => node.id === targetNodeId)?.data.prompt ?? "");
  if (previousPrompt !== nextPrompt) return nextPrompt;
  return rebaseCanvasPromptMentions(before, after, targetNodeId, nextPrompt, connectionOptions);
}

/** A merge/history caller knows which snapshot owns this prompt's reference numbering. */
export function rebaseCanvasPromptMentions(source: CanvasSnapshot, after: CanvasSnapshot, targetNodeId: string,
  prompt: string, connectionOptions?: CanvasMentionConnectionOptions): string {
  return remapPrompt(source, after, targetNodeId, prompt, connectionOptions).prompt;
}

/** Live nodes precede Asset aliases. Ownership reserves pairs; remapping lets aliases converge. */
function matchMentionReferences(before: CanvasMentionSuggestion[], after: CanvasMentionSuggestion[],
  { exclusive = false }: { exclusive?: boolean } = {}) {
  const matches = new Map<CanvasMentionSuggestion, CanvasMentionSuggestion>(), claimed = new Set<CanvasMentionSuggestion>();
  const byNode = new Map(after.filter(item => item.sourceNodeId).map(item => [`${item.mediaType}:${item.sourceNodeId}`, item]));
  for (const item of before) {
    const match = item.sourceNodeId ? byNode.get(`${item.mediaType}:${item.sourceNodeId}`) : undefined;
    if (match) { matches.set(item, match); claimed.add(match); }
  }
  const byIdentity = new Map(after.filter(item => !exclusive || !claimed.has(item)).map(item => [identity(item), item]));
  for (const item of before) {
    if (matches.has(item)) continue;
    const match = byIdentity.get(identity(item));
    if (match) { matches.set(item, match); if (exclusive) byIdentity.delete(identity(item)); }
  }
  return matches;
}

/** Compare authored text with numeric mentions bound to corresponding live sources. */
export function canvasPromptSemanticsEqual(before: CanvasSnapshot, after: CanvasSnapshot, targetNodeId: string,
  beforePrompt: string, afterPrompt: string, connectionOptions?: CanvasMentionConnectionOptions): boolean {
  if (beforePrompt === afterPrompt && !beforePrompt.match(numericMentionPattern)) return true;
  const previous = getCanvasConnectedMentionSuggestions(before, targetNodeId, connectionOptions);
  const next = getCanvasConnectedMentionSuggestions(after, targetNodeId, connectionOptions);
  const matches = matchMentionReferences(previous, next, { exclusive: true });
  const semanticParts = (suggestions: CanvasMentionSuggestion[], prompt: string) => {
    const matches = [...prompt.matchAll(numericMentionPattern)];
    if (!matches.length) return [prompt];
    const bindings = new Map(suggestions.flatMap(item => [item.value, ...(item.aliases ?? [])].map(value => [value, item] as const)));
    const parts: Array<string | { reference: CanvasMentionSuggestion | undefined; token: string }> = [];
    let end = 0;
    for (const match of matches) {
      parts.push(prompt.slice(end, match.index), { reference: bindings.get(match[0]), token: match[0] });
      end = match.index + match[0].length;
    }
    parts.push(prompt.slice(end));
    return parts;
  };
  const previousParts = semanticParts(previous, beforePrompt), nextParts = semanticParts(next, afterPrompt);
  return previousParts.length === nextParts.length && previousParts.every((part, index) => {
    const nextPart = nextParts[index];
    if (typeof part === "string" || typeof nextPart === "string") return part === nextPart;
    if (part.reference || nextPart.reference) return Boolean(part.reference && nextPart.reference && matches.get(part.reference) === nextPart.reference);
    // Unknown numeric tokens remain literal atoms; deleting a known source
    // cannot make its old token equal to plain text or an unresolved token.
    return part.token === nextPart.token;
  });
}

function remapPrompt(before: CanvasSnapshot, after: CanvasSnapshot, targetNodeId: string, prompt: string,
  connectionOptions?: CanvasMentionConnectionOptions, query?: PromptMentionQuery) {
  const suggestions = getCanvasConnectedMentionSuggestions(after, targetNodeId, connectionOptions);
  const previous = getCanvasConnectedMentionSuggestions(before, targetNodeId, connectionOptions);
  const matches = matchMentionReferences(previous, suggestions);
  const replacement = new Map(previous.flatMap(item => {
    const match = matches.get(item);
    return [item.value, ...(item.aliases || [])].map(value => [value,
      match ? value.replace(/[1-9]\d*$/u, match.value.match(/[1-9]\d*$/u)![0]) : ""] as const);
  }));
  let queryShift = 0;
  const remapped = prompt.replace(numericMentionPattern,
    (value: string, _kind: string, offset: number) => {
      // The active query is replaced by the selected source, not renumbered as an old token.
      if (query && offset < query.rangeEnd && offset + value.length > query.rangeStart) return value;
      const next = replacement.get(value) ?? value;
      if (query && offset + value.length <= query.rangeStart) queryShift += next.length - value.length;
      return next;
    });
  return { prompt: remapped, query: query && { ...query, rangeStart: query.rangeStart + queryShift, rangeEnd: query.rangeEnd + queryShift } };
}

/** Prepare one owner update; a rejected or stale selection never leaves a new connection behind. */
export function completeCanvasMentionSelection({ snapshot, targetNodeId, result, selection, connectionOptions }: {
  snapshot: CanvasSnapshot; targetNodeId: string; result: CanvasMentionReferenceResult | null;
  selection: PromptMentionCommitContext; connectionOptions?: CanvasMentionConnectionOptions;
}): ({ snapshot: CanvasSnapshot } & PromptMentionCommit) | { error: string } | null {
  const target = snapshot.nodes.find(node => node.id === targetNodeId);
  if (!target || target.data.artifactReference || !result || String(target.data.prompt || "") !== selection.value ||
    !result.suggestion.value.startsWith("@") || result.suggestion.disabled ||
    selection.query.rangeStart < 0 || selection.query.rangeEnd > selection.value.length ||
    selection.query.rangeEnd <= selection.query.rangeStart || selection.value[selection.query.rangeStart] !== "@") return null;
  const remapped = remapPrompt(snapshot, result.snapshot, targetNodeId, selection.value, connectionOptions, selection.query);
  const insertion = applyPromptMentionSuggestion(remapped.prompt, remapped.query!, result.suggestion);
  if (typeof selection.maxLength === "number" && selection.maxLength > 0 && insertion.nextValue.length > selection.maxLength) {
    return { error: "添加引用后超过提示词长度上限。" };
  }
  const resetFailedDraft = target.data.status === "failed" && !String(target.data.outputText || "").trim() && !String(target.data.mediaUrl || "").trim();
  return { ...insertion, suggestion: result.suggestion,
    snapshot: updateCanvasNodeData(result.snapshot, targetNodeId, { prompt: insertion.nextValue, promptSourceNodeId: undefined, errorMessage: "",
      ...(resetFailedDraft ? { taskId: undefined, status: "idle", progress: undefined } : {}) }, connectionOptions) };
}

export function applyCanvasSubjectMentionReference(input: Omit<MentionInput, "sourceNodeId"> & {
  selection: SubjectLibrarySelection; sourceNodeId: string; position: { x: number; y: number }
}): CanvasMentionReferenceResult | null {
  const { snapshot, selection, targetNodeId, sourceNodeId, position, connectionOptions } = input;
  if (selection.source !== "imported-subject" || !UUID.test(selection.assetId) ||
    !["image", "video", "audio"].includes(selection.type) || !text(selection.url)) return null;
  const linked = getCanvasConnectedMentionSuggestions(snapshot, targetNodeId, connectionOptions)
    .find(item => item.mediaType === selection.type && item.assetId === selection.assetId);
  if (linked) return { snapshot, suggestion: linked };
  const target = snapshot.nodes.find(node => node.id === targetNodeId);
  if (!target || connectionOptions?.getTargetOptions?.(target).referenceCapabilityKnown === false) return null;
  const existing = snapshot.nodes.find(node => node.id !== targetNodeId && mediaKind(node) === selection.type && node.data.assetId === selection.assetId);
  if (existing) {
    // The Subject selector has already resolved this exact Asset in the current
    // scope. Reuse that preview without duplicating a still-hydrating node.
    const ready = getCanvasConnectionMediaUrl(existing) ? snapshot : { ...snapshot, nodes: snapshot.nodes.map(node =>
      node.id === existing.id ? { ...node, data: { ...node.data, mediaUrl: selection.url } } : node) };
    return applyCanvasMentionReference({ snapshot: ready, targetNodeId, sourceNodeId: existing.id, connectionOptions });
  }
  if (!sourceNodeId || snapshot.nodes.some(node => node.id === sourceNodeId)) return null;
  const next = addCanvasNode(snapshot, { ...buildCanvasNodeInputFromAsset(selection), id: sourceNodeId, position });
  return applyCanvasMentionReference({ snapshot: next, targetNodeId, sourceNodeId, connectionOptions });
}
