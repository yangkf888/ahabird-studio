import { describe, expect, it } from "vitest";
import type { EdgeRemoveChange } from "@xyflow/react";
import {
  applyCanvasEdgeChanges,
  connectCanvasNodes,
  connectCanvasNodesFromSelection,
  getCanvasConnectionSourceNodeIds,
  getCanvasTextSourceMedia,
  syncCanvasConnectedSourceTargets
} from "./canvasConnections";
import type { CanvasSnapshot } from "./types";

const baseSnapshot = {
  version: 1,
  viewport: { x: 0, y: 0, zoom: 1 },
  updatedAt: "2026-05-21T00:00:00.000Z"
} satisfies Pick<CanvasSnapshot, "version" | "viewport" | "updatedAt">;

describe("canvasConnections", () => {
  it("disconnects durable node references before a Subject preview exists", () => {
    const snapshot: CanvasSnapshot = { ...baseSnapshot, nodes: [
      { id: "pending", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", mediaType: "image", title: "Pending", prompt: "Subject prompt" } },
      { id: "ready", type: "image", position: { x: 0, y: 400 }, data: { kind: "image", mediaType: "image", title: "Ready", assetId: "asset-b" } },
      { id: "shot", type: "video", position: { x: 500, y: 0 }, data: { kind: "video", mediaType: "video", title: "Shot", prompt: "@图片1 靠近 @图片2",
        referenceNodeIds: ["pending", "ready"], referenceAssetIds: ["asset-b"], referenceMediaNodeIdsBySlot: { images: ["pending", "ready"] }, referenceMediaAssetIdsBySlot: { images: ["asset-b"] } } }
    ], edges: ["pending", "ready"].map(source => ({ id: `edge-${source}`, source, target: "shot", data: { canvasConnection: true, sourceKind: "image", targetKind: "video" } })) };
    const next = applyCanvasEdgeChanges(snapshot, [{ type: "remove", id: "edge-pending" }]);
    expect(next.nodes[2].data.referenceNodeIds).toEqual(["ready"]);
    expect(next.nodes[2].data.referenceMediaNodeIdsBySlot).toEqual({ images: ["ready"] });
    expect(next.edges.map(edge => edge.source)).toEqual(["ready"]);
  });

  it("does not reapply model capacity or append ordering during preview refresh of saved node references", () => {
    const snapshot: CanvasSnapshot = { ...baseSnapshot, nodes: [
      { id: "a", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", mediaType: "image", title: "A", mediaUrl: "/a", assetId: "asset-a" } },
      { id: "b", type: "image", position: { x: 0, y: 300 }, data: { kind: "image", mediaType: "image", title: "B", mediaUrl: "/b", assetId: "asset-b" } },
      { id: "shot", type: "video", position: { x: 500, y: 0 }, data: { kind: "video", mediaType: "video", title: "Shot", prompt: "@图片1 靠近 @图片2", referenceNodeIds: ["b", "a"] } }
    ], edges: ["a", "b"].map(source => ({ id: `edge-${source}`, source, target: "shot", data: { canvasConnection: true, sourceKind: "image", targetKind: "video" } })) };
    const next = syncCanvasConnectedSourceTargets(snapshot, "a", { preserveTaskInputs: true, getTargetOptions: () => ({ mediaSlots: [{ key: "frames", mediaType: "image", limit: 1 }] }) });
    expect(next.nodes[2].data).toEqual(snapshot.nodes[2].data);
  });

  it("does not reconstruct admitted task inputs during preview hydration but keeps draft connections working", () => {
    const data = { kind: "video" as const, title: "Video", prompt: "Edited prompt", status: "running" as const,
      taskId: "11111111-1111-4111-8111-111111111111", referenceAssetIds: ["asset-b", "asset-a"],
      referenceNodeIds: ["b", "a"], imageUrls: ["/b", "/a"], duration: "15", resolution: "480p" };
    const snapshot: CanvasSnapshot = { ...baseSnapshot, nodes: [
      { id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Unrelated", assetId: "asset-c", mediaUrl: "/c" } },
      { id: "task", type: "video", position: { x: 400, y: 0 }, data },
      { id: "draft", type: "video", position: { x: 800, y: 0 }, data: { kind: "video", title: "Draft" } }
    ], edges: ["task", "draft"].map(target => ({ id: `edge-${target}`, source: "source", target })) };
    const hydrated = syncCanvasConnectedSourceTargets(snapshot, "source", { preserveTaskInputs: true, getTargetOptions: () => ({ imageReferenceLimit: 1 }) });
    expect(hydrated.nodes[1].data).toEqual(data);
    expect(hydrated.nodes[2].data.imageUrls).toEqual(["/c"]);
    expect(hydrated.nodes[2].data.referenceAssetIds).toEqual(["asset-c"]);
  });
  it.each([["success", true], ["running", true], ["success", false], ["running", false]] as const)(
    "preserves %s output identity on reference refresh with unchanged Asset=%s", (status, sameAsset) => {
      const taskId = "11111111-1111-4111-8111-111111111111", mediaId = "22222222-2222-4222-8222-222222222222";
      const assetId = "33333333-3333-4333-8333-333333333333", referenceAssetId = "44444444-4444-4444-8444-444444444444";
      const nextReferenceAssetId = sameAsset ? referenceAssetId : "55555555-5555-4555-8555-555555555555";
      const snapshot: CanvasSnapshot = { ...baseSnapshot, nodes: [
        { id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "Source", mediaType: "image",
          assetId: nextReferenceAssetId, mediaUrl: "/new-signed-reference", canvasRole: "reference" } },
        { id: "target", type: "image", position: { x: 400, y: 0 }, data: { kind: "image", title: "Output", prompt: "edited draft",
          mediaType: "image", taskId, mediaId, assetId, status, mediaUrl: "/generated-output", referenceNodeIds: ["source"],
          referenceAssetIds: [referenceAssetId], imageUrls: ["/old-signed-reference"] } }
      ], edges: [{ id: "reference", source: "source", target: "target", data: { canvasConnection: true, sourceKind: "image", targetKind: "image" } }] };
      const data = syncCanvasConnectedSourceTargets(snapshot, "source").nodes[1].data;
      expect(data.imageUrls).toEqual(["/new-signed-reference"]);
      expect(data.referenceNodeIds).toEqual(["source"]);
      expect(data.referenceAssetIds).toEqual([nextReferenceAssetId]);
      expect(data.taskId).toBe(sameAsset || status === "success" ? taskId : undefined);
      expect(data.status).toBe(sameAsset || status === "success" ? status : "idle");
      expect(data.mediaId).toBe(mediaId);
      expect(data.assetId).toBe(assetId);
      expect(data.mediaUrl).toBe("/generated-output");
    });
  it("never uses an artifact summary as a connected full-text prompt", () => {
    const snapshot: CanvasSnapshot = { ...baseSnapshot, groups: [], nodes: [
      { id: "summary", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "长文稿", outputText: "仅摘要",
        artifactReference: { artifactId: "10000000-0000-4000-8000-000000000001", revisionId: "20000000-0000-4000-8000-000000000001", characterCount: 50000 } } },
      { id: "target", type: "image", position: { x: 300, y: 0 }, data: { kind: "image", title: "图片", prompt: "用户原提示词" } }
    ], edges: [] };
    const result = connectCanvasNodes(snapshot, { source: "summary", target: "target" });
    expect(result.edges).toEqual([]);
    expect(result.nodes[1].data.prompt).toBe("用户原提示词");
  });
  it("connects image media into a target image reference without replacing the target preview", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-image",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            title: "Source image",
            mediaType: "image",
            mediaUrl: "/media/reference.png",
            assetId: "asset-source",
            canvasRole: "reference",
            status: "success"
          }
        },
        {
          id: "target-image",
          type: "image",
          position: { x: 400, y: 0 },
          data: {
            kind: "image",
            title: "Target image",
            prompt: "make a poster",
            mediaType: "image",
            mediaUrl: "/media/target-preview.png",
            status: "success",
            taskId: "existing-task"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, {
      source: "source-image",
      target: "target-image",
      sourceHandle: "source",
      targetHandle: "target"
    });
    const target = next.nodes.find((node) => node.id === "target-image");

    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: "source-image",
      target: "target-image",
      sourceHandle: "source",
      targetHandle: "target",
      type: "canvasBezier",
      className: "canvas-edge canvas-edge--reference canvas-edge--bezier"
    });
    expect(next.edges[0].markerEnd).toBeUndefined();
    expect(target?.data.mediaUrl).toBe("/media/target-preview.png");
    expect(target?.data.imageUrls).toEqual(["/media/reference.png"]);
    expect(target?.data.referenceImageUrl).toBe("/media/reference.png");
    expect(target?.data.referenceAssetIds).toEqual(["asset-source"]);
    expect(target?.data.referenceNodeIds).toEqual(["source-image"]);
    expect(target?.data.taskId).toBeUndefined();
    expect(snapshot.nodes[0].data.mediaUrl).toBe("/media/reference.png");
  });

  it("keeps group edge ids in sync when connecting two grouped nodes", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-image",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            title: "Source image",
            mediaType: "image",
            mediaUrl: "/media/reference.png",
            canvasRole: "reference"
          }
        },
        {
          id: "target-image",
          type: "image",
          position: { x: 400, y: 0 },
          data: {
            kind: "image",
            title: "Target image",
            prompt: "make a poster"
          }
        }
      ],
      edges: [],
      groups: [
        {
          id: "group-1",
          title: "Grouped nodes",
          nodeIds: ["source-image", "target-image"],
          edgeIds: []
        }
      ]
    };

    const next = connectCanvasNodes(snapshot, {
      source: "source-image",
      target: "target-image"
    });

    expect(next.groups?.[0]?.edgeIds).toEqual([next.edges[0].id]);
  });

  it("connects selected source nodes to the same target when dragging from a selected source", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-image-a",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            title: "Source image A",
            mediaType: "image",
            mediaUrl: "/media/reference-a.png",
            canvasRole: "reference"
          }
        },
        {
          id: "source-image-b",
          type: "image",
          position: { x: 0, y: 260 },
          data: {
            kind: "image",
            title: "Source image B",
            mediaType: "image",
            mediaUrl: "/media/reference-b.png",
            canvasRole: "reference"
          }
        },
        {
          id: "target-text",
          type: "text",
          position: { x: 420, y: 120 },
          data: {
            kind: "text",
            title: "Target text",
            prompt: "Describe the connected sources."
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodesFromSelection(
      snapshot,
      { source: "source-image-b", target: "target-text", sourceHandle: "source", targetHandle: "target" },
      ["source-image-a", "source-image-b"]
    );
    const target = next.nodes.find((node) => node.id === "target-text");

    expect(next.edges.map((edge) => [edge.source, edge.target])).toEqual([
      ["source-image-a", "target-text"],
      ["source-image-b", "target-text"]
    ]);
    expect(target?.data.sourceMediaNodeIds).toEqual(["source-image-a", "source-image-b"]);
    expect(target?.data.sourceMedia).toEqual([
      expect.objectContaining({ nodeId: "source-image-a", url: "/media/reference-a.png" }),
      expect.objectContaining({ nodeId: "source-image-b", url: "/media/reference-b.png" })
    ]);
  });

  it("uses only the dragged source when it is not part of the multi-selection", () => {
    expect(
      getCanvasConnectionSourceNodeIds(
        { source: "source-image-b", target: "target-text" },
        ["source-image-a"]
      )
    ).toEqual(["source-image-b"]);
  });

  it("connects audio media into the first compatible target reference slot", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-audio",
          type: "audio",
          position: { x: 0, y: 0 },
          data: {
            kind: "audio",
            title: "Voice",
            mediaType: "audio",
            mediaUrl: "/media/voice.wav",
            assetId: "asset-audio",
            canvasRole: "reference",
            status: "success"
          }
        },
        {
          id: "target-audio",
          type: "audio",
          position: { x: 400, y: 0 },
          data: {
            kind: "audio",
            title: "TTS",
            prompt: "read this",
            mediaType: "audio"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(
      snapshot,
      { source: "source-audio", target: "target-audio" },
      {
        getTargetOptions: () => ({
          mediaSlots: [
            { key: "speaker-audio", mediaType: "audio", limit: 1 },
            { key: "emotion-audio", mediaType: "audio", limit: 1 }
          ]
        })
      }
    );
    const target = next.nodes.find((node) => node.id === "target-audio");

    expect(target?.data.referenceMediaUrlsBySlot).toEqual({
      "speaker-audio": ["/media/voice.wav"]
    });
    expect(target?.data.referenceMediaAssetIdsBySlot).toEqual({
      "speaker-audio": ["asset-audio"]
    });
    expect(target?.data.referenceMediaNodeIdsBySlot).toEqual({
      "speaker-audio": ["source-audio"]
    });
  });

  it("preserves legacy video image references when connecting an audio slot", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-audio",
          type: "audio",
          position: { x: 0, y: 0 },
          data: {
            kind: "audio",
            title: "Voice",
            mediaType: "audio",
            mediaUrl: "/media/voice.wav",
            status: "success"
          }
        },
        {
          id: "target-video",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Video",
            imageUrls: ["/media/reference.png"],
            image_urls: ["/media/reference.png"],
            referenceImageUrl: "/media/reference.png",
            reference_image_url: "/media/reference.png"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(
      snapshot,
      { source: "source-audio", target: "target-video" },
      {
        getTargetOptions: () => ({
          mediaSlots: [
            { key: "reference-image", mediaType: "image", limit: 3 },
            { key: "reference-audio", mediaType: "audio", limit: 3 }
          ]
        })
      }
    );
    const target = next.nodes.find((node) => node.id === "target-video");

    expect(target?.data.imageUrls).toEqual(["/media/reference.png"]);
    expect(target?.data.referenceImageUrl).toBe("/media/reference.png");
    expect(target?.data.referenceMediaUrlsBySlot).toEqual({
      "reference-audio": ["/media/voice.wav"]
    });
  });

  it("connects empty generation nodes as topology edges without mutating target inputs", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-video",
          type: "video",
          position: { x: 0, y: 0 },
          data: {
            kind: "video",
            title: "Source video",
            mediaType: "video"
          }
        },
        {
          id: "target-video",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Target video",
            prompt: "slow camera move",
            mediaType: "video",
            mediaUrl: "/media/target-preview.mp4",
            taskId: "target-task",
            status: "success"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, {
      source: "source-video",
      target: "target-video",
      sourceHandle: "source",
      targetHandle: "target"
    });
    const target = next.nodes.find((node) => node.id === "target-video");

    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: "source-video",
      target: "target-video",
      type: "canvasBezier",
      data: {
        canvasConnection: true,
        sourceKind: "video",
        targetKind: "video"
      }
    });
    expect(target?.data.mediaUrl).toBe("/media/target-preview.mp4");
    expect(target?.data.taskId).toBe("target-task");
    expect(target?.data.status).toBe("success");
    expect(target?.data.referenceMediaUrlsBySlot).toBeUndefined();
    expect(target?.data.imageUrls).toBeUndefined();
  });

  it.each([
    ["image", "/media/source.png"],
    ["video", "/media/source.mp4"]
  ] as const)("connects %s media sources to text targets without mutating text output", (sourceKind, mediaUrl) => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: `${sourceKind}-source`,
          type: sourceKind,
          position: { x: 0, y: 0 },
          data: {
            kind: sourceKind,
            title: `${sourceKind} source`,
            mediaType: sourceKind,
            mediaUrl,
            assetId: `${sourceKind}-asset`,
            status: "success"
          }
        },
        {
          id: "target-text",
          type: "text",
          position: { x: 400, y: 0 },
          data: {
            kind: "text",
            title: "Prompt analysis",
            prompt: "Describe the connected media later.",
            outputText: "Existing generated notes",
            taskId: "text-task-1",
            status: "success"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, {
      source: `${sourceKind}-source`,
      target: "target-text",
      sourceHandle: "source",
      targetHandle: "target"
    });
    const target = next.nodes.find((node) => node.id === "target-text");

    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: `${sourceKind}-source`,
      target: "target-text",
      type: "canvasBezier",
      data: {
        sourceKind,
        targetKind: "text",
        sourceMediaType: sourceKind
      }
    });
    expect(target?.data.prompt).toBe("Describe the connected media later.");
    expect(target?.data.outputText).toBe("Existing generated notes");
    expect(target?.data.taskId).toBe("text-task-1");
    expect(target?.data.status).toBe("success");
    expect(target?.data.sourceMedia).toEqual([
      {
        nodeId: `${sourceKind}-source`,
        mediaType: sourceKind,
        url: mediaUrl,
        assetId: `${sourceKind}-asset`,
        title: `${sourceKind} source`
      }
    ]);
    expect(target?.data.sourceMediaNodeIds).toEqual([`${sourceKind}-source`]);
    expect(target?.data.imageUrls).toBeUndefined();
    expect(target?.data.referenceMediaUrlsBySlot).toBeUndefined();
  });

  it("derives text source media from incoming media edges for older saved snapshots", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-image",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            title: "Reference image",
            mediaType: "image",
            mediaUrl: "/media/reference.png",
            assetId: "asset-image",
            status: "success"
          }
        },
        {
          id: "source-video",
          type: "video",
          position: { x: 0, y: 240 },
          data: {
            kind: "video",
            title: "Reference video",
            mediaType: "video",
            mediaUrl: "/media/reference.mp4",
            assetId: "asset-video",
            status: "success"
          }
        },
        {
          id: "target-text",
          type: "text",
          position: { x: 400, y: 0 },
          data: {
            kind: "text",
            title: "Analysis prompt",
            prompt: "Analyze the connected media."
          }
        }
      ],
      edges: [
        {
          id: "edge-source-image-source-target-text-target",
          source: "source-image",
          target: "target-text",
          sourceHandle: "source",
          targetHandle: "target",
          type: "canvasBezier",
          data: {
            canvasConnection: true,
            sourceKind: "image",
            targetKind: "text",
            sourceMediaType: "image"
          }
        },
        {
          id: "edge-source-video-source-target-text-target",
          source: "source-video",
          target: "target-text",
          sourceHandle: "source",
          targetHandle: "target",
          type: "canvasBezier",
          data: {
            canvasConnection: true,
            sourceKind: "video",
            targetKind: "text",
            sourceMediaType: "video"
          }
        }
      ]
    };

    const sourceMedia = getCanvasTextSourceMedia(snapshot, "target-text");

    expect(sourceMedia).toEqual([
      {
        nodeId: "source-image",
        mediaType: "image",
        url: "/media/reference.png",
        assetId: "asset-image",
        title: "Reference image"
      },
      {
        nodeId: "source-video",
        mediaType: "video",
        url: "/media/reference.mp4",
        assetId: "asset-video",
        title: "Reference video"
      }
    ]);
  });

  it("uses stable source URLs instead of signed preview URLs for connected text source media", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-image-a",
          type: "image",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            title: "First generated image",
            mediaType: "image",
            mediaUrl: "/api/media/view/signed-preview-a",
            sourceUrl: "https://cdn.example.com/generated-a.png",
            downloadUrl: "/api/media/download/signed-download-a",
            assetId: "asset-a",
            status: "success"
          }
        },
        {
          id: "source-image-b",
          type: "image",
          position: { x: 0, y: 220 },
          data: {
            kind: "image",
            title: "Second generated image",
            mediaType: "image",
            mediaUrl: "/api/media/view/signed-preview-b",
            sourceUrl: "https://cdn.example.com/generated-b.png",
            assetId: "asset-b",
            status: "success"
          }
        },
        {
          id: "target-text",
          type: "text",
          position: { x: 400, y: 0 },
          data: {
            kind: "text",
            title: "Analysis prompt",
            prompt: "Analyze both images."
          }
        }
      ],
      edges: [
        {
          id: "edge-source-image-a-target-text",
          source: "source-image-a",
          target: "target-text"
        },
        {
          id: "edge-source-image-b-target-text",
          source: "source-image-b",
          target: "target-text"
        }
      ]
    };

    const sourceMedia = getCanvasTextSourceMedia(snapshot, "target-text");

    expect(sourceMedia).toEqual([
      {
        nodeId: "source-image-a",
        mediaType: "image",
        url: "https://cdn.example.com/generated-a.png",
        assetId: "asset-a",
        title: "First generated image"
      },
      {
        nodeId: "source-image-b",
        mediaType: "image",
        url: "https://cdn.example.com/generated-b.png",
        assetId: "asset-b",
        title: "Second generated image"
      }
    ]);
  });

  it("removes text source media when deleting a media to text edge", () => {
    const connected = connectCanvasNodes(
      {
        ...baseSnapshot,
        nodes: [
          {
            id: "source-image",
            type: "image",
            position: { x: 0, y: 0 },
            data: {
              kind: "image",
              title: "Source",
              mediaType: "image",
              mediaUrl: "/media/source.png",
              assetId: "asset-image",
              status: "success"
            }
          },
          {
            id: "target-text",
            type: "text",
            position: { x: 400, y: 0 },
            data: {
              kind: "text",
              title: "Text",
              prompt: "Describe it"
            }
          }
        ],
        edges: []
      },
      { source: "source-image", target: "target-text" }
    );
    const edgeId = connected.edges[0].id;

    const next = applyCanvasEdgeChanges(connected, [
      { id: edgeId, type: "remove" } as EdgeRemoveChange
    ]);
    const target = next.nodes.find((node) => node.id === "target-text");

    expect(next.edges).toEqual([]);
    expect(target?.data.sourceMedia).toEqual([]);
    expect(target?.data.sourceMediaNodeIds).toEqual([]);
    expect(target?.data.prompt).toBe("Describe it");
  });

  it("removes connection-owned references when deleting an edge", () => {
    const connected = connectCanvasNodes(
      {
        ...baseSnapshot,
        nodes: [
          {
            id: "source-image",
            type: "image",
            position: { x: 0, y: 0 },
            data: {
              kind: "image",
              title: "Source",
              mediaType: "image",
              mediaUrl: "/media/source.png",
              status: "success"
            }
          },
          {
            id: "target-video",
            type: "video",
            position: { x: 400, y: 0 },
            data: {
              kind: "video",
              title: "Target",
              prompt: "animate it",
              mediaType: "video",
              mediaUrl: "/media/target.mp4"
            }
          }
        ],
        edges: []
      },
      { source: "source-image", target: "target-video" },
      {
        getTargetOptions: () => ({
          mediaSlots: [{ key: "image-reference", mediaType: "image", limit: 1 }]
        })
      }
    );
    const edgeId = connected.edges[0].id;

    const next = applyCanvasEdgeChanges(connected, [
      { id: edgeId, type: "remove" } as EdgeRemoveChange
    ]);
    const target = next.nodes.find((node) => node.id === "target-video");

    expect(next.edges).toEqual([]);
    expect(target?.data.mediaUrl).toBe("/media/target.mp4");
    expect(target?.data.referenceMediaUrlsBySlot).toEqual({ "image-reference": [] });
    expect(target?.data.imageUrls).toEqual([]);
    expect(target?.data.referenceImageUrl).toBe("");
  });

  it("connects text sources as prompt context without changing the visible target prompt", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-text",
          type: "text",
          position: { x: 0, y: 0 },
          data: {
            kind: "text",
            title: "Scene notes",
            outputText: "A rain-soaked alley with warm window light."
          }
        },
        {
          id: "target-video",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Video",
            prompt: "slow push in"
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, { source: "source-text", target: "target-video" });
    const target = next.nodes.find((node) => node.id === "target-video");

    expect(target?.data.prompt).toBe("slow push in");
    expect(target?.data.contextNodeIds).toEqual(["source-text"]);
    expect(target?.data.contextItems).toEqual([
      {
        nodeId: "source-text",
        title: "Scene notes",
        text: "A rain-soaked alley with warm window light."
      }
    ]);
    expect(target?.data.contextText).toBe("Scene notes:\nA rain-soaked alley with warm window light.");
  });

  it("does not use a pending text node prompt as downstream source input", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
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
          position: { x: 400, y: 0 },
          data: {
            kind: "image",
            title: "Image",
            prompt: ""
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, { source: "source-text", target: "target-image" });
    const target = next.nodes.find((node) => node.id === "target-image");

    expect(next.edges).toHaveLength(1);
    expect(target?.data.prompt).toBe("");
    expect(target?.data.contextItems).toBeUndefined();
    expect(target?.data.contextText).toBeUndefined();
  });

  it("fills an empty target prompt from a connected text source", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "source-text",
          type: "text",
          position: { x: 0, y: 0 },
          data: {
            kind: "text",
            title: "Prompt draft",
            outputText: "Golden hour tracking shot over a quiet mountain temple."
          }
        },
        {
          id: "target-video",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Video",
            prompt: ""
          }
        }
      ],
      edges: []
    };

    const next = connectCanvasNodes(snapshot, { source: "source-text", target: "target-video" });
    const target = next.nodes.find((node) => node.id === "target-video");

    expect(target?.data.prompt).toBe("Golden hour tracking shot over a quiet mountain temple.");
    expect(target?.data.promptSourceNodeId).toBe("source-text");
    expect(target?.data.contextItems).toBeUndefined();
    expect(target?.data.contextText).toBeUndefined();
  });

  it("uses the rendered pixels of derived image nodes instead of their original provenance URL", () => {
    const snapshot: CanvasSnapshot = {
      ...baseSnapshot,
      nodes: [
        {
          id: "cropped-image",
          type: "image",
          position: { x: 120, y: 160 },
          data: {
            kind: "image",
            title: "Cropped image",
            mediaType: "image",
            mediaUrl: "/media/cropped.png",
            downloadUrl: "/media/cropped.png",
            sourceUrl: "/media/original.png",
            source: "crop",
            status: "success"
          }
        },
        {
          id: "target-text",
          type: "text",
          position: { x: 520, y: 160 },
          data: {
            kind: "text",
            title: "Text node"
          }
        }
      ],
      edges: [
        {
          id: "edge-crop-text",
          source: "cropped-image",
          target: "target-text",
          type: "canvas"
        }
      ]
    };

    expect(getCanvasTextSourceMedia(snapshot, "target-text")).toEqual([
      {
        nodeId: "cropped-image",
        mediaType: "image",
        url: "/media/cropped.png",
        title: "Cropped image"
      }
    ]);
  });
});

