import { isVideoGenerationTool } from "../../model-scenes/generation-models";
import {
  findGenerationPanelField,
  GENERATION_OPTION_FIELD_KEYS,
  getImageToolSchema,
  getVideoToolSchema,
  getVisibleToolMediaSlotSchemas,
  isHappyHorseImageToVideoModel,
  isHappyHorseReferenceToVideoModel,
  isHappyHorseUnifiedModel,
  isHappyHorseVideoEditModel,
  isGrokImageReference7DefaultModel,
  isWan27ImageToVideoModel,
  isWan27ReferenceToVideoModel,
  isWan27TextToVideoModel,
  isWan27VideoEditModel,
  isReferenceVideoProfile,
  isThirtyImageAudioProfile,
  isThirtyImageFullMediaProfile,
  isFourImageReferenceProfile,
  isImageOnlyReferenceProfile,
  isNineImageReferenceProfile,
  isSeedance2Model,
  isSeedance2ReferenceVideoUploadDisabled,
  matchesToolVisibility,
  readBoundFieldValue,
  readBoundStringList,
  REFERENCE_MODE_BINDING,
  REFERENCE_MODE_VALUES,
  VIDEO_MODEL_PARAMETER_PROFILES,
  writeBoundFieldValue,
  writeBoundStringValue,
  type GenerationModeMediaSchema,
  type GenerationPanelSchema,
  type PayloadStringBinding,
  type PayloadStringListBinding,
  type ToolMediaSlotSchema,
  type VideoTool,
  type VideoToolSchema
} from "../../model-scenes/generation-schema";

type ReferenceMediaInput = {
  referenceImages?: string[];
  referenceVideoUrls?: string[];
  referenceAudioUrls?: string[];
  modelProfile?: string;
};

type BuildVideoPayloadParams = ReferenceMediaInput & {
  submitBody: Record<string, unknown> | null;
  targetTool: string;
  prompt: string;
};

type ReferenceMediaLists = {
  referenceImages: string[];
  referenceVideoUrls: string[];
  referenceAudioUrls: string[];
};

const FALLBACK_IMAGE_TOOL = "image_nano";
const FALLBACK_VIDEO_TOOL: VideoTool = "sora_series";

function normalizeStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
}

function normalizeMediaList(values: string[] | undefined): string[] {
  return (values || []).map((item) => String(item || "").trim()).filter(Boolean);
}

function resolvePayloadParameterModel(
  payload: Record<string, unknown>,
  modelProfile: string | null | undefined
) {
  return String(modelProfile || payload.model || "").trim();
}

function resolveVideoTool(value: string): VideoTool {
  return isVideoGenerationTool(value) ? value : FALLBACK_VIDEO_TOOL;
}

function isReferenceVideoUnsupportedPayload(
  targetTool: VideoTool,
  payload: Record<string, unknown>,
  modelProfile?: string
) {
  return (
    targetTool === "seedance_video" &&
    isSeedance2ReferenceVideoUploadDisabled(undefined, resolvePayloadParameterModel(payload, modelProfile))
  );
}

