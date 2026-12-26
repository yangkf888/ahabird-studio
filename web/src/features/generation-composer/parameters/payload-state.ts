import type { PrimaryTool } from "../../model-scenes/generation-tools";
import { hasGenerationImageReferences } from "../../model-scenes/provider-model-choices";
import { changeConfiguredVideoMode, configuredVideoModes, configuredVideoSlots, readConfiguredVideoMode, resolveConfiguredVideoBooleans } from "../../model-scenes/configured-video-ui";
import { resolveDynamicImageCapabilityProfile, resolveImageCapabilityAspectRatioOptions,
  resolveImageCapabilityProfile,
  resolveVideoCapabilityProfile, isVideoCapabilityDurationAllowed, videoCapabilityAspectRatioOptions,
  resolveVideoCapabilityResolution,
  type V2PublicModelCapabilityContract } from "../../model-scenes/model-capability";
import {
  buildDefaultConfig,
  clearBoundStringList,
  findGenerationPanelField,
  GENERATION_OPTION_FIELD_KEYS,
  getImageToolSchema,
  GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS,
  GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS,
  getReferenceVideoResolutionOptions,
  getSeedanceAspectRatioOptions,
  getSeedanceDurationOptions,
  isReferenceVideoProfile,
  isImageOnlyReferenceProfile,
  isSeedance2ReferenceVideoUploadDisabled,
  isSeedance2Model,
  GROK_FLEXIBLE_DURATION_OPTIONS,
  mapImageModelByMode,
  normalizeGenerationModeValue,
  getPayloadVideoMode,
  getVideoToolSchema,
  HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS,
  isHappyHorseImageToVideoModel,
  isHappyHorseReferenceToVideoModel,
  isHappyHorseUnifiedModel,
  isHappyHorseVideoEditModel,
  isFixedTenSecondVideoModel,
  isGrokImageReference7DefaultModel,
  isGrokImageReference7FlexibleDurationModel,
  isVeoReferenceRestrictedModel,
  isWan27ImageToVideoModel,
  isWan27ReferenceToVideoModel,
  isWan27TextToVideoModel,
  isWan27VideoEditModel,
  mapModelByMode,
  readBoundStringValue,
  readBoundFieldValue,
  REFERENCE_MODE_BINDING,
  REFERENCE_MODE_VALUES,
  writeBoundFieldValue,
  writeBoundStringValue,
  type ImageTool,
  type PayloadStringBinding,
  type VideoToolSchema,
  type VideoTool
} from "../../model-scenes/generation-schema";

type BuildConfiguredDefaultPayloadParams = {
  primary: PrimaryTool;
  videoTool: VideoTool;
  videoModel: string;
  videoModelProfile?: string;
  videoProviderId?: string;
  videoCapability?: V2PublicModelCapabilityContract | null;
  imageTool: ImageTool;
  imageModel: string;
  imageModeModels?: { t2i: string; i2i: string } | null;
  imageCapability?: V2PublicModelCapabilityContract | null;
  currentPayload: Record<string, unknown> | null;
  preservePayloadValues?: boolean;
  promptOverride?: string;
};

type ApplyVideoModeChangeParams = {
  payload: Record<string, unknown>;
  selectedValue: string;
  activeVideoTool: VideoTool;
  activeVideoSchema: VideoToolSchema;
  videoModeField: "mode" | "generationType";
};

type ApplyImageModeChangeParams = {
  payload: Record<string, unknown>;
  selectedValue: string;
  activeImageTool: ImageTool;
  selectedImageModel: string;
  imageModeModels?: { t2i: string; i2i: string } | null;
};

type GenerationVideoMode =
  | "t2v"
  | "i2v"
  | "first-last-frame"
  | "reference"
  | "extend";

export type ConfiguredDefaultPayloadState = {
  endpoint: string;
  payload: Record<string, unknown>;
};

