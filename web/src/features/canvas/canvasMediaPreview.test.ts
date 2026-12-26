import { describe, expect, it } from "vitest";
import { canvasMediaPreviewPatch, selectCanvasMediaPreview } from "./canvasMediaPreview";
import { addCanvasAssetNode, buildCanvasNodeInputFromAsset } from "./hooks/useCanvasAssetActions";
import { applyCanvasAssetReferenceUpdates, applyCanvasTaskUpdates, hydrateCanvasCachedReferencePreviews, replaceCanvasMediaNodeWithAsset } from "./canvasSync";
import { createEmptyCanvasSnapshot } from "./canvasState";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";
import type { CanvasNodeData } from "./types";
import { v2AssetPreviewFields } from "../assets/v2-asset-preview";
import { copyCanvasSelection, pasteCanvasClipboard } from "./canvasClipboard";
import { getCanvasConnectionMediaUrl } from "./canvasConnections";

const original = "https://private.example/original?signature=original", small = "https://private.example/400?signature=small", large = "https://private.example/1000?signature=large";
const geometry = { width: 380, height: 214, zoom: 1, pixelRatio: 1 };
const data: CanvasNodeData = { kind: "image", title: "Image", mediaUrl: original, mediaWidth: 4000, mediaHeight: 2250,
  previewVariants: [{ url: small, width: 400, height: 225 }, { url: large, width: 1000, height: 563 }] };

