import { describe, expect, it } from "vitest";
import {
  applyCanvasVideoAudioSeparationResult,
  applyCanvasVideoFrameExtractionResults,
  isDurableCanvasVideoTransformNodeData,
  resolveCanvasVideoToolSourceUrl
} from "./canvasVideoShortcuts";
import type { CanvasSnapshot } from "./types";
import canvasCatalog from "../../localization/catalogs/zh-CN/canvas";

const baseSnapshot: CanvasSnapshot = {
  version: 1,
  nodes: [
    {
      id: "video-source",
      type: "video",
      position: { x: 100, y: 200 },
      data: {
        kind: "video",
        title: "0608.mp4",
        mediaType: "video",
        mediaUrl: "/media/0608.mp4",
        source: "upload",
        status: "success"
      }
    }
  ],
  edges: [],
  groups: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  updatedAt: "2026-06-09T00:00:00.000Z"
};

describe("canvasVideoShortcuts", () => {
  it("recognizes typed durable V2 video identity without requiring a signed URL", () => {
    expect(isDurableCanvasVideoTransformNodeData({
      kind: "video", title: "source.mp4", mediaType: "video",
      assetId: "11111111-1111-4111-8111-111111111111"
    })).toBe(true);
    expect(isDurableCanvasVideoTransformNodeData({
      kind: "video", title: "local.mp4", mediaType: "video", mediaUrl: "blob:local"
    })).toBe(false);
  });
  it("prefers download urls when resolving video tool sources", () => {
    expect(resolveCanvasVideoToolSourceUrl({
      kind: "video",
      title: "0608.mp4",
      mediaType: "video",
      mediaUrl: "/api/media/view/preview-token",
      sourceUrl: "/uploads/source.mp4",
      downloadUrl: "/api/media/download/download-token",
      status: "success"
    })).toBe("/api/media/download/download-token");
  });

  it("adds connected first and last frame image nodes", () => {
    const next = applyCanvasVideoFrameExtractionResults(baseSnapshot, {
      sourceNodeId: "video-source",
      frames: [
        { kind: "first", url: "/media/first.jpg", mediaId: "media-first" },
        {
          kind: "last",
          url: "/media/last-preview.jpg",
          downloadUrl: "/media/last-download.jpg",
          mediaId: "media-last"
        }
      ],
      idFactory: (index) => `frame-${index}`
    });

    expect(next.nodes).toHaveLength(3);
    expect(next.nodes[1]).toMatchObject({
      id: "frame-0",
      type: "image",
      data: {
        kind: "image",
        title: "0608.mp4 首帧",
        mediaType: "image",
        mediaUrl: "/media/first.jpg",
        source: "video-frame",
        mediaId: "media-first",
        sourceVideoNodeId: "video-source"
      }
    });
    expect(next.nodes[2].data.title).toBe("0608.mp4 尾帧");
    expect(next.nodes[2].data.mediaUrl).toBe("/media/last-preview.jpg");
    expect(next.nodes[2].data.downloadUrl).toBe("/media/last-download.jpg");
    expect(next.edges).toHaveLength(2);
    expect(next.edges[0]).toMatchObject({
      source: "video-source",
      target: "frame-0",
      sourceHandle: "source",
      targetHandle: "target",
      data: {
        canvasConnection: true,
        sourceKind: "video",
        targetKind: "image",
        sourceMediaType: "video"
      }
    });
  });

  it("adds a connected separated audio node", () => {
    const next = applyCanvasVideoAudioSeparationResult(baseSnapshot, {
      sourceNodeId: "video-source",
      targetNodeId: "audio-1",
      audio: {
        url: "/media/audio.m4a",
        downloadUrl: "/media/audio-download.m4a",
        mediaId: "media-audio",
        mimeType: "audio/mp4"
      }
    });

    expect(next.nodes).toHaveLength(2);
    expect(next.nodes[1]).toMatchObject({
      id: "audio-1",
      type: "audio",
      data: {
        kind: "audio",
        title: "0608.mp4 音频",
        mediaType: "audio",
        mediaUrl: "/media/audio.m4a",
        downloadUrl: "/media/audio-download.m4a",
        source: "video-audio",
        mediaId: "media-audio",
        sourceVideoNodeId: "video-source"
      }
    });
    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: "video-source",
      target: "audio-1",
      data: {
        canvasConnection: true,
        sourceKind: "video",
        targetKind: "audio",
        sourceMediaType: "video"
      }
    });
  });

  it("preserves the source filename in extracted frame and separated audio titles", () => {
    const withFrames = applyCanvasVideoFrameExtractionResults(baseSnapshot, {
      sourceNodeId: "video-source",
      frames: [
        { kind: "first", title: "首帧", url: "/media/first.jpg" },
        { kind: "last", title: "尾帧", url: "/media/last.jpg" }
      ],
      catalog: canvasCatalog,
      idFactory: (index) => `frame-result-${index}`
    });
    const withAudio = applyCanvasVideoAudioSeparationResult(baseSnapshot, {
      sourceNodeId: "video-source",
      targetNodeId: "separated-audio",
      audio: { title: "音频", url: "/media/audio.m4a" },
      catalog: canvasCatalog
    });

    expect(withFrames.nodes[1].data.title).toBe("0608.mp4 首帧");
    expect(withFrames.nodes[2].data.title).toBe("0608.mp4 尾帧");
    expect(withAudio.nodes[1].data.title).toBe("0608.mp4 音频");
  });
});