export function buildConfiguredDefaultPayload({
  primary,
  videoTool,
  videoModel,
  videoModelProfile = "",
  videoProviderId,
  videoCapability = null,
  imageTool,
  imageModel,
  imageModeModels = null,
  imageCapability = null,
  currentPayload,
  preservePayloadValues = false,
  promptOverride
}: BuildConfiguredDefaultPayloadParams): ConfiguredDefaultPayloadState {
  const cfg = buildDefaultConfig(primary, videoTool, imageTool);
  const nextBody = { ...(cfg.body as Record<string, unknown>) };

  if (preservePayloadValues && currentPayload) {
    mergeCompatiblePayloadValues(nextBody, currentPayload);
  }

  if (primary === "video") {
    const payloadMode = getPayloadVideoMode(currentPayload, videoTool);
    const mode = payloadMode === "extend" ? "t2v" : payloadMode;
    applyVideoDefaults(nextBody, {
      videoTool,
      videoSchema: getVideoToolSchema(videoTool),
      videoModel,
      videoModelProfile,
      videoProviderId,
      videoCapability,
      mode,
      currentPayload,
      clearPrimaryAsset: !preservePayloadValues
    });
    applyTypedVideoCapabilityDefaults(nextBody, videoCapability, currentPayload);
    if (videoCapability) {
      const capability = resolveVideoCapabilityProfile(videoCapability);
      const previous = preservePayloadValues && currentPayload?.model === videoModel ? currentPayload : null;
      const requestedMode = readConfiguredVideoMode(previous, capability);
      const modes = configuredVideoModes(capability);
      const selectedMode = modes.some(option => option.value === requestedMode)
        ? requestedMode : modes[0]?.value || "t2v";
      Object.assign(nextBody, changeConfiguredVideoMode(nextBody, selectedMode));
      for (const slot of configuredVideoSlots(capability, selectedMode)) {
        const key = slot.binding && "key" in slot.binding ? slot.binding.key : null;
        const legacySingleReference = key === "reference_image_urls" && selectedMode === "multimodal" &&
          previous && !Object.hasOwn(previous, key) &&
          readConfiguredVideoMode(previous) === "frames" && !capability.referenceModeOptions.includes("first_frame");
        const references = key ? legacySingleReference ? previous?.image_urls : previous?.[key] : null;
        if (key && Array.isArray(references)) nextBody[key] = [...references];
      }
    }
  }

  if (primary === "image") {
    applyImageDefaults(nextBody, {
      imageTool,
      imageModel,
      imageModeModels,
      imageCapability,
      currentPayload
    });
  }

  if (typeof promptOverride === "string") {
    const promptBinding =
      primary === "video"
        ? getVideoToolSchema(videoTool).promptBinding
        : primary === "image"
          ? getImageToolSchema(imageTool).promptBinding
          : null;
    writeBoundStringValue(nextBody, promptBinding, promptOverride);
  }

  return {
    endpoint: cfg.endpoint,
    payload: nextBody
  };
}

function applyTypedVideoCapabilityDefaults(
  payload: Record<string, unknown>,
  contract: V2PublicModelCapabilityContract | null,
  currentPayload: Record<string, unknown> | null
) {
  if (!contract) return;
  const capability = resolveVideoCapabilityProfile(contract);
  const duration = Number(currentPayload?.durationSeconds ?? currentPayload?.duration);
  const resolution = resolveVideoCapabilityResolution(capability, currentPayload?.resolution);
  const ratio = String(currentPayload?.aspectRatio ?? currentPayload?.aspect_ratio ??
    currentPayload?.ratio ?? "").trim();
  payload.duration = isVideoCapabilityDurationAllowed(capability, duration)
    ? duration : capability.defaultDurationSeconds;
  payload.resolution = resolution ?? capability.defaultResolution;
  const ratioOptions = videoCapabilityAspectRatioOptions(capability, String(payload.resolution));
  payload.aspect_ratio = ratioOptions.includes(ratio) ? ratio
    : ratioOptions.includes(capability.defaultAspectRatio) ? capability.defaultAspectRatio : ratioOptions[0];
  const defaults = resolveConfiguredVideoBooleans(capability);
  payload.generate_audio = defaults.generateAudio;
  payload.watermark = defaults.watermark;
  if (capability.referenceImageLimit === 0) {
    payload.image_urls = [];
    payload.reference_image_urls = [];
  }
  if (capability.referenceVideoLimit === 0) payload.reference_video_urls = [];
  if (capability.referenceAudioLimit === 0) payload.reference_audio_urls = [];
  if (capability.referenceImageLimit === 0 && capability.referenceVideoLimit === 0 &&
    capability.referenceAudioLimit === 0) {
    payload.mode = "t2v";
    payload.seedance_reference_mode = "multimodal";
  }
}

