import { expect, it, vi } from "vitest";
import { getCanvasEdgeIndex, getCanvasNodeDependencyToken, getCanvasNodeIndex } from "./canvasGraphIndex";
import { getCanvasTextSourceMedia, isCanvasConnectionValid } from "./canvasConnections";
import { getCanvasReferenceDurationSecondsForSlot } from "./canvasImageReferences";
import type { CanvasEdge, CanvasNode, CanvasSnapshot } from "./types";

const media = (id: string, durationSeconds = 5): CanvasNode => ({ id, type: "video", position: { x: 0, y: 0 },
  data: { kind: "video", title: id, mediaType: "video", mediaUrl: `/${id}.mp4`, durationSeconds } });
const graph = (nodes: CanvasNode[], edges: CanvasEdge[] = []): CanvasSnapshot => ({ version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 }, nodes, edges });

it("shares node and incoming-edge indexes across readers, while replacements and reordering receive fresh indexes", () => {
  const nodes = [media("a"), media("b")], edges = [{ id: "first", source: "a", target: "text" }, { id: "second", source: "b", target: "text" }];
  const index = getCanvasNodeIndex(nodes), edgeIndex = getCanvasEdgeIndex(edges);
  expect(getCanvasNodeIndex(nodes)).toBe(index);
  expect(getCanvasEdgeIndex(edges)).toBe(edgeIndex);
  expect(index.nodesById.get("a")).toBe(nodes[0]);
  expect(edgeIndex.incomingEdgesByTarget.get("text")).toEqual(edges);
  expect(getCanvasEdgeIndex([...edges].reverse()).incomingEdgesByTarget.get("text")).toEqual([...edges].reverse());
  expect(getCanvasNodeIndex([nodes[1]]).nodesById.has("a")).toBe(false);
  expect(index.nodesById.has("a")).toBe(true);
});

it("keeps node lookup cheap without reading media metadata until a reference index is requested", () => {
  const readUrl = vi.fn(() => "/source.mp4"), node = media("a");
  Object.defineProperty(node.data, "mediaUrl", { get: readUrl });
  expect(getCanvasNodeIndex([node]).nodesById.get("a")).toBe(node);
  expect(readUrl).not.toHaveBeenCalled();
});

