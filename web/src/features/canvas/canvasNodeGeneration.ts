import type { V2CanvasImageGenerationItem, V2CanvasNodeGenerationItem } from "./v2-canvas-node-generation-client";
import { applyCanvasTextGenerationResult } from "./canvasTextGeneration";
import { getCanvasNodeSize } from "./canvasGroups";
import type { CanvasNode, CanvasNodeData, CanvasSnapshot } from "./types";
import { taskFailureMessage } from "../tasks/task-failure";

/** A new request owns a new output; none of the previous preview is reusable. */
export const canvasGenerationOutputReset: Partial<CanvasNodeData> = {
  taskId: undefined, imageResultsAppliedTaskId: undefined, assetId: undefined, mediaId: undefined, media_id: undefined,
  mediaUrl: "", sourceUrl: undefined, downloadUrl: undefined, completedAt: undefined,
  thumbnailUrl: undefined, thumbnailWidth: undefined, thumbnailHeight: undefined,
  posterUrl: undefined, previewVariants: undefined, playbackUrl: undefined, playbackSourceUrl: undefined,
  mediaWidth: undefined, mediaHeight: undefined, durationSeconds: undefined
};

type AdmitImageNodes = (existing: number, added: number) => boolean;
function applyCanvasImageOutputs(snapshot: CanvasSnapshot, item: V2CanvasImageGenerationItem, admit?: AdmitImageNodes): CanvasSnapshot {
  const source = snapshot.nodes.find(node => node.id === item.nodeId);
  if (!item.result || !source || source.data.kind !== "image" || source.data.status !== "success" || source.data.taskId !== item.taskId ||
    (source.data.mediaId || source.data.media_id) !== item.result.mediaId ||
    source.data.assetId !== item.result.assetId || source.data.imageResultsAppliedTaskId === item.taskId) return snapshot;
  const outputs = item.result.additionalImages ?? [];
  if (!outputs.length && (source.data.imageCount ?? 1) <= 1) return snapshot;
  const additions: CanvasNode[] = [];
  const ids = new Set(snapshot.nodes.map(node => node.id));
  const missing = outputs.filter(output => !ids.has(`canvas-image:${output.assetId}`)).length;
  if (missing && admit && !admit(snapshot.nodes.length, missing)) return snapshot;
  const gap = 64;
  const sourceWidth = getCanvasNodeSize(source).width;
  const occupied = snapshot.nodes.map(node => ({ ...node.position, ...getCanvasNodeSize(node) }));
  for (const [index, output] of outputs.entries()) {
    const id = `canvas-image:${output.assetId}`;
    if (ids.has(id)) continue;
    const node: CanvasNode = { id, type: "image", position: { ...source.position }, data: {
      kind: "image", title: `${Array.from(source.data.title).slice(0, 192).join("")} · ${index + 2}`,
      canvasRole: "output", source: "asset", status: "success", mediaType: "image", assetId: output.assetId,
      aspectRatio: item.ratio, resolution: item.resolution, createdFromNodeIds: [source.id],
      ...(source.data.panorama720 ? { panorama720: true } : {})
    } };
    const size = getCanvasNodeSize(node);
    const x = source.position.x + sourceWidth + gap + (index % 2) * (size.width + gap);
    let y = source.position.y;
    // Keep existing nodes and moved results in place. Search down this column for a free slot.
    for (const box of occupied.filter(box => x < box.x + box.width + gap && x + size.width + gap > box.x).sort((a, b) => a.y - b.y)) {
      if (y + size.height + gap <= box.y) break;
      y = Math.max(y, box.y + box.height + gap);
    }
    node.position = { x, y };
    additions.push(node);
    occupied.push({ x, y, ...size });
  }
  // Persist the marker together with the siblings so deleting a result is respected on reload.
  return { ...snapshot, updatedAt: item.updatedAt, nodes: [...snapshot.nodes.map(node => node === source
    ? { ...node, data: { ...node.data, imageResultsAppliedTaskId: item.taskId } } : node), ...additions],
    ...(snapshot.groups && additions.length ? { groups: snapshot.groups.map(group => group.nodeIds.includes(source.id)
      ? { ...group, nodeIds: [...group.nodeIds, ...additions.map(node => node.id)] } : group) } : {}) };
}

