import { describe, expect, it } from "vitest";
import { applyCanvasAudioEdit, type CanvasAudioEditDetails } from "./canvasAudioShortcuts";
import type { CanvasSnapshot } from "./types";

const snapshot: CanvasSnapshot = {
  version: 1,
  nodes: [{
    id: "source-audio",
    type: "audio",
    position: { x: 100, y: 200 },
    data: {
      kind: "audio",
      title: "Original.mp3",
      mediaType: "audio",
      mediaUrl: "/original.mp3",
      downloadUrl: "/original-download.mp3",
      sourceUrl: "/original-source.mp3",
      assetId: "original-asset",
      taskId: "original-task",
      mediaId: "original-media",
      media_id: "original-media",
      thumbnailUrl: "/old-thumbnail.png",
      playbackUrl: "/old-playback.mp3",
      playbackSourceUrl: "/original.mp3",
      previewVariants: [{ url: "/old-preview.mp3", width: 100, height: 50 }],
      durationSeconds: 30,
      status: "success",
      source: "generated"
    }
  }],
  edges: [],
  groups: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  updatedAt: "2026-10-23T00:00:00.000Z"
};

const trimDetails: CanvasAudioEditDetails = {
  startSeconds: 5,
  endSeconds: 15,
  speed: 1,
  durationSeconds: 10
};

const input = {
  sourceNodeId: "source-audio",
  targetNodeId: "trimmed-audio",
  title: "Original 截取",
  assetId: "new-audio-asset",
  url: "/trimmed.wav",
  durationSeconds: 10,
  mode: "trim" as const,
  details: trimDetails
};

