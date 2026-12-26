import { describe, expect, it } from "vitest";
import {
  reorderCanvasReferenceImages,
  reorderCanvasReferenceMedia,
  removeCanvasReferenceImage,
  removeCanvasReferenceMedia,
  type CanvasReferenceMediaSlot
} from "./canvasReferenceUpdates";
import type { CanvasSnapshot } from "./types";
import { normalizeCanvasVideoReferenceMode } from "./canvasConnectionAdmission";

function createSnapshot(
  nodes: CanvasSnapshot["nodes"],
  edges: CanvasSnapshot["edges"] = []
): CanvasSnapshot {
  return {
    version: 1,
    nodes,
    edges,
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-05-23T00:00:00.000Z"
  };
}

describe("canvasReferenceUpdates", () => {
  it.each(["/a.png", undefined])("removes the final image slot without restoring its derived fallback (%s)", mediaUrl => {
    const slot = { key: "images", mediaType: "image" as const, limit: 3 };
    const snapshot = createSnapshot([
      { id: "a", type: "image", position: { x: 0, y: 0 },
        data: { kind: "image", title: "A", assetId: "asset-a", mediaUrl: "/a.png" } },
      { id: "target", type: "video", position: { x: 400, y: 0 }, data: { kind: "video", title: "Target",
        generationMode: "frames", status: "success", mediaType: "video", mediaUrl: "/generated.mp4", taskId: "completed-task",
        referenceMediaNodeIdsBySlot: { frames: ["a"] },
        referenceMediaAssetIdsBySlot: { frames: ["asset-a"] }, referenceMediaUrlsBySlot: { frames: ["/a.png"] } } }
    ], [{ id: "edge", source: "a", target: "target", data: { canvasConnection: true } }]);
    const options = { getTargetVariants: () => [{ generationMode: "multimodal" }],
      getTargetOptions: () => ({ referenceCapabilityKnown: true, mediaSlots: [slot] }) };
    const normalized = normalizeCanvasVideoReferenceMode(snapshot, snapshot.nodes[1], options);
    const removed = removeCanvasReferenceMedia({ ...snapshot, nodes: [snapshot.nodes[0], normalized] },
      "target", slot, [slot], mediaUrl);
    const target = removed.nodes[1];
    expect(removed.edges).toEqual([]);
    expect(target.data.referenceMediaNodeIdsBySlot).toEqual({ images: [] });
    expect(target.data.referenceMediaAssetIdsBySlot).toEqual({ images: [] });
    expect(target.data.referenceMediaUrlsBySlot).toEqual({ images: [] });
    expect(target.data.imageUrls).toEqual([]);
    expect(target.data.image_urls).toEqual([]);
    expect(target.data.referenceImageUrl).toBe("");
    expect(target.data.reference_image_url).toBe("");
    expect(target.data).toMatchObject({ status: "success", mediaUrl: "/generated.mp4", taskId: "completed-task" });
    expect(normalizeCanvasVideoReferenceMode(removed, target, options)).toBe(target);
  });

  it("preserves independent legacy image references after deleting the last slotted image", () => {
    const slot = { key: "images", mediaType: "image" as const };
    const snapshot = createSnapshot([{ id: "target", type: "video", position: { x: 0, y: 0 }, data: {
      kind: "video", title: "Target", referenceMediaUrlsBySlot: { images: ["/slotted.png"] },
      referenceMediaAssetIdsBySlot: { images: ["slotted-asset"] },
      imageUrls: ["/slotted.png", "/legacy.png"], image_urls: ["/slotted.png", "/legacy.png"],
      referenceImageUrl: "/slotted.png", reference_image_url: "/slotted.png",
      referenceAssetIds: ["slotted-asset", "legacy-asset"]
    } }]);
    const next = removeCanvasReferenceMedia(snapshot, "target", slot, [slot], "/slotted.png");
    expect(next.nodes[0].data.imageUrls).toEqual(["/legacy.png"]);
    expect(next.nodes[0].data.referenceImageUrl).toBe("/legacy.png");
    expect(next.nodes[0].data.referenceAssetIds).toEqual(["legacy-asset"]);
  });

  it.each(["different-assets", "url-only-mirror"])("uses stable identity before a shared preview URL when removing %s", identity => {
    const slot = { key: "images", mediaType: "image" as const };
    const snapshot = createSnapshot([{ id: "target", type: "video", position: { x: 0, y: 0 }, data: {
      kind: "video", title: "Target", referenceMediaUrlsBySlot: { images: ["/shared.png"] },
      referenceMediaAssetIdsBySlot: { images: ["slotted-asset"] }, imageUrls: ["/shared.png"],
      ...(identity === "different-assets" ? { referenceAssetIds: ["legacy-asset"] } : {})
    } }]);
    const next = removeCanvasReferenceMedia(snapshot, "target", slot, [slot], "/shared.png");
    expect(next.nodes[0].data.referenceMediaUrlsBySlot).toEqual({ images: [] });
    expect(next.nodes[0].data.imageUrls).toEqual(identity === "different-assets" ? ["/shared.png"] : []);
    if (identity === "different-assets") expect(next.nodes[0].data.referenceAssetIds).toEqual(["legacy-asset"]);
  });

  it.each(["audio", "video"] as const)("keeps legacy unslotted images when deleting an %s slot", mediaType => {
    const slot = { key: mediaType, mediaType };
    const snapshot = createSnapshot([{ id: "target", type: "video", position: { x: 0, y: 0 }, data: {
      kind: "video", title: "Target", referenceMediaUrlsBySlot: { [mediaType]: ["/source-media"] },
      imageUrls: ["/legacy.png"], image_urls: ["/legacy.png"], referenceImageUrl: "/legacy.png",
      referenceAssetIds: ["legacy-asset"]
    } }]);
    const next = removeCanvasReferenceMedia(snapshot, "target", slot, [slot], "/source-media");
    expect(next.nodes[0].data.referenceMediaUrlsBySlot).toEqual({ [mediaType]: [] });
    expect(next.nodes[0].data.imageUrls).toEqual(["/legacy.png"]);
    expect(next.nodes[0].data.referenceAssetIds).toEqual(["legacy-asset"]);
  });

  it("migrates legacy slot references before reordering or removing through the current model slot", () => {
    const sources = ["a", "b"].map(id => ({ id, type: "image" as const, position: { x: 0, y: 0 },
      data: { kind: "image" as const, title: id, assetId: `asset-${id}`, mediaUrl: `/${id}` } }));
    const snapshot = createSnapshot([...sources, { id: "target", type: "video", position: { x: 400, y: 0 }, data: {
      kind: "video", title: "Target", referenceMediaNodeIdsBySlot: { "seedance-reference-images": ["a", "b"] },
      referenceMediaAssetIdsBySlot: { "seedance-reference-images": ["asset-a", "asset-b"] }
    } }], sources.map(node => ({ id: `edge-${node.id}`, source: node.id, target: "target", data: { canvasConnection: true } })));
    const slot = { key: "configured-image", mediaType: "image" as const };
    const reordered = reorderCanvasReferenceMedia(snapshot, "target", slot, [slot], ["/b", "/a"]);
    expect(reordered.nodes[2].data.referenceMediaNodeIdsBySlot).toEqual({ "configured-image": ["b", "a"] });
    const removed = removeCanvasReferenceMedia(snapshot, "target", slot, [slot], "/b");
    expect(removed.nodes[2].data.referenceMediaNodeIdsBySlot).toEqual({ "configured-image": ["a"] });
    expect(removed.edges.map(edge => edge.source)).toEqual(["a"]);
  });

  it("removes the connected alias when legacy references have only Asset/URL identities", () => {
    const sources = ["unlinked-alias", "linked"].map(id => ({ id, type: "image" as const, position: { x: 0, y: 0 },
      data: { kind: "image" as const, title: id, assetId: "asset-a", mediaUrl: "/a" } }));
    const snapshot = createSnapshot([...sources, { id: "target", type: "image", position: { x: 400, y: 0 },
      data: { kind: "image", title: "Target", imageUrls: ["/a"], referenceAssetIds: ["asset-a"] } }],
      [{ id: "edge", source: "linked", target: "target", data: { canvasConnection: true } }]);
    const removed = removeCanvasReferenceImage(snapshot, "target", "/a");
    expect(removed.edges).toEqual([]);
    expect(removed.nodes[2].data.referenceAssetIds).toEqual([]);
  });

  it.each(["image", "video"] as const)("reorders and removes durable %s references while preview fields are absent", kind => {
    const sources = ["a", "b"].map(id => ({ id, type: "image" as const, position: { x: 0, y: 0 },
      data: { kind: "image" as const, title: id, assetId: `asset-${id}`, mediaUrl: `/${id}.png` } }));
    const snapshot = createSnapshot([...sources, { id: "target", type: kind, position: { x: 400, y: 0 },
      data: { kind, title: "Target", mediaType: kind, mediaUrl: "/previous-output", assetId: "output", status: "success",
        ...(kind === "image" ? { referenceNodeIds: ["a", "b"], referenceAssetIds: ["asset-a", "asset-b"] }
        : { referenceMediaNodeIdsBySlot: { images: ["a", "b"] }, referenceMediaAssetIdsBySlot: { images: ["asset-a", "asset-b"] } }) } }],
      sources.map(node => ({ id: `edge-${node.id}`, source: node.id, target: "target", data: { canvasConnection: true } })));
    const slot = { key: "images", mediaType: "image" as const };
    const reordered = kind === "image" ? reorderCanvasReferenceImages(snapshot, "target", ["/b.png", "/a.png"])
      : reorderCanvasReferenceMedia(snapshot, "target", slot, [slot], ["/b.png", "/a.png"]);
    const data = reordered.nodes[2].data;
    expect(data.mediaUrl).toBe("/previous-output");
    expect(kind === "image" ? data.referenceNodeIds : data.referenceMediaNodeIdsBySlot?.images).toEqual(["b", "a"]);
    expect(kind === "image" ? data.referenceAssetIds : data.referenceMediaAssetIdsBySlot?.images).toEqual(["asset-b", "asset-a"]);
    const removed = kind === "image" ? removeCanvasReferenceImage(snapshot, "target", "/b.png")
      : removeCanvasReferenceMedia(snapshot, "target", slot, [slot], "/b.png");
    expect(removed.edges.map(edge => edge.source)).toEqual(["a"]);
    expect(removed.nodes[2].data.mediaUrl).toBe("/previous-output");
    expect(kind === "image" ? removed.nodes[2].data.referenceNodeIds : removed.nodes[2].data.referenceMediaNodeIdsBySlot?.images).toEqual(["a"]);
  });

  it("keeps image reference URLs and asset IDs aligned when removing one reference", () => {
    const snapshot = createSnapshot([
      {
        id: "image-target",
        type: "image",
        position: { x: 0, y: 0 },
        data: {
          kind: "image",
          title: "Image",
          mediaUrl: "https://cdn/ref-b.png",
          mediaType: "image",
          imageUrls: ["https://cdn/ref-a.png", "https://cdn/ref-b.png"],
          image_urls: ["https://cdn/ref-a.png", "https://cdn/ref-b.png"],
          referenceAssetIds: ["asset-a", "asset-b"],
          referenceNodeIds: ["source-a", "source-b"],
          referenceImageUrl: "https://cdn/ref-a.png",
          reference_image_url: "https://cdn/ref-a.png",
          errorMessage: "old"
        }
      }
    ]);

    const next = removeCanvasReferenceImage(snapshot, "image-target", "https://cdn/ref-b.png");
    const data = next.nodes[0]?.data;

    expect(data.imageUrls).toEqual(["https://cdn/ref-a.png"]);
    expect(data.image_urls).toEqual(["https://cdn/ref-a.png"]);
    expect(data.referenceAssetIds).toEqual(["asset-a"]);
    expect(data.referenceNodeIds).toEqual(["source-a"]);
    expect(data.referenceImageUrl).toBe("https://cdn/ref-a.png");
    expect(data.reference_image_url).toBe("https://cdn/ref-a.png");
    expect(data.mediaUrl).toBe("https://cdn/ref-a.png");
    expect(data.errorMessage).toBe("");
  });

  it("disconnects the matching image source when removing its payload thumbnail", () => {
    const snapshot = createSnapshot(
      [
        {
          id: "source-a",
          type: "image",
          position: { x: 0, y: 0 },
          data: { kind: "image", title: "A", mediaType: "image", mediaUrl: "https://cdn/a.png" }
        },
        {
          id: "source-b",
          type: "image",
          position: { x: 0, y: 0 },
          data: { kind: "image", title: "B", mediaType: "image", mediaUrl: "https://cdn/b.png" }
        },
        {
          id: "video-target",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Target",
            imageUrls: ["https://cdn/a.png", "https://cdn/b.png"],
            referenceAssetIds: ["asset-a", "asset-b"],
            referenceNodeIds: ["source-a", "stale-source", "source-b"]
          }
        }
      ],
      [
        { id: "edge-a", source: "source-a", target: "video-target" },
        { id: "edge-b", source: "source-b", target: "video-target" }
      ]
    );

    const next = removeCanvasReferenceImage(snapshot, "video-target", "https://cdn/b.png");
    const target = next.nodes.find((node) => node.id === "video-target");

    expect(next.edges.map((edge) => edge.id)).toEqual(["edge-a"]);
    expect(target?.data.imageUrls).toEqual(["https://cdn/a.png"]);
    expect(target?.data.referenceAssetIds).toEqual(["asset-a"]);
    expect(target?.data.referenceNodeIds).toEqual(["source-a"]);
  });

  it("returns the original snapshot when the target node is missing", () => {
    const snapshot = createSnapshot([]);

    expect(removeCanvasReferenceImage(snapshot, "missing")).toBe(snapshot);
    expect(
      removeCanvasReferenceMedia(
        snapshot,
        "missing",
        { key: "start-image", mediaType: "image" },
        [{ key: "start-image", mediaType: "image" }]
      )
    ).toBe(snapshot);
  });

  it("updates media slot references and derived image reference fields", () => {
    const mediaSlots: CanvasReferenceMediaSlot[] = [
      { key: "start-image", mediaType: "image" },
      { key: "source-video", mediaType: "video" }
    ];
    const snapshot = createSnapshot([
      {
        id: "video-target",
        type: "video",
        position: { x: 0, y: 0 },
        data: {
          kind: "video",
          title: "Video",
          referenceMediaUrlsBySlot: {
            "start-image": ["https://cdn/a.png", "https://cdn/b.png"],
            "source-video": ["https://cdn/source.mp4"]
          },
          referenceMediaAssetIdsBySlot: {
            "start-image": ["asset-a", "asset-b"],
            "source-video": ["video-asset"]
          },
          referenceMediaNodeIdsBySlot: {
            "start-image": ["source-a", "source-b"],
            "source-video": ["source-video"]
          },
          imageUrls: ["https://cdn/a.png", "https://cdn/b.png"],
          image_urls: ["https://cdn/a.png", "https://cdn/b.png"],
          referenceImageUrl: "https://cdn/a.png",
          reference_image_url: "https://cdn/a.png",
          errorMessage: "old"
        }
      }
    ]);

    const next = removeCanvasReferenceMedia(
      snapshot,
      "video-target",
      mediaSlots[0],
      mediaSlots,
      "https://cdn/a.png"
    );
    const data = next.nodes[0]?.data;

    expect(data.referenceMediaUrlsBySlot).toEqual({
      "start-image": ["https://cdn/b.png"],
      "source-video": ["https://cdn/source.mp4"]
    });
    expect(data.referenceMediaAssetIdsBySlot).toEqual({
      "start-image": ["asset-b"],
      "source-video": ["video-asset"]
    });
    expect(data.referenceMediaNodeIdsBySlot).toEqual({
      "start-image": ["source-b"],
      "source-video": ["source-video"]
    });
    expect(data.imageUrls).toEqual(["https://cdn/b.png"]);
    expect(data.image_urls).toEqual(["https://cdn/b.png"]);
    expect(data.referenceImageUrl).toBe("https://cdn/b.png");
    expect(data.reference_image_url).toBe("https://cdn/b.png");
    expect(data.errorMessage).toBe("");
  });

  it("disconnects the matching slotted media source and keeps slot metadata aligned", () => {
    const mediaSlots: CanvasReferenceMediaSlot[] = [
      { key: "start-image", mediaType: "image" }
    ];
    const snapshot = createSnapshot(
      [
        {
          id: "source-a",
          type: "image",
          position: { x: 0, y: 0 },
          data: { kind: "image", title: "A", mediaType: "image", mediaUrl: "https://cdn/a.png" }
        },
        {
          id: "source-b",
          type: "image",
          position: { x: 0, y: 0 },
          data: { kind: "image", title: "B", mediaType: "image", mediaUrl: "https://cdn/b.png" }
        },
        {
          id: "video-target",
          type: "video",
          position: { x: 400, y: 0 },
          data: {
            kind: "video",
            title: "Target",
            referenceMediaUrlsBySlot: {
              "start-image": ["https://cdn/a.png", "https://cdn/b.png"]
            },
            referenceMediaAssetIdsBySlot: { "start-image": ["asset-a", "asset-b"] },
            referenceMediaNodeIdsBySlot: {
              "start-image": ["source-a", "stale-source", "source-b"]
            }
          }
        }
      ],
      [
        { id: "edge-a", source: "source-a", target: "video-target" },
        { id: "edge-b", source: "source-b", target: "video-target" }
      ]
    );

    const next = removeCanvasReferenceMedia(
      snapshot,
      "video-target",
      mediaSlots[0],
      mediaSlots,
      "https://cdn/a.png"
    );
    const target = next.nodes.find((node) => node.id === "video-target");

    expect(next.edges.map((edge) => edge.id)).toEqual(["edge-b"]);
    expect(target?.data.referenceMediaUrlsBySlot).toEqual({
      "start-image": ["https://cdn/b.png"]
    });
    expect(target?.data.referenceMediaAssetIdsBySlot).toEqual({ "start-image": ["asset-b"] });
    expect(target?.data.referenceMediaNodeIdsBySlot).toEqual({ "start-image": ["source-b"] });
  });

  it("reorders image URLs while keeping asset and source node IDs aligned", () => {
    const snapshot = createSnapshot([
      {
        id: "image-target",
        type: "image",
        position: { x: 0, y: 0 },
        data: {
          kind: "image",
          title: "Image",
          imageUrls: ["https://cdn/a.png", "https://cdn/b.png", "https://cdn/c.png"],
          image_urls: ["https://cdn/a.png", "https://cdn/b.png", "https://cdn/c.png"],
          referenceAssetIds: ["asset-a", "asset-b", "asset-c"],
          referenceNodeIds: ["node-a", "node-b", "node-c"],
          referenceImageUrl: "https://cdn/a.png",
          reference_image_url: "https://cdn/a.png"
        }
      }
    ]);

    const next = reorderCanvasReferenceImages(snapshot, "image-target", [
      "https://cdn/b.png",
      "https://cdn/c.png",
      "https://cdn/a.png"
    ]);
    const data = next.nodes[0]?.data;

    expect(data.imageUrls).toEqual([
      "https://cdn/b.png",
      "https://cdn/c.png",
      "https://cdn/a.png"
    ]);
    expect(data.image_urls).toEqual(data.imageUrls);
    expect(data.referenceAssetIds).toEqual(["asset-b", "asset-c", "asset-a"]);
    expect(data.referenceNodeIds).toEqual(["node-b", "node-c", "node-a"]);
    expect(data.referenceImageUrl).toBe("https://cdn/b.png");
    expect(data.reference_image_url).toBe("https://cdn/b.png");
  });

  it("reorders a media slot while keeping slot metadata and derived payload images aligned", () => {
    const mediaSlots: CanvasReferenceMediaSlot[] = [
      { key: "start-image", mediaType: "image" },
      { key: "source-video", mediaType: "video" }
    ];
    const snapshot = createSnapshot([
      {
        id: "video-target",
        type: "video",
        position: { x: 0, y: 0 },
        data: {
          kind: "video",
          title: "Video",
          referenceMediaUrlsBySlot: {
            "start-image": ["https://cdn/a.png", "https://cdn/b.png", "https://cdn/c.png"],
            "source-video": ["https://cdn/source.mp4"]
          },
          referenceMediaAssetIdsBySlot: {
            "start-image": ["asset-a", "asset-b", "asset-c"],
            "source-video": ["video-asset"]
          },
          referenceMediaNodeIdsBySlot: {
            "start-image": ["node-a", "node-b", "node-c"],
            "source-video": ["video-node"]
          }
        }
      }
    ]);

    const next = reorderCanvasReferenceMedia(
      snapshot,
      "video-target",
      mediaSlots[0],
      mediaSlots,
      ["https://cdn/c.png", "https://cdn/a.png", "https://cdn/b.png"]
    );
    const data = next.nodes[0]?.data;

    expect(data.referenceMediaUrlsBySlot).toEqual({
      "start-image": ["https://cdn/c.png", "https://cdn/a.png", "https://cdn/b.png"],
      "source-video": ["https://cdn/source.mp4"]
    });
    expect(data.referenceMediaAssetIdsBySlot).toEqual({
      "start-image": ["asset-c", "asset-a", "asset-b"],
      "source-video": ["video-asset"]
    });
    expect(data.referenceMediaNodeIdsBySlot).toEqual({
      "start-image": ["node-c", "node-a", "node-b"],
      "source-video": ["video-node"]
    });
    expect(data.imageUrls).toEqual([
      "https://cdn/c.png",
      "https://cdn/a.png",
      "https://cdn/b.png"
    ]);
    expect(data.referenceImageUrl).toBe("https://cdn/c.png");
  });
});