function clonePayloadValue<T>(value: T): T {
  if (typeof value === "undefined") {
    return value;
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function mergeCompatiblePayloadValues(
  target: Record<string, unknown>,
  source: Record<string, unknown>
) {
  Object.entries(source).forEach(([key, value]) => {
    if (!(key in target) || typeof value === "undefined") {
      return;
    }
    target[key] = clonePayloadValue(value);
  });
}

export function supportsReferenceMode(model: string): boolean {
  const normalized = String(model || "").trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return !isVeoReferenceRestrictedModel(normalized);
}

function normalizeVeoGenerationTypeByModel(model: string, generationType: string): string {
  const normalizedGenerationType = normalizeGenerationModeValue(String(generationType || ""));
  if (normalizedGenerationType === "REFERENCE_2_VIDEO" && !supportsReferenceMode(model)) {
    return "TEXT_2_VIDEO";
  }
  return normalizedGenerationType;
}

function resolveVeoModelByGenerationType(model: string): string {
  return model;
}

function sanitizeGrokDuration(value: unknown, parameterProfile?: string): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  if (isGrokImageReference7FlexibleDurationModel(parameterProfile)) {
    const rounded = Math.round(parsed);
    if (rounded < 6) {
      return 6;
    }
    if (rounded > 30) {
      return 30;
    }
    return rounded;
  }
  if (parsed >= 10) {
    return 10;
  }
  return 6;
}

function normalizeDurationToClosestOption(
  value: unknown,
  options: readonly string[]
): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const numericOptions = options
    .map((option) => Number(option))
    .filter((option) => Number.isFinite(option))
    .sort((left, right) => left - right);

  if (numericOptions.length === 0) {
    return null;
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
}

function sanitizeSelectableStringBindingByOptions(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | null | undefined,
  options: readonly string[],
  defaultValue = ""
) {
  if (!binding || options.length === 0) {
    return;
  }

  const currentValue = String(readBoundStringValue(payload, binding) || "").trim();
  const normalizedOptions = options.map((option) => String(option || "").trim());
  const normalizedDefault = normalizedOptions.find(
    (option) => option.toLowerCase() === String(defaultValue || "").trim().toLowerCase()
  ) || normalizedOptions[0] || "";

  if (!currentValue) {
    writeBoundStringValue(payload, binding, normalizedDefault);
    return;
  }

  const matchedOption =
    normalizedOptions.find((option) => option.toLowerCase() === currentValue.toLowerCase()) || "";

  if (!matchedOption) {
    writeBoundStringValue(payload, binding, normalizedDefault);
    return;
  }

  if (matchedOption !== currentValue) {
    writeBoundStringValue(payload, binding, matchedOption);
  }
}

function resolveOptionsByResolution(
  optionsByResolution: Record<string, readonly string[]> | undefined,
  resolution: string,
  fallbackOptions: readonly string[]
): readonly string[] {
  if (!optionsByResolution) {
    return fallbackOptions;
  }
  const normalizedResolution = String(resolution || "").trim().toLowerCase();
  const matchedKey = Object.keys(optionsByResolution).find(
    (key) => key.trim().toLowerCase() === normalizedResolution
  );
  return matchedKey ? optionsByResolution[matchedKey] || [] : fallbackOptions;
}

function resolveVideoDurationOptions(
  videoTool: VideoTool,
  _videoProviderId: string | undefined,
  videoSchema: VideoToolSchema,
  videoModel: string
): readonly string[] {
  if (isFixedTenSecondVideoModel(videoModel)) {
    return ["10"];
  }
  if (videoTool === "grok_video") {
    if (isGrokImageReference7FlexibleDurationModel(videoModel)) {
      return GROK_FLEXIBLE_DURATION_OPTIONS;
    }
  }
  if (videoTool === "seedance_video") {
    return getSeedanceDurationOptions(videoModel);
  }
  return videoSchema.fields?.durationOptions || [];
}

function resolveVideoAspectRatioOptions(
  videoTool: VideoTool,
  videoSchema: VideoToolSchema,
  videoModel: string
): readonly string[] {
  if (videoTool === "grok_video" && isGrokImageReference7DefaultModel(videoModel)) {
    return GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS;
  }
  if (
    videoTool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(videoModel)
  ) {
    return HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS;
  }
  if (videoTool === "seedance_video") {
    return getSeedanceAspectRatioOptions(videoModel);
  }
  if (videoTool === "wan27_video" && isWan27ImageToVideoModel(videoModel)) {
    return [];
  }
  return videoSchema.fields?.aspectRatioOptions || [];
}

function resolveVideoResolutionOptions(
  videoTool: VideoTool,
  videoSchema: VideoToolSchema,
  videoModel: string
): readonly string[] {
  if (videoTool === "grok_video" && isGrokImageReference7DefaultModel(videoModel)) {
    return GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS;
  }
  if (
    videoTool === "seedance_video" &&
    isReferenceVideoProfile(videoModel)
  ) {
    return getReferenceVideoResolutionOptions(videoModel);
  }
  return videoSchema.fields?.resolutionOptions || [];
}

function sanitizeDurationByOptions(
  payload: Record<string, unknown>,
  durationOptions: readonly string[]
) {
  const normalizedDuration = normalizeDurationToClosestOption(payload.duration, durationOptions);
  if (normalizedDuration === null) {
    return;
  }
  payload.duration = normalizedDuration;
}

function isPublicVideoParameterProfile(model: unknown): boolean {
  return String(model || "").trim().toLowerCase().startsWith("vp_");
}

function stripUnsupportedGrokModeFields(payload: Record<string, unknown>) {
  delete payload.grok_mode;
  delete payload.grokMode;
}

function clearSeedance2OnlyFields(payload: Record<string, unknown>) {
  delete payload.reference_image_urls;
  delete payload.reference_video_urls;
  delete payload.reference_audio_urls;
  delete payload[REFERENCE_MODE_BINDING.key];
  delete payload.return_last_frame;
  delete payload.web_search;
}

function clearUnsupportedReferenceVideoFields(payload: Record<string, unknown>) {
  delete payload.fixed_lens;
  delete payload.generate_audio;
  delete payload.return_last_frame;
  delete payload.web_search;
}

function clearSeedanceFrameInputs(payload: Record<string, unknown>) {
  payload.image_urls = [];
}

export function applyReferenceModeChange(
  payload: Record<string, unknown>,
  nextValue: string
) {
  payload[REFERENCE_MODE_BINDING.key] = nextValue;
  if (nextValue === REFERENCE_MODE_VALUES.multimodal) {
    clearSeedanceFrameInputs(payload);
    return;
  }
  payload.reference_image_urls = [];
  payload.reference_video_urls = [];
  payload.reference_audio_urls = [];
}

export function applySceneShotModeChange(
  payload: Record<string, unknown>,
  nextValue: string
) {
  const isMultiShot = String(nextValue || "").trim().toLowerCase() === "true";
  payload.multi_shots = isMultiShot;
  payload.sound = true;

  if (!isMultiShot) {
    return;
  }

  payload.mode = "t2v";
  if (Array.isArray(payload.image_urls)) {
    payload.image_urls = payload.image_urls
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean)
      .slice(0, 1);
  } else {
    payload.image_urls = [];
  }
  if (!Array.isArray(payload.multi_prompt) || payload.multi_prompt.length === 0) {
    payload.multi_prompt = [
      { prompt: "", duration: 3 },
      { prompt: "", duration: 2 }
    ];
  }
}