describe("Canvas authorized display media", () => {
  it("keeps playback derivatives runtime-only across Asset hydration, copy and refresh without changing references", () => {
    const assetId = "11111111-1111-4111-8111-111111111111", playbackUrl = "https://private.example/faststart?signature=play";
    const source = { id: assetId, type: "video", ...v2AssetPreviewFields({ url: original, playbackUrl }, "video") };
    const graph = addCanvasAssetNode(createEmptyCanvasSnapshot(), source, { x: 0, y: 0 });
    expect(graph.nodes[0].data).toMatchObject({ mediaUrl: original, playbackUrl, playbackSourceUrl: original });
    expect(getCanvasConnectionMediaUrl(graph.nodes[0])).toBe(original);
    const copied = pasteCanvasClipboard(graph, copyCanvasSelection(graph, [graph.nodes[0].id])).snapshot;
    expect(hydrateCanvasCachedReferencePreviews(copied).nodes[1].data.playbackUrl).toBe(playbackUrl);
    const safe = JSON.stringify(getCanvasDocumentProjection(copied).safeSnapshot);
    expect(safe).not.toContain("playback");
    expect(safe).not.toContain("private.example");
    const refreshed = applyCanvasAssetReferenceUpdates(copied, [{ ...source, publicUrl: "https://private.example/renewed" }]);
    expect(refreshed.nodes[0].data).toMatchObject({ playbackUrl, playbackSourceUrl: "https://private.example/renewed" });
    const replaced = replaceCanvasMediaNodeWithAsset(refreshed, graph.nodes[0].id, { id: "other", type: "video", publicUrl: "/other.mp4" });
    expect(replaced.nodes[0].data.playbackUrl).toBeUndefined();
    expect(replaced.nodes[0].data.playbackSourceUrl).toBeUndefined();
    const unavailable = applyCanvasAssetReferenceUpdates(refreshed, [{ id: assetId, type: "video", publicUrl: original }]);
    expect(unavailable.nodes.every(node => node.data.playbackUrl === undefined)).toBe(true);
    expect(v2AssetPreviewFields({ url: original, playbackUrl }, "image")).not.toHaveProperty("playbackUrl");
    expect(canvasMediaPreviewPatch({ playbackUrl }, original, "audio").playbackUrl).toBeUndefined();
  });
  it("preserves playback access across a same-media Task signature refresh and clears it for a different result", () => {
    const assetId = "11111111-1111-4111-8111-111111111111", mediaId = "22222222-2222-4222-8222-222222222222",
      taskId = "33333333-3333-4333-8333-333333333333", playbackUrl = "https://private.example/faststart";
    const graph = addCanvasAssetNode(createEmptyCanvasSnapshot(), {
      id: assetId, type: "video", taskId, mediaId, publicUrl: original, playbackUrl
    }, { x: 0, y: 0 });
    const task = { taskId, type: "video", status: "success", media: { mediaId, viewUrl: "https://private.example/task-renewed" } };
    const renewed = applyCanvasTaskUpdates(graph, [task], { redactPrivateRouting: true });
    expect(renewed.nodes[0].data).toMatchObject({ assetId, playbackUrl, playbackSourceUrl: task.media.viewUrl });
    for (const viewUrl of [task.media.viewUrl, "/replacement.mp4"]) {
      const replaced = applyCanvasTaskUpdates(renewed, [{ ...task,
        media: { mediaId: "44444444-4444-4444-8444-444444444444", viewUrl }
      }], { redactPrivateRouting: true });
      expect(replaced.nodes[0].data.playbackUrl).toBeUndefined();
      expect(replaced.nodes[0].data.playbackSourceUrl).toBeUndefined();
    }
  });
  it("chooses the smallest adequate issued image for screen pixels without editing signed URLs", () => {
    expect(selectCanvasMediaPreview(data, geometry).imageUrl).toBe(small);
    expect(selectCanvasMediaPreview(data, { ...geometry, pixelRatio: 2 }).imageUrl).toBe(large);
    expect(selectCanvasMediaPreview(data, { ...geometry, zoom: 4 }).imageUrl).toBe(original);
    expect(selectCanvasMediaPreview(data, { ...geometry, allowImageThumbnail: false }).imageUrl).toBe(original);
  });
  it("learns an unknown thumbnail's actual size and falls back rather than enlarging it indefinitely", () => {
    const source = { ...data, previewVariants: undefined, thumbnailUrl: small };
    expect(selectCanvasMediaPreview(source, geometry).imageUrl).toBe(small);
    expect(selectCanvasMediaPreview(source, { ...geometry, measured: { url: small, width: 100, height: 56 } }).imageUrl).toBe(original);
    expect(selectCanvasMediaPreview(source, { ...geometry, failedUrls: [small] }).imageUrl).toBe(original);
  });
  it("retains source URLs for video and audio; only issued image posters are selected", () => {
    expect(selectCanvasMediaPreview({ ...data, kind: "video", thumbnailUrl: small }, geometry)).toEqual({ imageUrl: original, posterUrl: small });
    expect(selectCanvasMediaPreview({ ...data, kind: "audio", thumbnailUrl: small, posterUrl: large }, geometry)).toEqual({ imageUrl: original, posterUrl: "" });
    expect(canvasMediaPreviewPatch({ thumbnailUrl: original }, original, "video").thumbnailUrl).toBeUndefined();
  });
  it("carries real Asset thumbnail metadata into Canvas and refreshes it independently of the original URL", () => {
    const assetId = "11111111-1111-4111-8111-111111111111";
    const source = { id: assetId, type: "image", publicUrl: original, thumbnailUrl: small, thumbnailWidth: 400, thumbnailHeight: 225 };
    expect(buildCanvasNodeInputFromAsset(source).data).toMatchObject({ mediaUrl: original, thumbnailUrl: small, thumbnailWidth: 400 });
    const graph = addCanvasAssetNode(createEmptyCanvasSnapshot(), source, { x: 0, y: 0 });
    const next = applyCanvasAssetReferenceUpdates(graph, [{ ...source, thumbnailUrl: large }]);
    expect(next.nodes[0].data.mediaUrl).toBe(original);
    expect(next.nodes[0].data.thumbnailUrl).toBe(large);
    expect(JSON.stringify(getCanvasDocumentProjection(next).safeSnapshot)).not.toContain("private.example");
    expect(JSON.stringify(getCanvasDocumentProjection(next).safeSnapshot)).not.toContain("thumbnail");
    const withoutDerivative = applyCanvasAssetReferenceUpdates(next, [{ ...source, thumbnailUrl: original }]);
    expect(withoutDerivative.nodes[0].data.thumbnailUrl).toBeUndefined();
  });
});

it("gives a local video a poster without changing its original or accepting an unrelated remote URL",()=>{
  const id="11111111-1111-4111-8111-111111111111"
  const input={assetId:id,kind:"video" as const,title:"片段",mediaUrl:"/api/media/"+id}
  const layout={width:320,height:180,zoom:1,pixelRatio:1}
  expect(selectCanvasMediaPreview(input,layout)).toEqual({imageUrl:input.mediaUrl,posterUrl:"/api/posters/"+id})
  expect(selectCanvasMediaPreview({...input,mediaUrl:"https://example.com/x.mp4"},layout).posterUrl).toBe("")
})