function applyProviderSpecificMediaSlots(
  slots: ToolMediaSlotSchema[],
  targetTool: VideoTool,
  payload: Record<string, unknown>,
  modelProfile?: string
) {
  const modelValue = resolvePayloadParameterModel(payload, modelProfile);
  const shouldHideReferenceVideos = isReferenceVideoUnsupportedPayload(targetTool, payload, modelProfile);
  const shouldHideReferenceAudios = isImageOnlyReferenceProfile(modelValue);
  const seedanceStandardImageLimit =
    targetTool === "seedance_video" &&
    modelValue.toLowerCase() === VIDEO_MODEL_PARAMETER_PROFILES.videoReferenceV2Standard
      ? 9
      : null;
  const referenceImageLimit = isNineImageReferenceProfile(modelValue)
    ? 9
    : isThirtyImageAudioProfile(modelValue) || isThirtyImageFullMediaProfile(modelValue)
      ? 30
    : isFourImageReferenceProfile(modelValue)
      ? 4
      : null;
  const referenceVideoLimit = isThirtyImageFullMediaProfile(modelValue) ? 10 : null;
  const referenceAudioLimit = isImageOnlyReferenceProfile(modelValue)
    ? null
    : isThirtyImageAudioProfile(modelValue) || isThirtyImageFullMediaProfile(modelValue)
      ? 10
    : isReferenceVideoProfile(modelValue)
    ? isNineImageReferenceProfile(modelValue)
      ? 3
      : 1
    : null;

  if (
    !shouldHideReferenceVideos &&
    !shouldHideReferenceAudios &&
    !referenceImageLimit &&
    !referenceVideoLimit &&
    !referenceAudioLimit &&
    !seedanceStandardImageLimit
  ) {
    return slots;
  }

  return slots
    .filter(
      (slot) =>
        !(shouldHideReferenceVideos && slot.key === "seedance-reference-videos") &&
        !(shouldHideReferenceAudios && slot.key === "seedance-reference-audios")
    )
    .map((slot) =>
      seedanceStandardImageLimit && slot.key === "seedance-reference-images"
          ? {
              ...slot,
              limit: seedanceStandardImageLimit,
              helperText: "Seedance 2.0 参考图片，最多 9 张。"
            }
        : referenceImageLimit && slot.key === "seedance-reference-images"
          ? {
              ...slot,
              limit: referenceImageLimit,
              helperText: `Seedance 2.0 参考图片，最多 ${referenceImageLimit} 张。`
            }
        : referenceVideoLimit && slot.key === "seedance-reference-videos"
          ? {
              ...slot,
              limit: referenceVideoLimit,
              helperText: `Seedance 2.0 参考视频，最多 ${referenceVideoLimit} 个。`
            }
        : referenceAudioLimit && slot.key === "seedance-reference-audios"
          ? {
              ...slot,
              limit: referenceAudioLimit,
              helperText: `Seedance 2.0 参考音频，最多 ${referenceAudioLimit} 段。`
            }
        : slot
    );
}

function clearProviderSpecificUnsupportedMedia(
  payload: Record<string, unknown>,
  targetTool: VideoTool,
  modelProfile?: string
) {
  const isImageOnly = isImageOnlyReferenceProfile(
    resolvePayloadParameterModel(payload, modelProfile)
  );

  if (isReferenceVideoUnsupportedPayload(targetTool, payload, modelProfile)) {
    payload.reference_video_urls = [];
    delete payload.video_url;
    delete payload.video_urls;
    ["referenceVideos", "referenceVideoUrls", "videoUrls", "videos"].forEach(
      (key) => delete payload[key]
    );
  }

  if (isImageOnly) {
    payload.reference_audio_urls = [];
    ["referenceAudios", "referenceAudioUrls", "audioUrls", "audios"].forEach(
      (key) => delete payload[key]
    );
    delete payload.audio_url;
    delete payload.audio_urls;
  }
}

function clearProviderSpecificUnsupportedFields(
  payload: Record<string, unknown>,
  targetTool: VideoTool,
  modelProfile?: string
) {
  const modelValue = resolvePayloadParameterModel(payload, modelProfile);
  if (targetTool === "grok_video" && isGrokImageReference7DefaultModel(modelValue)) {
    delete payload.grok_mode;
    delete payload.grokMode;
  }
}

function normalizeGenerationType(value: unknown) {
  const normalized = String(value || "").trim();
  if (normalized === "IMAGE_2_VIDEO") {
    return "FIRST_AND_LAST_FRAMES_2_VIDEO";
  }
  return normalized;
}

function isPayloadStringListBinding(
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
): binding is PayloadStringListBinding {
  return Boolean(binding && "key" in binding && !("read" in binding));
}

function bindingIdentity(binding: PayloadStringBinding | PayloadStringListBinding) {
  if (isPayloadStringListBinding(binding)) {
    return `list:${binding.key}`;
  }
  return `string:${JSON.stringify(binding.write)}`;
}