function applyImageDefaults(
  payload: Record<string, unknown>,
  {
    imageTool,
    imageModel,
    imageModeModels = null,
    imageCapability = null,
    currentPayload = null
  }: {
    imageTool: ImageTool;
    imageModel: string;
    imageModeModels?: { t2i: string; i2i: string } | null;
    imageCapability?: V2PublicModelCapabilityContract | null;
    currentPayload?: Record<string, unknown> | null;
  }
) {
  const imageSchema = getImageToolSchema(imageTool);
  const dynamicCapability = imageCapability?.schema.inputContractVersion === "image.v2"
    ? resolveDynamicImageCapabilityProfile(imageCapability)
    : null;
  const capability = imageCapability?.schema.inputContractVersion === "image.v1"
    ? resolveImageCapabilityProfile(imageCapability)
    : null;
  const modeField = imageSchema.fields?.modeField || null;
  const currentMode =
    modeField && typeof payload[modeField] === "string" ? String(payload[modeField]).trim() : "";
  const usesAutomaticImageMode = Boolean(imageModeModels) ||
    (imageTool === "image_gpt_image_2" && !imageSchema.ui?.showModeToggle);
  const resolvedMode = usesAutomaticImageMode
    ? (hasGenerationImageReferences(payload) ? "i2i" : "t2i")
    : (currentMode === "i2i" ? "i2i" : "t2i");

  if (modeField) {
    payload[modeField] = resolvedMode;
  }

  if (imageModel && typeof payload.model === "string") {
    payload.model = imageModeModels
      ? (resolvedMode === "i2i" ? imageModeModels.i2i : imageModeModels.t2i)
      : mapImageModelByMode(imageModel, resolvedMode);
  }

  sanitizeSelectableStringBindingByOptions(
    payload,
    imageSchema.fields?.resolutionBinding,
    capability?.resolutionOptions || imageSchema.fields?.resolutionOptions || [],
    capability?.defaultResolution
  );

  const selectedResolution = readBoundStringValue(payload, imageSchema.fields?.resolutionBinding);
  const aspectRatioOptions = capability
    ? resolveImageCapabilityAspectRatioOptions(capability, selectedResolution)
    : resolveOptionsByResolution(imageSchema.fields?.aspectRatioOptionsByResolution,
        selectedResolution, imageSchema.fields?.aspectRatioOptions || []);
  sanitizeSelectableStringBindingByOptions(
    payload,
    imageSchema.fields?.aspectRatioBinding,
    aspectRatioOptions,
    capability?.defaultAspectRatio
  );

  if (capability) {
    // Some older image tools have no resolution binding; the public contract still requires it.
    if (!imageSchema.fields?.resolutionBinding) {
      const requested = String(currentPayload?.resolution ?? payload.resolution ?? "");
      payload.resolution = capability.resolutionOptions.includes(requested)
        ? requested : capability.defaultResolution;
    }
    if (!imageSchema.fields?.outputFormatBinding) {
      const output = String(currentPayload?.output_format ?? currentPayload?.outputFormat ?? "");
      payload.output_format = capability.outputFormatOptions.includes(output) ? output : capability.defaultOutputFormat;
    }
    sanitizeSelectableStringBindingByOptions(payload, imageSchema.fields?.outputFormatBinding,
      capability.outputFormatOptions, capability.defaultOutputFormat);
    const referenceBinding = imageSchema.referenceUploadBinding;
    if (referenceBinding && "key" in referenceBinding) {
      const references = payload[referenceBinding.key];
      payload[referenceBinding.key] = Array.isArray(references)
        ? references.slice(0, capability.referenceImageLimit)
        : [];
    }
  }

  if (dynamicCapability) {
    payload.width = Number.isSafeInteger(payload.width) ? payload.width
      : dynamicCapability.width.defaultValue;
    payload.height = Number.isSafeInteger(payload.height) ? payload.height
      : dynamicCapability.height.defaultValue;
    const quality = String(currentPayload?.quality || payload.quality || "");
    payload.quality = dynamicCapability.qualityOptions.includes(quality)
      ? quality : dynamicCapability.defaultQuality;
    const output = String(currentPayload?.output_format || currentPayload?.outputFormat ||
      payload.output_format || payload.outputFormat || "").toLowerCase();
    payload.output_format = dynamicCapability.outputFormatOptions.includes(output)
      ? output : dynamicCapability.defaultOutputFormat;
    delete payload.outputFormat;
    delete payload.aspect_ratio;
    delete payload.aspectRatio;
    delete payload.resolution;
    const referenceBinding = imageSchema.referenceUploadBinding;
    if (referenceBinding && "key" in referenceBinding) {
      const references = payload[referenceBinding.key];
      payload[referenceBinding.key] = Array.isArray(references)
        ? references.slice(0, dynamicCapability.referenceImageLimit)
        : [];
    }
    return;
  }

  sanitizeSelectableStringBindingByOptions(
    payload,
    imageSchema.fields?.qualityBinding,
    imageSchema.fields?.qualityOptions?.map((option) => option.value) || []
  );

  if (resolvedMode !== "i2i") {
    delete payload.image_urls;
    return;
  }

  if (!Array.isArray(payload.image_urls)) {
    payload.image_urls = [];
  }
}

