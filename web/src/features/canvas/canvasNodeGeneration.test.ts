import { buildV2CanvasSafeSnapshot } from "./canvasDocumentProjection";
import { applyCanvasAssetReferenceUpdates, getCanvasReferenceAssetRefreshKey } from "./canvasSync";
import type { CanvasSnapshot } from "./types";
import { describe, expect, it } from "vitest";

import { applyCompletedCanvasGenerationResults, applyCurrentCanvasNodeGenerations, getCanvasTextReferenceCounts } from "./canvasNodeGeneration";
import { readV2CanvasNodeGenerationItem } from "./v2-canvas-node-generation-client";

describe("Canvas Node Generation recovery", () => {
  it.each([
    ["REFERENCE_MISMATCH", "提示词中的参考素材标签与已添加素材不匹配，请核对 @ 引用并重新选择对应素材后重试。"],
    ["PROVIDER_REJECTED", "生成失败：参考视频中不能同时出现多个主体，请使用单主体视频。"]
  ])("refreshes a saved generic failure when the task read supplies a recovered %s cause", (code, message) => {
    const item = readV2CanvasNodeGenerationItem({ id: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222", nodeId: "failed-node", kind: "video", sourceStateVersion: 7,
      taskId: "33333333-3333-4333-8333-333333333333", routeKey: `msr_${"a".repeat(24)}`,
      status: "failed", disposition: "current", result: null,
      failure: { code, message }, resolution: "720p", ratio: "16:9", duration: 5,
      generateAudio: true, watermark: false, createdAt: "2026-10-18T12:31:10.287Z", updatedAt: "2026-10-18T12:31:10.287Z" });
    const snapshot = { version: 1 as const, nodes: [{ id: "failed-node", type: "video" as const, position: { x: 0, y: 0 },
      data: { kind: "video" as const, title: "Failure", status: "failed" as const, taskId: item.taskId,
        errorMessage: "生成请求未能提交，请检查模型和接口设置。" } }],
      edges: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
    expect(applyCurrentCanvasNodeGenerations(snapshot, [item], "generic error").nodes[0].data.errorMessage).toBe(message);
  });
  it.each(["image", "video", "audio", "text"] as const)("restores the committed failure reason for a %s node", kind => {
    const failure = { code: "INVALID_PARAMETERS", message: "请核对模型 ID、生成模式与输入参数是否匹配。" };
    const item = readV2CanvasNodeGenerationItem({ id: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222", nodeId: "failed-node", kind, sourceStateVersion: 7,
      taskId: "33333333-3333-4333-8333-333333333333", routeKey: `msr_${"a".repeat(24)}`,
      status: "failed", disposition: "current", result: null, failure,
      ...(["video", "image"].includes(kind) ? { resolution: "720p", ratio: "16:9" } : {}),
      ...(kind === "video" ? { duration: 5, generateAudio: true, watermark: false } : {}),
      createdAt: "2026-10-09T00:00:00.000Z", updatedAt: "2026-10-09T00:00:00.000Z" });
    const snapshot = { version: 1 as const, nodes: [{ id: "failed-node", type: kind, position: { x: 0, y: 0 },
      data: { kind, title: "Failure" } }], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
    const result = applyCurrentCanvasNodeGenerations(snapshot, [item], "generic error");
    expect(result.nodes[0].data.errorMessage).toBe(failure.message);
  });
  it("counts only canonical incoming Canvas reference edges and de-duplicates source nodes", () => {
    const snapshot = {
      version: 1 as const,
      nodes: [
        { id: "image-one", type: "image" as const, position: { x: 0, y: 0 },
          data: { kind: "image" as const, title: "Image", mediaType: "image" as const } },
        { id: "video-one", type: "video" as const, position: { x: 0, y: 0 },
          data: { kind: "video" as const, title: "Video", mediaType: "video" as const } },
        { id: "text-one", type: "text" as const, position: { x: 0, y: 0 },
          data: { kind: "text" as const, title: "Text" } }
      ],
      edges: [
        { id: "image-text", source: "image-one", target: "text-one",
          data: { canvasConnection: true, sourceKind: "image" as const, targetKind: "text" as const } },
        { id: "image-text-duplicate", source: "image-one", target: "text-one",
          data: { canvasConnection: true, sourceKind: "image" as const, targetKind: "text" as const } },
        { id: "video-text-private", source: "video-one", target: "text-one" }
      ],
      groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: ""
    };

    expect(getCanvasTextReferenceCounts(snapshot, "text-one")).toEqual({
      referenceImageCount: 1,
      referenceVideoCount: 0
    });
  });

  it("binds one exact current Task to its durable video node and ignores superseded rows", () => {
    const snapshot = {
      version: 1 as const,
      nodes: [{ id: "video-one", type: "video" as const, position: { x: 0, y: 0 },
        data: { kind: "video" as const, title: "Video", prompt: "Fly", mediaType: "video" as const } }],
      edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: ""
    };
    const common = {
      id: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222",
      nodeId: "video-one",
      kind: "video" as const,
      sourceStateVersion: 7,
      taskId: "33333333-3333-4333-8333-333333333333",
      routeKey: `msr_${"a".repeat(24)}`,
      duration: 5,
      resolution: "720p",
      ratio: "16:9",
      generateAudio: true,
      watermark: false,
      status: "queued" as const,
      disposition: "current" as const,
      result: null,
      createdAt: "2026-08-22T06:00:00.000Z",
      updatedAt: "2026-08-22T06:00:00.000Z"
    };

    const next = applyCurrentCanvasNodeGenerations(snapshot, [
      { ...common, disposition: "superseded" as const },
      common
    ], "Video failed");

    expect(next.nodes[0]?.data).toMatchObject({
      taskId: common.taskId,
      routeKey: common.routeKey,
      status: "queued",
      providerId: undefined,
      credentialLabel: undefined,
      model: undefined
    });
  });

  it("applies one successful current Canvas Text projection with the server result node id", () => {
    const generationId = "11111111-1111-4111-8111-111111111111";
    const snapshot = {
      version: 1 as const,
      nodes: [{ id: "text-one", type: "text" as const, position: { x: 0, y: 0 },
        data: { kind: "text" as const, title: "Text", prompt: "Write", providerId: "private" } }],
      edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: ""
    };
    const item = {
      id: generationId,
      documentId: "22222222-2222-4222-8222-222222222222",
      nodeId: "text-one",
      kind: "text" as const,
      sourceStateVersion: 7,
      taskId: "33333333-3333-4333-8333-333333333333",
      routeKey: `msr_${"a".repeat(24)}`,
      status: "success" as const,
      disposition: "current" as const,
      result: { nodeId: `canvas-text:${generationId}`, text: "重启后恢复的正文。" },
      createdAt: "2026-08-22T06:00:00.000Z",
      updatedAt: "2026-08-22T06:00:01.000Z"
    };

    const next = applyCurrentCanvasNodeGenerations(snapshot, [item], "Video failed", "Text failed");

    const resultData = next.nodes.find((node) => node.id === item.result.nodeId)?.data;
    expect(resultData).toMatchObject({
      kind: "text",
      outputText: item.result.text,
      taskId: item.taskId
    });
    expect(resultData).not.toHaveProperty("providerId");
    expect(resultData).not.toHaveProperty("credentialLabel");
    expect(resultData).not.toHaveProperty("model");
    expect(next.nodes.find((node) => node.id === "text-one")?.data).toMatchObject({
      status: "idle",
      providerId: undefined
    });
  });

  it("applies one current Canvas Image Task and generated Asset to the original image node", () => {
    const snapshot = { version: 1 as const, nodes: [{ id: "image-one",
      type: "image" as const, position: { x: 0, y: 0 }, data: {
        kind: "image" as const, title: "Image", prompt: "Bird", mediaType: "image" as const,
        providerId: "private", credentialLabel: "private", model: "private"
      } }], edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
    const item = { id: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222", nodeId: "image-one",
      kind: "image" as const, sourceStateVersion: 10,
      taskId: "33333333-3333-4333-8333-333333333333",
      routeKey: `msr_${"a".repeat(24)}`, resolution: "2K", ratio: "9:16",
      status: "success" as const, disposition: "current" as const,
      result: { mediaId: "44444444-4444-4444-8444-444444444444",
        assetId: "55555555-5555-4555-8555-555555555555" },
      createdAt: "2026-08-27T06:00:00.000Z", updatedAt: "2026-08-27T06:00:02.000Z" };
    const next = applyCurrentCanvasNodeGenerations(snapshot, [item], "Generation failed");
    expect(next.nodes[0]?.data).toMatchObject({ taskId: item.taskId,
      routeKey: item.routeKey, resolution: "2K", aspectRatio: "9:16", status: "success",
      mediaId: item.result.mediaId, assetId: item.result.assetId,
      providerId: undefined, credentialLabel: undefined, model: undefined });
  });

  it("clears a previous image result while the exact current generation has no result", () => {
    const snapshot = { version: 1 as const, nodes: [{ id: "image-one",
      type: "image" as const, position: { x: 0, y: 0 }, data: {
        kind: "image" as const, title: "Image", prompt: "Bird", mediaType: "image" as const,
        mediaUrl: "/old.png", sourceUrl: "/old-source.png", downloadUrl: "/old-download.png",
        mediaId: "44444444-4444-4444-8444-444444444444",
        media_id: "44444444-4444-4444-8444-444444444444",
        assetId: "55555555-5555-4555-8555-555555555555"
      } }], edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
    const item = { id: "11111111-1111-4111-8111-111111111111",
      documentId: "22222222-2222-4222-8222-222222222222", nodeId: "image-one",
      kind: "image" as const, sourceStateVersion: 11,
      taskId: "33333333-3333-4333-8333-333333333333",
      routeKey: `msr_${"b".repeat(24)}`, resolution: "1K", ratio: "1:1",
      status: "queued" as const, disposition: "current" as const, result: null,
      createdAt: "2026-08-27T06:01:00.000Z", updatedAt: "2026-08-27T06:01:00.000Z" };
    const data = applyCurrentCanvasNodeGenerations(snapshot, [item], "Generation failed").nodes[0]?.data;
    expect(data).toMatchObject({ status: "queued", mediaUrl: "", sourceUrl: undefined,
      downloadUrl: undefined, mediaId: undefined, media_id: undefined, assetId: undefined });
  });

  it.each(["image", "video"] as const)("recovers prior %s output without replacing a changed draft or an in-flight/newer result", kind => {
    const snapshot = { version: 1 as const, nodes: [{ id: "media-one", type: kind, position: { x: 0, y: 0 },
      data: { kind, title: "Edited", prompt: "new prompt", mediaType: kind, routeKey: `msr_${"n".repeat(24)}`,
        resolution: "2K", aspectRatio: "9:16", duration: "8", referenceNodeIds: ["new-reference"] } }],
      edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
    const item = { id: "11111111-1111-4111-8111-111111111111", documentId: "22222222-2222-4222-8222-222222222222",
      nodeId: "media-one", kind, sourceStateVersion: 80, taskId: "33333333-3333-4333-8333-333333333333",
      routeKey: `msr_${"g".repeat(24)}`, resolution: "1K", ratio: "1:1", duration: 4, generateAudio: true, watermark: false,
      status: "success" as const, disposition: "ready_to_apply" as const,
      result: { mediaId: "44444444-4444-4444-8444-444444444444", assetId: "55555555-5555-4555-8555-555555555555" },
      createdAt: "2026-09-28T06:00:00.000Z", updatedAt: "2026-09-28T06:01:00.000Z" };
    const next = applyCurrentCanvasNodeGenerations(snapshot, [item], "failed");
    expect(next.nodes[0].data).toMatchObject({ ...snapshot.nodes[0].data,
      taskId: item.taskId, mediaId: item.result.mediaId, assetId: item.result.assetId, status: "success" });
    const hydrated = { ...next, nodes: [{ ...next.nodes[0], data: { ...next.nodes[0].data,
      mediaUrl: "/fresh-preview", sourceUrl: "/fresh-source", downloadUrl: "/fresh-download" } }] };
    const reloaded = applyCurrentCanvasNodeGenerations(hydrated, [{ ...item, disposition: "current" }], "failed");
    expect(reloaded.nodes[0].data).toMatchObject({ ...hydrated.nodes[0].data });
    const replaced = { ...snapshot, nodes: [{ ...snapshot.nodes[0], data: { ...snapshot.nodes[0].data,
      canvasRole: "reference" as const, source: "upload", assetId: "66666666-6666-4666-8666-666666666666" } }] };
    expect(applyCurrentCanvasNodeGenerations(replaced, [{ ...item, disposition: "current" }], "failed")).toBe(replaced);
    for (const patch of [{ status: "queued" as const }, { status: "running" as const },
      { taskId: "66666666-6666-4666-8666-666666666666" }, { assetId: "66666666-6666-4666-8666-666666666666" },
      { mediaId: "66666666-6666-4666-8666-666666666666" }]) {
      const newer = { ...snapshot, nodes: [{ ...snapshot.nodes[0], data: { ...snapshot.nodes[0].data, ...patch } }] };
      expect(applyCurrentCanvasNodeGenerations(newer, [item], "failed")).toBe(newer);
    }
    expect(applyCurrentCanvasNodeGenerations(snapshot, [{ ...item, disposition: "superseded" }], "failed")).toBe(snapshot);
    const deleted = { ...snapshot, nodes: [] };
    expect(applyCurrentCanvasNodeGenerations(deleted, [item], "failed")).toBe(deleted);
  });
});

it("projects every delivered image on live completion or reload, and respects moves and deletions", () => {
  const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const results = [1, 2, 3].map(i => ({ mediaId: uuid(i), assetId: uuid(i + 10) }));
  const item = readV2CanvasNodeGenerationItem({ id: uuid(20), documentId: uuid(21), nodeId: "source", kind: "image", sourceStateVersion: 1,
    taskId: uuid(22), routeKey: `msr_${"a".repeat(24)}`, status: "success", disposition: "current", resolution: "2K", ratio: "1:1",
    result: { ...results[0], additionalImages: results.slice(1) }, createdAt: "2026-12-03T00:00:00.000Z", updatedAt: "2026-12-03T00:00:01.000Z" });
  const snapshot: CanvasSnapshot = { version: 1, nodes: [{ id: "source", type: "image", position: { x: 10, y: 20 },
    data: { kind: "image", title: "产品图", taskId: item.taskId, status: "success", mediaId: results[0].mediaId, imageCount: 3,
      imageQuality: "high", imageTransparentBackground: true } }], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, updatedAt: "" };
  const live = applyCompletedCanvasGenerationResults(snapshot, [item]);
  const restored = applyCurrentCanvasNodeGenerations(snapshot, [item], "失败");
  expect(live.nodes.map(node => node.data.assetId)).toEqual(results.map(image => image.assetId));
  expect(restored.nodes.map(node => node.id)).toEqual(live.nodes.map(node => node.id));
  expect(new Set(live.nodes.map(node => JSON.stringify(node.position))).size).toBe(3);
  expect(applyCompletedCanvasGenerationResults(live, [item])).toBe(live);
  const saved = buildV2CanvasSafeSnapshot(live);
  expect(saved.nodes).toHaveLength(3);
  expect(saved).toMatchObject({ nodes: [expect.objectContaining({ data: expect.objectContaining({ imageCount: 3,
    imageTransparentBackground: true, imageQuality: "high", imageResultsAppliedTaskId: item.taskId }) }), expect.anything(), expect.anything()] });
  expect(getCanvasReferenceAssetRefreshKey("doc", live)).toBe(`doc:${results.map(image => image.assetId).join(",")}`);
  const hydrated = applyCanvasAssetReferenceUpdates(live, results.map(({ assetId }) => ({
    id: assetId, type: "image", publicUrl: `/images/${assetId}.png`
  })));
  expect(hydrated.nodes.map(node => node.data.mediaUrl)).toEqual(results.map(image => `/images/${image.assetId}.png`));
  const edited = { ...live, nodes: [live.nodes[0], { ...live.nodes[2], position: { x: 800, y: 40 } }] };
  const afterReload = applyCurrentCanvasNodeGenerations(edited, [item], "失败");
  expect(afterReload.nodes.map(node => node.id)).toEqual(edited.nodes.map(node => node.id));
  expect(afterReload.nodes[1].position).toEqual({ x: 800, y: 40 });
  expect(applyCompletedCanvasGenerationResults(snapshot, [{ ...item, disposition: "superseded" }])).toBe(snapshot);
});