function clearBoundReference(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
) {
  if (!binding) {
    return;
  }
  if (isPayloadStringListBinding(binding)) {
    payload[binding.key] = [];
    return;
  }
  writeBoundStringValue(payload, binding, "");
}

function deleteBoundReference(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
) {
  if (!binding) {
    return;
  }
  if (isPayloadStringListBinding(binding)) {
    delete payload[binding.key];
    return;
  }
  for (const target of binding.write) {
    if (target.type === "string" || target.type === "firstStringArray") {
      delete payload[target.key];
    }
  }
}

function writeBoundReferenceList(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding,
  values: string[],
  limit: number
) {
  const normalizedValues = values.slice(0, Math.max(1, limit));
  if (isPayloadStringListBinding(binding)) {
    payload[binding.key] = normalizedValues;
    return;
  }
  writeBoundStringValue(payload, binding, normalizedValues[0] || "");
}

function forEachGenerationMediaSlot(
  media: GenerationModeMediaSchema,
  callback: (slot: ToolMediaSlotSchema) => void
) {
  if (media.kind === "dual-asset") {
    callback(media.primarySlot);
    callback(media.secondarySlot);
    return;
  }
  if (media.kind === "reference-upload") {
    callback(media.slot);
  }
}

function clearGenerationPanelMediaBindings(
  payload: Record<string, unknown>,
  panel: GenerationPanelSchema | null | undefined
) {
  const seen = new Set<string>();
  for (const mode of panel?.modes || []) {
    forEachGenerationMediaSlot(mode.media, (slot) => {
      const key = bindingIdentity(slot.binding);
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      deleteBoundReference(payload, slot.binding);
    });
  }
}

function clearSchemaMediaBindings(
  payload: Record<string, unknown>,
  schema: VideoToolSchema,
  selectedSlots: ToolMediaSlotSchema[]
) {
  const selected = new Set(selectedSlots.map((slot) => bindingIdentity(slot.binding)));
  const clearIfUnused = (
    binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
  ) => {
    if (!binding) {
      return;
    }
    if (selected.has(bindingIdentity(binding))) {
      return;
    }
    clearBoundReference(payload, binding);
  };

  for (const input of schema.referenceInputs || []) {
    clearIfUnused(input.binding);
  }
  clearIfUnused(schema.referenceUploadBinding);
  clearIfUnused(schema.primaryAssetBinding);
  clearIfUnused(schema.secondaryAssetBinding);
}

function findSelectedGenerationMode(
  panel: GenerationPanelSchema | null | undefined,
  payload: Record<string, unknown>
) {
  if (!panel) {
    return null;
  }
  const modeField = findGenerationPanelField(panel, GENERATION_OPTION_FIELD_KEYS.type);
  const selectedValue =
    normalizeGenerationType(readBoundFieldValue(payload, modeField?.binding)) ||
    normalizeGenerationType(modeField?.defaultValue) ||
    "";
  if (!selectedValue) {
    return null;
  }
  return (
    panel.modes.find(
      (mode) =>
        normalizeGenerationType(mode.value) === selectedValue ||
        (mode.aliases || []).some((alias) => normalizeGenerationType(alias) === selectedValue)
    ) || null
  );
}

function readBooleanLike(value: unknown) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return value.trim().toLowerCase() === "true";
  }
  return false;
}

function resolveReferenceModeValue(payload: Record<string, unknown>, modelValue: string) {
  if (!isSeedance2Model(modelValue)) {
    return REFERENCE_MODE_VALUES.frames;
  }
  const explicitMode = String(payload[REFERENCE_MODE_BINDING.key] || "").trim();
  if (
    explicitMode === REFERENCE_MODE_VALUES.frames ||
    explicitMode === REFERENCE_MODE_VALUES.multimodal
  ) {
    return explicitMode;
  }
  return REFERENCE_MODE_VALUES.multimodal;
}