export function applyImageModeChange({
  payload,
  selectedValue,
  activeImageTool,
  selectedImageModel,
  imageModeModels = null
}: ApplyImageModeChangeParams) {
  const activeImageSchema = getImageToolSchema(activeImageTool);
  if (activeImageSchema.fields?.modeField) {
    payload[activeImageSchema.fields.modeField] = selectedValue;
  }

  if (typeof payload.model === "string" && selectedImageModel) {
    payload.model = imageModeModels
      ? (selectedValue === "i2i" ? imageModeModels.i2i : imageModeModels.t2i)
      : mapImageModelByMode(selectedImageModel, selectedValue === "i2i" ? "i2i" : "t2i");
  }

  if (selectedValue !== "i2i") {
    payload.image_urls = [];
    return;
  }

  if (!Array.isArray(payload.image_urls)) {
    payload.image_urls = [];
  }
}

export function applyVideoModeChange({
  payload,
  selectedValue,
  activeVideoTool,
  activeVideoSchema,
  videoModeField
}: ApplyVideoModeChangeParams) {
  const isNewI2V =
    selectedValue === "IMAGE_2_VIDEO" ||
    selectedValue === "i2v" ||
    selectedValue === "first-last-frame";
  payload[videoModeField] = selectedValue;

  if (typeof payload.model === "string") {
    const mappedModel = mapModelByMode(payload.model, isNewI2V ? "i2v" : "t2v");
    payload.model = mappedModel;

    if (mappedModel.includes("-pro-")) {
      payload.size = isNewI2V ? "standard" : "high";
    } else if ("size" in payload) {
      delete payload.size;
    }
  }

  if (activeVideoTool === "grok_video") {
    if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
      payload.aspect_ratio = "2:3";
    }
  }

  if (activeVideoTool === "happyhorse_video") {
    if (isNewI2V) {
      delete payload.aspect_ratio;
    } else if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
      payload.aspect_ratio = "16:9";
    }
    if (selectedValue === "reference") {
      payload.image_urls = [];
    } else {
      payload.reference_image_urls = [];
    }
  }

  writeBoundStringValue(payload, activeVideoSchema.primaryAssetBinding, "");
  clearBoundStringList(payload, activeVideoSchema.referenceUploadBinding);
}

