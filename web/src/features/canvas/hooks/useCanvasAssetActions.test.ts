import { describe, expect, it } from "vitest";
import { createEmptyCanvasSnapshot } from "../canvasState";
import {
  addCanvasAssetNode,
  buildCanvasNodeInputFromAsset
} from "./useCanvasAssetActions";
import canvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { buildV2CanvasSafeSnapshot } from "../v2-canvas-document-adapter";

describe("canvas asset actions", () => {
  it.each(["image", "video", "audio"])("preserves the subject name and explicit persisted Asset ID for imported %s", (kind) => {
    const assetId = "11111111-1111-4111-8111-111111111111";
    expect(buildCanvasNodeInputFromAsset({ id: "subject-library-entry", assetId, type: kind, url: `/subject/${kind}`, title: "青衣主体", source: "imported-subject" }))
      .toMatchObject({ kind, title: "青衣主体", data: { assetId, source: "imported-subject", canvasRole: "reference", status: "success" } });
    const graph = addCanvasAssetNode(createEmptyCanvasSnapshot(), { id: "subject-library-entry", assetId, type: kind, url: `/subject/${kind}?signed=1`, title: "青衣主体", source: "imported-subject" }, { x: 100, y: 100 });
    const saved = buildV2CanvasSafeSnapshot(graph);
    expect(saved).toMatchObject({ nodes: [{ type: kind, data: { kind, title: "青衣主体", assetId, source: "imported-subject", mediaType: kind } }] });
    expect((saved.nodes as { data: Record<string, unknown> }[])[0].data).not.toHaveProperty("mediaUrl");
  });
  it("uses localized system titles when selected assets have no display name", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "generated-image",
      type: "image",
      url: "/media/generated.png",
      source: "generated"
    }, canvasCatalog);

    expect(input.title).toBe("图片资产");
  });

  it("creates an image node input from a selected asset", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "asset-image",
      type: "image",
      url: "/media/image.png",
      title: "Hero image"
    });

    expect(input.kind).toBe("image");
    expect(input.title).toBe("Hero image");
    expect(input.data).toMatchObject({
      assetId: "asset-image",
      mediaUrl: "/media/image.png",
      mediaType: "image",
      canvasRole: "reference"
    });
  });

  it("creates video and audio node inputs", () => {
    expect(buildCanvasNodeInputFromAsset({
      id: "asset-video",
      type: "video",
      url: "/media/video.mp4"
    })).toMatchObject({
      kind: "video",
      data: {
        assetId: "asset-video",
        mediaUrl: "/media/video.mp4",
        mediaType: "video"
      }
    });

    expect(buildCanvasNodeInputFromAsset({
      id: "asset-audio",
      type: "audio",
      url: "/media/audio.mp3"
    })).toMatchObject({
      kind: "audio",
      data: {
        assetId: "asset-audio",
        mediaUrl: "/media/audio.mp3",
        mediaType: "audio"
      }
    });
  });

  it("keeps uploaded media metadata on first-class canvas media nodes", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "asset-audio",
      type: "audio",
      url: "/media/uploaded-speaker.wav",
      title: "Uploaded speaker",
      source: "upload",
      mediaId: "media-audio-1"
    });

    expect(input).toMatchObject({
      kind: "audio",
      title: "Uploaded speaker",
      data: {
        assetId: "asset-audio",
        mediaId: "media-audio-1",
        media_id: "media-audio-1",
        mediaUrl: "/media/uploaded-speaker.wav",
        mediaType: "audio",
        source: "upload",
        status: "success"
      }
    });
  });

  it("preserves uploaded video dimensions so portrait media nodes can size their frame", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "asset-video",
      type: "video",
      url: "/media/portrait.mp4",
      title: "Portrait upload",
      source: "upload",
      mediaWidth: 720,
      mediaHeight: 1280,
      aspectRatio: "9:16"
    });

    expect(input).toMatchObject({
      kind: "video",
      title: "Portrait upload",
      data: {
        assetId: "asset-video",
        mediaUrl: "/media/portrait.mp4",
        mediaType: "video",
        source: "upload",
        mediaWidth: 720,
        mediaHeight: 1280,
        aspectRatio: "9:16"
      }
    });
  });

  it("does not use generated task model labels as first-class media node titles", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "generated-video-task",
      type: "video",
      url: "/media/generated-video.mp4",
      title: "Sora 2 Text To Video",
      source: "generated",
      taskId: "task-1"
    });

    expect(input.kind).toBe("video");
    expect(input.title).not.toBe("Sora 2 Text To Video");
    expect(input.data).toMatchObject({
      mediaUrl: "/media/generated-video.mp4",
      mediaType: "video",
      source: "generated",
      taskId: "task-1"
    });
  });

  it("keeps generated output ids as asset-library references", () => {
    const input = buildCanvasNodeInputFromAsset({
      id: "media-generated-1",
      type: "image",
      url: "/api/media/view/media-generated-1",
      title: "Generated canvas image",
      source: "generated",
      taskId: "task-1",
      mediaId: "media-generated-1"
    });

    expect(input.data).toMatchObject({
      assetId: "media-generated-1",
      mediaId: "media-generated-1",
      media_id: "media-generated-1",
      source: "generated",
      taskId: "task-1"
    });
  });

  it("adds the selected asset to a canvas snapshot", () => {
    const next = addCanvasAssetNode(
      createEmptyCanvasSnapshot(),
      {
        id: "asset-1",
        type: "unknown",
        publicUrl: "/media/fallback.png",
        originalName: "Fallback"
      },
      { x: 80, y: 120 }
    );

    expect(next.nodes).toHaveLength(1);
    expect(next.nodes[0].type).toBe("image");
    expect(next.nodes[0].position).toEqual({ x: 80, y: 120 });
    expect(next.nodes[0].data).toMatchObject({
      title: "Fallback",
      assetId: "asset-1",
      mediaUrl: "/media/fallback.png",
      mediaType: "image"
    });
  });
});
