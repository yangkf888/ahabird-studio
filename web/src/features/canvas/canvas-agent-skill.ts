import { canonicalAgentSkillId } from "@ahabird/frontend-core/agent-skill-metadata";
import { IMAGE_STYLE_PRESETS, type ImageStylePresetId } from "../prompt-shortcuts/image-style-presets";
import { IMAGE_STORYBOARD_STYLE_OPTIONS, type ImagePromptShortcutId, type ImageStoryboardStyleId } from "../prompt-shortcuts/image-prompt-shortcuts";
import type { CreativeSkillDraft } from "../agent-chat/creative-agent-client";
import type { CanvasSnapshot } from "./types";

export type CanvasSkillAction = { shortcutId?: ImagePromptShortcutId; storyboardStyleId?: ImageStoryboardStyleId;
  stylePresetId?: ImageStylePresetId; expression?: string; viralRemake?: boolean; durationSeconds?: number; remakeType?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
export function buildCanvasSkillDraft(snapshot: CanvasSnapshot, nodeId: string, action: CanvasSkillAction): CreativeSkillDraft {
  const node = snapshot.nodes.find(node => node.id === nodeId);
  if (!node) throw new Error("节点已变化，请重新选择。");
  const incoming = snapshot.edges.filter(edge => edge.target === nodeId && edge.data?.canvasConnection).map(edge => edge.source);
  const ids = new Set([nodeId, ...Object.values(node.data.referenceMediaNodeIdsBySlot ?? {}).flat(), ...incoming]);
  const byId = new Map(snapshot.nodes.map(node => [node.id, node]));
  const sources = [...ids].flatMap(id => { const source = byId.get(id); return source ? [source] : []; });
  if (sources.length !== ids.size) throw new Error("引用节点已变化，请重新连接素材。");
  if (sources.some(candidate => ["image", "video", "audio"].includes(candidate.data.mediaType ?? candidate.type) &&
    !UUID.test(String(candidate.data.assetId)) && (candidate.id !== nodeId || candidate.data.mediaUrl || candidate.data.taskId))) throw new Error("引用素材尚未就绪，请等待保存或生成完成后再调用Skill。");
  const assets = [...new Map(sources.filter(node => UUID.test(String(node.data.assetId)) && ["image", "video", "audio"].includes(node.data.mediaType ?? node.type))
    .map(node => [node.data.assetId!, { id: node.data.assetId!, mediaType: (node.data.mediaType ?? node.type) as "image" | "video" | "audio", originalName: node.data.title || "画布素材" }])).values()];
  if (assets.filter(asset => asset.mediaType === "image").length > 30 || assets.filter(asset => asset.mediaType === "video").length > 10 ||
    assets.filter(asset => asset.mediaType === "audio").length > 10) throw new Error("参考素材数量超过当前 Agent 容量，请先减少引用素材。");
  if (action.viralRemake && !assets.some(asset => asset.mediaType === "video")) throw new Error("请等待视频素材就绪，或先连接一个视频素材。");
  const shortcut = action.shortcutId;
  const storyboardSkill = ({ ugc: "image_storyboard_ugc", commercial: "image_storyboard_ad", comic: "image_storyboard_comic",
    general: "image_storyboard_general", auto: "image_storyboard_general" } as const)[action.storyboardStyleId ?? "auto"];
  const remakeSkill = ["ugc", "ad", "comic"].includes(action.remakeType ?? "")
    ? `viral_remake_${action.remakeType}` : "skill_9a846e9ae725";
  const skillId = canonicalAgentSkillId(action.viralRemake ? remakeSkill : shortcut === "multi-view-subject" ? "image_multi_view"
    : shortcut === "product-white-grid" ? "image_white_grid" : shortcut === "storyboard-sheet" ? storyboardSkill
      : assets.some(asset => asset.mediaType === "image") ? "image_edit" : "image_illustration");
  const target = action.viralRemake ? "请根据参考视频进行爆款复刻。" : shortcut === "product-white-grid" ? "请制作一张商品白底九宫格。"
    : shortcut === "multi-view-subject" ? "请制作一张同一主体的多视角设定图。" : shortcut === "storyboard-sheet" ? "请制作一张连续分镜故事板。" : "请按以下要求制作图片。";
  const style = IMAGE_STYLE_PRESETS.find(preset => preset.id === action.stylePresetId);
  const storyboardStyle = IMAGE_STORYBOARD_STYLE_OPTIONS.find(style => style.id === action.storyboardStyleId);
  const context = incoming.flatMap(id => { const source = byId.get(id); return source?.type === "text" && source.data.outputText ? [source] : []; })
    .map(node => `${node.data.title || "上游文稿"}：\n${node.data.outputText}`);
  const pixelSize = node.type === "image" && Number.isFinite(node.data.imageWidth) && Number.isFinite(node.data.imageHeight)
    ? `${node.data.imageWidth} × ${node.data.imageHeight}` : null;
  const message = [target, String(node.data.prompt || "").trim(), ...context,
    style ? `视觉风格：${style.label}（${style.description}）。` : "", action.expression ? `表情要求：${action.expression}` : "",
    storyboardStyle ? `故事板风格：${storyboardStyle.label}。` : "", action.remakeType ? `复刻方向：${action.remakeType}。` : "",
    pixelSize ? `像素尺寸要求：${pixelSize}，在生成确认时核对。` : ""].filter(Boolean).join("\n\n");
  if (message.length > 20000) throw new Error("带入内容超过当前Skill长度限制，请精简提示词或上游文稿。");
  const preferences: CreativeSkillDraft["preferences"] = {};
  const media = action.viralRemake ? "video" : "image";
  // The cost of creating an existing reference video is not a model choice for its remake.
  const usingSourceVideo = action.viralRemake && node.type === "video" && UUID.test(String(node.data.assetId));
  if (node.type === media) {
    if (!usingSourceVideo && /^msr_[A-Za-z0-9_-]{24}$/u.test(String(node.data.routeKey))) preferences[`${media}RouteKey`] = String(node.data.routeKey);
    if (node.data.aspectRatio) preferences[`${media}AspectRatio`] = String(node.data.aspectRatio);
    if (node.data.resolution) preferences[`${media}Resolution`] = String(node.data.resolution);
  }
  if (action.durationSeconds) preferences.videoDurationSeconds = action.durationSeconds;
  // A generated source's text-only route may not accept it back as an editing reference.
  if (!usingSourceVideo && assets.some(asset => asset.mediaType === "image")) {
    preferences.imageRouteKey = null;
    if (action.viralRemake) preferences.videoRouteKey = null;
  }
  if (pixelSize) { preferences.imageAspectRatio = "auto"; preferences.imageResolution = "auto"; }
  return { skillId, message, assets, preferences };
}