export function applyGenerationTypeChange(
  payload: Record<string, unknown>,
  nextValue: string,
  activeVideoSchema: VideoToolSchema
) {
  const generationPanel = activeVideoSchema.generationPanel;
  const modelField = findGenerationPanelField(generationPanel, GENERATION_OPTION_FIELD_KEYS.model);
  const currentModel =
    (modelField?.binding
      ? readBoundFieldValue(payload, modelField.binding)
      : String(payload.model || "").trim()) || "";
  const normalizedNextValue = normalizeVeoGenerationTypeByModel(currentModel, nextValue);
  const generationTypeField = findGenerationPanelField(generationPanel, GENERATION_OPTION_FIELD_KEYS.type);
  writeBoundFieldValue(payload, generationTypeField?.binding, normalizedNextValue);

  const nextModel = resolveVeoModelByGenerationType(currentModel);
  if (nextModel && nextModel !== currentModel) {
    if (modelField?.binding) {
      writeBoundFieldValue(payload, modelField.binding, nextModel);
    } else {
      payload.model = nextModel;
    }
  }

  writeBoundStringValue(payload, activeVideoSchema.primaryAssetBinding, "");
  writeBoundStringValue(payload, activeVideoSchema.secondaryAssetBinding, "");
  clearBoundStringList(payload, activeVideoSchema.referenceUploadBinding);
}