function clearHiddenOptionFieldValues(
  payload: Record<string, unknown>,
  schema: VideoToolSchema,
  targetTool: VideoTool,
  modelProfile?: string
) {
  const modelValue = resolvePayloadParameterModel(payload, modelProfile);
  const referenceModeValue = resolveReferenceModeValue(payload, modelValue);
  const isSceneMultiShot = targetTool === "kling_video" && readBooleanLike(payload.multi_shots);

  for (const panel of schema.optionPanels || []) {
    for (const field of panel.fields) {
      if (
        !matchesToolVisibility(field.visibility || "always", {
          activeVideoTool: targetTool,
          modelValue,
          referenceModeValue,
          isSceneMultiShot
        })
      ) {
        delete payload[field.binding.key];
      }
    }
  }
}

function resolveIsImageToVideo({
  payload,
  schema,
  targetTool,
  modelValue,
  referenceModeValue
}: {
  payload: Record<string, unknown>;
  schema: VideoToolSchema;
  targetTool: VideoTool;
  modelValue: string;
  referenceModeValue: string;
}) {
  const modeField = schema.fields?.modeField || null;
  const modeValue = modeField ? String(payload[modeField] || "").trim() : "";
  if (targetTool === "seedance_video" && isSeedance2Model(modelValue)) {
    return referenceModeValue === REFERENCE_MODE_VALUES.frames;
  }
  if (modeField === "generationType") {
    return modeValue === "IMAGE_2_VIDEO" || modeValue === "FIRST_AND_LAST_FRAMES_2_VIDEO";
  }
  if (targetTool === "grok_video" && isGrokImageReference7DefaultModel(modelValue)) {
    return true;
  }
  return modeValue === "i2v" || (
    targetTool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(modelValue) &&
    modeValue === "first-last-frame"
  );
}

function getSchemaMediaSlots({
  payload,
  schema,
  targetTool,
  modelProfile
}: {
  payload: Record<string, unknown>;
  schema: VideoToolSchema;
  targetTool: VideoTool;
  modelProfile?: string;
}) {
  const selectedGenerationMode = findSelectedGenerationMode(schema.generationPanel, payload);
  if (selectedGenerationMode?.media.kind && selectedGenerationMode.media.kind !== "none") {
    const slots: ToolMediaSlotSchema[] = [];
    forEachGenerationMediaSlot(selectedGenerationMode.media, (slot) => slots.push(slot));
    return applyProviderSpecificMediaSlots(slots, targetTool, payload, modelProfile);
  }

  const modelValue = resolvePayloadParameterModel(payload, modelProfile);
  const referenceModeValue = resolveReferenceModeValue(payload, modelValue);
  const isReferenceMode =
    targetTool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(modelValue) &&
    String(payload.mode || "").trim().toLowerCase() === "reference";
  const isSceneMultiShot = targetTool === "kling_video" && readBooleanLike(payload.multi_shots);
  const isImageToVideo = resolveIsImageToVideo({
    payload,
    schema,
    targetTool,
    modelValue,
    referenceModeValue
  });

  return applyProviderSpecificMediaSlots(getVisibleToolMediaSlotSchemas(
    "video",
    getImageToolSchema(FALLBACK_IMAGE_TOOL),
    schema,
    {
      isImageToVideo,
      isReferenceMode,
      activeVideoTool: targetTool,
      modelValue,
      videoModeValue: String(payload.mode || "").trim().toLowerCase(),
      referenceModeValue,
      isSceneMultiShot
    }
  ), targetTool, payload, modelProfile);
}

function chooseSlotMedia(slot: ToolMediaSlotSchema, media: ReferenceMediaLists) {
  if (slot.mode === "image" || slot.libraryType === "image") {
    return media.referenceImages;
  }
  if (slot.libraryType === "audio" || slot.accept.includes("audio")) {
    return media.referenceAudioUrls;
  }
  return media.referenceVideoUrls;
}

