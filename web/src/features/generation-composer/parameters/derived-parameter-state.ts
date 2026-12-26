import type { PrimaryTool } from "../../model-scenes/generation-tools";
import { hasGenerationImageReferences } from "../../model-scenes/provider-model-choices";
import { resolveVideoCapabilityProfile, videoCapabilityDurationOptions, videoCapabilityAspectRatioOptions, type V2PublicModelCapabilityContract,
  type V2VideoCapabilityProfile } from "../../model-scenes/model-capability";
import { GENERATION_PROMPT_MAX_LENGTH } from "../../../lib/generation-prompt-limits";
import {
  GROK_FLEXIBLE_DURATION_OPTIONS,
  GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS,
  GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS,
  HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS,
  getReferenceVideoResolutionOptions,
  getSeedanceAspectRatioOptions,
  getSeedanceDurationOptions,
  isReferenceVideoProfile,
  isThirtyImageAudioProfile,
  isThirtyImageFullMediaProfile,
  isFourImageReferenceProfile,
  isImageOnlyReferenceProfile,
  isNineImageReferenceProfile,
  isSeedance2ReferenceVideoUploadDisabled,
  isSeedance2Model,
  getVisibleToolMediaSlotSchemas,
  readBoundFieldValue,
  readBoundStringValue,
  MODEL_BINDING,
  findGenerationPanelField,
  GENERATION_OPTION_FIELD_KEYS,
  normalizeGenerationModeValue,
  isHappyHorseImageToVideoModel,
  isHappyHorseReferenceToVideoModel,
  isHappyHorseUnifiedModel,
  isHappyHorseVideoEditModel,
  isGrokImageReference7DefaultModel,
  isGrokImageReference7FlexibleDurationModel,
  isWan27ImageToVideoModel,
  REFERENCE_MODE_BINDING,
  REFERENCE_MODE_VALUES,
  isSeedance2ModelProfile,
  VIDEO_OPTION_FIELD_KEYS,
  findVideoToolOptionField,
  type GenericGenerationFieldKey,
  type ImageTool,
  type ImageToolSchema,
  type PromptUiConfig,
  type ToolMediaSlotSchema,
  type ToolFieldConfig,
  type VideoTool,
  type VideoToolSchema
} from "../../model-scenes/generation-schema";

type BuildGenerationDerivedStateParams = {
  activePrimary: PrimaryTool;
  activeVideoTool: VideoTool;
  activeImageTool: ImageTool;
  activeVideoProviderId?: string;
  selectedVideoModelValue?: string;
  videoCapability?: V2PublicModelCapabilityContract | null;
  videoCapabilityProfile?: V2VideoCapabilityProfile | null;
  activeImageModeModels?: { t2i: string; i2i: string } | null;
  activeImageReferenceLimit?: number | null;
  payloadObj: Record<string, unknown> | null;
  quickPrompt: string;
  useQuickPrompt?: boolean;
  activeVideoSchema: VideoToolSchema;
  activeImageSchema: ImageToolSchema;
};

export type GenerationDerivedState = {
  modelValue: string;
  isNanoBanana2Tool: boolean;
  isMotionTool: boolean;
  isStoryboardTool: boolean;
  isAvatarTool: boolean;
  isGenerationPanelTool: boolean;
  isCharacterTool: boolean;
  generationType: string;
  isReferenceMode: boolean;
  activePromptConfig: PromptUiConfig;
  showPrompt: boolean;
  activeFieldConfig: ToolFieldConfig;
  durationOptions: string[];
  aspectRatioOptions: string[];
  resolutionOptions: string[];
  qualityOptions: Array<{ value: string; label: string }>;
  videoModeField: "mode" | "generationType" | null;
  videoModeValue: string;
  showModeToggle: boolean;
  isImageToVideo: boolean;
  fieldVisibility: Record<GenericGenerationFieldKey, boolean>;
  toolMediaSlotSchemas: ToolMediaSlotSchema[];
  promptValue: string;
};