describe("applyCanvasAudioEdit", () => {
  it("creates a connected trimmed audio with the processed asset and duration", () => {
    const next = applyCanvasAudioEdit(snapshot, input);

    expect(next.nodes).toHaveLength(2);
    expect(next.nodes[1]).toMatchObject({
      id: "trimmed-audio",
      type: "audio",
      position: { x: 480, y: 200 },
      data: {
        kind: "audio",
        title: "Original 截取",
        mediaType: "audio",
        assetId: "new-audio-asset",
        mediaUrl: "/trimmed.wav",
        downloadUrl: "/trimmed.wav",
        sourceUrl: "/trimmed.wav",
        durationSeconds: 10,
        source: "audio-trim",
        canvasRole: "reference",
        status: "success",
        sourceAudioNodeId: "source-audio",
        createdFromNodeIds: ["source-audio"],
        audioEditDetails: trimDetails
      }
    });
    expect(next.edges).toHaveLength(1);
    expect(next.edges[0]).toMatchObject({
      source: "source-audio",
      sourceHandle: "source",
      target: "trimmed-audio",
      targetHandle: "target",
      type: "canvasBezier",
      data: { canvasConnection: true, sourceKind: "audio", targetKind: "audio", sourceMediaType: "audio" }
    });
  });

  it("keeps the source unchanged and never inherits stale media identities or previews", () => {
    const original = structuredClone(snapshot);
    const next = applyCanvasAudioEdit(snapshot, input);

    expect(snapshot).toEqual(original);
    expect(next.nodes[0]).toBe(snapshot.nodes[0]);
    for (const key of ["taskId", "mediaId", "media_id", "thumbnailUrl", "playbackUrl", "playbackSourceUrl", "previewVariants"]) {
      expect(next.nodes[1].data).not.toHaveProperty(key);
    }
  });

  it("stores the exported speed-adjusted duration rather than the original duration", () => {
    const next = applyCanvasAudioEdit(snapshot, {
      ...input,
      mode: "speed",
      url: "/faster.wav",
      durationSeconds: 15,
      details: { startSeconds: 0, endSeconds: 30, speed: 2, durationSeconds: 15 }
    });

    expect(next.nodes[1].data).toMatchObject({
      source: "audio-speed",
      mediaUrl: "/faster.wav",
      durationSeconds: 15,
      audioEditDetails: { startSeconds: 0, endSeconds: 30, speed: 2, durationSeconds: 15 }
    });
  });

  it("accepts a completed durable audio source whose display URL has expired", () => {
    const source = snapshot.nodes[0];
    const durableSnapshot = {
      ...snapshot,
      nodes: [{ ...source, data: { ...source.data, mediaUrl: undefined, downloadUrl: undefined, sourceUrl: undefined } }]
    };
    expect(applyCanvasAudioEdit(durableSnapshot, input).nodes).toHaveLength(2);
  });

  it.each(["queued", "running", "failed"] as const)("does not add results or edges for a %s source", (status) => {
    const source = snapshot.nodes[0];
    const unavailable = { ...snapshot, nodes: [{ ...source, data: { ...source.data, status } }] };
    expect(applyCanvasAudioEdit(unavailable, input)).toBe(unavailable);
  });

  it("does not add orphaned nodes or edges after the source has been removed", () => {
    const removed = { ...snapshot, nodes: [] };
    expect(applyCanvasAudioEdit(removed, input)).toBe(removed);
  });

  it("rejects a source that is no longer an audio node", () => {
    const source = snapshot.nodes[0];
    const changed = { ...snapshot, nodes: [{ ...source, type: "video" as const, data: { ...source.data, kind: "video" as const, mediaType: "video" as const } }] };
    expect(applyCanvasAudioEdit(changed, input)).toBe(changed);
  });

  it("does not add a second node or edge when the result has already been applied", () => {
    const next = applyCanvasAudioEdit(snapshot, input);
    expect(applyCanvasAudioEdit(next, input)).toBe(next);
  });

  it("does not overwrite an unrelated existing node with the target ID", () => {
    const existing = { ...snapshot, nodes: [...snapshot.nodes, { ...snapshot.nodes[0], id: input.targetNodeId }] };
    expect(applyCanvasAudioEdit(existing, input)).toBe(existing);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid exported duration %s", (durationSeconds) => {
    expect(applyCanvasAudioEdit(snapshot, { ...input, durationSeconds })).toBe(snapshot);
  });

  it.each([
    { targetNodeId: " " },
    { assetId: " " },
    { url: " " }
  ])("rejects missing result identity or media without adding nodes or edges: %j", (invalid) => {
    expect(applyCanvasAudioEdit(snapshot, { ...input, ...invalid })).toBe(snapshot);
  });

  it.each([
    { startSeconds: -1 },
    { endSeconds: 5 },
    { endSeconds: Number.POSITIVE_INFINITY },
    { speed: 0 },
    { speed: Number.NaN },
    { durationSeconds: 0 }
  ])("rejects invalid edit details: %j", (invalid) => {
    expect(applyCanvasAudioEdit(snapshot, { ...input, details: { ...trimDetails, ...invalid } })).toBe(snapshot);
  });

  it("allows encoding duration rounding while retaining exported media facts", () => {
    const next = applyCanvasAudioEdit(snapshot, { ...input, durationSeconds: 10.001 });
    expect(next.nodes[1].data.durationSeconds).toBe(10.001);
  });

  it("creates a valid result when historical edit details are unavailable", () => {
    const next = applyCanvasAudioEdit(snapshot, { ...input, details: undefined });
    expect(next.nodes[1].data.durationSeconds).toBe(10);
    expect(next.nodes[1].data).not.toHaveProperty("audioEditDetails");
  });

  it("avoids duplicate edge IDs if an unrelated edge already uses the generated ID", () => {
    const existing = {
      ...snapshot,
      edges: [{ id: "edge-source-audio-audio-shortcut-trimmed-audio", source: "source-audio", target: "source-audio" }]
    };
    const next = applyCanvasAudioEdit(existing, input);

    expect(next.edges).toHaveLength(2);
    expect(new Set(next.edges.map((edge) => edge.id)).size).toBe(2);
    expect(next.edges[1]).toMatchObject({ source: "source-audio", target: "trimmed-audio" });
    expect(next.edges.every((edge) => next.nodes.some((node) => node.id === edge.source) && next.nodes.some((node) => node.id === edge.target))).toBe(true);
  });
});
