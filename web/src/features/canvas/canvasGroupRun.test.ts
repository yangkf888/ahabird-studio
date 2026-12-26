import { describe, expect, it } from "vitest";
import type { CanvasSnapshot } from "./types";
import { getCanvasGroupRunNodeIds } from "./canvasGroupRun";

function createRunSnapshot(): CanvasSnapshot {
  return {
    version: 1,
    nodes: [
      {
        id: "image-ready-source",
        type: "image",
        position: { x: 0, y: 0 },
        data: { kind: "image", title: "Uploaded ref", mediaUrl: "/media/ref.png", source: "upload" }
      },
      {
        id: "text-1",
        type: "text",
        position: { x: 160, y: 0 },
        data: { kind: "text", title: "Story", prompt: "write scene" }
      },
      {
        id: "image-1",
        type: "image",
        position: { x: 320, y: 0 },
        data: { kind: "image", title: "Image", prompt: "make image" }
      },
      {
        id: "video-1",
        type: "video",
        position: { x: 520, y: 0 },
        data: { kind: "video", title: "Video", prompt: "make video" }
      },
      {
        id: "empty-audio",
        type: "audio",
        position: { x: 720, y: 0 },
        data: { kind: "audio", title: "No prompt" }
      },
      {
        id: "prompted-audio",
        type: "audio",
        position: { x: 880, y: 0 },
        data: { kind: "audio", title: "Speech prompt", prompt: "make audio" }
      }
    ],
    edges: [
      { id: "edge-upload-text", source: "image-ready-source", target: "text-1" },
      { id: "edge-text-image", source: "text-1", target: "image-1" },
      { id: "edge-image-video", source: "image-1", target: "video-1" }
    ],
    groups: [
      {
        id: "group-1",
        title: "Storyboard run",
        nodeIds: ["video-1", "image-1", "text-1", "image-ready-source", "empty-audio",
          "prompted-audio"],
        edgeIds: ["edge-upload-text", "edge-text-image", "edge-image-video"]
      }
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-05-22T00:00:00.000Z"
  };
}

describe("canvasGroupRun", () => {
  it("returns generation-capable group nodes in dependency order and skips source-only or empty nodes", () => {
    expect(getCanvasGroupRunNodeIds(createRunSnapshot(), "group-1")).toEqual([
      "text-1",
      "prompted-audio",
      "image-1",
      "video-1"
    ]);
  });

  it("falls back to group order when a cycle prevents a complete topological order", () => {
    const snapshot = createRunSnapshot();

    expect(getCanvasGroupRunNodeIds({
      ...snapshot,
      edges: [
        ...snapshot.edges,
        { id: "edge-video-text", source: "video-1", target: "text-1" }
      ],
      groups: snapshot.groups?.map((group) =>
        group.id === "group-1"
          ? { ...group, edgeIds: [...group.edgeIds, "edge-video-text"] }
          : group
      )
    }, "group-1")).toEqual(["video-1", "image-1", "text-1", "prompted-audio"]);
  });

  it("orders by current internal edges even when the group edge list is stale", () => {
    const snapshot = createRunSnapshot();

    expect(getCanvasGroupRunNodeIds({
      ...snapshot,
      groups: snapshot.groups?.map((group) =>
        group.id === "group-1"
          ? { ...group, edgeIds: ["edge-text-image"] }
          : group
      )
    }, "group-1")).toEqual(["text-1", "prompted-audio", "image-1", "video-1"]);
  });

  it("keeps blank downstream prompt targets runnable when an incoming text source will fill them", () => {
    const snapshot = createRunSnapshot();

    expect(getCanvasGroupRunNodeIds({
      ...snapshot,
      nodes: snapshot.nodes.map((node) =>
        node.id === "image-1"
          ? {
              ...node,
              data: {
                ...node.data,
                prompt: ""
              }
            }
          : node
      )
    }, "group-1")).toEqual(["text-1", "prompted-audio", "image-1", "video-1"]);
  });

  it("skips ready text source nodes during group run without blocking downstream nodes", () => {
    const snapshot = createRunSnapshot();

    expect(getCanvasGroupRunNodeIds({
      ...snapshot,
      nodes: snapshot.nodes.map((node) =>
        node.id === "text-1"
          ? {
              ...node,
              data: {
                ...node.data,
                outputText: "A ready scene prompt from a manual text source."
              }
            }
          : node
      )
    }, "group-1")).toEqual(["image-1", "prompted-audio", "video-1"]);
  });

  it("uses ready text source outputs to keep blank downstream prompt targets runnable", () => {
    const snapshot = createRunSnapshot();

    expect(getCanvasGroupRunNodeIds({
      ...snapshot,
      nodes: snapshot.nodes.map((node) => {
        if (node.id === "text-1") {
          return {
            ...node,
            data: {
              ...node.data,
              outputText: "A ready scene prompt from a manual text source."
            }
          };
        }
        if (node.id === "image-1") {
          return {
            ...node,
            data: {
              ...node.data,
              prompt: ""
            }
          };
        }
        return node;
      })
    }, "group-1")).toEqual(["image-1", "prompted-audio", "video-1"]);
  });
});
