import { describe, expect, it } from "vitest";
import {
  copyCanvasSelection,
  pasteCanvasClipboard
} from "./canvasClipboard";
import type { CanvasSnapshot } from "./types";
import { syncCanvasConnectedSourceTargets } from "./canvasConnections";

it("does not duplicate artifact summary references into new nodes or another project", () => {
  const snapshot = createClipboardSnapshot();
  snapshot.nodes[0].data.artifactReference = { artifactId: "10000000-0000-4000-8000-000000000001", revisionId: "20000000-0000-4000-8000-000000000001", characterCount: 50000 };
  expect(copyCanvasSelection(snapshot, [snapshot.nodes[0].id])).toBeNull();
  expect(pasteCanvasClipboard(snapshot, { nodes: [snapshot.nodes[0]], edges: [], pasteCount: 0 }).pastedNodeIds).toEqual([]);
});

function createClipboardSnapshot(): CanvasSnapshot {
  return {
    version: 1,
    nodes: [
      {
        id: "text-1",
        type: "text",
        position: { x: 40, y: 60 },
        data: {
          kind: "text",
          title: "Prompt source",
          outputText: "Describe the product"
        }
      },
      {
        id: "image-1",
        type: "image",
        position: { x: 360, y: 60 },
        data: {
          kind: "image",
          title: "Generated image",
          referenceNodeIds: ["text-1"],
          contextItems: [{ nodeId: "text-1", title: "Prompt source", text: "Describe the product" }]
        }
      },
      {
        id: "audio-1",
        type: "audio",
        position: { x: 720, y: 60 },
        data: { kind: "audio", title: "Outside audio" }
      }
    ],
    edges: [
      { id: "edge-text-image", source: "text-1", target: "image-1" },
      { id: "edge-image-audio", source: "image-1", target: "audio-1" }
    ],
    groups: [
      {
        id: "group-1",
        title: "Organization only",
        nodeIds: ["text-1", "image-1"],
        edgeIds: ["edge-text-image"]
      }
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-05-23T00:00:00.000Z"
  };
}

describe("canvasClipboard", () => {
  it("preserves incoming connections when duplicating a node without copying its outgoing connections", () => {
    const source = createClipboardSnapshot();
    source.edges[0] = { ...source.edges[0], sourceHandle: "source", targetHandle: "target", type: "default",
      selected: true, data: { canvasConnection: true, sourceKind: "text", targetKind: "image", active: true } };
    source.nodes[1].data.promptSourceNodeId = "text-1";
    const before = structuredClone(source);
    const result = pasteCanvasClipboard(source, copyCanvasSelection(source, ["image-1"]), {
      preserveIncomingEdges: true,
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });

    expect(result.snapshot.edges.slice(source.edges.length)).toEqual([
      { id: "edge-edge-text-image-copy", source: "text-1", target: "node-image-1-copy", sourceHandle: "source",
        targetHandle: "target", type: "default", selected: false,
        data: { canvasConnection: true, sourceKind: "text", targetKind: "image", active: true } }
    ]);
    expect(result.snapshot.nodes.find(node => node.id === "node-image-1-copy")?.data).toMatchObject({
      promptSourceNodeId: "text-1", referenceNodeIds: ["text-1"]
    });
    expect(result.snapshot.edges.at(-1)?.data).not.toBe(source.edges[0].data);
    expect(source).toEqual(before);
  });

  it("maps internal inputs to their duplicates and retains external inputs in their original order", () => {
    const source = createClipboardSnapshot();
    source.nodes.push({ id: "reference", type: "image", position: { x: 0, y: 400 },
      data: { kind: "image", title: "Reference", mediaUrl: "/reference.png" } });
    source.nodes[1].data = { ...source.nodes[1].data, prompt: "Describe the product", promptSourceNodeId: "text-1",
      referenceNodeIds: ["reference"], imageUrls: ["/reference.png"] };
    source.edges.splice(1, 0, { id: "external-image", source: "reference", target: "image-1" });
    const result = pasteCanvasClipboard(source, copyCanvasSelection(source, ["text-1", "image-1"]), {
      preserveIncomingEdges: true,
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });

    expect(result.snapshot.nodes.find(node => node.id === "node-image-1-copy")?.data.promptSourceNodeId).toBe("node-text-1-copy");
    expect(result.snapshot.edges.slice(source.edges.length)).toEqual([
      { id: "edge-edge-text-image-copy", source: "node-text-1-copy", target: "node-image-1-copy", selected: false },
      { id: "edge-external-image-copy", source: "reference", target: "node-image-1-copy", selected: false }
    ]);
    const edited = { ...result.snapshot, nodes: result.snapshot.nodes.map(node => node.id === "node-text-1-copy"
      ? { ...node, data: { ...node.data, outputText: "Updated product prompt" } } : node) };
    const synced = syncCanvasConnectedSourceTargets(edited, "node-text-1-copy");
    expect(synced.nodes.find(node => node.id === "node-image-1-copy")?.data).toMatchObject({
      prompt: "Updated product prompt", promptSourceNodeId: "node-text-1-copy", referenceNodeIds: ["reference"],
      contextItems: []
    });
    expect(synced.nodes.find(node => node.id === "image-1")?.data.prompt).toBe("Describe the product");
  });

  it("does not create incoming connections for missing sources or references stored only in node data", () => {
    const source = createClipboardSnapshot();
    source.edges = [{ id: "missing-image", source: "deleted-source", target: "image-1" }];
    const result = pasteCanvasClipboard(source, copyCanvasSelection(source, ["image-1"]), {
      preserveIncomingEdges: true,
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });
    expect(result.snapshot.edges).toEqual([
      { id: "missing-image", source: "deleted-source", target: "image-1", selected: false }
    ]);
    expect(result.snapshot.nodes.find(node => node.id === "node-image-1-copy")?.data.referenceNodeIds).toEqual(["text-1"]);
  });

  it("keeps existing group backgrounds while pasting the existing node-only clipboard", () => {
    const source = createClipboardSnapshot(); source.groups![0].background = "teal";
    const clipboard = copyCanvasSelection(source, ["text-1", "image-1"]);
    const pasted = pasteCanvasClipboard(source, clipboard);
    expect(pasted.snapshot.groups).toBe(source.groups);
    expect(pasted.snapshot.groups?.[0].background).toBe("teal");
    expect(pasted.snapshot.groups).toHaveLength(1);
  });
  it("copies selected nodes with only their internal edges", () => {
    const clipboard = copyCanvasSelection(createClipboardSnapshot(), ["image-1", "text-1"]);

    expect(clipboard?.nodes.map((node) => node.id)).toEqual(["text-1", "image-1"]);
    expect(clipboard?.edges.map((edge) => edge.id)).toEqual(["edge-text-image"]);
    expect(clipboard?.pasteCount).toBe(0);
  });

  it("keeps ordinary copy and paste limited to the copied subgraph", () => {
    const source = createClipboardSnapshot();
    const result = pasteCanvasClipboard(source, copyCanvasSelection(source, ["image-1"]));
    expect(result.pastedNodeIds).toHaveLength(1);
    expect(result.snapshot.edges.filter(edge => edge.target === result.pastedNodeIds[0])).toEqual([]);
  });

  it("pastes the complete copied subgraph at the context menu position while keeping its relative spacing", () => {
    const source = createClipboardSnapshot();
    source.nodes[1].position = { x: 360, y: -80 };
    const clipboard = copyCanvasSelection(source, ["text-1", "image-1"]);
    expect(clipboard).toBeTruthy();
    const result = pasteCanvasClipboard(source, { ...clipboard!, pasteCount: 4 }, {
      position: { x: -240, y: 700 },
      createId: (kind, sourceId) => `${kind}-${sourceId}-context`
    });
    const pastedText = result.snapshot.nodes.find(node => node.id === "node-text-1-context")!;
    const pastedImage = result.snapshot.nodes.find(node => node.id === "node-image-1-context")!;
    expect(pastedText.position).toEqual({ x: -240, y: 840 });
    expect(pastedImage.position).toEqual({ x: 80, y: 700 });
    expect({ x: pastedImage.position.x - pastedText.position.x, y: pastedImage.position.y - pastedText.position.y })
      .toEqual({ x: 320, y: -140 });
    expect(result.pastedNodeIds).toEqual(["node-text-1-context", "node-image-1-context"]);
    expect(result.snapshot.edges.filter(edge => edge.id.endsWith("-context"))).toEqual([
      { id: "edge-edge-text-image-context", source: pastedText.id, target: pastedImage.id, selected: false }
    ]);
    expect(pastedImage.data.referenceNodeIds).toEqual([pastedText.id]);
    expect(pastedImage.data.contextItems).toEqual([{ nodeId: pastedText.id, title: "Prompt source", text: "Describe the product" }]);
    expect(result.snapshot.nodes.filter(node => node.selected).map(node => node.id)).toEqual(result.pastedNodeIds);
    expect(result.clipboard.pasteCount).toBe(5);
    expect(source.nodes[0].position).toEqual({ x: 40, y: 60 });
    expect(source.nodes[1].position).toEqual({ x: 360, y: -80 });
  });

  it("pastes a copied node subgraph with fresh ids, an offset, and remapped references", () => {
    const clipboard = copyCanvasSelection(createClipboardSnapshot(), ["text-1", "image-1"]);
    expect(clipboard).toBeTruthy();

    const result = pasteCanvasClipboard(createClipboardSnapshot(), clipboard, {
      offset: { x: 32, y: 24 },
      createId: (kind, sourceId) => `${kind}-${sourceId}-copy`
    });

    expect(result.pastedNodeIds).toEqual(["node-text-1-copy", "node-image-1-copy"]);
    expect(result.clipboard.pasteCount).toBe(1);
    expect(result.snapshot.nodes.map((node) => node.id)).toEqual([
      "text-1",
      "image-1",
      "audio-1",
      "node-text-1-copy",
      "node-image-1-copy"
    ]);
    expect(result.snapshot.nodes.find((node) => node.id === "node-text-1-copy")?.position).toEqual({
      x: 72,
      y: 84
    });
    expect(result.snapshot.edges.find((edge) => edge.id === "edge-edge-text-image-copy")).toMatchObject({
      source: "node-text-1-copy",
      target: "node-image-1-copy"
    });
    expect(result.snapshot.edges.find((edge) => edge.id === "edge-image-audio-copy")).toBeUndefined();
    expect(result.snapshot.nodes.find((node) => node.id === "node-image-1-copy")?.data).toMatchObject({
      referenceNodeIds: ["node-text-1-copy"],
      contextItems: [{ nodeId: "node-text-1-copy", title: "Prompt source", text: "Describe the product" }]
    });
    expect(result.snapshot.nodes.filter((node) => node.selected).map((node) => node.id)).toEqual([
      "node-text-1-copy",
      "node-image-1-copy"
    ]);
    expect(result.snapshot.groups).toEqual(createClipboardSnapshot().groups);
  });
});
