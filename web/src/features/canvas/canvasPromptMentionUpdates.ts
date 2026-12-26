import { canvasPromptSemanticsEqual, rebaseCanvasPromptMentions, remapCanvasPromptMentions, type CanvasMentionConnectionOptions } from "./canvasMentionReferences";
import { updateCanvasNodeData } from "./canvasState";
import type { CanvasEdge, CanvasSnapshot } from "./types";

const referenceKeys = ["imageUrls", "image_urls", "referenceImageUrl", "reference_image_url", "referenceNodeIds", "referenceAssetIds",
  "referenceMediaUrlsBySlot", "referenceMediaNodeIdsBySlot", "referenceMediaAssetIdsBySlot", "sourceMedia"] as const;

function incomingReferenceSources(edges: CanvasEdge[]) {
  const targets = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.data?.canvasConnection !== true) continue;
    const sources = targets.get(edge.target);
    if (sources) sources.push(edge.source);
    else targets.set(edge.target, [edge.source]);
  }
  return targets;
}

function changedReferenceTargets(before: CanvasEdge[], after: CanvasEdge[]) {
  const changed = new Set<string>();
  if (before === after) return changed;
  // connectedReferences consumes ordered source/target pairs marked as canvas
  // connections. Slot keys/order live in the target's referenceMedia*BySlot
  // fields, not on edges. Selection, handles and paint never affect numbering.
  const previous = incomingReferenceSources(before), next = incomingReferenceSources(after);
  for (const target of new Set([...previous.keys(), ...next.keys()])) {
    const oldSources = previous.get(target) ?? [], newSources = next.get(target) ?? [];
    if (oldSources.length !== newSources.length || oldSources.some((source, index) => source !== newSources[index])) changed.add(target);
  }
  return changed;
}

/** Keep numeric mentions attached to their original references after document edits. */
export function remapChangedCanvasPromptMentions(current: CanvasSnapshot, snapshot: CanvasSnapshot,
  connectionOptions: CanvasMentionConnectionOptions = {}, promptAlreadyRemappedNodeId?: string): CanvasSnapshot {
  let next = snapshot;
  const changedTargets = changedReferenceTargets(current.edges, next.edges);
  const previousNodes = new Map(current.nodes.map(node => [node.id, node]));
  for (const node of next.nodes) {
    // A mention transaction already remapped this node before inserting the new token.
    if (node.id === promptAlreadyRemappedNodeId) continue;
    const previous = previousNodes.get(node.id);
    if (!previous || previous.data.prompt !== node.data.prompt || !String(node.data.prompt || "").includes("@")) continue;
    if (!changedTargets.has(node.id) && referenceKeys.every(key => previous.data[key] === node.data[key])) continue;
    const prompt = remapCanvasPromptMentions(current, next, node.id, connectionOptions);
    if (prompt !== node.data.prompt) next = updateCanvasNodeData(next, node.id, { prompt });
  }
  return next;
}

/** Partial history inversion can restore a prompt while retaining newer remote reference arrays. */
export function rebaseCanvasHistoryPromptMentions(current: CanvasSnapshot, snapshot: CanvasSnapshot, historical: CanvasSnapshot,
  edited: CanvasSnapshot, connectionOptions: CanvasMentionConnectionOptions = {}): CanvasSnapshot {
  let next = snapshot;
  const currentNodes = new Map(current.nodes.map(node => [node.id, node]));
  const editedNodes = new Map(edited.nodes.map(node => [node.id, node]));
  for (const node of snapshot.nodes) {
    if (!node.data.prompt?.includes("@")) continue;
    const currentNode = currentNodes.get(node.id);
    const ownsPrompt = !currentNode || currentNode.data.prompt === editedNodes.get(node.id)?.data.prompt &&
      canvasPromptSemanticsEqual(edited, current, node.id, String(editedNodes.get(node.id)?.data.prompt ?? ""), String(currentNode.data.prompt ?? ""), connectionOptions);
    const source = ownsPrompt ? historical : current;
    const prompt = rebaseCanvasPromptMentions(source, snapshot, node.id, node.data.prompt, connectionOptions);
    if (prompt !== node.data.prompt) next = updateCanvasNodeData(next, node.id, { prompt });
  }
  return next;
}
