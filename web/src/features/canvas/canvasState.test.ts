import { describe, expect, it, vi } from "vitest";
import {
  addCanvasNode,
  createEmptyCanvasSnapshot,
  updateCanvasNodeData
} from "./canvasState";
import { syncCanvasConnectedSourceTargets } from "./canvasConnections";
import type { CanvasSnapshot } from "./types";

describe("canvasState", () => {
  it.each(["image", "video", "audio"] as const)("keeps %s prompt edits immediate without reparsing downstream models or replacing their references", mediaType => {
    const getTargetOptions = vi.fn(() => ({ mediaSlots: [{ key: "references", mediaType, limit: 5 }] }));
    const options = { getTargetOptions };
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", groups: [],
      nodes: [
        { id: "source", type: mediaType, position: { x: 0, y: 0 }, data: { kind: mediaType, mediaType, title: "Source",
          mediaUrl: "/existing-output", assetId: "11111111-1111-4111-8111-111111111111", prompt: "Original prompt" } },
        { id: "target", type: "video", position: { x: 400, y: 0 }, data: { kind: "video", title: "Target", prompt: "Keep target input" } }
      ], edges: [{ id: "source-target", source: "source", target: "target", data: { canvasConnection: true } }] };
    let current = syncCanvasConnectedSourceTargets(initial, "source", options);
    const target = current.nodes[1];
    getTargetOptions.mockClear();
    for (let index = 1; index <= 20; index++) {
      const prompt = "最新输入 " + index;
      current = updateCanvasNodeData(current, "source", { prompt, errorMessage: "", status: "idle", progress: index }, options);
      expect(current.nodes[0].data.prompt).toBe(prompt);
      expect(current.nodes[1]).toBe(target);
    }
    expect(getTargetOptions).not.toHaveBeenCalled();
    expect(current.edges).toBe(initial.edges);
  });

  it("propagates changed media identity and effective source URLs while ignoring lower-priority preview changes", () => {
    const getTargetOptions = vi.fn(() => ({ imageReferenceLimit: 5 }));
    const options = { getTargetOptions };
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", groups: [], nodes: [
      { id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Source", sourceUrl: "/original",
        mediaUrl: "/preview", downloadUrl: "/download", assetId: "11111111-1111-4111-8111-111111111111" } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const connected = syncCanvasConnectedSourceTargets(initial, "source", options);
    getTargetOptions.mockClear();
    const preview = updateCanvasNodeData(connected, "source", { mediaUrl: "/new-preview", downloadUrl: "/new-download" }, options);
    expect(preview.nodes[1]).toBe(connected.nodes[1]);
    expect(getTargetOptions).not.toHaveBeenCalled();
    const original = updateCanvasNodeData(preview, "source", { sourceUrl: "/new-original" }, options);
    expect(original.nodes[1].data.imageUrls).toEqual(["/new-original"]);
    expect(getTargetOptions).toHaveBeenCalledTimes(1);
    const identity = updateCanvasNodeData(original, "source", { assetId: "22222222-2222-4222-8222-222222222222" }, options);
    expect(identity.nodes[1].data.referenceAssetIds).toEqual(["22222222-2222-4222-8222-222222222222"]);
    expect(getTargetOptions).toHaveBeenCalledTimes(2);
  });

  it.each(["crop", "grid-split", "annotation"])("keeps the rendered %s URL authoritative when the original source URL changes", source => {
    const getTargetOptions = vi.fn(() => ({ imageReferenceLimit: 5 })), options = { getTargetOptions };
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Rendered", source,
        mediaUrl: "/rendered", sourceUrl: "/original", downloadUrl: "/download" } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const connected = syncCanvasConnectedSourceTargets(initial, "source", options);
    getTargetOptions.mockClear();
    const original = updateCanvasNodeData(connected, "source", { sourceUrl: "/new-original" }, options);
    expect(original.nodes[1]).toBe(connected.nodes[1]);
    expect(getTargetOptions).not.toHaveBeenCalled();
    const rendered = updateCanvasNodeData(original, "source", { mediaUrl: "/new-rendered" }, options);
    expect(rendered.nodes[1].data.imageUrls).toEqual(["/new-rendered"]);
    expect(getTargetOptions).toHaveBeenCalledTimes(1);
  });

  it("propagates media titles used by a connected text source reference", () => {
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Old title", mediaUrl: "/image" } },
      { id: "target", type: "text", position: { x: 400, y: 0 }, data: { kind: "text", title: "Analysis" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const updated = updateCanvasNodeData(initial, "source", { title: "New title" });
    expect(updated.nodes[1].data.sourceMedia).toEqual([{ nodeId: "source", mediaType: "image", url: "/image", title: "New title" }]);
  });

  it("propagates text output and title changes without replacing an independently authored target prompt", () => {
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Old title", outputText: "Old output", prompt: "Instruction" } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target", prompt: "My own direction" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const connected = syncCanvasConnectedSourceTargets(initial, "source");
    const renamed = updateCanvasNodeData(connected, "source", { title: "New title" });
    expect(renamed.nodes[1].data.contextText).toBe("New title:\nOld output");
    const output = updateCanvasNodeData(renamed, "source", { outputText: "New output" });
    expect(output.nodes[1].data.contextText).toBe("New title:\nNew output");
    expect(output.nodes[1].data.prompt).toBe("My own direction");
  });

  it("keeps text prompt changes eligible for legacy stale-source prompt adoption", () => {
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Source", outputText: "Generated full text", prompt: "Old instruction" } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target", prompt: "New instruction" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const updated = updateCanvasNodeData(initial, "source", { prompt: "New instruction" });
    expect(updated.nodes[1].data.prompt).toBe("Generated full text");
    expect(updated.nodes[1].data.promptSourceNodeId).toBe("source");
  });

  it("clears text owned by a source that becomes a protected artifact and never exports its summary", () => {
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Source", outputText: "Original full text" } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target", prompt: "Original full text", promptSourceNodeId: "source" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const protectedSource = updateCanvasNodeData(initial, "source", { outputText: "Only a summary", artifactReference: {
      artifactId: "11111111-1111-4111-8111-111111111111", revisionId: "22222222-2222-4222-8222-222222222222", characterCount: 50000
    } });
    expect(protectedSource.nodes[1].data.prompt).toBe("");
    expect(protectedSource.nodes[1].data.promptSourceNodeId).toBeUndefined();
    const summary = updateCanvasNodeData(protectedSource, "source", { outputText: "Another summary" });
    expect(summary.nodes[1].data.prompt).toBe("");
    expect(summary.nodes[1].data.contextItems).toBeUndefined();
  });

  it.each([false, true])("cleans legacy context on an unavailable text source update; protected artifact=%s", protectedArtifact => {
    const initial: CanvasSnapshot = { version: 1, viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "", nodes: [
      { id: "source", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Source",
        outputText: protectedArtifact ? "Only a summary" : "",
        ...(protectedArtifact ? { artifactReference: { artifactId: "11111111-1111-4111-8111-111111111111",
          revisionId: "22222222-2222-4222-8222-222222222222", characterCount: 50000 } } : {}) } },
      { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Target",
        prompt: "Stale exported text", promptSourceNodeId: "source", contextItems: [
          { nodeId: "source", title: "Source", text: "Stale context" },
          { nodeId: "other", title: "Other", text: "Preserved context" }
        ], contextNodeIds: ["source", "other"], contextText: "Stale context" } }
    ], edges: [{ id: "reference", source: "source", target: "target" }] };
    const updated = updateCanvasNodeData(initial, "source", { status: "running", progress: 5 });
    expect(updated.nodes[1].data.prompt).toBe("");
    expect(updated.nodes[1].data.promptSourceNodeId).toBeUndefined();
    expect(updated.nodes[1].data.contextNodeIds).toEqual(["other"]);
    expect(updated.nodes[1].data.contextItems).toEqual([{ nodeId: "other", title: "Other", text: "Preserved context" }]);
  });

  it("creates an empty versioned snapshot", () => {
    const snapshot = createEmptyCanvasSnapshot();

    expect(snapshot.version).toBe(1);
    expect(snapshot.nodes).toEqual([]);
    expect(snapshot.edges).toEqual([]);
    expect(snapshot.groups).toEqual([]);
    expect(snapshot.viewport.zoom).toBe(1);
  });

  it("adds typed nodes without mutating the previous snapshot", () => {
    const snapshot = createEmptyCanvasSnapshot();
    const next = addCanvasNode(snapshot, {
      kind: "text",
      title: "Prompt",
      position: { x: 100, y: 120 }
    });

    expect(snapshot.nodes).toHaveLength(0);
    expect(next.nodes).toHaveLength(1);
    expect(next.nodes[0].type).toBe("text");
    expect(next.nodes[0].data.title).toBe("Prompt");
  });

  it("updates node data by id", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      kind: "text",
      title: "Draft",
      position: { x: 0, y: 0 }
    });
    const nodeId = snapshot.nodes[0].id;

    const next = updateCanvasNodeData(snapshot, nodeId, { prompt: "make a product video" });

    expect(next.nodes[0].data.prompt).toBe("make a product video");
  });

  it("syncs generated text outputs into connected blank target prompts", () => {
    const snapshot: CanvasSnapshot = {
      version: 1,
      nodes: [
        {
          id: "source-text",
          type: "text",
          position: { x: 0, y: 0 },
          data: {
            kind: "text",
            title: "Reverse prompt",
            prompt: "Analyze the connected image and write a generation prompt."
          }
        },
        {
          id: "target-image",
          type: "image",
          position: { x: 360, y: 0 },
          data: {
            kind: "image",
            title: "Image",
            prompt: "Analyze the connected image and write a generation prompt."
          }
        }
      ],
      edges: [
        {
          id: "edge-source-text-source-target-image-target",
          source: "source-text",
          target: "target-image",
          sourceHandle: "source",
          targetHandle: "target"
        }
      ],
      groups: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-05-23T00:00:00.000Z"
    };

    const next = updateCanvasNodeData(snapshot, "source-text", {
      outputText: "A golden empress seated in an ornate palace, cinematic lighting.",
      status: "success"
    });
    const target = next.nodes.find((node) => node.id === "target-image");

    expect(target?.data.prompt).toBe("A golden empress seated in an ornate palace, cinematic lighting.");
    expect(target?.data.promptSourceNodeId).toBe("source-text");
    expect(target?.data.contextItems).toBeUndefined();
  });

  it("syncs generated text outputs into connected target context without overwriting user prompts", () => {
    const snapshot: CanvasSnapshot = {
      version: 1,
      nodes: [
        {
          id: "source-text",
          type: "text",
          position: { x: 0, y: 0 },
          data: {
            kind: "text",
            title: "Scene notes",
            prompt: "Write scene notes",
            outputText: "Old scene notes"
          }
        },
        {
          id: "target-image",
          type: "image",
          position: { x: 360, y: 0 },
          data: {
            kind: "image",
            title: "Image",
            prompt: "Keep my shot direction",
            contextItems: [
              {
                nodeId: "source-text",
                title: "Scene notes",
                text: "Old scene notes"
              }
            ],
            contextNodeIds: ["source-text"],
            contextText: "Scene notes:\nOld scene notes"
          }
        }
      ],
      edges: [
        {
          id: "edge-source-text-source-target-image-target",
          source: "source-text",
          target: "target-image",
          sourceHandle: "source",
          targetHandle: "target"
        }
      ],
      groups: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-05-23T00:00:00.000Z"
    };

    const next = updateCanvasNodeData(snapshot, "source-text", {
      outputText: "New scene notes",
      status: "success"
    });
    const target = next.nodes.find((node) => node.id === "target-image");

    expect(target?.data.prompt).toBe("Keep my shot direction");
    expect(target?.data.contextItems).toEqual([
      {
        nodeId: "source-text",
        title: "Scene notes",
        text: "New scene notes"
      }
    ]);
    expect(target?.data.contextText).toBe("Scene notes:\nNew scene notes");
  });

  it("clears source-owned target prompts when a connected text output is cleared", () => {
    const snapshot: CanvasSnapshot = {
      version: 1,
      nodes: [
        {
          id: "source-text",
          type: "text",
          position: { x: 0, y: 0 },
          data: {
            kind: "text",
            title: "Reverse prompt",
            prompt: "Analyze the connected image.",
            outputText: "Old generated prompt"
          }
        },
        {
          id: "target-image",
          type: "image",
          position: { x: 360, y: 0 },
          data: {
            kind: "image",
            title: "Image",
            prompt: "Old generated prompt",
            promptSourceNodeId: "source-text"
          }
        }
      ],
      edges: [
        {
          id: "edge-source-text-source-target-image-target",
          source: "source-text",
          target: "target-image",
          sourceHandle: "source",
          targetHandle: "target"
        }
      ],
      groups: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-05-23T00:00:00.000Z"
    };

    const next = updateCanvasNodeData(snapshot, "source-text", {
      prompt: "Analyze it again.",
      outputText: ""
    });
    const target = next.nodes.find((node) => node.id === "target-image");

    expect(target?.data.prompt).toBe("");
    expect(target?.data.promptSourceNodeId).toBeUndefined();
  });

});