function applyVideoDefaults(
  payload: Record<string, unknown>,
  {
    videoTool,
    videoSchema,
    videoModel,
    videoModelProfile = "",
    videoProviderId,
    videoCapability,
    mode,
    currentPayload,
    clearPrimaryAsset = true
  }: {
    videoTool: VideoTool;
    videoSchema: VideoToolSchema;
    videoModel: string;
    videoModelProfile?: string;
    videoProviderId?: string;
    videoCapability?: V2PublicModelCapabilityContract | null;
    mode: GenerationVideoMode;
    currentPayload?: Record<string, unknown> | null;
    clearPrimaryAsset?: boolean;
  }
) {
  const modeField = videoSchema.fields?.modeField || null;
  let typedVideoCapability = null;
  if (videoCapability) {
    try { typedVideoCapability = resolveVideoCapabilityProfile(videoCapability); }
    catch { typedVideoCapability = null; }
  }
  const supportsModeToggle = modeField === "mode" || modeField === "generationType";
  const getSelectedParameterModel = () => String(videoModelProfile || videoModel || payload.model || "").trim();
  const getParameterModel = () => String(videoModelProfile || payload.model || videoModel || "").trim();
  const isHappyHorseAdvancedModel =
    videoTool === "happyhorse_video" &&
    (
      isHappyHorseReferenceToVideoModel(getSelectedParameterModel()) ||
      isHappyHorseVideoEditModel(getSelectedParameterModel())
    );
  const resolvedGenerationMode =
    isHappyHorseAdvancedModel || mode === "extend" ? "t2v" : mode;
  const resolvedCreateMode: "t2v" | "i2v" =
    resolvedGenerationMode === "i2v" || resolvedGenerationMode === "first-last-frame"
      ? "i2v"
      : "t2v";
  const preservedVeoGenerationType =
    videoTool === "veo_video"
      ? normalizeGenerationModeValue(String(currentPayload?.generationType || ""))
      : "";

  if (videoModel && typeof payload.model === "string") {
    payload.model = supportsModeToggle ? mapModelByMode(videoModel, resolvedCreateMode) : videoModel;
    if (videoTool === "veo_video") {
      const generationType = String(payload.generationType || "TEXT_2_VIDEO");
      const parameterModel = getSelectedParameterModel();
      payload.model = videoModelProfile
        ? String(payload.model || "")
        : resolveVeoModelByGenerationType(String(payload.model || ""));
      if (
        videoModelProfile &&
        !supportsReferenceMode(parameterModel) &&
        normalizeGenerationModeValue(generationType) === "REFERENCE_2_VIDEO"
      ) {
        payload.generationType = "TEXT_2_VIDEO";
      }
      if (
        preservedVeoGenerationType === "FIRST_AND_LAST_FRAMES_2_VIDEO" &&
        Array.isArray(currentPayload?.video_urls)
      ) {
        payload.video_urls = [...currentPayload.video_urls];
      }
      if (
        preservedVeoGenerationType === "REFERENCE_2_VIDEO" &&
        Array.isArray(currentPayload?.image_urls)
      ) {
        payload.image_urls = [...currentPayload.image_urls];
      }
    }
  }

  if (supportsModeToggle && typeof payload.mode === "string") {
    payload.mode = resolvedGenerationMode;
  }

  if (
    videoTool === "seedance_video" &&
    isSeedance2Model(getParameterModel()) &&
    typeof currentPayload?.[REFERENCE_MODE_BINDING.key] === "string"
  ) {
    payload[REFERENCE_MODE_BINDING.key] = String(currentPayload[REFERENCE_MODE_BINDING.key]);
  }

  if (supportsModeToggle && typeof payload.generationType === "string") {
    const nextGenerationType =
      videoTool === "veo_video"
        ? normalizeVeoGenerationTypeByModel(
            getSelectedParameterModel(),
            preservedVeoGenerationType ||
              (resolvedGenerationMode === "i2v" ? "IMAGE_2_VIDEO" : "TEXT_2_VIDEO")
          )
        :
      preservedVeoGenerationType ||
      (resolvedGenerationMode === "i2v" ? "IMAGE_2_VIDEO" : "TEXT_2_VIDEO");
    payload.generationType = nextGenerationType;
    if (
      videoTool === "veo_video" &&
      preservedVeoGenerationType === "REFERENCE_2_VIDEO" &&
      nextGenerationType !== "REFERENCE_2_VIDEO"
    ) {
      clearBoundStringList(payload, videoSchema.referenceUploadBinding);
    }
  }

  if (supportsModeToggle && videoModel.includes("-pro-")) {
    payload.size = resolvedGenerationMode === "i2v" ? "standard" : "high";
  } else if ("size" in payload) {
    delete payload.size;
  }

  if (videoTool === "happyhorse_video") {
    const parameterModel = getParameterModel();
    const isUnifiedModel = isHappyHorseUnifiedModel(parameterModel) || Boolean(
      typedVideoCapability && (
        typedVideoCapability.referenceModeOptions.includes("first_last_frame") ||
        typedVideoCapability.referenceModeOptions.includes("multimodal")
      )
    );
    const happyHorseMode = String(payload.mode || "").trim().toLowerCase();
    const isUnifiedFrameMode =
      isUnifiedModel &&
      (happyHorseMode === "i2v" || happyHorseMode === "first-last-frame");
    if (
      !isHappyHorseImageToVideoModel(parameterModel) &&
      !isUnifiedFrameMode
    ) {
      payload.image_urls = [];
    } else if (
      isUnifiedModel &&
      happyHorseMode === "first-last-frame" &&
      Array.isArray(payload.image_urls)
    ) {
      payload.image_urls = payload.image_urls.slice(0, 2);
    }
    if (
      !isHappyHorseReferenceToVideoModel(parameterModel) &&
      !isHappyHorseVideoEditModel(parameterModel) &&
      !(isUnifiedModel && happyHorseMode === "reference")
    ) {
      payload.reference_image_urls = [];
    }
    if (isHappyHorseVideoEditModel(parameterModel)) {
      payload.mode = "t2v";
      delete payload.duration;
      delete payload.aspect_ratio;
      payload.audio_setting = String(payload.audio_setting || "").trim() || "auto";
    } else {
      payload.video_url = "";
      delete payload.audio_setting;
      if (
        isHappyHorseImageToVideoModel(parameterModel) ||
        isUnifiedFrameMode
      ) {
        delete payload.aspect_ratio;
      } else if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
        payload.aspect_ratio = "16:9";
      }
    }
  }

  if (videoTool === "wan27_video") {
    const parameterModel = getParameterModel();
    payload.mode = isWan27ImageToVideoModel(parameterModel) ? "i2v" : "t2v";

    if (isWan27TextToVideoModel(parameterModel)) {
      payload.image_url = "";
      payload.image_urls = [];
      payload.video_url = "";
      payload.reference_image_urls = [];
      payload.reference_video_urls = [];
      payload.reference_audio_urls = [];
      payload.audio_setting = "auto";
      if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
        payload.aspect_ratio = "16:9";
      }
    } else if (isWan27ImageToVideoModel(parameterModel)) {
      payload.image_url = "";
      payload.reference_image_urls = [];
      payload.reference_video_urls = [];
      payload.reference_audio_urls = [];
      payload.audio_url = "";
      payload.audio_setting = "auto";
      delete payload.aspect_ratio;
    } else if (isWan27ReferenceToVideoModel(parameterModel)) {
      payload.image_urls = [];
      payload.video_url = "";
      payload.audio_url = "";
      payload.audio_setting = "auto";
      if (!Array.isArray(payload.reference_image_urls)) {
        payload.reference_image_urls = [];
      }
      if (!Array.isArray(payload.reference_video_urls)) {
        payload.reference_video_urls = [];
      }
      if (!Array.isArray(payload.reference_audio_urls)) {
        payload.reference_audio_urls = [];
      }
      if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
        payload.aspect_ratio = "16:9";
      }
    } else if (isWan27VideoEditModel(parameterModel)) {
      payload.image_url = "";
      payload.image_urls = [];
      payload.reference_video_urls = [];
      payload.reference_audio_urls = [];
      payload.audio_url = "";
      if (!Array.isArray(payload.reference_image_urls)) {
        payload.reference_image_urls = [];
      }
      payload.audio_setting = String(payload.audio_setting || "").trim() || "auto";
      if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
        payload.aspect_ratio = "16:9";
      }
    }
  }

  if (videoTool === "grok_video") {
    const parameterModel = getParameterModel();
    const usesNormalGrokMode =
      (
        isPublicVideoParameterProfile(parameterModel) &&
        isGrokImageReference7FlexibleDurationModel(parameterModel)
      );
    if (isGrokImageReference7DefaultModel(parameterModel)) {
      stripUnsupportedGrokModeFields(payload);
    }
    if (usesNormalGrokMode && !isGrokImageReference7DefaultModel(parameterModel)) {
      payload.grok_mode = "normal";
      delete payload.grokMode;
    }
    const sanitizedDuration = sanitizeGrokDuration(payload.duration, parameterModel);
    if (sanitizedDuration !== null) {
      payload.duration = sanitizedDuration;
    }
    if (typeof payload.aspect_ratio !== "string" || !payload.aspect_ratio.trim()) {
      payload.aspect_ratio = "2:3";
    }
  }

  if (videoTool === "kling_video") {
    payload.sound = true;
  }

  sanitizeSelectableStringBindingByOptions(
    payload,
    videoSchema.fields?.aspectRatioBinding,
    resolveVideoAspectRatioOptions(
      videoTool,
      videoSchema,
      getParameterModel()
    )
  );

  sanitizeSelectableStringBindingByOptions(
    payload,
    videoSchema.fields?.resolutionBinding,
    resolveVideoResolutionOptions(
      videoTool,
      videoSchema,
      getParameterModel()
    )
  );

  sanitizeDurationByOptions(
    payload,
    resolveVideoDurationOptions(videoTool, videoProviderId, videoSchema, getParameterModel())
  );

  if (videoTool === "seedance_video") {
    const parameterModel = getParameterModel();
    if (isSeedance2Model(parameterModel)) {
      const usesReferenceProfile =
        isReferenceVideoProfile(parameterModel);
      const currentModelIsSeedance2 =
        isSeedance2Model(String(currentPayload?.model || "")) ||
        isSeedance2Model(videoModelProfile);
      const currentGenerateAudio = String(currentPayload?.generate_audio ?? "").trim().toLowerCase();
      const preservedReferenceImageUrls = Array.isArray(currentPayload?.reference_image_urls)
        ? [...currentPayload.reference_image_urls]
        : [];
      const preservedReferenceVideoUrls = Array.isArray(currentPayload?.reference_video_urls)
        ? [...currentPayload.reference_video_urls]
        : [];
      const preservedReferenceAudioUrls = Array.isArray(currentPayload?.reference_audio_urls)
        ? [...currentPayload.reference_audio_urls]
        : [];
      payload.reference_image_urls = Array.isArray(payload.reference_image_urls)
        ? payload.reference_image_urls
        : preservedReferenceImageUrls;
      payload.reference_video_urls = Array.isArray(payload.reference_video_urls)
        ? payload.reference_video_urls
        : preservedReferenceVideoUrls;
      payload.reference_audio_urls = Array.isArray(payload.reference_audio_urls)
        ? payload.reference_audio_urls
        : preservedReferenceAudioUrls;
      if (
        isSeedance2ReferenceVideoUploadDisabled(
          videoProviderId,
          parameterModel
        )
      ) {
        payload.reference_video_urls = [];
      }
      if (isImageOnlyReferenceProfile(parameterModel)) {
        payload.reference_video_urls = [];
        payload.reference_audio_urls = [];
        ["referenceVideos", "referenceVideoUrls", "videoUrls", "videos"].forEach(
          (key) => delete payload[key]
        );
        ["referenceAudios", "referenceAudioUrls", "audioUrls", "audios"].forEach(
          (key) => delete payload[key]
        );
        delete payload.video_url;
        delete payload.audio_url;
      }
      if (usesReferenceProfile) {
        clearUnsupportedReferenceVideoFields(payload);
      } else if (!currentModelIsSeedance2) {
        payload.generate_audio = "true";
      } else if (currentGenerateAudio === "true") {
        payload.generate_audio = "true";
      } else {
        payload.generate_audio = "true";
      }
      if (!usesReferenceProfile && typeof payload.return_last_frame !== "boolean") {
        payload.return_last_frame = false;
      }
      if (!usesReferenceProfile) {
        payload.web_search = false;
      }
      const referenceMode = String(payload[REFERENCE_MODE_BINDING.key] || "").trim();
      if (referenceMode === REFERENCE_MODE_VALUES.multimodal) {
        clearSeedanceFrameInputs(payload);
      } else if (referenceMode === REFERENCE_MODE_VALUES.frames) {
        payload.reference_image_urls = [];
        payload.reference_video_urls = [];
        payload.reference_audio_urls = [];
      }
      delete payload.fixed_lens;
    } else {
      clearSeedance2OnlyFields(payload);
    }
  }

  if (clearPrimaryAsset) {
    writeBoundStringValue(payload, videoSchema.primaryAssetBinding, "");
  }
}

export function parsePayload(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
