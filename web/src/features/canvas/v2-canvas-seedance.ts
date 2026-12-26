import { MAX_MODEL_SCENE_OPTIONS, type RuntimeModelSceneCatalogResponse } from "../model-scenes/catalog";
import { readPublicModelCapabilityContract, isVideoCapabilityDurationAllowed, isVideoCapabilityCombinationAllowed, resolveVideoCapabilityProfile, videoAudioReferencesAllowed,
  type V2PublicModelCapabilityContract, type V2VideoCapabilityProfile } from
  "../model-scenes/model-capability";
import { readV2VideoModelProfile } from
  "../generation-composer/submission/video-generation-intent";
import { resolveConfiguredVideoReferenceMode, resolveConfiguredVideoBooleans } from "../model-scenes/configured-video-ui";

const ROUTE_KEY = /^msr_[A-Za-z0-9_-]{24}$/u;
const CATALOG_VERSION = /^v1\.[A-Za-z0-9_-]{24}$/u;
export type V2CanvasSeedanceChoice = Readonly<{
  routeKey: string;
  label: string;
  profile: string;
  resolutions: readonly string[];
  modelCapability: V2PublicModelCapabilityContract;
  capabilityProfile: V2VideoCapabilityProfile;
}>;
export type V2CanvasSeedanceCatalog = Readonly<{
  catalogVersion: string;
  sceneKey: "canvas.video";
  defaultRouteKey: string;
  choices: readonly V2CanvasSeedanceChoice[];
}>;
const invalid = (): never => { throw new TypeError("Canvas Seedance catalog is unavailable"); };

export function readV2CanvasSeedanceCatalog(
  catalog: RuntimeModelSceneCatalogResponse
): V2CanvasSeedanceCatalog {
  const scene = catalog?.scenes?.["canvas.video"];
  if (!CATALOG_VERSION.test(String(catalog?.catalogVersion || "")) || !scene ||
    scene.sceneKey !== "canvas.video" || scene.capability !== "video" ||
    scene.sceneType !== "selectable" || !scene.visibleToUser || !scene.allowUserSelection ||
    !Array.isArray(scene.options) || scene.options.length < 1 || scene.options.length > MAX_MODEL_SCENE_OPTIONS) return invalid();
  const byRoute = new Map<string, V2CanvasSeedanceChoice>();
  for (let index = 0; index < scene.options.length; index += 1) {
    if (!Object.hasOwn(scene.options, index)) return invalid();
    const option = scene.options[index];
    const profile = readV2VideoModelProfile(option.modelProfile);
    if (typeof option.routeKey !== "string" || byRoute.has(option.routeKey) ||
      !ROUTE_KEY.test(option.routeKey) ||
      option.bindingId !== option.routeKey || option.model !== option.routeKey || !option.label ||
      option.providerId !== "" || option.providerLabel !== "" || option.credentialLabel !== "") return invalid();
    const modelCapability = readPublicModelCapabilityContract(option.modelCapability);
    if (modelCapability.schema.inputContractVersion !== "video.v1") return invalid();
    const capabilityProfile = resolveVideoCapabilityProfile(modelCapability);
    byRoute.set(option.routeKey, Object.freeze({
      routeKey: option.routeKey,
      label: option.label,
      profile,
      resolutions: capabilityProfile.resolutionOptions,
      modelCapability,
      capabilityProfile
    }));
  }
  const choices = Object.freeze([...byRoute.values()]);
  if (!scene.defaultOption || !scene.defaultRouteKey || !byRoute.has(scene.defaultRouteKey) ||
    scene.defaultBindingId !== scene.defaultRouteKey || scene.defaultOption.routeKey !== scene.defaultRouteKey ||
    !scene.defaultOption.isDefault || scene.options.filter(option => option.isDefault).length !== 1 ||
    !scene.options.find(option => option.routeKey === scene.defaultRouteKey)?.isDefault) return invalid();
  return Object.freeze({
    catalogVersion: String(catalog.catalogVersion),
    sceneKey: "canvas.video",
    defaultRouteKey: scene.defaultRouteKey,
    choices
  });
}

export function createV2CanvasSeedanceIntent({
  catalog,
  routeKey,
  durationSeconds,
  resolution,
  aspectRatio,
  referenceMode,
  generateAudio,
  watermark
}: {
  catalog: V2CanvasSeedanceCatalog;
  routeKey: string;
  durationSeconds: number;
  resolution: string;
  aspectRatio: string;
  referenceMode: "none" | "first_frame" | "first_last_frame" | "multimodal" |
    "video_reference";
  generateAudio: boolean;
  watermark: boolean;
}) {
  const choice = catalog.choices.find((candidate) => candidate.routeKey === routeKey);
  const capability = choice?.capabilityProfile;
  if (!choice || !capability || !Number.isSafeInteger(durationSeconds) ||
    !isVideoCapabilityDurationAllowed(capability, durationSeconds) ||
    !isVideoCapabilityCombinationAllowed(capability, resolution, aspectRatio) ||
    !capability.referenceModeOptions.includes(referenceMode) ||
    typeof generateAudio !== "boolean" || typeof watermark !== "boolean") {
    throw new TypeError("Canvas Seedance intent is invalid");
  }
  return Object.freeze({
    catalogVersion: catalog.catalogVersion,
    sceneKey: "canvas.video",
    routeKey,
    type: "video",
    params: Object.freeze({
      durationSeconds,
      resolution,
      aspectRatio,
      referenceMode,
      ...resolveConfiguredVideoBooleans(capability)
    })
  });
}

export function resolveV2CanvasSeedanceReferenceMode({ catalog, routeKey, generationMode,
  referenceImageCount, referenceVideoCount, referenceAudioCount }: {
  catalog: V2CanvasSeedanceCatalog;
  routeKey: string;
  generationMode: string;
  referenceImageCount: number;
  referenceVideoCount: number;
  referenceAudioCount: number;
}): "none" | "first_frame" | "first_last_frame" | "multimodal" | "video_reference" {
  const choice = catalog.choices.find((candidate) => candidate.routeKey === routeKey);
  if (!choice || ![referenceImageCount, referenceVideoCount, referenceAudioCount]
    .every((count) => Number.isSafeInteger(count) && count >= 0)) {
    throw new TypeError("Canvas Seedance reference mode is invalid");
  }
  const total = referenceImageCount + referenceVideoCount + referenceAudioCount;
  const capability = choice.capabilityProfile;
  if (referenceImageCount > capability.referenceImageLimit ||
    referenceVideoCount > capability.referenceVideoLimit ||
    referenceAudioCount > capability.referenceAudioLimit || total > capability.referenceTotalLimit ||
    !videoAudioReferencesAllowed(choice.modelCapability, referenceImageCount, referenceVideoCount, referenceAudioCount)) {
    throw new TypeError("Canvas Seedance reference mode is invalid");
  }
  return resolveConfiguredVideoReferenceMode(capability, generationMode, referenceImageCount,
    referenceVideoCount, referenceAudioCount);
}
