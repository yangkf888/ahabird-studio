import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCanvasGenerationResultRecovery } from "./canvasGenerationResultRecovery";
import { applyCompletedCanvasGenerationResults, canvasGenerationOutputReset } from "./canvasNodeGeneration";
import type { CanvasSnapshot } from "./types";
import type { V2CanvasVideoGenerationItem } from "./v2-canvas-node-generation-client";

const taskId = "33333333-3333-4333-8333-333333333333";
const mediaId = "44444444-4444-4444-8444-444444444444";
const assetId = "55555555-5555-4555-8555-555555555555";
const item: V2CanvasVideoGenerationItem = { id: "22222222-2222-4222-8222-222222222222",
  documentId: "11111111-1111-4111-8111-111111111111", nodeId: "video", kind: "video", sourceStateVersion: 1,
  taskId, routeKey: `msr_${"a".repeat(24)}`, status: "success", disposition: "current", duration: 5,
  resolution: "720p", ratio: "16:9", generateAudio: true, watermark: false, result: { assetId, mediaId },
  createdAt: "2026-10-16T00:00:00.000Z", updatedAt: "2026-10-16T00:00:00.000Z" };
const graph = (): CanvasSnapshot => ({ version: 1, nodes: [{ id: "video", type: "video", position: { x: 10, y: 20 },
  width: 420, height: 240, data: { kind: "video", title: "Video", taskId, mediaId, status: "success", mediaType: "video",
    mediaUrl: "/new.mp4", prompt: "A new draft", routeKey: `msr_${"b".repeat(24)}`, aspectRatio: "9:16" } }],
  edges: [], viewport: { x: 0, y: 0, zoom: 0.8 }, updatedAt: "saved" });
const flush = async () => { await vi.advanceTimersByTimeAsync(0); };

describe("live Canvas Generation result recovery", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("batches concurrent completions and retries a not-yet-visible result without touching drafts or layout", async () => {
    let snapshot = graph();
    snapshot.nodes.push({ ...snapshot.nodes[0], id: "second", data: { ...snapshot.nodes[0].data } });
    const read = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([item, { ...item, nodeId: "second" }]);
    const recovery = createCanvasGenerationResultRecovery({ readSnapshot: () => snapshot, read,
      accept: items => { snapshot = applyCompletedCanvasGenerationResults(snapshot, items); } });
    recovery.ensure(); recovery.ensure(); recovery.ensure();
    await flush();
    expect(read).toHaveBeenCalledTimes(1);
    expect(snapshot.nodes[0].data.assetId).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(snapshot.nodes.every(node => node.data.assetId === assetId)).toBe(true);
    expect(snapshot.nodes[0]).toMatchObject({ width: 420, height: 240, position: { x: 10, y: 20 },
      data: { mediaUrl: "/new.mp4", prompt: "A new draft", routeKey: `msr_${"b".repeat(24)}`, aspectRatio: "9:16" } });
    await vi.advanceTimersByTimeAsync(180000);
    expect(read).toHaveBeenCalledTimes(2);
    recovery.dispose();
  });

  it("bounds an unavailable result even when rendering repeatedly asks for recovery", async () => {
    const snapshot = graph(), read = vi.fn().mockRejectedValue(new Error("Unavailable"));
    const recovery = createCanvasGenerationResultRecovery({ readSnapshot: () => snapshot, read, accept: () => {} });
    recovery.ensure(); await vi.advanceTimersByTimeAsync(180000);
    const attempts = read.mock.calls.length;
    expect(attempts).toBeGreaterThan(1);
    expect(attempts).toBeLessThanOrEqual(6);
    for (let i = 0; i < 5; i++) recovery.ensure();
    await vi.advanceTimersByTimeAsync(180000);
    expect(read).toHaveBeenCalledTimes(attempts);
    recovery.dispose();
  });

  it.each(["new-task", "removed-node", "disposed-scope"])("ignores a late result after %s", async change => {
    let snapshot = graph(), finish!: (value: V2CanvasVideoGenerationItem[]) => void;
    const read = vi.fn(() => new Promise<V2CanvasVideoGenerationItem[]>(resolve => { finish = resolve; }));
    const recovery = createCanvasGenerationResultRecovery({ readSnapshot: () => snapshot, read,
      accept: items => { snapshot = applyCompletedCanvasGenerationResults(snapshot, items); } });
    recovery.ensure(); await flush();
    if (change === "new-task") snapshot = { ...snapshot, nodes: [{ ...snapshot.nodes[0], data: {
      ...snapshot.nodes[0].data, ...canvasGenerationOutputReset, status: "queued", taskId: "66666666-6666-4666-8666-666666666666"
    } }] };
    if (change === "removed-node") snapshot = { ...snapshot, nodes: [] };
    if (change === "disposed-scope") recovery.dispose();
    else recovery.ensure();
    const current = snapshot;
    finish([item]); await flush();
    expect(snapshot).toBe(current);
    expect(snapshot.nodes.some(node => node.data.assetId === assetId)).toBe(false);
    recovery.dispose();
  });

  it("refuses mismatched task, media, kind, and superseded results", () => {
    const snapshot = graph();
    for (const result of [{ ...item, taskId: "66666666-6666-4666-8666-666666666666" },
      { ...item, result: { assetId, mediaId: "77777777-7777-4777-8777-777777777777" } },
      { ...item, kind: "image" as const }, { ...item, disposition: "superseded" as const }]) {
      expect(applyCompletedCanvasGenerationResults(snapshot, [result])).toBe(snapshot);
    }
  });

  it("discards the previous generation identity, poster and playback derivatives before reuse", () => {
    const previous = { ...graph().nodes[0].data, assetId, posterUrl: "/old-poster.jpg", thumbnailUrl: "/old-thumb.jpg",
      thumbnailWidth: 640, thumbnailHeight: 360, previewVariants: [{ url: "/old-variant.jpg", width: 640, height: 360 }],
      playbackUrl: "/old-faststart.mp4", playbackSourceUrl: "/old-original.mp4", sourceUrl: "/old-original.mp4",
      downloadUrl: "/old-original.mp4", completedAt: "yesterday", mediaWidth: 1920, mediaHeight: 1080, durationSeconds: 5 };
    const reset = { ...previous, ...canvasGenerationOutputReset };
    for (const key of ["assetId", "taskId", "mediaId", "media_id", "posterUrl", "thumbnailUrl", "thumbnailWidth", "thumbnailHeight",
      "previewVariants", "playbackUrl", "playbackSourceUrl", "sourceUrl", "downloadUrl", "completedAt", "mediaWidth", "mediaHeight", "durationSeconds"] as const) {
      expect(reset[key]).toBeUndefined();
    }
    expect(reset.mediaUrl).toBe("");
    expect(reset.prompt).toBe("A new draft");
  });
});
