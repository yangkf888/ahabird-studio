import { resolveConfiguredVideoBooleans } from "../../model-scenes/configured-video-ui";
import type {
  V2ModelSceneCatalog,
  V2ModelSceneOption
} from "../../model-scenes/v2-model-scene-catalog-client";
import { MAX_MODEL_SCENE_OPTIONS, type RuntimeModelSceneCatalogResponse } from "../../model-scenes/catalog";

import { readPublicModelCapabilityContract, isVideoCapabilityDurationAllowed, isVideoCapabilityCombinationAllowed, resolveVideoCapabilityProfile, resolveVideoCapabilityResolution, videoAudioReferencesAllowed,
  type V2PublicModelCapabilityContract, type V2VideoCapabilityProfile } from
  "../../model-scenes/model-capability";

export type V2TypedVideoProfile = string;

export type V2SeedanceGenerationChoice = Readonly<{
  routeKey: string;
  label: string;
  badgeText: string | null;
  capabilityTags?: readonly string[];
  description: string | null;
  profile: V2TypedVideoProfile;
  resolutions: readonly string[];
  modelCapability: V2PublicModelCapabilityContract;
  capabilityProfile: V2VideoCapabilityProfile;
}>;

export type V2SeedanceGenerationCatalog = Readonly<{
  catalogVersion: string;
  sceneKey: "generation.video";
  defaultRouteKey: string;
  choices: readonly V2SeedanceGenerationChoice[];
}>;

const ROUTE_KEY = /^msr_[A-Za-z0-9_-]{24}$/u;
const PUBLIC_VIDEO_PROFILE = /^vp_[a-z0-9_]{1,95}$/u;
const DURABLE_ASSET_REFERENCE = /^ahabird-asset:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

const fail = (): never => {
  throw new TypeError("Seedance Generation catalog is unavailable");
};

export function readV2VideoModelProfile(value: unknown): string {
  if (value === undefined) return "vp_configured_video_v1";
  if (typeof value !== "string" || !PUBLIC_VIDEO_PROFILE.test(value)) return fail();
  return value;
}

const readChoice = (option: V2ModelSceneOption): V2SeedanceGenerationChoice => {
  const profile = readV2VideoModelProfile(option.modelProfile);
  if (
    typeof profile !== "string" ||
    !PUBLIC_VIDEO_PROFILE.test(profile) ||
    !ROUTE_KEY.test(option.routeKey) ||
    option.bindingId !== option.routeKey ||
    option.model !== option.routeKey ||
    !option.label
  ) {
    return fail();
  }
  const modelCapability = readPublicModelCapabilityContract(option.modelCapability);
  if (modelCapability.schema.inputContractVersion !== "video.v1") return fail();
  const capabilityProfile = resolveVideoCapabilityProfile(modelCapability);
  return Object.freeze({
    routeKey: option.routeKey,
    label: option.label,
    badgeText: option.priceText || option.badgeText,
    capabilityTags: option.capabilityTags,
    description: option.description,
    profile,
    resolutions: capabilityProfile.resolutionOptions,
    modelCapability,
    capabilityProfile
  });
};

export function readV2SeedanceGenerationCatalog(
  catalog: V2ModelSceneCatalog
): V2SeedanceGenerationCatalog {
  const scene = catalog?.scenes?.["generation.video"];
  if (
    !scene ||
    scene.sceneKey !== "generation.video" ||
    scene.capability !== "video" ||
    scene.sceneType !== "selectable" ||
    !scene.visibleToUser ||
    !scene.allowUserSelection ||
    !Array.isArray(scene.options) ||
    scene.options.length < 1 ||
    scene.options.length > MAX_MODEL_SCENE_OPTIONS
  ) {
    return fail();
  }
  const choices: V2SeedanceGenerationChoice[] = [];
  const routeKeys = new Set<string>();
  for (let index = 0; index < scene.options.length; index += 1) {
    if (!Object.hasOwn(scene.options, index)) return fail();
    const choice = readChoice(scene.options[index]);
    if (routeKeys.has(choice.routeKey)) return fail();
    routeKeys.add(choice.routeKey);
    choices.push(choice);
  }
  const defaultChoice = choices.find(({ routeKey }) => routeKey === scene.defaultRouteKey);
  if (
    !defaultChoice ||
    scene.defaultBindingId !== defaultChoice.routeKey ||
    scene.defaultOption.routeKey !== defaultChoice.routeKey ||
    scene.defaultOption.bindingId !== defaultChoice.routeKey ||
    !scene.defaultOption.isDefault ||
    scene.options.filter((option) => option.isDefault).length !== 1 ||
    !scene.options.find((option) => option.routeKey === defaultChoice.routeKey)?.isDefault
  ) {
    return fail();
  }
  return Object.freeze({
    catalogVersion: catalog.catalogVersion,
    sceneKey: "generation.video",
    defaultRouteKey: defaultChoice.routeKey,
    choices: Object.freeze(choices)
  });
}

