import type { PrimaryTool } from "../../model-scenes/generation-tools";
import type { ResolvedGenerationModelChoice } from "../../model-scenes/provider-model-choices";
import { hasGenerationImageReferences } from "../../model-scenes/provider-model-choices";
import { buildCapabilityRouteKey } from "../../providers/catalog";
import {
  getReferenceVideoResolutionOptions,
  GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS,
  GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS,
  HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS,
  HAPPYHORSE_DURATION_OPTIONS,
  HAPPYHORSE_RESOLUTION_OPTIONS,
  isHappyHorseUnifiedModel,
  isSeedance2ReferenceVideoUploadDisabled,
  isSeedance2Model,
  isReferenceVideoProfile,
  isThirtyImageAudioProfile,
  isThirtyImageFullMediaProfile,
  isFourImageReferenceProfile,
  isImageOnlyReferenceProfile,
  isNineImageReferenceProfile,
  isVideoReferenceDisabled,
  isFixedTenSecondVideoModel,
  isGrokImageReference7DefaultModel,
  isGrokImageReference7FlexibleDurationModel,
  mapImageModelByMode,
  mapModelByMode,
  REFERENCE_MODE_BINDING,
  REFERENCE_MODE_VALUES,
} from "../../model-scenes/generation-schema";

type GenerationSubmitChoice = Pick<
  ResolvedGenerationModelChoice<string>,
  "providerId" | "credentialLabel" | "routeKey" | "model" | "tool" | "imageModeModels" | "videoModeModels" | "videoModeVariants" | "modelProfile"
>;

type GenerationSubmitPrimary = Exclude<PrimaryTool, "audio">;

const ROUTE_KEY_CAPABILITY_BY_PRIMARY: Record<GenerationSubmitPrimary, "" | "image" | "video" | "audio"> = {
  image: "image",
  video: "video",
  prompt: ""
};
const GROK_IMAGE_REFERENCE_7_DEFAULT_DURATION_OPTIONS = ["6", "10"] as const;
const GROK_IMAGE_REFERENCE_7_DEFAULT_IMAGE_LIMIT = 7;

type BuildGenerationSubmitBodyParams = {
  body: Record<string, unknown>;
  activePrimary: GenerationSubmitPrimary;
  selectedVideoConfig?: GenerationSubmitChoice | null;
  selectedImageConfig?: GenerationSubmitChoice | null;
  selectedVideoChoice?: string | null;
  selectedImageChoice?: string | null;
  defaultVideoProviderId?: string | null;
  defaultImageProviderId?: string | null;
  defaultVideoCredentialLabel?: string | null;
  defaultImageCredentialLabel?: string | null;
  defaultUploadProviderId?: string | null;
  defaultUploadCredentialLabel?: string | null;
};

type AudioCloneSubmitBlockerParams = {
  input: string;
  maxLength: number;
  hasSpeakerReference: boolean;
  requiresSpeakerReference?: boolean;
  hasEmotionReference: boolean;
};

export const AUDIO_INPUT_MAX_LENGTH = 600;
export const MUSIC_NON_CUSTOM_PROMPT_LIMIT = 500;
export const MUSIC_CUSTOM_PROMPT_LIMIT = 5000;
export const MUSIC_STYLE_LIMIT = 1000;
export const MUSIC_TITLE_LIMIT = 80;

const normalizeValue = (value: string | null | undefined) => String(value || "").trim();

const trimArrayField = (body: Record<string, unknown>, key: string, limit: number) => {
  if (!Array.isArray(body[key])) {
    return;
  }
  body[key] = body[key].slice(0, limit);
};

const normalizeNumberToClosestOption = (
  value: unknown,
  options: readonly string[],
  fallback: number
) => {
  const parsed = Number(value);
  const numericOptions = options
    .map((option) => Number(option))
    .filter((option) => Number.isFinite(option))
    .sort((left, right) => left - right);
  if (numericOptions.length === 0 || !Number.isFinite(parsed)) {
    return fallback;
  }
  return numericOptions.reduce((closest, current) => {
    const closestDiff = Math.abs(closest - parsed);
    const currentDiff = Math.abs(current - parsed);
    if (currentDiff < closestDiff) {
      return current;
    }
    if (currentDiff === closestDiff && current > closest) {
      return current;
    }
    return closest;
  }, numericOptions[0]!);
};