function applyMediaToSlots(
  payload: Record<string, unknown>,
  slots: ToolMediaSlotSchema[],
  media: ReferenceMediaLists
) {
  const offsets = {
    image: 0,
    video: 0,
    audio: 0
  };

  for (const slot of slots) {
    const mediaKind =
      slot.mode === "image" || slot.libraryType === "image"
        ? "image"
        : slot.libraryType === "audio" || slot.accept.includes("audio")
          ? "audio"
          : "video";
    const source = chooseSlotMedia(slot, media);
    const offset = offsets[mediaKind];
    const limit = Math.max(1, Number(slot.limit || 1));
    writeBoundReferenceList(payload, slot.binding, source.slice(offset), limit);
    offsets[mediaKind] += limit;
  }
}

function prepareReferenceAwareMode({
  payload,
  schema,
  targetTool,
  referenceImages,
  modelProfile
}: {
  payload: Record<string, unknown>;
  schema: VideoToolSchema;
  targetTool: VideoTool;
  referenceImages: string[];
  modelProfile?: string;
}) {
  const modeField = schema.fields?.modeField || null;
  const hasReferenceImages = referenceImages.length > 0;

  if (modeField === "generationType") {
    const generationTypeField = findGenerationPanelField(
      schema.generationPanel,
      GENERATION_OPTION_FIELD_KEYS.type
    );
    const currentGenerationType = normalizeGenerationType(
      readBoundFieldValue(payload, generationTypeField?.binding) || payload.generationType
    );
    const nextGenerationType =
      currentGenerationType ||
      (hasReferenceImages ? "FIRST_AND_LAST_FRAMES_2_VIDEO" : "TEXT_2_VIDEO");
    if (generationTypeField?.binding) {
      writeBoundFieldValue(payload, generationTypeField.binding, nextGenerationType);
    } else {
      payload.generationType = nextGenerationType;
    }
    return;
  }

  if (modeField !== "mode") {
    return;
  }

  const modelValue = resolvePayloadParameterModel(payload, modelProfile).toLowerCase();
  const currentMode = String(payload.mode || "").trim().toLowerCase();
  if (
    targetTool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(modelValue) &&
    ["t2v", "i2v", "first-last-frame", "reference"].includes(currentMode)
  ) {
    return;
  }
  if (
    targetTool === "happyhorse_video" &&
    (
      isHappyHorseReferenceToVideoModel(modelValue) ||
      isHappyHorseVideoEditModel(modelValue)
    )
  ) {
    payload.mode = "t2v";
    return;
  }
  if (targetTool === "happyhorse_video" && isHappyHorseImageToVideoModel(modelValue)) {
    payload.mode = "i2v";
    return;
  }
  if (
    targetTool === "wan27_video" &&
    (
      isWan27TextToVideoModel(modelValue) ||
      isWan27ReferenceToVideoModel(modelValue) ||
      isWan27VideoEditModel(modelValue)
    )
  ) {
    payload.mode = "t2v";
    return;
  }
  if (targetTool === "wan27_video" && isWan27ImageToVideoModel(modelValue)) {
    payload.mode = "i2v";
    return;
  }
  if (targetTool === "kling_video" && hasReferenceImages && !readBooleanLike(payload.multi_shots)) {
    payload.mode = "i2v";
    return;
  }
  if (currentMode === "t2v" || currentMode === "i2v") {
    return;
  }
  payload.mode = hasReferenceImages ? "i2v" : "t2v";
}

