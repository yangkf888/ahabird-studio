import { expect, it } from "vitest";
import { applyCanvasNodeChanges } from "./canvasNodeChanges";
import { connectCanvasNodes } from "./canvasConnections";
import { applyCanvasDocumentOperations, createCanvasDocumentTransition } from "./canvasDocumentOperations";
import { buildV2CanvasSafeSnapshot } from "./canvasDocumentProjection";
import type { CanvasSnapshot } from "./types";

function fixture(): CanvasSnapshot {
  return {
    version: 1, updatedAt: "2026-10-20T00:00:00.000Z", viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: "source", type: "image", position: { x: 0, y: 0 },
        data: { kind: "image", title: "Source", mediaType: "image", mediaUrl: "/source.png", assetId: "asset-source" } },
      { id: "retained", type: "image", position: { x: 0, y: 300 },
        data: { kind: "image", title: "Retained", mediaType: "image", mediaUrl: "/retained.png", assetId: "asset-retained" } },
      { id: "target", type: "video", position: { x: 500, y: 0 }, data: {
        kind: "video", title: "Shot", referenceNodeIds: ["source", "retained"],
        referenceAssetIds: ["asset-source", "asset-retained"], imageUrls: ["/source.png", "/retained.png"],
        referenceMediaNodeIdsBySlot: { images: ["source", "retained"] },
        referenceMediaAssetIdsBySlot: { images: ["asset-source", "asset-retained"] },
        referenceMediaUrlsBySlot: { images: ["/source.png", "/retained.png"] }
      } }
    ],
    edges: [
      { id: "source-target", source: "source", target: "target" },
      { id: "retained-target", source: "retained", target: "target" }
    ],
    groups: [
      { id: "shots", title: "Shots", nodeIds: ["source", "retained", "target"], edgeIds: ["source-target", "retained-target"] },
      { id: "source-only", title: "Source only", nodeIds: ["source"], edgeIds: [] }
    ]
  };
}

it("deletes source nodes after detaching their direct and slotted media references, edges and group membership", () => {
  const initial = fixture();
  const next = applyCanvasNodeChanges(initial, [{ type: "remove", id: "source" }]);
  expect(next.nodes.map(node => node.id)).toEqual(["retained", "target"]);
  expect(next.nodes[1].data).toMatchObject({
    referenceNodeIds: ["retained"], referenceAssetIds: ["asset-retained"], imageUrls: ["/retained.png"],
    referenceMediaNodeIdsBySlot: { images: ["retained"] },
    referenceMediaAssetIdsBySlot: { images: ["asset-retained"] },
    referenceMediaUrlsBySlot: { images: ["/retained.png"] }
  });
  expect(next.edges.map(edge => edge.id)).toEqual(["retained-target"]);
  expect(next.groups).toEqual([{ id: "shots", title: "Shots", nodeIds: ["retained", "target"], edgeIds: ["retained-target"] }]);
  expect(next.updatedAt).not.toBe(initial.updatedAt);
  expect(initial.nodes[2].data.referenceNodeIds).toEqual(["source", "retained"]);
  expect(initial.nodes).toHaveLength(3);
});

it("clears a prompt owned by a deleted text source while preserving a hand-edited prompt", () => {
  const initial = fixture();
  initial.nodes[0] = { id: "source", type: "text", position: { x: 0, y: 0 },
    data: { kind: "text", title: "Script", outputText: "Connected script" } };
  initial.edges = [];
  const connected = connectCanvasNodes(initial, { source: "source", target: "target" });
  expect(connected.nodes[2].data.promptSourceNodeId).toBe("source");
  const next = applyCanvasNodeChanges(connected, [{ type: "remove", id: "source" }]);
  expect(next.nodes[1].data.prompt).toBe("");
  expect(next.nodes[1].data.promptSourceNodeId).toBeUndefined();
  const edited = { ...connected, nodes: connected.nodes.map(node => node.id === "target"
    ? { ...node, data: { ...node.data, prompt: "Edited script", promptSourceNodeId: undefined } } : node) };
  expect(applyCanvasNodeChanges(edited, [{ type: "remove", id: "source" }]).nodes[1].data.prompt).toBe("Edited script");
});