export function getAudioCloneSubmitBlocker({
  input,
  maxLength,
  hasSpeakerReference,
  hasEmotionReference, requiresSpeakerReference = true
}: AudioCloneSubmitBlockerParams): string {
  const normalizedInput = normalizeValue(input);
  if (!normalizedInput) {
    return "请填写要合成的文本。";
  }
  if (normalizedInput.length > maxLength) {
    return `单次音频文本不能超过 ${maxLength} 个字符。`;
  }
  if (requiresSpeakerReference && !hasSpeakerReference) {
    return "请上传说话人参考音频。";
  }
  if (hasEmotionReference && !hasSpeakerReference) {
    return "请先上传说话人参考音频。";
  }
  return "";
}

export function getMusicPromptLimit(customMode: boolean): number {
  return customMode ? MUSIC_CUSTOM_PROMPT_LIMIT : MUSIC_NON_CUSTOM_PROMPT_LIMIT;
}

export function getMusicSubmitBlocker({
  prompt,
  customMode,
  style,
  title
}: {
  prompt: string;
  customMode: boolean;
  style: string;
  title: string;
}) {
  const normalizedPrompt = prompt.trim();
  if (!normalizedPrompt) {
    return "请填写音乐描述。";
  }
  if (normalizedPrompt.length > getMusicPromptLimit(customMode)) {
    return customMode
      ? `自定义模式下的提示词不能超过 ${MUSIC_CUSTOM_PROMPT_LIMIT} 个字符。`
      : `简单模式下的提示词不能超过 ${MUSIC_NON_CUSTOM_PROMPT_LIMIT} 个字符。`;
  }
  if (!customMode) {
    return "";
  }
  const normalizedStyle = style.trim();
  const normalizedTitle = title.trim();
  if (!normalizedStyle) {
    return "自定义模式下请填写音乐风格。";
  }
  if (normalizedStyle.length > MUSIC_STYLE_LIMIT) {
    return `音乐风格不能超过 ${MUSIC_STYLE_LIMIT} 个字符。`;
  }
  if (!normalizedTitle) {
    return "自定义模式下请填写标题。";
  }
  if (normalizedTitle.length > MUSIC_TITLE_LIMIT) {
    return `音乐标题不能超过 ${MUSIC_TITLE_LIMIT} 个字符。`;
  }
  return "";
}

const readStringList = (body: Record<string, unknown>, key: string) =>
  Array.isArray(body[key])
    ? body[key].map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)
    : [];

type ReferenceImageSizeResolver = (url: string) => Promise<number | null | undefined>;

const GPT_IMAGE_2_REFERENCE_IMAGE_KEYS = [
  "image_urls",
  "imageUrls",
  "images"
] as const;