it("uses incoming edge order, invalidates deleted sources, and preserves Artifact/capability connection guards", () => {
  const a = media("a"), b = media("b"), target: CanvasNode = { id: "text", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Text" } };
  const edges = [{ id: "first", source: "a", target: "text" }, { id: "second", source: "b", target: "text" }];
  expect(getCanvasTextSourceMedia(graph([a, b, target], edges), "text").map(item => item.nodeId)).toEqual(["a", "b"]);
  expect(getCanvasTextSourceMedia(graph([a, b, target], [...edges].reverse()), "text").map(item => item.nodeId)).toEqual(["b", "a"]);
  expect(getCanvasTextSourceMedia(graph([b, target], edges), "text").map(item => item.nodeId)).toEqual(["b"]);
  const protectedSource = { ...a, data: { ...a.data, artifactReference: { artifactId: "protected" } } } as unknown as CanvasNode;
  expect(getCanvasTextSourceMedia(graph([protectedSource, target], edges), "text")).toEqual([]);
  expect(isCanvasConnectionValid(graph([protectedSource, target]), { source: "a", target: "text" })).toBe(false);
  const imageTarget: CanvasNode = { id: "image", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Image" } };
  expect(isCanvasConnectionValid(graph([a, imageTarget]), { source: "a", target: "image" }, { getTargetOptions: () => ({ imageReferenceLimit: 0 }) })).toBe(false);
});

it("indexes duration lookups once and preserves document-order precedence, primary URL matching and runtime override", () => {
  const first = media("a", 7), second = media("b", 11), ignored = media("ignored", 13);
  first.data.assetId = second.data.assetId = "shared-asset";
  first.data.sourceUrl = "/original-a.mp4";
  const reads = vi.fn(() => 13);
  Object.defineProperty(ignored.data, "durationSeconds", { get: reads });
  const snapshot = graph([first, second, ignored]);
  const byAssets = { kind: "video" as const, title: "Target", referenceMediaAssetIdsBySlot: { videos: ["shared-asset"] } };
  expect(getCanvasReferenceDurationSecondsForSlot(snapshot, byAssets, "videos")).toBe(7);
  const initialReads = reads.mock.calls.length;
  for (let count = 0; count < 50; count++) expect(getCanvasReferenceDurationSecondsForSlot(snapshot, byAssets, "videos")).toBe(7);
  expect(reads).toHaveBeenCalledTimes(initialReads);
  expect(getCanvasReferenceDurationSecondsForSlot(graph([second, first]), byAssets, "videos")).toBe(11);
  expect(getCanvasReferenceDurationSecondsForSlot(graph([second]), byAssets, "videos")).toBe(11);
  const byPreview = { kind: "video" as const, title: "Target", referenceMediaUrlsBySlot: { videos: ["/a.mp4"] } };
  expect(getCanvasReferenceDurationSecondsForSlot(snapshot, byPreview, "videos")).toBeUndefined();
  expect(getCanvasReferenceDurationSecondsForSlot(snapshot, { ...byPreview, referenceMediaUrlsBySlot: { videos: ["/ORIGINAL-A.mp4"] } }, "videos")).toBe(7);
  expect(getCanvasReferenceDurationSecondsForSlot(snapshot, { ...byAssets, referenceMediaDurationSecondsBySlot: { videos: 3 } }, "videos")).toBe(3);
  expect(getCanvasReferenceDurationSecondsForSlot(graph([{ ...first, data: { ...first.data, durationSeconds: 17 } }, second]), byAssets, "videos")).toBe(17);
});

it("keeps dependency tokens stable for unrelated edits and source geometry but updates them for media, permission and edge changes", () => {
  const source = media("a"), other = media("other"), target: CanvasNode = { id: "text", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Text" } };
  const edge = { id: "reference", source: "a", target: "text" }, original = graph([source, other, target], [edge]);
  const token = getCanvasNodeDependencyToken(original, target);
  expect(getCanvasNodeDependencyToken(graph([source, { ...other, data: { ...other.data, title: "Changed elsewhere" } }, target], [edge]), target)).toBe(token);
  expect(getCanvasNodeDependencyToken(graph([{ ...source, selected: true, position: { x: 90, y: 80 } }, other, target], [{ ...edge, selected: true }]), target)).toBe(token);
  expect(getCanvasNodeDependencyToken(graph([source, other, target], [edge, { id: "unrelated", source: "a", target: "other" }]), target)).toBe(token);
  for (const patch of [{ mediaUrl: "/refreshed.mp4" }, { durationSeconds: 50 }, { artifactReference: { artifactId: "private" } }]) {
    const current = getCanvasNodeDependencyToken(original, target);
    expect(getCanvasNodeDependencyToken(graph([{ ...source, data: { ...source.data, ...patch } } as CanvasNode, other, target], [edge]), target)).not.toBe(current);
  }
  const beforeDeletion = getCanvasNodeDependencyToken(original, target);
  expect(getCanvasNodeDependencyToken(graph([other, target], [edge]), target)).not.toBe(beforeDeletion);
  const beforeEdgeChange = getCanvasNodeDependencyToken(original, target);
  expect(getCanvasNodeDependencyToken(graph([source, other, target], [{ ...edge, source: "other" }]), target)).not.toBe(beforeEdgeChange);
});

it("invalidates URL/Asset dependency winners on source insertion, deletion and document reorder", () => {
  const a = media("a", 5), b = media("b", 9);
  a.data.mediaUrl = b.data.mediaUrl = "/shared.mp4";
  a.data.assetId = b.data.assetId = "asset-shared";
  const target: CanvasNode = { id: "target", type: "video", position: { x: 0, y: 0 }, data: { kind: "video", title: "Target",
    referenceMediaAssetIdsBySlot: { videos: ["asset-shared"] }, referenceMediaUrlsBySlot: { videos: ["/shared.mp4"] } } };
  const before = getCanvasNodeDependencyToken(graph([a, target]), target);
  const inserted = getCanvasNodeDependencyToken(graph([a, b, target]), target);
  expect(inserted).not.toBe(before);
  const reordered = getCanvasNodeDependencyToken(graph([b, a, target]), target);
  expect(reordered).not.toBe(inserted);
  expect(getCanvasNodeDependencyToken(graph([b, target]), target)).not.toBe(reordered);
  const noMatch = { ...a, data: { ...a.data, assetId: "different", mediaUrl: "/different.mp4" } };
  const missing = getCanvasNodeDependencyToken(graph([noMatch, target]), target);
  expect(getCanvasNodeDependencyToken(graph([{ ...noMatch, data: { ...noMatch.data, mediaUrl: "/SHARED.mp4" } }, target]), target)).not.toBe(missing);
});