/** Live completion enriches only its exact output, never the user's current input draft. */
export function applyCompletedCanvasGenerationResults(snapshot: CanvasSnapshot,
  items: readonly V2CanvasNodeGenerationItem[], admit?: AdmitImageNodes): CanvasSnapshot {
  const byNode = new Map(items.filter(item => item.kind !== "text" && item.status === "success" && item.result &&
    ["current", "ready_to_apply"].includes(item.disposition)).map(item => [item.nodeId, item]));
  let changed = false;
  const nodes = snapshot.nodes.map(node => {
    const item = byNode.get(node.id);
    if (!item || item.kind === "text" || !item.result || node.data.kind !== item.kind ||
      node.data.status !== "success" || node.data.taskId !== item.taskId ||
      (node.data.mediaId || node.data.media_id) && (node.data.mediaId || node.data.media_id) !== item.result.mediaId ||
      node.data.assetId && node.data.assetId !== item.result.assetId) return node;
    if (node.data.assetId === item.result.assetId && node.data.mediaId === item.result.mediaId &&
      node.data.media_id === item.result.mediaId) return node;
    changed = true;
    return { ...node, data: { ...node.data, assetId: item.result.assetId,
      mediaId: item.result.mediaId, media_id: item.result.mediaId } };
  });
  let next = changed ? { ...snapshot, nodes } : snapshot;
  for (const item of byNode.values()) if (item.kind === "image") next = applyCanvasImageOutputs(next, item, admit);
  return next;
}

const generationFailureMessage = (item: V2CanvasNodeGenerationItem, node: CanvasNodeData, fallback: string) => {
  if (item.status !== "failed") return "";
  if (item.failure) return taskFailureMessage(item.failure);
  if (node.taskId === item.taskId && node.errorMessage) return node.errorMessage;
  return fallback;
};

export function getCanvasTextReferenceCounts(snapshot: CanvasSnapshot, nodeId: string) {
  const sourceNodeIds = new Set(snapshot.edges
    .filter((edge) => edge.target === nodeId && edge.data?.canvasConnection === true)
    .map((edge) => edge.source));
  let referenceImageCount = 0;
  let referenceVideoCount = 0;
  for (const sourceNodeId of sourceNodeIds) {
    const sourceNode = snapshot.nodes.find((node) => node.id === sourceNodeId);
    const mediaType = String(sourceNode?.data.mediaType || sourceNode?.data.kind || "").trim();
    if (mediaType === "image") referenceImageCount += 1;
    if (mediaType === "video") referenceVideoCount += 1;
  }
  return Object.freeze({ referenceImageCount, referenceVideoCount });
}