export function readV2SeedanceGenerationCatalogFromRuntime(
  catalog: RuntimeModelSceneCatalogResponse
): V2SeedanceGenerationCatalog {
  if (!catalog.catalogVersion) return fail();
  return readV2SeedanceGenerationCatalog(catalog as unknown as V2ModelSceneCatalog);
}

export function resolveV2SeedanceGenerationCatalog(
  enabled: boolean,
  catalog: RuntimeModelSceneCatalogResponse | null
) {
  if (!enabled || !catalog) return null;
  try {
    return readV2SeedanceGenerationCatalogFromRuntime(catalog);
  } catch {
    return null;
  }
}

type ReferenceKind = "audio" | "image" | "video";
type ReferenceResolver = (url: string, kind: ReferenceKind) => string | null;

const plain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

const readReferenceUrls = (
  value: unknown,
  maximum: number,
  kind: ReferenceKind,
  resolveReference?: ReferenceResolver
) => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > maximum) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  const urls: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index) || typeof value[index] !== "string") {
      throw new TypeError("Seedance Generation intent is invalid");
    }
    const url = value[index].trim();
    if (!url) continue;
    if (DURABLE_ASSET_REFERENCE.test(url)) {
      urls.push(url);
      continue;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new TypeError("Seedance Generation intent is invalid");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      throw new TypeError("Seedance Generation intent is invalid");
    }
    const durableReference = resolveReference?.(url, kind) ?? null;
    if (durableReference) {
      if (!/^ahabird-asset:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(durableReference)) {
        throw new TypeError("Seedance Generation intent is invalid");
      }
      urls.push(durableReference);
    } else {
      throw new TypeError("Seedance Generation intent is invalid");
    }
  }
  return Object.freeze(urls);
};

