import { expect, it } from "vitest";
import { createEmptyCanvasSnapshot, addCanvasNode } from "./canvasState";
import { mergeCanvasAgentSnapshot } from "./canvasAgentMerge";
import { getCanvasReferenceAssetRefreshKey, applyCanvasAssetReferenceUpdates } from "./canvasSync";
it("adds Agent output while keeping a user's move, text edit and current viewport", () => {
  const base = addCanvasNode(createEmptyCanvasSnapshot(), { id: "original", kind: "text", title: "原文", position: { x: 0, y: 0 } });
  const local = structuredClone(base); local.nodes[0].position.x = 400; local.nodes[0].data.title = "用户改名"; local.viewport.zoom = .5;
  const remote = addCanvasNode(base, { id: "output", kind: "image", title: "Agent 成图", position: { x: 350, y: 0 } });
  const merged = mergeCanvasAgentSnapshot(base, local, remote);
  expect(merged.nodes).toHaveLength(2); expect(merged.nodes[0].position.x).toBe(400); expect(merged.nodes[0].data.title).toBe("用户改名"); expect(merged.viewport.zoom).toBe(.5);
});
it("does not resurrect user-deleted nodes or leave dangling generated edges", () => {
  const base = addCanvasNode(createEmptyCanvasSnapshot(), { id: "original", kind: "text", title: "原文", position: { x: 0, y: 0 } });
  const remote = addCanvasNode(base, { id: "output", kind: "image", title: "成图", position: { x: 350, y: 0 } });
  remote.edges.push({ id: "link", source: "original", target: "output" });
  const merged = mergeCanvasAgentSnapshot(base, { ...base, nodes: [] }, remote);
  expect(merged.nodes.map(n => n.id)).toEqual(["output"]); expect(merged.edges).toHaveLength(0);
});
it("preserves local node selection across remote refreshes for every media kind", () => {
  let local = createEmptyCanvasSnapshot();
  for (const kind of ["image", "video", "audio"] as const) {
    local = addCanvasNode(local, { id: kind, kind, title: kind, position: { x: 0, y: 0 } });
  }
  local.nodes.forEach((node, index) => { node.selected = index !== 1; });
  const remote = structuredClone(local);
  remote.nodes.forEach(node => { delete node.selected; });
  expect(mergeCanvasAgentSnapshot(local, local, remote).nodes.map(node => node.selected)).toEqual([true, false, true]);
  remote.nodes = remote.nodes.filter(node => node.id !== "audio");
  expect(mergeCanvasAgentSnapshot(local, local, remote).nodes.map(node => node.id)).toEqual(["image", "video"]);
});
it("preserves response-only previews after save and refresh, but never across an Asset replacement", () => {
  const local = addCanvasNode(createEmptyCanvasSnapshot(), { id: "image", kind: "image", title: "成图", position: { x: 0, y: 0 },
    data: { assetId: "11111111-1111-4111-8111-111111111111", mediaUrl: "https://preview.example/image.png", status: "success" } });
  const remote = structuredClone(local); delete remote.nodes[0].data.mediaUrl; delete remote.nodes[0].data.status;
  expect(mergeCanvasAgentSnapshot(local, local, remote).nodes[0].data).toMatchObject({ mediaUrl: "https://preview.example/image.png", status: "success" });
  remote.nodes[0].data.assetId = "22222222-2222-4222-8222-222222222222";
  expect(mergeCanvasAgentSnapshot(local, local, remote).nodes[0].data.mediaUrl).toBeUndefined();
});
it("hydrates a durable Agent reference node even when the canvas normalizer supplied its source", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "ref", kind: "image", title: "原图", position: { x: 0, y: 0 },
    data: { assetId: id, canvasRole: "reference", source: "canvas" } });
  expect(getCanvasReferenceAssetRefreshKey("doc", snapshot)).toContain(id);
  expect(applyCanvasAssetReferenceUpdates(snapshot, [{ id, type: "image", publicUrl: "https://preview.example/original.png" }]).nodes[0].data.mediaUrl).toBe("https://preview.example/original.png");
});

it("keeps Task progress and preview when the same completed Task receives its Asset binding", () => {
  const base = addCanvasNode(createEmptyCanvasSnapshot(), { id: "generation", kind: "video", title: "生成中", position: { x: 0, y: 0 },
    data: { taskId: "11111111-1111-4111-8111-111111111111", canvasRole: "task" } });
  const local = structuredClone(base); Object.assign(local.nodes[0].data, { status: "success", mediaUrl: "https://preview.example/video.mp4" });
  const remote = structuredClone(base); Object.assign(remote.nodes[0].data, { assetId: "22222222-2222-4222-8222-222222222222", canvasRole: "output" });
  expect(mergeCanvasAgentSnapshot(local, local, remote).nodes[0].data).toMatchObject({ status: "success", mediaUrl: "https://preview.example/video.mp4", assetId: "22222222-2222-4222-8222-222222222222" });
});

it("hydrates completed Agent output from its Asset after reload without waiting for an active Task poll", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "generation", kind: "video", title: "成片", position: { x: 0, y: 0 },
    data: { taskId: "11111111-1111-4111-8111-111111111111", assetId: id, canvasRole: "output", source: "canvas", prompt: "商品演示" } });
  expect(getCanvasReferenceAssetRefreshKey("doc", snapshot)).toContain(id);
  expect(applyCanvasAssetReferenceUpdates(snapshot, [{ id, type: "video", publicUrl: "https://preview.example/video.mp4" }]).nodes[0].data.mediaUrl).toBe("https://preview.example/video.mp4");
});

it("projects cached reference previews into a new Agent task without changing its admitted inputs", () => {
  const assetIds = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  let base = createEmptyCanvasSnapshot();
  (["image", "video", "audio"] as const).forEach((kind, i) => {
    base = addCanvasNode(base, { id: `ref-${kind}`, kind, title: kind, position: { x: i * 400, y: 0 },
      data: { assetId: assetIds[i], mediaType: kind, canvasRole: "reference" } });
  });
  const local = structuredClone(base);
  local.nodes.forEach(node => { node.data.mediaUrl = `/signed/${node.id}`; });
  const remote = addCanvasNode(base, { id: "generation", kind: "video", title: "Video", position: { x: 0, y: 400 }, data: {
    taskId: "44444444-4444-4444-8444-444444444444", status: "running", prompt: "Exact accepted prompt", duration: "15",
    referenceAssetIds: [assetIds[0]], referenceNodeIds: ["ref-image"],
    referenceMediaAssetIdsBySlot: { images: [assetIds[0]], videos: [assetIds[1]], audios: [assetIds[2]] },
    referenceMediaNodeIdsBySlot: { images: ["ref-image"], videos: ["ref-video"], audios: ["ref-audio"] }
  } });
  const merged = mergeCanvasAgentSnapshot(base, local, remote);
  expect(merged.nodes.at(-1)?.data).toMatchObject({ ...remote.nodes.at(-1)!.data, imageUrls: ["/signed/ref-image"],
    referenceMediaUrlsBySlot: { images: ["/signed/ref-image"], videos: ["/signed/ref-video"], audios: ["/signed/ref-audio"] } });
});