const formatUploadSizeLimit = (bytes: number) => {
  const normalizedBytes = Math.max(0, Number(bytes) || 0);
  if (normalizedBytes >= 1024 * 1024) {
    const mb = normalizedBytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb.toFixed(0) : mb.toFixed(1)}MB`;
  }
  if (normalizedBytes >= 1024) {
    const kb = normalizedBytes / 1024;
    return `${Number.isInteger(kb) ? kb.toFixed(0) : kb.toFixed(1)}KB`;
  }
  return `${normalizedBytes}B`;
};

const readReferenceImageUrls = (body: Record<string, unknown>) => {
  const urls: string[] = [];
  [...GPT_IMAGE_2_REFERENCE_IMAGE_KEYS, "image_input", "imageInput"].forEach((key) => {
    urls.push(...readStringList(body, key));
  });
  return urls;
};

export async function validateGptImage2ReferenceImageSizes({
  body,
  maxFileSizeBytes,
  resolveSize
}: {
  body: Record<string, unknown>;
  maxFileSizeBytes: number;
  resolveSize: ReferenceImageSizeResolver;
}): Promise<string> {
  const maxBytes = Math.max(0, Number(maxFileSizeBytes) || 0);
  if (!maxBytes) {
    return "";
  }
  const urls = readReferenceImageUrls(body);
  for (let index = 0; index < urls.length; index += 1) {
    const size = Number(await resolveSize(urls[index]));
    if (Number.isFinite(size) && size > maxBytes) {
      return `第 ${index + 1} 张参考图超过 ${formatUploadSizeLimit(maxBytes)}，请压缩后再上传。`;
    }
  }
  return "";
}

const resolveReferenceModeValue = (body: Record<string, unknown>) => {
  const explicitMode = normalizeValue(String(body[REFERENCE_MODE_BINDING.key] || ""));
  if (explicitMode === REFERENCE_MODE_VALUES.multimodal) {
    return REFERENCE_MODE_VALUES.multimodal;
  }
  if (explicitMode === REFERENCE_MODE_VALUES.frames) {
    return REFERENCE_MODE_VALUES.frames;
  }
  return (
    readStringList(body, "reference_image_urls").length > 0 ||
    readStringList(body, "reference_video_urls").length > 0 ||
    readStringList(body, "reference_audio_urls").length > 0
  )
    ? REFERENCE_MODE_VALUES.multimodal
    : REFERENCE_MODE_VALUES.frames;
};

const usesNormalGrokMode = (
  _providerId: string | null | undefined,
  parameterModel: unknown
) => {
  const normalizedParameterModel = String(parameterModel || "").trim().toLowerCase();
  return (
    (
      normalizedParameterModel.startsWith("vp_") &&
      isGrokImageReference7FlexibleDurationModel(normalizedParameterModel)
    )
  ) && !isGrokImageReference7DefaultModel(normalizedParameterModel);
};

const resolveReferenceImageLimit = (model: unknown) => {
  const normalizedModel = String(model || "");
  if (isThirtyImageAudioProfile(normalizedModel) || isThirtyImageFullMediaProfile(normalizedModel)) {
    return 30;
  }
  if (isNineImageReferenceProfile(normalizedModel)) {
    return 9;
  }
  if (isFourImageReferenceProfile(normalizedModel)) {
    return 4;
  }
  return null;
};

const normalizeGrokReferenceSubmitBody = (body: Record<string, unknown>) => {
  body.duration = normalizeNumberToClosestOption(
    body.duration,
    GROK_IMAGE_REFERENCE_7_DEFAULT_DURATION_OPTIONS,
    6
  );

  const normalizedAspectRatio = normalizeValue(
    typeof body.aspect_ratio === "string" ? body.aspect_ratio : ""
  ).toLowerCase();
  if (
    !GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS.some(
      (item) => item.toLowerCase() === normalizedAspectRatio
    )
  ) {
    body.aspect_ratio = GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS[0];
  }

  const normalizedResolution = normalizeValue(
    typeof body.resolution === "string" ? body.resolution : ""
  ).toLowerCase();
  if (
    !GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS.some(
      (item) => item.toLowerCase() === normalizedResolution
    )
  ) {
    body.resolution = GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS[0];
  }

  [
    "image_urls",
    "imageUrls",
    "images",
    "reference_image_urls",
    "referenceImages",
    "referenceImageUrls"
  ].forEach((key) => trimArrayField(body, key, GROK_IMAGE_REFERENCE_7_DEFAULT_IMAGE_LIMIT));
  [
    "reference_video_urls",
    "referenceVideos",
    "referenceVideoUrls",
    "video_urls",
    "videoUrls",
    "videos"
  ].forEach((key) => {
    if (Array.isArray(body[key])) {
      body[key] = [];
    } else {
      delete body[key];
    }
  });
  [
    "reference_audio_urls",
    "referenceAudios",
    "referenceAudioUrls",
    "audio_urls",
    "audioUrls",
    "audios"
  ].forEach((key) => {
    if (Array.isArray(body[key])) {
      body[key] = [];
    } else {
      delete body[key];
    }
  });

  delete body.video_url;
  delete body.audio_url;
  delete body.grok_mode;
  delete body.grokMode;
};

const applyField = (
  body: Record<string, unknown>,
  key: string,
  value: string | null | undefined
) => {
  const normalizedValue = normalizeValue(value);
  if (normalizedValue) {
    body[key] = normalizedValue;
    return;
  }
  delete body[key];
};

const resolveImageSubmitModel = (
  body: Record<string, unknown>,
  selectedImageConfig: GenerationSubmitChoice | null
) => {
  const selectedModel = normalizeValue(selectedImageConfig?.model);
  if (!selectedModel) {
    return normalizeValue(typeof body.model === "string" ? body.model : "");
  }

  const rawMode = normalizeValue(typeof body.mode === "string" ? body.mode : "").toLowerCase();
  const hasReferenceImages = hasGenerationImageReferences(body);
  const mode = selectedImageConfig?.imageModeModels ? (hasReferenceImages ? "i2i" : "t2i")
    : rawMode === "i2i" || hasReferenceImages ? "i2i" : "t2i";
  if (selectedImageConfig?.imageModeModels) {
    return selectedImageConfig.imageModeModels[mode] || selectedModel;
  }
  return mapImageModelByMode(selectedModel, mode);
};

const resolveVideoSubmitVariant = (
  body: Record<string, unknown>,
  selectedVideoConfig: GenerationSubmitChoice | null
) => {
  const variants = selectedVideoConfig?.videoModeVariants;
  if (!variants) return null;
  const configuredMode = normalizeValue(typeof body.generationMode === "string" ? body.generationMode :
    typeof body.referenceMode === "string" ? body.referenceMode : "");
  const manualMode = ["first_frame", "first_last_frame"].includes(configuredMode) ? "frames"
    : configuredMode === "none" ? "t2v" : configuredMode;
  if (variants[manualMode]?.videoMode) return variants[manualMode];
  const payloadModel = normalizeValue(typeof body.model === "string" ? body.model : "").toLowerCase();
  const mode = normalizeValue(typeof body.mode === "string" ? body.mode : "").toLowerCase();
  const modelMatches = Object.values(variants).filter(
    (variant) => normalizeValue(variant.model).toLowerCase() === payloadModel
  );
  if (mode && variants[mode]) return variants[mode];
  if (modelMatches.length === 1) return modelMatches[0];
  return modelMatches[0] || null;
};

const resolveVideoSubmitModel = (
  body: Record<string, unknown>,
  selectedVideoConfig: GenerationSubmitChoice | null
) => {
  const selectedModel = normalizeValue(selectedVideoConfig?.model);
  const payloadModel = normalizeValue(typeof body.model === "string" ? body.model : "");
  if (!selectedModel) {
    return payloadModel;
  }

  const generationType = normalizeValue(
    typeof body.generationType === "string" ? body.generationType : ""
  ).toLowerCase();
  const mode = normalizeValue(typeof body.mode === "string" ? body.mode : "").toLowerCase();
  const selectedVariant = resolveVideoSubmitVariant(body, selectedVideoConfig);
  if (selectedVariant?.model) {
    return selectedVariant.model;
  }
  const isImageToVideo =
    mode === "i2v" ||
    generationType === "image_2_video" ||
    generationType === "first_and_last_frames_2_video";
  if (selectedVideoConfig?.videoModeModels) {
    return selectedVideoConfig.videoModeModels[isImageToVideo ? "i2v" : "t2v"] || selectedModel;
  }
  const modeMappedModel = mapModelByMode(selectedModel, isImageToVideo ? "i2v" : "t2v");
  const selectedModeModels = new Set([
    selectedModel,
    mapModelByMode(selectedModel, "t2v"),
    mapModelByMode(selectedModel, "i2v")
  ]);
  if (payloadModel && selectedModeModels.has(payloadModel)) {
    return modeMappedModel;
  }

  return modeMappedModel;
};

export function buildGenerationSubmitBody({
  body,
  activePrimary,
  selectedVideoConfig = null,
  selectedImageConfig = null,
  selectedVideoChoice = "",
  selectedImageChoice = "",
  defaultVideoProviderId = "",
  defaultImageProviderId = "",
  defaultVideoCredentialLabel = "",
  defaultImageCredentialLabel = "",
  defaultUploadProviderId = "",
  defaultUploadCredentialLabel = ""
}: BuildGenerationSubmitBodyParams): Record<string, unknown> {
  const nextBody = { ...body };

  // Batch size is controlled by the dedicated generation toggle.
  // Hidden payload leftovers should not turn a single submit into a batch submit.
  delete nextBody.batchCount;
  delete nextBody.batch_count;

  const selectedVideoVariant = resolveVideoSubmitVariant(nextBody, selectedVideoConfig);
  const selectedVideoProviderForRules =
    normalizeValue(selectedVideoVariant?.providerId) ||
    normalizeValue(selectedVideoConfig?.providerId) ||
    normalizeValue(defaultVideoProviderId);
  const selectedVideoModelProfile = normalizeValue(
    selectedVideoVariant?.modelProfile || selectedVideoConfig?.modelProfile
  );

  if (
    activePrimary === "video" &&
    normalizeValue(selectedVideoConfig?.tool).toLowerCase() === "grok_video" &&
    normalizeValue(typeof nextBody.mode === "string" ? nextBody.mode : "").toLowerCase() === "extend"
  ) {
    nextBody.mode = readStringList(nextBody, "image_urls").length > 0 ? "i2v" : "t2v";
    delete nextBody.task_id;
    delete nextBody.extend_at;
    delete nextBody.extend_times;
  }

  if (activePrimary === "video") {
    const videoModel = resolveVideoSubmitModel(nextBody, selectedVideoConfig);
    if (videoModel) {
      nextBody.model = videoModel;
    }
    const videoParameterModelForRules =
      selectedVideoModelProfile || normalizeValue(videoModel) || normalizeValue(typeof nextBody.model === "string" ? nextBody.model : "");
    if (
      isFixedTenSecondVideoModel(videoParameterModelForRules)
    ) {
      nextBody.duration = 10;
    }
  }

  const videoParameterModel =
    activePrimary === "video"
      ? selectedVideoModelProfile || normalizeValue(typeof nextBody.model === "string" ? nextBody.model : "")
      : "";

  if (activePrimary === "video" && isGrokImageReference7DefaultModel(videoParameterModel)) {
    normalizeGrokReferenceSubmitBody(nextBody);
  }

  if (
    activePrimary === "video" &&
    normalizeValue(selectedVideoConfig?.tool).toLowerCase() === "grok_video" &&
    usesNormalGrokMode(selectedVideoProviderForRules, videoParameterModel)
  ) {
    nextBody.grok_mode = "normal";
    delete nextBody.grokMode;
  }

  if (
    activePrimary === "video" &&
    isSeedance2ReferenceVideoUploadDisabled(
      selectedVideoProviderForRules,
      videoParameterModel
    )
  ) {
    nextBody.reference_video_urls = [];
  }

  if (activePrimary === "video" && isSeedance2Model(videoParameterModel)) {
    const referenceModeValue = resolveReferenceModeValue(nextBody);
    if (referenceModeValue === REFERENCE_MODE_VALUES.multimodal) {
      nextBody.image_urls = [];
      nextBody.mode = "t2v";
    } else {
      nextBody.reference_image_urls = [];
      nextBody.reference_video_urls = [];
      nextBody.reference_audio_urls = [];
      nextBody.mode = readStringList(nextBody, "image_urls").length > 0 ? "i2v" : "t2v";
    }
  }
  if (activePrimary === "video" && isReferenceVideoProfile(videoParameterModel)) {
    const isImageOnlyModel = isImageOnlyReferenceProfile(videoParameterModel);
    const isReferenceVideoDisabled =
      isVideoReferenceDisabled(videoParameterModel);
    delete nextBody.fixed_lens;
    delete nextBody.generate_audio;
    delete nextBody.return_last_frame;
    delete nextBody.web_search;
    const imageLimit = resolveReferenceImageLimit(videoParameterModel);
    if (imageLimit) {
      [
        "reference_image_urls",
        "referenceImages",
        "referenceImageUrls",
        "image_urls",
        "imageUrls",
        "images"
      ].forEach((key) => trimArrayField(nextBody, key, imageLimit));
    }
    [
      "reference_video_urls",
      "referenceVideos",
      "referenceVideoUrls",
      "video_urls",
      "videoUrls",
      "videos"
    ].forEach((key) =>
      trimArrayField(
        nextBody,
        key,
        isReferenceVideoDisabled
          ? 0
          : isThirtyImageFullMediaProfile(videoParameterModel)
            ? 10
            : 3
      )
    );
    [
      "reference_audio_urls",
      "referenceAudios",
      "referenceAudioUrls",
      "audio_urls",
      "audioUrls",
      "audios"
    ].forEach((key) =>
      trimArrayField(
        nextBody,
        key,
        isImageOnlyModel
          ? 0
          : isThirtyImageAudioProfile(videoParameterModel) ||
              isThirtyImageFullMediaProfile(videoParameterModel)
            ? 10
            : isNineImageReferenceProfile(videoParameterModel)
              ? 3
              : 1
      )
    );

    const resolutionOptions = getReferenceVideoResolutionOptions(videoParameterModel);
    const normalizedResolution = normalizeValue(
      typeof nextBody.resolution === "string" ? nextBody.resolution : ""
    ).toLowerCase();
    if (
      !resolutionOptions.some((option) => option.toLowerCase() === normalizedResolution)
    ) {
      nextBody.resolution = resolutionOptions[0];
    }
  }
  if (
    activePrimary === "video" &&
    normalizeValue(selectedVideoConfig?.tool).toLowerCase() === "happyhorse_video" &&
    isHappyHorseUnifiedModel(videoParameterModel)
  ) {
    const mode = normalizeValue(
      typeof nextBody.mode === "string" ? nextBody.mode : ""
    ).toLowerCase();
    nextBody.mode = ["t2v", "i2v", "first-last-frame", "reference"].includes(mode)
      ? mode
      : "t2v";

    if (nextBody.mode === "i2v") {
      trimArrayField(nextBody, "image_urls", 1);
      nextBody.reference_image_urls = [];
      delete nextBody.aspect_ratio;
    } else if (nextBody.mode === "first-last-frame") {
      trimArrayField(nextBody, "image_urls", 2);
      nextBody.reference_image_urls = [];
      delete nextBody.aspect_ratio;
    } else if (nextBody.mode === "reference") {
      nextBody.image_urls = [];
      trimArrayField(nextBody, "reference_image_urls", 9);
    } else {
      nextBody.image_urls = [];
      nextBody.reference_image_urls = [];
    }

    const duration = Number(nextBody.duration);
    if (
      !Number.isInteger(duration) ||
      !(HAPPYHORSE_DURATION_OPTIONS as readonly string[]).includes(String(duration))
    ) {
      nextBody.duration = 5;
    } else {
      nextBody.duration = duration;
    }

    const resolution = normalizeValue(
      typeof nextBody.resolution === "string" ? nextBody.resolution : ""
    ).toLowerCase();
    if (!(HAPPYHORSE_RESOLUTION_OPTIONS as readonly string[]).includes(resolution)) {
      nextBody.resolution = HAPPYHORSE_RESOLUTION_OPTIONS[0];
    }

    if (nextBody.mode !== "i2v" && nextBody.mode !== "first-last-frame") {
      const aspectRatio = normalizeValue(
        typeof nextBody.aspect_ratio === "string" ? nextBody.aspect_ratio : ""
      );
      if (
        !(HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS as readonly string[]).includes(
          aspectRatio
        )
      ) {
        nextBody.aspect_ratio = HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS[0];
      }
    }
  }
  delete nextBody[REFERENCE_MODE_BINDING.key];

  const selectedProviderId =
    activePrimary === "image"
      ? normalizeValue(selectedImageConfig?.providerId) || normalizeValue(defaultImageProviderId)
      : activePrimary === "video"
        ? normalizeValue(selectedVideoVariant?.providerId) ||
          normalizeValue(selectedVideoConfig?.providerId) ||
          normalizeValue(defaultVideoProviderId)
        : "";

  const selectedCredentialLabel =
    activePrimary === "image"
      ? normalizeValue(selectedImageConfig?.credentialLabel) || normalizeValue(defaultImageCredentialLabel)
      : activePrimary === "video"
        ? normalizeValue(selectedVideoVariant?.credentialLabel) ||
          normalizeValue(selectedVideoConfig?.credentialLabel) ||
          normalizeValue(defaultVideoCredentialLabel)
        : "";

  if (activePrimary === "image") {
    const imageModel = resolveImageSubmitModel(nextBody, selectedImageConfig);
    if (imageModel) {
      nextBody.model = imageModel;
    }
  }

  const selectedPublicRouteAlias =
    (activePrimary === "video" || activePrimary === "image") &&
    normalizeValue(typeof nextBody.model === "string" ? nextBody.model : "").startsWith("msr_")
      ? normalizeValue(typeof nextBody.model === "string" ? nextBody.model : "")
      : "";
  const selectedRouteKey =
    selectedPublicRouteAlias ||
    (activePrimary === "video" ? normalizeValue(selectedVideoVariant?.routeKey) : "") ||
    (ROUTE_KEY_CAPABILITY_BY_PRIMARY[activePrimary]
      ? buildCapabilityRouteKey(ROUTE_KEY_CAPABILITY_BY_PRIMARY[activePrimary], {
          providerId: selectedProviderId,
          credentialLabel: selectedCredentialLabel,
          model: typeof nextBody.model === "string" ? nextBody.model : ""
        })
      : "") ||
    (activePrimary === "image"
      ? normalizeValue(selectedImageConfig?.routeKey) || normalizeValue(selectedImageChoice)
      : activePrimary === "video"
        ? normalizeValue(selectedVideoConfig?.routeKey) || normalizeValue(selectedVideoChoice)
        : "");

  applyField(nextBody, "uploadProviderId", defaultUploadProviderId);
  applyField(nextBody, "uploadCredentialLabel", defaultUploadCredentialLabel);
  applyField(nextBody, "routeKey", selectedRouteKey);

  return nextBody;
}