it("detaches source media from a text node before removing the source", () => {
  const initial = fixture();
  initial.nodes[2] = { id: "target", type: "text", position: { x: 500, y: 0 }, data: {
    kind: "text", title: "Analysis", sourceMediaNodeIds: ["source", "retained"], sourceMedia: [
      { nodeId: "source", mediaType: "image", url: "/source.png" },
      { nodeId: "retained", mediaType: "image", url: "/retained.png" }
    ]
  } };
  const data = applyCanvasNodeChanges(initial, [{ type: "remove", id: "source" }]).nodes[1].data;
  expect(data.sourceMediaNodeIds).toEqual(["retained"]);
  expect(data.sourceMedia).toEqual([{ nodeId: "retained", mediaType: "image", url: "/retained.png" }]);
});

it("preserves the timestamp and group objects for selection changes", () => {
  const initial = fixture();
  const next = applyCanvasNodeChanges(initial, [{ type: "select", id: "source", selected: true }]);
  expect(next.nodes[0].selected).toBe(true);
  expect(next.updatedAt).toBe(initial.updatedAt);
  expect(next.groups).toBe(initial.groups);
  expect(next.edges).toBe(initial.edges);
  expect(initial.nodes[0].selected).toBeUndefined();
});

it("detaches saved context and copied inputs even without runtime items, previews or edges", () => {
  const initial = fixture();
  initial.edges = [];
  initial.nodes.push({ id: "script", type: "text", position: { x: 30, y: 30 }, data: { kind: "text", title: "Script" } });
  initial.nodes[2].data = { ...initial.nodes[2].data, imageUrls: undefined, referenceMediaUrlsBySlot: undefined,
    prompt: "User text", contextNodeIds: ["script"], createdFromNodeIds: ["script"] };
  const next = applyCanvasNodeChanges(initial, [{ type: "remove", id: "script" }, { type: "remove", id: "source" }]);
  expect(next.nodes[1].data).toMatchObject({ referenceNodeIds: ["retained"], referenceAssetIds: ["asset-retained"],
    referenceMediaNodeIdsBySlot: { images: ["retained"] }, referenceMediaAssetIdsBySlot: { images: ["asset-retained"] },
    contextNodeIds: [], createdFromNodeIds: ["script"], prompt: "User text" });
  const transition = createCanvasDocumentTransition(initial, next);
  expect(applyCanvasDocumentOperations(buildV2CanvasSafeSnapshot(initial), transition.operations)).toEqual(buildV2CanvasSafeSnapshot(next));
});

it("keeps direct and slotted identities when only the surviving preview has loaded", () => {
  const initial = fixture();
  initial.nodes[0].data.mediaUrl = undefined;
  initial.nodes[2].data.imageUrls = ["/retained.png"];
  initial.nodes[2].data.referenceMediaUrlsBySlot = { images: ["/retained.png"], audio: ["/other.mp3"] };
  initial.nodes[2].data.referenceMediaAssetIdsBySlot!.audio = ["audio-1", "audio-2"];
  initial.nodes[2].data.referenceMediaNodeIdsBySlot!.audio = ["audio-node-1", "audio-node-2"];
  const next = applyCanvasNodeChanges(initial, [{ type: "remove", id: "source" }]);
  expect(next.nodes[1].data).toMatchObject({ referenceNodeIds: ["retained"], referenceAssetIds: ["asset-retained"],
    referenceMediaNodeIdsBySlot: { images: ["retained"], audio: ["audio-node-1", "audio-node-2"] },
    referenceMediaAssetIdsBySlot: { images: ["asset-retained"], audio: ["audio-1", "audio-2"] } });
});

it("removes a stored text context by node identity after a reload stripped contextItems", () => {
  const initial = fixture();
  initial.nodes[0] = { id: "source", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Text" } };
  initial.nodes[2].data = { kind: "video", title: "Shot", prompt: "Keep me", contextNodeIds: ["source", "retained"] };
  const next = applyCanvasNodeChanges(initial, [{ type: "remove", id: "source" }]);
  expect(next.nodes[1].data).toMatchObject({ contextNodeIds: ["retained"], prompt: "Keep me" });
  expect(applyCanvasDocumentOperations(buildV2CanvasSafeSnapshot(initial), createCanvasDocumentTransition(initial, next).operations))
    .toEqual(buildV2CanvasSafeSnapshot(next));
});

it("preserves group identity for geometry changes while touching the document", () => {
  const initial = fixture();
  const next = applyCanvasNodeChanges(initial, [{ type: "position", id: "source", position: { x: 120, y: 240 } }]);
  expect(next.nodes[0].position).toEqual({ x: 120, y: 240 });
  expect(next.updatedAt).not.toBe(initial.updatedAt);
  expect(next.groups).toBe(initial.groups);
});