function readStringValue(payload: Record<string, unknown> | null, key: string): string {
  if (!payload) return "";
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function readStringArrayValue(payload: Record<string, unknown> | null, key: string): string[] {
  if (!payload) return [];
  const value = payload[key];
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
}

function readBooleanLikeValue(payload: Record<string, unknown> | null, key: string): boolean {
  if (!payload) return false;
  const value = payload[key];
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.trim().toLowerCase() === "true";
  return false;
}

function evaluateGenericFieldPredicate(
  predicate:
    | "model-includes-pro"
    | "grok-text-only-aspect-ratio"
    | "happyhorse-duration-supported"
    | "happyhorse-aspect-ratio-supported"
    | "wan27-aspect-ratio-supported"
    | undefined,
  {
    activePrimary,
    activeVideoTool,
    payloadObj,
    modelValue
  }: {
    activePrimary: PrimaryTool;
    activeVideoTool: VideoTool;
    payloadObj: Record<string, unknown> | null;
    modelValue: string;
  }
): boolean {
  if (!predicate) return true;
  if (predicate === "model-includes-pro") {
    return modelValue.includes("-pro-");
  }
  if (predicate === "happyhorse-duration-supported") {
    return activePrimary !== "video" ||
      activeVideoTool !== "happyhorse_video" ||
      !isHappyHorseVideoEditModel(modelValue);
  }
  if (predicate === "happyhorse-aspect-ratio-supported") {
    return activePrimary !== "video" ||
      activeVideoTool !== "happyhorse_video" ||
      (
        !isHappyHorseImageToVideoModel(modelValue) &&
        !(
          isHappyHorseUnifiedModel(modelValue) &&
          (
            readStringValue(payloadObj, "mode") === "i2v" ||
            readStringValue(payloadObj, "mode") === "first-last-frame"
          )
        ) &&
        !isHappyHorseVideoEditModel(modelValue)
      );
  }
  if (predicate === "wan27-aspect-ratio-supported") {
    return (
      activePrimary !== "video" ||
      activeVideoTool !== "wan27_video" ||
      !isWan27ImageToVideoModel(modelValue)
    );
  }
  if (activePrimary !== "video" || activeVideoTool !== "grok_video") {
    return true;
  }
  const generationType = readStringValue(payloadObj, "generationType");
  const mode = readStringValue(payloadObj, "mode");
  return generationType !== "IMAGE_2_VIDEO" && mode !== "i2v";
}

function buildGenericFieldVisibility(
  activeFieldConfig: ToolFieldConfig,
  {
    activePrimary,
    activeVideoTool,
    payloadObj,
    modelValue,
    isSceneMultiShot = false
  }: {
    activePrimary: PrimaryTool;
    activeVideoTool: VideoTool;
    payloadObj: Record<string, unknown> | null;
    modelValue: string;
    isSceneMultiShot?: boolean;
  }
): Record<GenericGenerationFieldKey, boolean> {
  const visibilityConfig = activeFieldConfig.visibility || {};
  const baseVisibility: Record<GenericGenerationFieldKey, boolean> = {
    duration: Boolean(
      payloadObj &&
      (
        "duration" in payloadObj ||
        Array.isArray(payloadObj.shots) ||
        (activeFieldConfig.durationOptions?.length || 0) > 0
      )
    ),
    aspectRatio: Boolean(activeFieldConfig.aspectRatioBinding),
    videoQuality: Boolean(activeFieldConfig.videoQualityBinding),
    resolution: Boolean(activeFieldConfig.resolutionBinding),
    outputFormat: Boolean(activeFieldConfig.outputFormatBinding),
    quality: Boolean(activeFieldConfig.qualityBinding),
    googleSearch: Boolean(activeFieldConfig.googleSearchBinding),
    grokMode: Boolean(activeFieldConfig.grokModeBinding),
    characterOrientation: Boolean(payloadObj && "character_orientation" in payloadObj),
    nFrames: Boolean(payloadObj && "n_frames" in payloadObj)
  };

  return (Object.keys(baseVisibility) as GenericGenerationFieldKey[]).reduce<Record<GenericGenerationFieldKey, boolean>>(
    (acc, fieldKey) => {
      const config = visibilityConfig[fieldKey];
      const isUnsupportedGrokModeField =
        fieldKey === "grokMode" &&
        activePrimary === "video" &&
        activeVideoTool === "grok_video";
      const isSceneMultiShotPanelField =
        isSceneMultiShot && (fieldKey === "duration" || fieldKey === "aspectRatio");
      acc[fieldKey] =
        !isUnsupportedGrokModeField &&
        !isSceneMultiShotPanelField &&
        Boolean(config?.enabled) &&
        baseVisibility[fieldKey] &&
        evaluateGenericFieldPredicate(config?.predicate, {
          activePrimary,
          activeVideoTool,
          payloadObj,
          modelValue
        });
      return acc;
    },
    {
      duration: false,
      aspectRatio: false,
      videoQuality: false,
      resolution: false,
      outputFormat: false,
      quality: false,
      googleSearch: false,
      grokMode: false,
      characterOrientation: false,
      nFrames: false
    }
  );
}

function resolveResolutionOptions(
  activePrimary: PrimaryTool,
  activeVideoTool: VideoTool,
  activeFieldConfig: ToolFieldConfig,
  modelValue: string
): string[] {
  if (activePrimary === "video" && activeVideoTool === "grok_video") {
    if (isGrokImageReference7DefaultModel(modelValue)) {
      return [...GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS];
    }
  }
  if (
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    isReferenceVideoProfile(modelValue)
  ) {
    return [...getReferenceVideoResolutionOptions(modelValue)];
  }
  return [...(activeFieldConfig.resolutionOptions || ["480p", "720p", "1080p", "1K"])];
}

function resolveDurationOptions(
  activePrimary: PrimaryTool,
  activeVideoTool: VideoTool,
  activeFieldConfig: ToolFieldConfig,
  modelValue: string
): string[] {
  if (activePrimary === "video" && activeVideoTool === "avatar") {
    return [];
  }
  if (activePrimary === "video" && activeVideoTool === "grok_video") {
    if (isGrokImageReference7FlexibleDurationModel(modelValue)) {
      return [...GROK_FLEXIBLE_DURATION_OPTIONS];
    }
  }
  if (activePrimary === "video" && activeVideoTool === "seedance_video") {
    return [...getSeedanceDurationOptions(modelValue)];
  }
  return [...(activeFieldConfig.durationOptions || ["5", "10", "15"])];
}

function resolveOptionsByResolution(
  optionsByResolution: Record<string, readonly string[]> | undefined,
  resolution: string
): string[] {
  if (!optionsByResolution) {
    return [];
  }
  const normalizedResolution = String(resolution || "").trim().toLowerCase();
  const matchedKey = Object.keys(optionsByResolution).find(
    (key) => key.trim().toLowerCase() === normalizedResolution
  );
  return matchedKey ? [...(optionsByResolution[matchedKey] || [])] : [];
}

function resolveAspectRatioOptions(
  activePrimary: PrimaryTool,
  activeVideoTool: VideoTool,
  activeFieldConfig: ToolFieldConfig,
  modelValue: string,
  payloadObj: Record<string, unknown> | null
): string[] {
  if (activePrimary === "image" && payloadObj && "image_size" in payloadObj) {
    return ["1:1", "3:4", "4:3", "9:16", "16:9"];
  }
  if (activePrimary === "image" && activeFieldConfig.aspectRatioOptionsByResolution) {
    const resolution =
      readBoundStringValue(payloadObj, activeFieldConfig.resolutionBinding) ||
      activeFieldConfig.resolutionOptions?.[0] ||
      "";
    const resolutionAspectRatios = resolveOptionsByResolution(
      activeFieldConfig.aspectRatioOptionsByResolution,
      resolution
    );
    if (resolutionAspectRatios.length > 0) {
      return resolutionAspectRatios;
    }
  }
  if (activePrimary === "video" && activeVideoTool === "grok_video") {
    if (isGrokImageReference7DefaultModel(modelValue)) {
      return [...GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS];
    }
  }
  if (activePrimary === "video" && activeVideoTool === "seedance_video") {
    return [...getSeedanceAspectRatioOptions(modelValue)];
  }
  if (
    activePrimary === "video" &&
    activeVideoTool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(modelValue)
  ) {
    return [...HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS];
  }
  return [...(activeFieldConfig.aspectRatioOptions || ["9:16", "16:9"])];
}

export function buildGenerationDerivedState({
  activePrimary,
  activeVideoTool,
  activeImageTool,
  activeVideoProviderId,
  selectedVideoModelValue = "",
  videoCapability = null,
  videoCapabilityProfile = null,
  activeImageModeModels = null,
  activeImageReferenceLimit = null,
  payloadObj,
  quickPrompt,
  useQuickPrompt = false,
  activeVideoSchema,
  activeImageSchema
}: BuildGenerationDerivedStateParams): GenerationDerivedState {
  const modelValue =
    activePrimary === "video"
      ? String(selectedVideoModelValue || "").trim() || readBoundFieldValue(payloadObj, MODEL_BINDING)
      : readBoundFieldValue(payloadObj, MODEL_BINDING);
  const activeFieldConfig: ToolFieldConfig =
    activePrimary === "video" ? activeVideoSchema.fields || {} : activePrimary === "image" ? activeImageSchema.fields || {} : {};

  const isNanoBanana2Tool = activePrimary === "image" && activeImageTool === "image_nano_2";
  const generationPanelSchema = activePrimary === "video" ? activeVideoSchema.generationPanel || null : null;
  const isSceneMultiShot =
    activePrimary === "video" &&
    activeVideoTool === "kling_video" &&
    readBooleanLikeValue(payloadObj, "multi_shots");
  const isMotionTool =
    activePrimary === "video" &&
    Boolean(findVideoToolOptionField(activeVideoSchema, VIDEO_OPTION_FIELD_KEYS.motionOrientation));
  const isStoryboardTool =
    activePrimary === "video" &&
    Boolean(activeVideoSchema.storyboardPanel) &&
    (activeVideoTool !== "kling_video" || isSceneMultiShot);
  const isAvatarTool =
    activePrimary === "video" &&
    Boolean(findVideoToolOptionField(activeVideoSchema, VIDEO_OPTION_FIELD_KEYS.avatarModel));
  const isGenerationPanelTool = activePrimary === "video" && Boolean(generationPanelSchema);
  const isCharacterTool = false;
  const generationTypeField = findGenerationPanelField(generationPanelSchema, GENERATION_OPTION_FIELD_KEYS.type);
  const generationType = normalizeGenerationModeValue(
    readBoundFieldValue(payloadObj, generationTypeField?.binding) || "TEXT_2_VIDEO"
  );
  const activePromptConfig: PromptUiConfig = activePrimary === "video"
    ? activeVideoSchema.prompt
    : activePrimary === "image"
      ? activeImageSchema.prompt
      : { show: false };

  const showPrompt = activePrimary !== "prompt" && activePromptConfig.show && !isSceneMultiShot;
  let resolvedVideoCapability = videoCapabilityProfile;
  if (!resolvedVideoCapability && videoCapability) {
    try { resolvedVideoCapability = resolveVideoCapabilityProfile(videoCapability); }
    catch { resolvedVideoCapability = null; }
  }
  const typedVideoCapability = activePrimary === "video" ? resolvedVideoCapability : null;
  const durationOptions = typedVideoCapability
    ? videoCapabilityDurationOptions(typedVideoCapability)
    : resolveDurationOptions(
        activePrimary,
        activeVideoTool,
        activeFieldConfig,
        modelValue
      );
  const aspectRatioOptions = typedVideoCapability
    ? videoCapabilityAspectRatioOptions(typedVideoCapability, String(payloadObj?.resolution || typedVideoCapability.defaultResolution))
    : resolveAspectRatioOptions(
        activePrimary,
        activeVideoTool,
        activeFieldConfig,
        modelValue,
        payloadObj
      );
  const resolutionOptions = typedVideoCapability
    ? [...typedVideoCapability.resolutionOptions]
    : resolveResolutionOptions(
        activePrimary,
        activeVideoTool,
        activeFieldConfig,
        modelValue
      );
  const qualityOptions = [...(activeFieldConfig.qualityOptions || [])];

  const videoModeField =
    activePrimary === "video" || activePrimary === "image" ? activeFieldConfig.modeField || null : null;
  const videoModeValue = !payloadObj || !videoModeField ? "" : readStringValue(payloadObj, videoModeField);
  const hasSeedance2Frames =
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    isSeedance2Model(modelValue) &&
    readStringArrayValue(payloadObj, "image_urls").length > 0;
  const referenceModeValue =
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    (isSeedance2Model(modelValue) || Boolean(typedVideoCapability))
      ? (() => {
          const explicitMode = readBoundFieldValue(payloadObj, REFERENCE_MODE_BINDING);
          if (explicitMode === REFERENCE_MODE_VALUES.multimodal) {
            return REFERENCE_MODE_VALUES.multimodal;
          }
          if (explicitMode === REFERENCE_MODE_VALUES.frames) {
            return REFERENCE_MODE_VALUES.frames;
          }
          return readStringArrayValue(payloadObj, "reference_image_urls").length > 0 ||
            readStringArrayValue(payloadObj, "reference_video_urls").length > 0 ||
            readStringArrayValue(payloadObj, "reference_audio_urls").length > 0
            ? REFERENCE_MODE_VALUES.multimodal
            : REFERENCE_MODE_VALUES.multimodal;
        })()
      : REFERENCE_MODE_VALUES.multimodal;
  const hasImageReferenceInputs =
    activePrimary === "image" &&
    hasGenerationImageReferences(payloadObj);
  const isGrokDefaultReferenceModel =
    activePrimary === "video" &&
    activeVideoTool === "grok_video" &&
    isGrokImageReference7DefaultModel(modelValue);
  const referenceImageLimit =
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    isReferenceVideoProfile(modelValue)
      ? isNineImageReferenceProfile(modelValue)
        ? 9
        : isThirtyImageAudioProfile(modelValue) || isThirtyImageFullMediaProfile(modelValue)
          ? 30
        : isFourImageReferenceProfile(modelValue)
          ? 4
          : null
      : null;
  const referenceVideoLimit =
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    isReferenceVideoProfile(modelValue) &&
    isThirtyImageFullMediaProfile(modelValue)
      ? 10
      : null;
  const referenceAudioLimit =
    activePrimary === "video" &&
    activeVideoTool === "seedance_video" &&
    isReferenceVideoProfile(modelValue)
      ? isImageOnlyReferenceProfile(modelValue)
        ? null
        : isThirtyImageAudioProfile(modelValue) || isThirtyImageFullMediaProfile(modelValue)
          ? 10
        : isNineImageReferenceProfile(modelValue)
        ? 3
        : isReferenceVideoProfile(modelValue)
          ? 1
          : null
      : null;
  const isHappyHorseAdvancedMode =
    activePrimary === "video" &&
    activeVideoTool === "happyhorse_video" &&
    (
      isHappyHorseReferenceToVideoModel(modelValue) ||
      isHappyHorseVideoEditModel(modelValue)
    );
  const isImageToVideo =
    activePrimary === "image"
      ? hasImageReferenceInputs || (!activeImageModeModels && videoModeValue === "i2i")
      : hasSeedance2Frames
        ? referenceModeValue === REFERENCE_MODE_VALUES.frames
          : videoModeField === "generationType"
          ? videoModeValue === "IMAGE_2_VIDEO"
          : videoModeValue === "i2v" ||
            (
              activeVideoTool === "happyhorse_video" &&
              (isHappyHorseUnifiedModel(modelValue) || Boolean(typedVideoCapability)) &&
              videoModeValue === "first-last-frame"
            );
  const isReferenceMode =
    Boolean(typedVideoCapability && (
      typedVideoCapability.referenceImageLimit > 0 ||
      typedVideoCapability.referenceVideoLimit > 0 ||
      typedVideoCapability.referenceAudioLimit > 0
    )) ||
    (isGenerationPanelTool && generationType === "REFERENCE_2_VIDEO") ||
    (activePrimary === "video" &&
      activeVideoTool === "happyhorse_video" &&
      isHappyHorseUnifiedModel(modelValue) &&
      videoModeValue === "reference") ||
    (activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      isSeedance2Model(modelValue) &&
      referenceModeValue === REFERENCE_MODE_VALUES.multimodal);
  const promptMaxLength =
    activePrimary === "video" || activePrimary === "image"
      ? activePromptConfig.maxLength || GENERATION_PROMPT_MAX_LENGTH
      : activePromptConfig.maxLength;
  const showModeToggle =
    Boolean(videoModeField) &&
    (!typedVideoCapability || typedVideoCapability.referenceModeOptions.some(
      (mode) => mode !== "none")) &&
    (
      (activePrimary === "video" &&
        !(activeVideoTool === "seedance_video" && isSeedance2Model(modelValue)) &&
        !isGrokDefaultReferenceModel &&
        !isHappyHorseAdvancedMode &&
        !isSceneMultiShot &&
        Boolean(activeVideoSchema.ui?.showModeToggle))
    );
  const fieldVisibility = buildGenericFieldVisibility(activeFieldConfig, {
    activePrimary,
    activeVideoTool,
    payloadObj,
    modelValue,
    isSceneMultiShot
  });
  const configuredToolMediaSlotSchemas = getVisibleToolMediaSlotSchemas(
    activePrimary,
    activeImageSchema,
    activeVideoSchema,
    {
      isImageToVideo: isGrokDefaultReferenceModel || (activePrimary === "image" &&
        (Boolean(activeImageModeModels) || Number(activeImageReferenceLimit) > 0)) ? true : isImageToVideo,
      isReferenceMode: isReferenceMode,
      excludeVideoGenerationPanel: true,
      activeVideoTool,
      modelValue,
      videoModeValue,
      referenceModeValue,
      isSceneMultiShot
    }
  ).filter((slot) => {
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      isImageOnlyReferenceProfile(modelValue) &&
      (slot.key === "seedance-reference-videos" || slot.key === "seedance-reference-audios")
    ) {
      return false;
    }
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      isSeedance2ReferenceVideoUploadDisabled(activeVideoProviderId, modelValue) &&
      slot.key === "seedance-reference-videos"
    ) {
      return false;
    }
    return true;
  }).map((slot) => {
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      slot.key === "seedance-reference-images" &&
      referenceImageLimit
    ) {
      return {
        ...slot,
        limit: referenceImageLimit,
        helperText: `Seedance 2.0 参考图片，最多 ${referenceImageLimit} 张。`
      };
    }
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      slot.key === "seedance-reference-videos" &&
      referenceVideoLimit
    ) {
      return {
        ...slot,
        limit: referenceVideoLimit,
        helperText: `Seedance 2.0 参考视频，最多 ${referenceVideoLimit} 个。`
      };
    }
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      slot.key === "seedance-reference-audios" &&
      referenceAudioLimit
    ) {
      return {
        ...slot,
        limit: referenceAudioLimit,
        helperText: `Seedance 2.0 参考音频，最多 ${referenceAudioLimit} 段。`
      };
    }
    if (
      activePrimary === "video" &&
      activeVideoTool === "seedance_video" &&
      slot.key === "seedance-reference-images" &&
      isSeedance2ModelProfile(modelValue)
    ) {
      return {
        ...slot,
        limit: 9,
        helperText: "Seedance 2.0 多模态参考图，最多 9 张。"
      };
    }
    if (isGrokDefaultReferenceModel && slot.key === "image_urls") {
      return {
        ...slot,
        limit: 7
      };
    }
    return slot;
  });
  const typedReferenceLimit = (key: string) => {
    if (!typedVideoCapability) return null;
    if (key.includes("image")) return typedVideoCapability.referenceImageLimit;
    if (key.includes("video")) return typedVideoCapability.referenceVideoLimit;
    if (key.includes("audio")) return typedVideoCapability.referenceAudioLimit;
    return null;
  };
  const typedSeedanceReferenceSlots = typedVideoCapability &&
    activeVideoTool === "seedance_video"
    ? (activeVideoSchema.referenceInputs || [])
        .filter((item) => {
          if (item.key === "seedance-first-last-frames") {
            return referenceModeValue === REFERENCE_MODE_VALUES.frames &&
              typedVideoCapability.referenceImageLimit > 0;
          }
          if (item.key === "seedance-reference-images") {
            return referenceModeValue !== REFERENCE_MODE_VALUES.frames &&
              typedVideoCapability.referenceImageLimit > 0;
          }
          if (item.key === "seedance-reference-videos") {
            return referenceModeValue !== REFERENCE_MODE_VALUES.frames &&
              typedVideoCapability.referenceVideoLimit > 0;
          }
          if (item.key === "seedance-reference-audios") {
            return referenceModeValue !== REFERENCE_MODE_VALUES.frames &&
              typedVideoCapability.referenceAudioLimit > 0;
          }
          return false;
        })
        .map((item): ToolMediaSlotSchema => ({
          key: item.key,
          kind: "multi",
          binding: item.binding,
          label: item.label,
          button: item.button,
          accept: item.accept,
          mode: item.mode,
          libraryType: item.libraryType,
          limit: item.key === "seedance-first-last-frames"
            ? Math.min(2, typedVideoCapability.referenceImageLimit)
            : typedReferenceLimit(item.key) ?? item.limit,
          helperText: undefined,
          maxFileSizeBytes: item.maxFileSizeBytes,
          durationValidation: item.durationValidation
        }))
    : null;
  const typedHappyHorseReferenceSlots = typedVideoCapability &&
    activeVideoTool === "happyhorse_video"
    ? (activeVideoSchema.referenceInputs || [])
        .filter((item) =>
          (videoModeValue === "first-last-frame" && item.key === "happyhorse-image-input") ||
          (videoModeValue === "reference" && item.key === "happyhorse-reference-images"))
        .map((item): ToolMediaSlotSchema => ({ key: item.key, kind: "multi",
          binding: item.binding, label: item.label, button: item.button, accept: item.accept,
          mode: item.mode, libraryType: item.libraryType,
          limit: videoModeValue === "first-last-frame"
            ? Math.min(2, typedVideoCapability.referenceImageLimit)
            : typedVideoCapability.referenceImageLimit,
          helperText: undefined, maxFileSizeBytes: item.maxFileSizeBytes,
          durationValidation: item.durationValidation }))
    : null;
  const toolMediaSlotSchemas = typedSeedanceReferenceSlots
    ? typedSeedanceReferenceSlots
    : typedHappyHorseReferenceSlots
      ? typedHappyHorseReferenceSlots
      : typedVideoCapability
      ? configuredToolMediaSlotSchemas
          .filter((slot) => typedReferenceLimit(slot.key) !== 0)
          .map((slot) => {
            const limit = typedReferenceLimit(slot.key);
            return limit === null ? slot : { ...slot, limit, helperText: undefined };
          })
    : configuredToolMediaSlotSchemas;

  const promptValue =
    useQuickPrompt || !payloadObj
      ? quickPrompt
      : activePrimary === "video"
        ? readBoundStringValue(payloadObj, activeVideoSchema.promptBinding)
        : activePrimary === "image"
          ? readBoundStringValue(payloadObj, activeImageSchema.promptBinding)
          : "";

  const activePromptOverrides: Partial<PromptUiConfig> = {};
  if (typedVideoCapability?.promptMaxLength || promptMaxLength) {
    activePromptOverrides.maxLength = typedVideoCapability?.promptMaxLength || promptMaxLength;
  }
  const resolvedActivePromptConfig =
    Object.keys(activePromptOverrides).length > 0
      ? { ...activePromptConfig, ...activePromptOverrides }
      : activePromptConfig;

  return {
    modelValue,
    isNanoBanana2Tool,
    isMotionTool,
    isStoryboardTool,
    isAvatarTool,
    isGenerationPanelTool,
    isCharacterTool,
    generationType,
    isReferenceMode,
    activePromptConfig: resolvedActivePromptConfig,
    showPrompt,
    activeFieldConfig,
    durationOptions,
    aspectRatioOptions,
    resolutionOptions,
    qualityOptions,
    videoModeField,
    videoModeValue,
    showModeToggle,
    isImageToVideo,
    fieldVisibility,
    toolMediaSlotSchemas,
    promptValue
  };
}