it("connects text to speech while keeping a hand-edited audio prompt after upstream refresh", () => {
  const snapshot: CanvasSnapshot = { ...baseSnapshot, nodes: [
    { id: "text", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "脚本", outputText: "上游原文" } },
    { id: "audio", type: "audio", position: { x: 400, y: 0 }, data: { kind: "audio", title: "旁白", voice: "longanhuan_v3.1", rate: "1.25", instruction: "自然" } }
  ], edges: [] };
  const connected = connectCanvasNodes(snapshot, { source: "text", target: "audio" });
  expect(connected.nodes[1].data.prompt).toBe("上游原文");
  expect(connected.nodes[1].data.promptSourceNodeId).toBe("text");
  const edited: CanvasSnapshot = { ...connected, nodes: connected.nodes.map(node => node.id === "audio"
    ? { ...node, data: { ...node.data, prompt: "我修改的旁白", promptSourceNodeId: undefined } }
    : { ...node, data: { ...node.data, outputText: "上游后来更新" } }) };
  const refreshed = syncCanvasConnectedSourceTargets(edited, "text");
  expect(refreshed.nodes[1].data.prompt).toBe("我修改的旁白");
  expect(refreshed.nodes[1].data).toMatchObject({ voice: "longanhuan_v3.1", rate: "1.25", instruction: "自然" });
});