function applyVideoReferenceMediaToPayload({
  payload,
  targetTool,
  referenceImages = [],
  referenceVideoUrls = [],
  referenceAudioUrls = [],
  modelProfile = ""
}: ReferenceMediaInput & {
  payload: Record<string, unknown>;
  targetTool: string;
}) {
  const resolvedTool = resolveVideoTool(targetTool);
  const schema = getVideoToolSchema(resolvedTool);
  const media = {
    referenceImages: normalizeMediaList(referenceImages),
    referenceVideoUrls: normalizeMediaList(referenceVideoUrls),
    referenceAudioUrls: normalizeMediaList(referenceAudioUrls)
  };

  prepareReferenceAwareMode({
    payload,
    schema,
    targetTool: resolvedTool,
    referenceImages: media.referenceImages,
    modelProfile
  });
  clearHiddenOptionFieldValues(payload, schema, resolvedTool, modelProfile);

  clearGenerationPanelMediaBindings(payload, schema.generationPanel);
  const slots = getSchemaMediaSlots({
    payload,
    schema,
    targetTool: resolvedTool,
    modelProfile
  });
  if (!schema.generationPanel) {
    clearSchemaMediaBindings(payload, schema, slots);
  }
  applyMediaToSlots(payload, slots, media);
  clearProviderSpecificUnsupportedMedia(payload, resolvedTool, modelProfile);
  clearProviderSpecificUnsupportedFields(payload, resolvedTool, modelProfile);
}

export function composeConfiguredVideoPayload({
  submitBody,
  targetTool,
  modelProfile = "",
  prompt,
  referenceImages = [],
  referenceVideoUrls = [],
  referenceAudioUrls = []
}: BuildVideoPayloadParams) {
  const resolvedTool = resolveVideoTool(targetTool);
  const schema = getVideoToolSchema(resolvedTool);
  const nextBody = {
    ...((submitBody || {}) as Record<string, unknown>)
  };

  if (schema.promptBinding) {
    writeBoundStringValue(nextBody, schema.promptBinding, prompt);
  } else {
    nextBody.prompt = prompt;
  }

  applyVideoReferenceMediaToPayload({
    payload: nextBody,
    targetTool: resolvedTool,
    modelProfile,
    referenceImages,
    referenceVideoUrls,
    referenceAudioUrls
  });

  return nextBody;
}

function getVideoReferenceImageLimit({
  targetTool,
  payload,
  modelProfile = ""
}: {
  targetTool: string;
  payload: Record<string, unknown> | null;
  modelProfile?: string;
}) {
  const resolvedTool = resolveVideoTool(targetTool);
  const schema = getVideoToolSchema(resolvedTool);
  const workingPayload = {
    ...((payload || {}) as Record<string, unknown>)
  };
  const slots = getSchemaMediaSlots({
    payload: workingPayload,
    schema,
    targetTool: resolvedTool,
    modelProfile
  });
  const imageLimit = slots.reduce((total, slot) => {
    if (slot.mode !== "image" && slot.libraryType !== "image") {
      return total;
    }
    return total + Math.max(1, Number(slot.limit || 1));
  }, 0);
  return imageLimit || 1;
}

function getVideoReferenceImageSlot({
  targetTool,
  payload,
  modelProfile = ""
}: {
  targetTool: string;
  payload: Record<string, unknown> | null;
  modelProfile?: string;
}) {
  const resolvedTool = resolveVideoTool(targetTool);
  const schema = getVideoToolSchema(resolvedTool);
  const workingPayload = {
    ...((payload || {}) as Record<string, unknown>)
  };
  const slots = getSchemaMediaSlots({
    payload: workingPayload,
    schema,
    targetTool: resolvedTool,
    modelProfile
  });
  return (
    slots.find((slot) => slot.mode === "image" || slot.libraryType === "image") ||
    null
  );
}

function readPayloadReferenceImages(payload: Record<string, unknown> | null) {
  return Array.from(
    new Set([
      ...normalizeStringList(payload?.image_urls),
      ...normalizeStringList(payload?.reference_image_urls),
      ...readBoundStringList(payload, { key: "video_urls" })
    ])
  );
}

export function readConfiguredVideoReferencePolicy({
  targetTool,
  payload,
  modelProfile = ""
}: {
  targetTool: string;
  payload: Record<string, unknown> | null;
  modelProfile?: string;
}) {
  return Object.freeze({
    imageLimit: getVideoReferenceImageLimit({ targetTool, payload, modelProfile }),
    imageSlot: getVideoReferenceImageSlot({ targetTool, payload, modelProfile }),
    referenceImages: Object.freeze(readPayloadReferenceImages(payload))
  });
}