export function createV2SeedanceGenerationIntentFromPayload({
  catalog,
  routeKey,
  payload,
  resolveReference
}: {
  catalog: Pick<V2SeedanceGenerationCatalog, "catalogVersion" | "choices"> & Readonly<{ sceneKey: string }>;
  routeKey: string;
  payload: Readonly<Record<string, unknown>>;
  resolveReference?: ReferenceResolver;
}) {
  const choice = catalog.choices.find((candidate) => candidate.routeKey === routeKey);
  const capability = choice?.capabilityProfile;
  const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
  const duration = Number(payload.durationSeconds ?? payload.duration);
  const resolution = capability ? resolveVideoCapabilityResolution(capability, payload.resolution) ?? "" : "";
  const ratioSource = payload.ratio ?? payload.aspect_ratio ?? payload.aspectRatio;
  const ratio = typeof ratioSource === "string" ? ratioSource.trim() : "";
  const payloadModel = typeof payload.model === "string" ? payload.model.trim() : "";
  const payloadRouteKey = typeof payload.routeKey === "string" ? payload.routeKey.trim() : "";
  const provider = typeof payload.provider === "string" ? payload.provider.trim() : "";
  const contract = typeof payload.contract === "string" ? payload.contract.trim() : "";
  const requestedMode = String(payload.referenceMode ?? (choice?.profile === "vp_configured_video_v1" ? "none" : payload.seedance_reference_mode) ?? "")
    .trim().toLowerCase();
  if (
    !choice ||
    (payloadModel && payloadModel !== routeKey) ||
    (payloadRouteKey && payloadRouteKey !== routeKey) ||
    provider ||
    (contract && contract !== "video.v1") ||
    prompt.length < 1 ||
    !capability || prompt.length > capability.promptMaxLength ||
    !Number.isSafeInteger(duration) ||
    !isVideoCapabilityDurationAllowed(capability, duration) ||
    !isVideoCapabilityCombinationAllowed(capability, resolution, ratio)
  ) {
    throw new TypeError("Seedance Generation intent is invalid");
  }

  const nestedReferences = payload.references;
  if (nestedReferences !== undefined && (!plain(nestedReferences) ||
    Object.keys(nestedReferences).length !== 3 ||
    !["images", "videos", "audios"].every((key) => Object.hasOwn(nestedReferences, key)))) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  const nested = nestedReferences as Readonly<Record<string, unknown>> | undefined;
  const frameImages = payload.image_urls;
  const multimodalImages = payload.reference_image_urls;
  const hasReferences = (value: unknown) => Array.isArray(value) && value.length > 0;
  if ((requestedMode === "frames" && Array.isArray(multimodalImages) &&
      multimodalImages.length > 0) ||
    (requestedMode === "multimodal" && Array.isArray(frameImages) && frameImages.length > 0) ||
    (!requestedMode && hasReferences(frameImages) && hasReferences(multimodalImages))) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  const usesFrameImages = requestedMode === "frames" ||
    (!requestedMode && hasReferences(frameImages));
  const flatImages = payload.referenceImages ?? (usesFrameImages
    ? frameImages : requestedMode === "multimodal" ? multimodalImages
      : multimodalImages ?? frameImages);
  const flatVideos = payload.referenceVideos ?? payload.reference_video_urls;
  const flatAudios = payload.referenceAudios ?? payload.reference_audio_urls;
  if (nested && [flatImages, flatVideos, flatAudios].some((value) => value !== undefined)) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  const referenceImageUrls = readReferenceUrls(nested?.images ?? flatImages,
    capability.referenceImageLimit, "image", resolveReference) ?? Object.freeze([]);
  const referenceVideoUrls = readReferenceUrls(nested?.videos ?? flatVideos,
    capability.referenceVideoLimit, "video", resolveReference) ?? Object.freeze([]);
  const referenceAudioUrls = readReferenceUrls(nested?.audios ?? flatAudios,
    capability.referenceAudioLimit, "audio", resolveReference) ?? Object.freeze([]);
  const allReferences = [...referenceImageUrls, ...referenceVideoUrls, ...referenceAudioUrls];
  if (allReferences.length > capability.referenceTotalLimit ||
    new Set(allReferences).size !== allReferences.length) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  const inferredMode = allReferences.length === 0 ? "none"
    : usesFrameImages ? referenceImageUrls.length === 1 && allReferences.length === 1
      ? "first_frame" : referenceImageUrls.length === 2 && allReferences.length === 2
        ? "first_last_frame" : ""
      : referenceVideoUrls.length > 0 && referenceImageUrls.length === 0 &&
          referenceAudioUrls.length === 0 && capability.referenceModeOptions.includes("video_reference")
        ? "video_reference" : "multimodal";
  const canonicalRequested = capability.referenceModeOptions.includes(requestedMode)
    ? requestedMode : "";
  const canonicalModeProvided = typeof payload.referenceMode === "string";
  const referenceMode = !canonicalModeProvided && canonicalRequested === "multimodal" &&
    inferredMode === "video_reference" ? inferredMode : canonicalRequested || inferredMode;
  const compatibleRequested = !canonicalRequested ? true
    : canonicalRequested === "none" ? allReferences.length === 0
      : canonicalRequested === "first_frame"
      ? referenceImageUrls.length === 1 && allReferences.length === 1
      : canonicalRequested === "first_last_frame"
        ? referenceImageUrls.length === 2 && allReferences.length === 2
        : canonicalRequested === "video_reference"
          ? referenceVideoUrls.length > 0 && referenceImageUrls.length === 0 &&
            referenceAudioUrls.length === 0
          : allReferences.length > 0 &&
            videoAudioReferencesAllowed(choice.modelCapability, referenceImageUrls.length, referenceVideoUrls.length, referenceAudioUrls.length);
  if (!referenceMode || !capability.referenceModeOptions.includes(referenceMode) ||
    !compatibleRequested) {
    throw new TypeError("Seedance Generation intent is invalid");
  }
  return Object.freeze({
    catalogVersion: catalog.catalogVersion,
    sceneKey: catalog.sceneKey,
    routeKey: choice.routeKey,
    type: "video",
    params: Object.freeze({
      prompt,
      durationSeconds: duration,
      resolution,
      aspectRatio: ratio,
      referenceMode,
      ...resolveConfiguredVideoBooleans(capability),
      referenceImages: referenceImageUrls, referenceVideos: referenceVideoUrls,
      referenceAudios: referenceAudioUrls
    })
  });
}
