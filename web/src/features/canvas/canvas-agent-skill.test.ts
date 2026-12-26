import { expect, it } from "vitest";
import { buildCanvasSkillDraft } from "./canvas-agent-skill";
import type { CanvasSnapshot } from "./types";
const imageId = "11111111-1111-4111-8111-111111111111", videoId = "22222222-2222-4222-8222-222222222222";
const snapshot = (): CanvasSnapshot => ({ version: 1, updatedAt: "", groups: [], viewport: { x: 0, y: 0, zoom: 1 },
  nodes: [{ id: "source", type: "image", position: { x: 0, y: 0 }, data: { kind: "image", title: "参考商品", mediaType: "image", assetId: imageId } },
    { id: "target", type: "image", position: { x: 100, y: 0 }, data: { kind: "image", title: "图片", prompt: "保留杯把形状", aspectRatio: "16:9", resolution: "2K", routeKey: `msr_${"i".repeat(24)}` } }],
  edges: [{ id: "edge", source: "source", target: "target", data: { canvasConnection: true, sourceKind: "image", targetKind: "image" } }] });
it("maps image shortcuts to the current Skill catalog and carries the prompt, compatible model preference and durable assets", () => {
  const canvas = snapshot();
  const result = buildCanvasSkillDraft(canvas, "target", { shortcutId: "product-white-grid" });
  expect(result.skillId).toBe("image_white_grid");
  expect(result.message).toContain("白底九宫格"); expect(result.message).toContain("保留杯把形状");
  expect(result.assets.map(asset => asset.id)).toEqual([imageId]);
  expect(result.preferences).toMatchObject({ imageAspectRatio: "16:9", imageResolution: "2K" });
  expect(result.preferences.imageRouteKey).toBeNull();
  expect(canvas.nodes[1].data.prompt).toBe("保留杯把形状");
  expect(buildCanvasSkillDraft(canvas, "target", { shortcutId: "storyboard-sheet", storyboardStyleId: "comic" }).skillId).toBe("image_storyboard_comic");
  expect(buildCanvasSkillDraft(canvas, "target", { shortcutId: "storyboard-sheet", storyboardStyleId: "commercial" }).skillId).toBe("image_storyboard_ad");
  expect(buildCanvasSkillDraft(canvas, "target", { shortcutId: "storyboard-sheet", storyboardStyleId: "ugc" }).skillId).toBe("image_storyboard_ugc");
  expect(buildCanvasSkillDraft(canvas, "target", { shortcutId: "storyboard-sheet" }).skillId).toBe("image_storyboard_general");
  const styled = buildCanvasSkillDraft(canvas, "target", { stylePresetId: "gongbi", expression: "开心微笑" });
  expect(styled.skillId).toBe("image_edit"); expect(styled.message).toContain("工笔"); expect(styled.message).toContain("开心微笑");
  Object.assign(canvas.nodes[1].data, { imageWidth: 1024, imageHeight: 1536 });
  const pixel = buildCanvasSkillDraft(canvas, "target", { stylePresetId: "gongbi" });
  expect(pixel.message).toContain("1024 × 1536");
  expect(pixel.preferences).toMatchObject({ imageAspectRatio: "auto", imageResolution: "auto" });
});
it("routes remake to its specialist Skill and never silently drops a missing video", () => {
  expect(() => buildCanvasSkillDraft(snapshot(), "target", { viralRemake: true })).toThrow("视频");
  const canvas = snapshot(); canvas.nodes[0] = { id: "source", type: "video", position: { x: 0, y: 0 }, data: { kind: "video", title: "原视频", mediaType: "video", assetId: videoId } };
  const result = buildCanvasSkillDraft(canvas, "source", { viralRemake: true });
  expect(result.skillId).toBe("skill_9a846e9ae725"); expect(result.assets[0].id).toBe(videoId);
  expect(buildCanvasSkillDraft(canvas, "source", { viralRemake: true, remakeType: "other" }).skillId).toBe(result.skillId);
  expect(buildCanvasSkillDraft(canvas, "source", { viralRemake: true, remakeType: "ugc" }).skillId).toBe("viral_remake_ugc");
  expect(buildCanvasSkillDraft(canvas, "source", { viralRemake: true, remakeType: "ad" }).skillId).toBe("viral_remake_ad");
  expect(buildCanvasSkillDraft(canvas, "source", { viralRemake: true, remakeType: "comic" }).skillId).toBe("viral_remake_comic");
  delete canvas.nodes[0].data.assetId;
  expect(() => buildCanvasSkillDraft(canvas, "target", { viralRemake: true })).toThrow("素材尚未就绪");
});
it.each(["other", "ugc"])("keeps the Agent generation preference when a finished video is the %s remake reference", direction => {
  const canvas = snapshot(), oldRoute = `msr_${"p".repeat(24)}`;
  canvas.nodes[1] = { id: "target", type: "video", position: { x: 100, y: 0 },
    data: { kind: "video", title: "已生成的参考片", mediaType: "video", assetId: videoId,
      routeKey: oldRoute, aspectRatio: "9:16" } };
  if (direction === "other") canvas.edges = [];
  const draft = buildCanvasSkillDraft(canvas, "target", { viralRemake: true, remakeType: direction });
  expect(draft.assets.map(asset => asset.id)).toEqual(direction === "ugc" ? [videoId, imageId] : [videoId]);
  expect(draft.preferences.videoAspectRatio).toBe("9:16");
  expect(draft.preferences).not.toHaveProperty("videoRouteKey");
  expect(draft.preferences).not.toHaveProperty("imageRouteKey");
});
it("preserves explicit reference ordering instead of using canvas placement order", () => {
  const canvas = snapshot();
  canvas.nodes.push({ id: "second", type: "image", position: { x: 0, y: 200 }, data: { kind: "image", title: "第二张参考", mediaType: "image", assetId: videoId } });
  canvas.nodes[1].data.referenceMediaNodeIdsBySlot = { omnireference: ["second", "source"] };
  const draft = buildCanvasSkillDraft(canvas, "target", { shortcutId: "multi-view-subject" });
  expect(draft.assets.map(asset => asset.id)).toEqual([videoId, imageId]);
});
it("carries current Agent media capacity including audio and rejects overflow without dropping assets", () => {
  const canvas = snapshot();
  canvas.nodes = [canvas.nodes[1]];
  canvas.edges = [];
  const kinds = [...Array.from({ length: 30 }, () => "image" as const),
    ...Array.from({ length: 10 }, () => "video" as const), ...Array.from({ length: 10 }, () => "audio" as const)];
  for (const [index, kind] of kinds.entries()) {
    const id = `source-${index}`, assetId = `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`;
    canvas.nodes.push({ id, type: kind, position: { x: index * 100, y: 0 }, data: { kind, title: id, mediaType: kind, assetId } });
  }
  canvas.nodes[0].data.referenceMediaNodeIdsBySlot = { references: canvas.nodes.slice(1).map(node => node.id) };
  const draft = buildCanvasSkillDraft(canvas, "target", { viralRemake: true });
  expect(draft.assets).toHaveLength(50);
  expect(draft.assets.filter(asset => asset.mediaType === "audio")).toHaveLength(10);
  const extra = { ...canvas.nodes[1], id: "overflow", data: { ...canvas.nodes[1].data, assetId: "99999999-1111-4111-8111-111111111111" } };
  canvas.nodes.push(extra);
  canvas.nodes[0].data.referenceMediaNodeIdsBySlot.references.push(extra.id);
  expect(() => buildCanvasSkillDraft(canvas, "target", { viralRemake: true })).toThrow("参考素材数量");
});