export function applyCurrentCanvasNodeGenerations(
  snapshot: CanvasSnapshot,
  items: readonly V2CanvasNodeGenerationItem[],
  failureMessage: string,
  textFailureMessage = failureMessage,
  imageFailureMessage = failureMessage,
  audioFailureMessage = failureMessage,
  admit?: AdmitImageNodes
): CanvasSnapshot {
  const currentByNodeId = new Map(
    items.filter((item) => item.disposition === "current" ||
      (item.disposition === "ready_to_apply" && item.kind !== "text" && item.status === "success" && item.result))
      .map((item) => [item.nodeId, item])
  );
  if (currentByNodeId.size === 0) return snapshot;
  let changed = false;
  const nodes = snapshot.nodes.map((node) => {
    const item = currentByNodeId.get(node.id);
    if (!item) return node;
    if (item.kind === "text" || node.data.kind !== item.kind) return node;
    // An explicit replacement can keep the same prompt and node id. The
    // previous generation is still the latest Task, but no longer its content.
    if (node.data.canvasRole === "reference" && node.data.assetId && !node.data.taskId &&
      node.data.assetId !== item.result?.assetId && ["asset", "upload", "generated", "imported-subject"].includes(String(node.data.source))) return node;
    const historicalOutput = item.disposition === "ready_to_apply";
    if (historicalOutput && (["queued", "running"].includes(String(node.data.status)) ||
      (node.data.taskId && node.data.taskId !== item.taskId) ||
      (node.data.assetId && node.data.assetId !== item.result?.assetId) ||
      ((node.data.mediaId || node.data.media_id) && (node.data.mediaId || node.data.media_id) !== item.result?.mediaId))) return node;
    const sameResult = item.result && (node.data.assetId === item.result.assetId ||
      (node.data.taskId === item.taskId && (node.data.mediaId || node.data.media_id) === item.result.mediaId));
    changed = true;
    return {
      ...node,
      data: {
        ...node.data,
        taskId: item.taskId,
        // Restoring an output never restores the old input draft. A completed
        // result remains viewable after the user edits the next prompt/settings.
        ...(!historicalOutput ? {
          routeKey: node.data.routeKey || item.routeKey,
          ...(item.kind !== "audio" ? { resolution: node.data.resolution || item.resolution,
          aspectRatio: node.data.aspectRatio || item.ratio } : {}),
          ...(item.kind === "video" ? { duration: node.data.duration || String(item.duration) } : {})
        } : {}),
        status: item.status,
        errorMessage: generationFailureMessage(item, node.data,
          item.kind === "image" ? imageFailureMessage : item.kind === "audio" ? audioFailureMessage : failureMessage),
        providerId: undefined,
        credentialLabel: undefined,
        model: undefined,
        ...(!sameResult ? { mediaUrl: "", sourceUrl: undefined, downloadUrl: undefined } : {}),
        mediaId: item.result?.mediaId,
        media_id: item.result?.mediaId,
        assetId: item.result?.assetId
      }
    };
  });
  let nextSnapshot = changed ? { ...snapshot, nodes, updatedAt: new Date().toISOString() } : snapshot;
  for (const item of currentByNodeId.values()) {
    if (item.kind === "image" && item.status === "success") nextSnapshot = applyCanvasImageOutputs(nextSnapshot, item, admit);
    if (item.kind !== "text") continue;
    const sourceNode = nextSnapshot.nodes.find((node) => node.id === item.nodeId);
    if (!sourceNode || sourceNode.data.kind !== "text" || sourceNode.data.artifactReference !== undefined) continue;
    if (item.status === "success" && item.result) {
      const existingResult = nextSnapshot.nodes.find((node) => node.id === item.result?.nodeId);
      if (existingResult) {
        nextSnapshot = {
          ...nextSnapshot,
          nodes: nextSnapshot.nodes.map((node) => node.id === item.nodeId || node.id === item.result?.nodeId
            ? { ...node, data: { ...node.data, providerId: undefined, credentialLabel: undefined, model: undefined } }
            : node)
        };
        continue;
      }
      nextSnapshot = applyCanvasTextGenerationResult(nextSnapshot, {
        sourceNodeId: item.nodeId,
        text: item.result.text,
        taskId: item.taskId,
        idFactory: () => item.result?.nodeId || "",
        completedAt: item.updatedAt
      });
      continue;
    }
    nextSnapshot = {
      ...nextSnapshot,
      nodes: nextSnapshot.nodes.map((node) => node.id === item.nodeId ? {
        ...node,
        data: {
          ...node.data,
          taskId: item.taskId,
          status: item.status,
          errorMessage: generationFailureMessage(item, node.data, textFailureMessage),
          providerId: undefined,
          credentialLabel: undefined,
          model: undefined
        }
      } : node),
      updatedAt: item.updatedAt
    };
  }
  return nextSnapshot;
}
