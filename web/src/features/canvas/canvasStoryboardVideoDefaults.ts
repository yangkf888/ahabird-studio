import type { RuntimeModelScene } from "../model-scenes/catalog";
import { resolveConfiguredVideoReferenceMode } from "../model-scenes/configured-video-ui";
import { isVideoCapabilityCombinationAllowed, isVideoCapabilityDurationAllowed, videoAudioReferencesAllowed } from "../model-scenes/model-capability";
import { countCanvasConnectionReferences } from "./canvasConnectionAdmission";
import { findCanvasVideoModelOption, resolveCanvasVideoRouteKey, type CanvasVideoModelOption } from "./canvasVideoModelOptions";
import type { CanvasNode, CanvasSnapshot } from "./types";

const importedShotId = /^storyboard-shot-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const publicRoute = /^msr_[A-Za-z0-9_-]{24}$/u;
// The native 2.5 binding ships this fixed profile. Operator-defined products
// publish their own names and families, and may have no modelProfile at all.
const seedance25 = (option: { label: string; modelProfile?: string }) =>
  option.modelProfile === "vp_i30_v10_a10_dualres_4_30_wide_v1" ||
  /^(?:(?:doubao|豆包|即梦)[\s_-]*)?seedance[\s_-]*2[.-]5(?:-260628)?$/iu.test(option.label.normalize("NFKC").trim());

export function storyboardVideoModels(options: CanvasVideoModelOption[], scene: RuntimeModelScene | null) {
  if (!scene?.visibleToUser || !scene.allowUserSelection || scene.sceneKey !== "canvas.video") return [];
  // A configured product can publish distinct routes for frames, text and references.
  // The family is meaningful only within this catalog; its opaque ID differs by deployment.
  const families = new Set(scene.options.filter(seedance25).map(option => option.videoFamily).filter(Boolean));
  const preferred = options.filter(option => seedance25(option) || (option.videoFamily && families.has(option.videoFamily)));
  const sceneDefault = findCanvasVideoModelOption(options, scene.defaultRouteKey ?? scene.defaultBindingId);
  if (!sceneDefault) return preferred;
  return preferred.includes(sceneDefault) ? [sceneDefault, ...preferred.filter(option => option !== sceneDefault)] : [...preferred, sceneDefault];
}

function unconfiguredShot(node: CanvasNode) {
  const d = node.data;
  return node.type === "video" && d.kind === "video" && importedShotId.test(node.id) && !d.routeKey &&
    !d.taskId && !d.assetId && !d.mediaId && !d.media_id && !d.mediaUrl && !d.sourceUrl && !d.downloadUrl &&
    !d.artifactReference && d.canvasRole !== "output" && (!d.status || d.status === "idle" || d.status === "failed");
}

export function pendingStoryboardDuration(node: CanvasNode): number | undefined {
  if (!unconfiguredShot(node)) return undefined;
  const seconds = Number(node.data.duration || node.data.durationSeconds);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

export function storyboardVideoModelNotice(node: CanvasNode): string | undefined {
  const seconds = pendingStoryboardDuration(node);
  if (seconds !== undefined) return `当前默认视频模型无法同时满足本镜 ${seconds} 秒、画幅和参考素材要求。请选择其他模型或调整本镜参数。`;
}

export function resolveStoryboardVideoNode(snapshot: CanvasSnapshot, node: CanvasNode, models: readonly CanvasVideoModelOption[]): CanvasNode {
  if (!models.length || !unconfiguredShot(node)) return node;
  const { image, video, audio } = countCanvasConnectionReferences(snapshot, node);
  const mode = image + video + audio ? "multimodal" : "t2v";
  for (const model of models) {
    if (!model.generationModeOptions.some(m => m.value === mode)) continue;
    const variant = model.modeParameterProfiles?.[mode];
    const profile = variant?.capabilityProfile ?? model.capabilityProfile;
    const contract = variant?.modelCapability ?? model.modelCapability;
    if (!profile || !contract || !videoAudioReferencesAllowed(contract, image, video, audio)) continue;
    const duration = Number(node.data.duration || node.data.durationSeconds || profile.defaultDurationSeconds);
    const aspectRatio = node.data.aspectRatio || profile.defaultAspectRatio;
    const resolution = node.data.resolution || [profile.defaultResolution, ...profile.resolutionOptions]
      .find(value => isVideoCapabilityCombinationAllowed(profile, value, aspectRatio));
    if (!isVideoCapabilityDurationAllowed(profile, duration) || !resolution || !isVideoCapabilityCombinationAllowed(profile, resolution, aspectRatio)) continue;
    try { resolveConfiguredVideoReferenceMode(profile, mode, image, video, audio); }
    catch { continue; }
    const routeKey = resolveCanvasVideoRouteKey(model, { generationMode: mode, hasReferenceImages: image > 0 });
    if (publicRoute.test(routeKey)) return { ...node, data: { ...node.data, routeKey, generationMode: mode, duration: String(duration), resolution, aspectRatio } };
  }
  return node;
}
