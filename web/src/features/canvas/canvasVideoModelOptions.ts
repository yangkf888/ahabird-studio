import type { ModelChannelGroup, ModelChannelSection } from "@ahabird/frontend-core/model-channel-groups";
import { createModelChannelLookup } from "../model-scenes/catalog";
import { configuredVideoModes, configuredVideoSlots, changeConfiguredVideoMode, readConfiguredVideoMode, resolveConfiguredVideoBooleans } from "../model-scenes/configured-video-ui";
import {
  getProviderModelOptionKey,
  type ProviderModelOption
} from "../providers/catalog";
import {
  buildVideoGenerationModelChoiceGroups,
  type ResolvedVideoModeVariant
} from "../model-scenes/provider-model-choices";
import { buildGenerationDerivedState } from "../generation-composer/parameters/derived-parameter-state";
import { buildConfiguredDefaultPayload, supportsReferenceMode } from "../generation-composer/parameters/payload-state";
import { composeConfiguredVideoPayload, readConfiguredVideoReferencePolicy } from
  "../generation-composer/submission/configured-video-payload";
import { readPublicModelCapabilityContract, resolveVideoCapabilityProfile, videoCapabilityDurationOptions,
  type V2PublicModelCapabilityContract, type V2VideoCapabilityProfile } from
  "../model-scenes/model-capability";
import {
  GENERATION_OPTION_FIELD_KEYS,
  isHappyHorseImageToVideoModel,
  isHappyHorseTextToVideoModel,
  isHappyHorseUnifiedModel,
  isHappyHorseVideoEditModel,
  KLING_MULTI_SHOTS_BINDING,
  findGenerationMode,
  getImageToolSchema,
  getGenerationModeMediaSlotSchemas,
  REFERENCE_MODE_BINDING,
  REFERENCE_MODE_VALUES,
  VIDEO_OPTION_FIELD_KEYS,
  getVideoToolSchema,
  isSeedance2Model,
  mapModelByMode,
  writeBoundFieldValue,
  type ToolMediaSlotSchema,
  type ToolOptionFieldSchema,
  type VideoTool
} from "../model-scenes/generation-schema";

export type CanvasVideoModeOption = {
  value: string;
  label: string;
};

export type CanvasVideoAdvancedField = {
  key: string;
  label: string;
  options: CanvasVideoModeOption[];
  defaultValue: string;
  collapsed?: boolean;
};

export type CanvasVideoModelOption = {
  channelGroup?: ModelChannelSection;
  value: string;
  label: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  description?: string | null;
  routeKey?: string;
  model: string;
  modelProfile?: string;
  videoFamily?: string;
  providerId?: string;
  credentialLabel?: string;
  tool: VideoTool;
  videoModeModels?: {
    t2v: string;
    i2v: string;
  };
  videoModeVariants?: Record<string, ResolvedVideoModeVariant>;
  videoModeRouteKeys?: Record<string, string>;
  modeParameterProfiles?: Record<string, CanvasVideoModeParameterProfile>;
  durationOptions: string[];
  aspectRatioOptions: string[];
  aspectRatioOptionsByResolution?: Readonly<Record<string, readonly string[]>>;
  resolutionOptions: string[];
  fieldVisibility: {
    duration: boolean;
    aspectRatio: boolean;
    resolution: boolean;
  };
  generationModeOptions: CanvasVideoModeOption[];
  showGenerationModeControl: boolean;
  advancedFields: CanvasVideoAdvancedField[];
  mediaSlots: CanvasVideoMediaSlot[];
  defaultDuration: string;
  defaultAspectRatio: string;
  defaultResolution: string;
  defaultGenerationMode: string;
  modelCapability?: V2PublicModelCapabilityContract;
  capabilityProfile?: V2VideoCapabilityProfile;
};

export type CanvasVideoModeParameterProfile = {
  model: string;
  modelProfile?: string;
  durationOptions: string[];
  aspectRatioOptions: string[];
  aspectRatioOptionsByResolution?: Readonly<Record<string, readonly string[]>>;
  resolutionOptions: string[];
  fieldVisibility: CanvasVideoModelOption["fieldVisibility"];
  advancedFields: CanvasVideoAdvancedField[];
  mediaSlots: CanvasVideoMediaSlot[];
  defaultDuration: string;
  defaultAspectRatio: string;
  defaultResolution: string;
  modelCapability?: V2PublicModelCapabilityContract;
  capabilityProfile?: V2VideoCapabilityProfile;
};

export type CanvasVideoParameterValues = {
  routeKey?: string;
  aspectRatio?: string;
  resolution?: string;
  duration?: string;
  generationMode?: string;
  advanced?: Record<string, string>;
  multiPrompt?: Array<{ prompt: string; duration: string | number }>;
};

export type CanvasVideoReferenceMediaType = "image" | "video" | "audio";

export type CanvasVideoMediaSlot = {
  key: string;
  label: string;
  button: string;
  accept: string;
  mediaType: CanvasVideoReferenceMediaType;
  limit: number;
};

const fallbackVideoDurationOptions = ["5", "10"];
const fallbackVideoAspectRatioOptions = ["16:9", "9:16", "1:1"];
const fallbackVideoResolutionOptions = ["720p", "1080p"];
const fallbackVideoFieldVisibility = {
  duration: true,
  aspectRatio: true,
  resolution: true
};

const normalizeString = (value: unknown) => String(value || "").trim();

function uniqueStrings(values: readonly string[] | undefined, fallback: string[]) {
  const seen = new Set<string>();
  const normalized = (values || [])
    .map((value) => normalizeString(value))
    .filter((value) => {
      const key = value.toLowerCase();
      if (!value || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  return normalized.length > 0 ? normalized : [...fallback];
}

function readDefaultBodyString(body: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = normalizeString(body[key]);
    if (value) {
      return value;
    }
  }
  return "";
}

function findRouteKeyByModel(options: ProviderModelOption[], model: string) {
  const normalizedModel = normalizeString(model).toLowerCase();
  if (!normalizedModel) {
    return "";
  }
  const option = options.find((item) => normalizeString(item.value).toLowerCase() === normalizedModel);
  if (!option) {
    return "";
  }
  return normalizeString(option.routeKey) || getProviderModelOptionKey(option);
}

function buildVideoModeModels(model: string) {
  const t2v = mapModelByMode(model, "t2v");
  const i2v = mapModelByMode(model, "i2v");
  if (!t2v || !i2v || t2v === i2v) {
    return undefined;
  }
  return { t2v, i2v };
}

function buildVideoModeRouteKeys(
  options: ProviderModelOption[],
  videoModeModels: CanvasVideoModelOption["videoModeModels"]
) {
  if (!videoModeModels) {
    return undefined;
  }
  const t2v = findRouteKeyByModel(options, videoModeModels.t2v);
  const i2v = findRouteKeyByModel(options, videoModeModels.i2v);
  if (!t2v || !i2v || t2v === i2v) {
    return undefined;
  }
  return { t2v, i2v };
}

function buildVideoVariantRouteKeys(
  variants: Record<string, ResolvedVideoModeVariant> | undefined
) {
  if (!variants) return undefined;
  const routeKeys = Object.fromEntries(
    Object.entries(variants)
      .filter(([, variant]) => normalizeString(variant.routeKey))
      .map(([mode, variant]) => [mode, normalizeString(variant.routeKey)])
  );
  return Object.keys(routeKeys).length > 0 ? routeKeys : undefined;
}

function resolveCanvasVideoModeVariant(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  generationMode: string | null | undefined
) {
  const variants = option?.videoModeVariants;
  if (!variants) return null;
  const normalizedMode = normalizeString(generationMode).toLowerCase();
  return variants[normalizedMode] || variants.t2v || Object.values(variants)[0] || null;
}

export function resolveCanvasVideoModeParameterProfile(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  generationMode: string | null | undefined
) {
  const profiles = option?.modeParameterProfiles;
  if (!profiles) return null;
  const normalizedMode = normalizeString(generationMode).toLowerCase();
  return profiles[normalizedMode] || profiles.t2v || Object.values(profiles)[0] || null;
}

function pickOptionValue(options: string[], preferred: string, fallback: string) {
  return (
    options.find((item) => item.toLowerCase() === preferred.toLowerCase()) ||
    options.find((item) => item.toLowerCase() === fallback.toLowerCase()) ||
    options[0] ||
    fallback
  );
}

function pickModeValue(options: CanvasVideoModeOption[], preferred: string, fallback: string) {
  return (
    options.find((item) => item.value.toLowerCase() === preferred.toLowerCase())?.value ||
    options.find((item) => item.value.toLowerCase() === fallback.toLowerCase())?.value ||
    options[0]?.value ||
    fallback
  );
}

function mapFieldOptions(field: ToolOptionFieldSchema | null | undefined): CanvasVideoModeOption[] {
  return (field?.options || [])
    .map((option) => ({
      value: normalizeString(option.value),
      label: normalizeString(option.label) || normalizeString(option.value)
    }))
    .filter((option) => option.value && option.label);
}

function findGenerationModeField(tool: VideoTool) {
  const schema = getVideoToolSchema(tool);
  return schema.generationPanel?.headerFields.find((field) => field.key === GENERATION_OPTION_FIELD_KEYS.type) || null;
}

function findGenerationAspectRatioField(tool: VideoTool) {
  const schema = getVideoToolSchema(tool);
  return schema.generationPanel?.footerFields?.find((field) => field.key === GENERATION_OPTION_FIELD_KEYS.aspectRatio) || null;
}

function findReferenceModeField(tool: VideoTool) {
  const schema = getVideoToolSchema(tool);
  return (schema.optionPanels || [])
    .flatMap((panel) => panel.fields)
    .find((field) => field.binding.key === REFERENCE_MODE_BINDING.key) || null;
}

function isRestrictedGenerationModeValue(tool: VideoTool, model: string, value: string) {
  const schema = getVideoToolSchema(tool);
  const generationMode = schema.generationPanel ? findGenerationMode(schema.generationPanel, value) : null;
  if (tool === "veo_video" && generationMode?.value === "REFERENCE_2_VIDEO" && !supportsReferenceMode(model)) {
    return true;
  }

  const normalizedModel = normalizeString(model).toLowerCase();
  return Boolean(
    generationMode?.optionRestrictions?.some((restriction) => {
      if (restriction.fieldKey !== GENERATION_OPTION_FIELD_KEYS.model || restriction.effect !== "disable") {
        return false;
      }
      return restriction.values.some((restrictedValue) => normalizeString(restrictedValue).toLowerCase() === normalizedModel);
    })
  );
}

function buildVideoGenerationModeOptions(
  tool: VideoTool,
  model: string,
  showModeToggle = false,
  fixedMode: "t2v" | "i2v" = "t2v"
): CanvasVideoModeOption[] {
  if (tool === "happyhorse_video" && isHappyHorseUnifiedModel(model)) {
    return [
      { value: "t2v", label: "文生视频" },
      { value: "first-last-frame", label: "首尾帧" },
      { value: "reference", label: "多图参考" }
    ];
  }

  const generationModeOptions = mapFieldOptions(findGenerationModeField(tool));
  if (generationModeOptions.length > 0) {
    return generationModeOptions.filter((option) => !isRestrictedGenerationModeValue(tool, model, option.value));
  }

  const referenceModeOptions = mapFieldOptions(findReferenceModeField(tool));
  if (referenceModeOptions.length > 0 && isSeedance2Model(model)) {
    return referenceModeOptions;
  }

  const schema = getVideoToolSchema(tool);
  if (showModeToggle && schema.fields?.modeField === "mode") {
    return [
      { value: "t2v", label: "文生视频" },
      { value: "i2v", label: "图生视频" }
    ];
  }

  return [{
    value: fixedMode,
    label: fixedMode === "i2v" ? "图生视频" : "文生视频"
  }];
}

function resolveFixedHappyHorseMode(
  tool: VideoTool,
  model: string,
  modelProfile = ""
): "t2v" | "i2v" | null {
  if (tool !== "happyhorse_video") return null;
  if (
    isHappyHorseImageToVideoModel(modelProfile) ||
    isHappyHorseImageToVideoModel(model)
  ) {
    return "i2v";
  }
  return isHappyHorseTextToVideoModel(model) ? "t2v" : null;
}

function isVideoOptionFieldVisible(field: ToolOptionFieldSchema, model: string) {
  if (field.visibility === "seedance2-only") {
    return isSeedance2Model(model);
  }
  if (field.visibility === "seedance15-only") {
    return !isSeedance2Model(model);
  }
  if (field.visibility === "happyhorse-video-edit") {
    return isHappyHorseVideoEditModel(model);
  }
  return true;
}

function shouldCollapseCanvasVideoOptionField(field: ToolOptionFieldSchema) {
  return field.binding.key === KLING_MULTI_SHOTS_BINDING.key;
}

function isCanvasSceneMultiShot(option: Partial<CanvasVideoModelOption> | null | undefined, values: CanvasVideoParameterValues) {
  const field = option?.advancedFields?.find((item) => item.key === VIDEO_OPTION_FIELD_KEYS.sceneShotMode);
  if (!field) {
    return false;
  }
  return normalizeString(values.advanced?.[field.key] || field.defaultValue).toLowerCase() === "true";
}

function buildCanvasSceneMultiPrompt(prompt: string, duration: string, shots: CanvasVideoParameterValues["multiPrompt"]) {
  const normalizedShots = (Array.isArray(shots) ? shots : [])
    .map((shot) => ({
      prompt: normalizeString(shot?.prompt),
      duration: Number(shot?.duration)
    }))
    .filter((shot) => shot.prompt && Number.isFinite(shot.duration) && shot.duration > 0);
  if (normalizedShots.length > 0) {
    return normalizedShots;
  }
  return [{ prompt, duration: Number(duration) || 5 }];
}

function buildVideoAdvancedFields(
  tool: VideoTool,
  model: string,
  modelProfile = ""
): CanvasVideoAdvancedField[] {
  const referenceModeField = findReferenceModeField(tool);
  const generationModeFieldKey = referenceModeField?.key || "";
  const parameterModel = normalizeString(modelProfile) || model;
  return (getVideoToolSchema(tool).optionPanels || [])
    .flatMap((panel) => panel.fields)
    .filter((field) => field.key !== generationModeFieldKey)
    .filter((field) => isVideoOptionFieldVisible(field, parameterModel))
    .map((field) => {
      const options = mapFieldOptions(field);
      const defaultValue = pickModeValue(options, normalizeString(field.defaultValue), options[0]?.value || "");
      return {
        key: field.key,
        label: normalizeString(field.label) || field.key,
        options,
        defaultValue,
        collapsed: shouldCollapseCanvasVideoOptionField(field)
      };
    })
    .filter((field) => field.key && field.label && field.options.length > 0);
}

function buildCanvasVideoDerivedState(
  tool: VideoTool,
  providerId: string | undefined,
  model: string,
  body: Record<string, unknown>,
  modelProfile = ""
) {
  const payloadObj = {
    ...body,
    ...(model ? { model } : {})
  };
  return buildGenerationDerivedState({
    activePrimary: "video",
    activeVideoTool: tool,
    activeImageTool: "image_nano",
    activeVideoProviderId: providerId,
    selectedVideoModelValue: normalizeString(modelProfile) || model,
    payloadObj,
    quickPrompt: "",
    activeVideoSchema: getVideoToolSchema(tool),
    activeImageSchema: getImageToolSchema("image_nano")
  });
}

function getCanvasVideoVisibilityModel(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  generationMode: string | null | undefined
) {
  const normalizedMode = normalizeString(generationMode).toLowerCase();
  const variant = resolveCanvasVideoModeVariant(option, normalizedMode);
  if (variant) {
    return normalizeString(variant.modelProfile) || normalizeString(variant.model);
  }
  const modelProfile = normalizeString(option?.modelProfile);
  if (modelProfile) {
    return modelProfile;
  }
  if (normalizedMode === "i2v") {
    return normalizeString(option?.videoModeModels?.i2v) || normalizeString(option?.model);
  }
  return normalizeString(option?.videoModeModels?.t2v) || normalizeString(option?.model);
}

function buildCanvasVideoFieldVisibility(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  model: string
) {
  const baseVisibility = option?.fieldVisibility || fallbackVideoFieldVisibility;
  const tool = option?.tool;
  if (!tool) {
    return baseVisibility;
  }

  const schema = getVideoToolSchema(tool);
  const parameterModel = normalizeString(option?.modelProfile) || model;
  const derivedState = buildCanvasVideoDerivedState(tool, option.providerId, model, {
    ...(schema.defaultConfig?.body || {}),
    ...(model ? { model } : {})
  }, parameterModel);
  const generationAspectRatioOptions = mapFieldOptions(findGenerationAspectRatioField(tool));
  return {
    duration: Boolean(derivedState.fieldVisibility.duration),
    aspectRatio: Boolean(derivedState.fieldVisibility.aspectRatio || generationAspectRatioOptions.length > 0),
    resolution: Boolean(derivedState.fieldVisibility.resolution)
  };
}

export function resolveCanvasVideoFieldVisibility(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  values: Pick<CanvasVideoParameterValues, "generationMode"> = {}
) {
  const generationMode = resolveCanvasVideoGenerationMode(option, values.generationMode);
  const modeProfile = resolveCanvasVideoModeParameterProfile(option, generationMode);
  if (modeProfile) return modeProfile.fieldVisibility;
  if (option?.capabilityProfile) return { duration: true, aspectRatio: true, resolution: true };
  return buildCanvasVideoFieldVisibility(option, getCanvasVideoVisibilityModel(option, generationMode));
}

function resolveCanvasVideoGenerationMode(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  value: string | null | undefined
) {
  const options = option?.generationModeOptions?.length
    ? option.generationModeOptions
    : [{ value: "t2v", label: "文生视频" }];
  const preferred = option?.capabilityProfile ? readConfiguredVideoMode({ generationMode: value }, option.capabilityProfile) : normalizeString(value);
  return pickModeValue(options, preferred, normalizeString(option?.defaultGenerationMode) || options[0]?.value || "t2v");
}

function applyCanvasVideoModeToPayload(
  payload: Record<string, unknown>,
  option: Partial<CanvasVideoModelOption> | null | undefined,
  generationMode: string
) {
  if (option?.capabilityProfile) {
    Object.assign(payload, changeConfiguredVideoMode(payload, generationMode));
    return;
  }
  const tool = option?.tool;
  const schema = tool ? getVideoToolSchema(tool) : null;
  if (!schema || !tool) {
    payload.mode = generationMode || "t2v";
    return;
  }

  const parameterModel =
    normalizeString(option?.modelProfile) ||
    normalizeString(option?.model);
  if (
    tool === "happyhorse_video" &&
    isHappyHorseUnifiedModel(parameterModel) &&
    ["t2v", "i2v", "first-last-frame", "reference"].includes(generationMode)
  ) {
    payload.mode = generationMode;
    return;
  }

  const generationModeField = findGenerationModeField(tool);
  if (generationModeField) {
    writeBoundFieldValue(payload, generationModeField.binding, generationMode);
    return;
  }

  const referenceModeField = findReferenceModeField(tool);
  if (referenceModeField && generationMode !== "t2v" && generationMode !== "i2v") {
    writeBoundFieldValue(payload, referenceModeField.binding, generationMode);
    payload.mode = generationMode === REFERENCE_MODE_VALUES.frames ? "i2v" : "t2v";
    return;
  }

  if (schema.fields?.modeField === "mode") {
    payload.mode = generationMode === "i2v" ? "i2v" : "t2v";
  }
}

function applyCanvasVideoAdvancedValues(
  payload: Record<string, unknown>,
  option: Partial<CanvasVideoModelOption> | null | undefined,
  advancedValues: Record<string, string> | undefined,
  generationMode = ""
) {
  const tool = option?.tool;
  if (!tool) {
    return;
  }
  const values = advancedValues || {};
  const referenceModeField = findReferenceModeField(tool);
  const variant = resolveCanvasVideoModeVariant(option, generationMode);
  const parameterModel =
    normalizeString(variant?.modelProfile) ||
    normalizeString(variant?.model) ||
    normalizeString(option?.modelProfile) ||
    normalizeString(option?.model);
  for (const field of (getVideoToolSchema(tool).optionPanels || []).flatMap((panel) => panel.fields)) {
    if (referenceModeField && field.key === referenceModeField.key) {
      continue;
    }
    if (!isVideoOptionFieldVisible(field, parameterModel)) {
      continue;
    }
    const value = normalizeString(values[field.key]) || normalizeString(field.defaultValue);
    if (value) {
      writeBoundFieldValue(payload, field.binding, value);
    }
  }
}

function getCanvasVideoMediaType(slot: ToolMediaSlotSchema): CanvasVideoReferenceMediaType {
  if (slot.libraryType === "audio" || slot.accept.includes("audio")) {
    return "audio";
  }
  if (slot.libraryType === "video" || slot.accept.includes("video")) {
    return "video";
  }
  return "image";
}

function mapCanvasVideoMediaSlot(slot: ToolMediaSlotSchema): CanvasVideoMediaSlot {
  return {
    key: slot.key,
    label: normalizeString(slot.label) || slot.key,
    button: normalizeString(slot.button) || normalizeString(slot.label) || slot.key,
    accept: normalizeString(slot.accept) || "image/*",
    mediaType: getCanvasVideoMediaType(slot),
    limit: Math.max(1, Number(slot.limit || 1))
  };
}

function buildCanvasVideoModeParameterProfile({
  tool,
  providerId,
  model,
  modelProfile = "",
  modelCapability
}: {
  tool: VideoTool;
  providerId?: string;
  model: string;
  modelProfile?: string;
  modelCapability?: V2PublicModelCapabilityContract;
}): CanvasVideoModeParameterProfile {
  if (modelCapability) {
    const capabilityProfile = resolveVideoCapabilityProfile(readPublicModelCapabilityContract(modelCapability));
    const mode = configuredVideoModes(capabilityProfile)[0]?.value || "t2v";
    return { model, modelCapability, capabilityProfile,
      durationOptions: videoCapabilityDurationOptions(capabilityProfile),
      aspectRatioOptions: [...capabilityProfile.aspectRatioOptions], resolutionOptions: [...capabilityProfile.resolutionOptions],
      aspectRatioOptionsByResolution: capabilityProfile.aspectRatioOptionsByResolution,
      fieldVisibility: { duration: true, aspectRatio: true, resolution: true },
      advancedFields: [],
      mediaSlots: configuredVideoSlots(capabilityProfile, mode).map(mapCanvasVideoMediaSlot),
      defaultDuration: String(capabilityProfile.defaultDurationSeconds), defaultAspectRatio: capabilityProfile.defaultAspectRatio,
      defaultResolution: capabilityProfile.defaultResolution };
  }
  const schema = getVideoToolSchema(tool);
  const body = buildConfiguredDefaultPayload({
    primary: "video",
    videoTool: tool,
    videoModel: model,
    videoModelProfile: modelProfile,
    videoProviderId: providerId,
    imageTool: "image_nano",
    imageModel: "",
    currentPayload: null
  }).payload;
  const derivedState = buildCanvasVideoDerivedState(tool, providerId, model, body, modelProfile);
  const generationAspectRatioField = findGenerationAspectRatioField(tool);
  const generationAspectRatioOptions = mapFieldOptions(generationAspectRatioField).map((option) => option.value);
  const fieldVisibility = {
    duration: Boolean(derivedState.fieldVisibility.duration),
    aspectRatio: Boolean(derivedState.fieldVisibility.aspectRatio || generationAspectRatioOptions.length > 0),
    resolution: Boolean(derivedState.fieldVisibility.resolution)
  };
  const hasModelProfile = Boolean(normalizeString(modelProfile));
  const derivedDurationOptions = derivedState.durationOptions || [];
  const derivedAspectRatioOptions = derivedState.aspectRatioOptions || [];
  const derivedResolutionOptions = derivedState.resolutionOptions || [];
  const durationOptions = uniqueStrings([
    ...derivedDurationOptions,
    ...(!hasModelProfile || derivedDurationOptions.length === 0 ? schema.fields?.durationOptions || [] : [])
  ], []);
  const aspectRatioOptions = uniqueStrings([
    ...derivedAspectRatioOptions,
    ...(!hasModelProfile || derivedAspectRatioOptions.length === 0 ? schema.fields?.aspectRatioOptions || [] : []),
    ...(!hasModelProfile || derivedAspectRatioOptions.length === 0 ? generationAspectRatioOptions : [])
  ], []);
  const resolutionOptions = fieldVisibility.resolution
    ? uniqueStrings([
        ...derivedResolutionOptions,
        ...(!hasModelProfile || derivedResolutionOptions.length === 0 ? schema.fields?.resolutionOptions || [] : [])
      ], [])
    : [];
  const defaultDuration = pickOptionValue(
    durationOptions,
    readDefaultBodyString(body, ["duration"]),
    readDefaultBodyString(body, ["duration"]) || fallbackVideoDurationOptions[0]
  );
  const defaultAspectRatio = pickOptionValue(
    aspectRatioOptions,
    readDefaultBodyString(body, ["aspect_ratio", "aspectRatio"]) || normalizeString(generationAspectRatioField?.defaultValue),
    readDefaultBodyString(body, ["aspect_ratio", "aspectRatio"]) ||
      normalizeString(generationAspectRatioField?.defaultValue) ||
      fallbackVideoAspectRatioOptions[0]
  );
  const defaultResolution = pickOptionValue(
    resolutionOptions,
    readDefaultBodyString(body, ["resolution"]),
    readDefaultBodyString(body, ["resolution"]) || fallbackVideoResolutionOptions[0]
  );

  return {
    model,
    ...(modelProfile ? { modelProfile } : {}),
    durationOptions,
    aspectRatioOptions,
    resolutionOptions,
    fieldVisibility,
    advancedFields: buildVideoAdvancedFields(tool, model, modelProfile),
    mediaSlots: derivedState.toolMediaSlotSchemas.map(mapCanvasVideoMediaSlot),
    defaultDuration,
    defaultAspectRatio,
    defaultResolution
  };
}

export function resolveCanvasVideoMediaSlots(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  values: CanvasVideoParameterValues = {}
): CanvasVideoMediaSlot[] {
  const tool = option?.tool;
  if (!tool) {
    return [];
  }

  const schema = getVideoToolSchema(tool);
  const parameters = resolveCanvasVideoParameters(option, values);
  const modeProfile = resolveCanvasVideoModeParameterProfile(option, parameters.generationMode);
  if (modeProfile) return modeProfile.mediaSlots;
  if (option?.capabilityProfile) return configuredVideoSlots(option.capabilityProfile, parameters.generationMode).map(mapCanvasVideoMediaSlot);
  const variant = resolveCanvasVideoModeVariant(option, parameters.generationMode);
  const model = normalizeString(variant?.model) || normalizeString(option.model);
  const modelProfile = normalizeString(variant?.modelProfile) || normalizeString(option.modelProfile);
  const baseBody: Record<string, unknown> = {
    ...(schema.defaultConfig?.body || {}),
    ...(model ? { model } : {})
  };
  applyCanvasVideoModeToPayload(baseBody, option, parameters.generationMode || "");
  applyCanvasVideoAdvancedValues(baseBody, option, parameters.advanced, parameters.generationMode);

  const generationModeField = findGenerationModeField(tool);
  if (generationModeField && schema.generationPanel) {
    const mode = findGenerationMode(schema.generationPanel, parameters.generationMode || "");
    return getGenerationModeMediaSlotSchemas(mode).map(mapCanvasVideoMediaSlot);
  }

  const derivedState = buildCanvasVideoDerivedState(
    tool,
    option.providerId,
    model,
    baseBody,
    modelProfile
  );
  return derivedState.toolMediaSlotSchemas.map(mapCanvasVideoMediaSlot);
}

export function findCanvasVideoModelOption<
  T extends Pick<CanvasVideoModelOption, "value"> & Partial<CanvasVideoModelOption>
>(options: T[], value: string | null | undefined): T | null {
  const normalizedValue = normalizeString(value).toLowerCase();
  if (!normalizedValue) {
    return null;
  }
  return (
    options.find((option) => {
      const candidates = [
        option.value,
        option.routeKey,
        ...Object.values(option.videoModeRouteKeys || {}),
        ...Object.values(option.videoModeVariants || {}).flatMap((variant) => [variant.model, variant.routeKey])
      ];
      return candidates.some((candidate) => normalizeString(candidate).toLowerCase() === normalizedValue);
    }) || null
  );
}

export function resolveCanvasVideoRouteKey(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  values: { hasReferenceImages?: boolean; generationMode?: string } = {}
) {
  const mode = normalizeString(values.generationMode) || (values.hasReferenceImages ? "i2v" : "t2v");
  const fallbackValue = normalizeString(option?.value);
  return (
    normalizeString(option?.videoModeRouteKeys?.[mode]) ||
    normalizeString(option?.routeKey) ||
    (fallbackValue.startsWith("aggregate::") ? "" : fallbackValue)
  );
}

export function resolveCanvasVideoParameters(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  values: CanvasVideoParameterValues = {}
) {
  const generationMode = resolveCanvasVideoGenerationMode(option, values.generationMode);
  const modeProfile = resolveCanvasVideoModeParameterProfile(option, generationMode);
  const durationOptions = uniqueStrings(modeProfile?.durationOptions || option?.durationOptions, []);
  const resolutionOptions = uniqueStrings(modeProfile?.resolutionOptions || option?.resolutionOptions, []);
  const fieldVisibility = resolveCanvasVideoFieldVisibility(option, { generationMode });
  const fallbackDuration = normalizeString(modeProfile?.defaultDuration || option?.defaultDuration) || fallbackVideoDurationOptions[0];
  const fallbackAspectRatio = normalizeString(modeProfile?.defaultAspectRatio || option?.defaultAspectRatio) || fallbackVideoAspectRatioOptions[0];
  const fallbackResolution = normalizeString(modeProfile?.defaultResolution || option?.defaultResolution) || fallbackVideoResolutionOptions[0];
  const resolution = fieldVisibility.resolution ? pickOptionValue(resolutionOptions, normalizeString(values.resolution), fallbackResolution) : fallbackResolution;
  const matrix = modeProfile?.aspectRatioOptionsByResolution || option?.aspectRatioOptionsByResolution;
  const aspectRatioOptions = uniqueStrings(matrix?.[resolution] || modeProfile?.aspectRatioOptions || option?.aspectRatioOptions, []);
  const advanced: Record<string, string> = modeProfile?.capabilityProfile || option?.capabilityProfile ? {} : { ...(values.advanced || {}) };

  return {
    duration: fieldVisibility.duration
      ? pickOptionValue(durationOptions, normalizeString(values.duration), fallbackDuration)
      : fallbackDuration,
    aspectRatio: fieldVisibility.aspectRatio
      ? pickOptionValue(aspectRatioOptions, normalizeString(values.aspectRatio), fallbackAspectRatio)
      : fallbackAspectRatio,
    resolution,
    generationMode,
    advanced,
    multiPrompt: Array.isArray(values.multiPrompt)
      ? values.multiPrompt.map((shot) => ({
          prompt: normalizeString(shot?.prompt),
          duration: normalizeString(shot?.duration)
        }))
      : []
  };
}

export function buildCanvasVideoTaskInput(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  values: CanvasVideoParameterValues & {
    prompt: string;
    imageUrls?: string[];
    videoUrls?: string[];
    audioUrls?: string[];
  }
): Record<string, unknown> {
  const imageUrls = (values.imageUrls || []).map((item) => normalizeString(item)).filter(Boolean);
  const videoUrls = (values.videoUrls || []).map((item) => normalizeString(item)).filter(Boolean);
  const audioUrls = (values.audioUrls || []).map((item) => normalizeString(item)).filter(Boolean);
  const parameters = resolveCanvasVideoParameters(option, values);
  const generationMode = parameters.generationMode;
  const isSceneMultiShot = isCanvasSceneMultiShot(option, parameters);
  const payloadMode = !option?.videoFamily && imageUrls.length > 0 && generationMode === "t2v" ? "i2v" : generationMode;
  const variant = resolveCanvasVideoModeVariant(option, payloadMode);
  const model =
    normalizeString(variant?.model) ||
    normalizeString(option?.videoModeModels?.[payloadMode === "i2v" ? "i2v" : "t2v"]) ||
    normalizeString(option?.model);
  const modelProfile = normalizeString(variant?.modelProfile) || normalizeString(option?.modelProfile);
  const schema = option?.tool ? getVideoToolSchema(option.tool) : null;
  const fieldVisibility = resolveCanvasVideoFieldVisibility(option, { generationMode: payloadMode });
  const baseBody: Record<string, unknown> = {
    ...(schema?.defaultConfig?.body || {}),
    ...(model ? { model } : {}),
    mode: payloadMode === "i2v" ? "i2v" : "t2v",
    prompt: values.prompt,
    ...(fieldVisibility.aspectRatio ? { aspect_ratio: parameters.aspectRatio } : {}),
    ...(fieldVisibility.resolution ? { resolution: parameters.resolution } : {}),
    ...(fieldVisibility.duration ? { duration: parameters.duration } : {})
  };
  const modeCapability = resolveCanvasVideoModeParameterProfile(option, generationMode)?.capabilityProfile || option?.capabilityProfile;
  if (modeCapability) {
    const counts = [imageUrls.length, videoUrls.length, audioUrls.length];
    if (counts.some((count, index) => count > [modeCapability.referenceImageLimit,
      modeCapability.referenceVideoLimit, modeCapability.referenceAudioLimit][index]) ||
      counts.reduce((total, count) => total + count, 0) > modeCapability.referenceTotalLimit ||
      generationMode === "t2v" && counts.some(Boolean) ||
      generationMode === "frames" && (videoUrls.length || audioUrls.length)) {
      throw new TypeError("参考素材超出当前模式支持范围");
    }
    const booleans = resolveConfiguredVideoBooleans(modeCapability);
    return { ...baseBody, ...changeConfiguredVideoMode(baseBody, generationMode),
      generate_audio: booleans.generateAudio, watermark: booleans.watermark,
      generationMode, model, ...(generationMode === "frames" ? { image_urls: imageUrls }
        : generationMode === "multimodal" ? { reference_image_urls: imageUrls,
          reference_video_urls: videoUrls, reference_audio_urls: audioUrls } : {}),
      sceneKey: "canvas.video", featureKey: "canvas.video" };
  }
  if (!fieldVisibility.aspectRatio) {
    delete baseBody.aspect_ratio;
    delete baseBody.aspectRatio;
  }
  if (!fieldVisibility.resolution) {
    delete baseBody.resolution;
  }
  if (!fieldVisibility.duration) {
    delete baseBody.duration;
  }
  applyCanvasVideoModeToPayload(baseBody, option, payloadMode);
  applyCanvasVideoAdvancedValues(baseBody, option, parameters.advanced, payloadMode);
  if (isSceneMultiShot) {
    baseBody.multi_shots = true;
    baseBody.multi_prompt = buildCanvasSceneMultiPrompt(values.prompt, parameters.duration, parameters.multiPrompt);
    baseBody.mode = "t2v";
  }
  const payload = composeConfiguredVideoPayload({
    submitBody: baseBody,
    targetTool: option?.tool || "",
    modelProfile,
    prompt: values.prompt,
    referenceImages: imageUrls,
    referenceVideoUrls: videoUrls,
    referenceAudioUrls: audioUrls
  });
  if (!fieldVisibility.aspectRatio) {
    delete payload.aspect_ratio;
    delete payload.aspectRatio;
  }
  if (!fieldVisibility.resolution) {
    delete payload.resolution;
  }
  if (!fieldVisibility.duration) {
    delete payload.duration;
  }

  const isHappyHorseReferenceMode =
    option?.tool === "happyhorse_video" && payloadMode === "reference";
  if (isHappyHorseReferenceMode) {
    delete payload.image_urls;
  }

  return {
    ...payload,
    ...(model ? { model } : {}),
    mode: normalizeString(payload.mode) || (payloadMode === "i2v" ? "i2v" : "t2v"),
    generationMode,
    prompt: values.prompt,
    ...(fieldVisibility.aspectRatio ? { aspect_ratio: parameters.aspectRatio } : {}),
    ...(fieldVisibility.resolution ? { resolution: parameters.resolution } : {}),
    ...(fieldVisibility.duration ? { duration: parameters.duration } : {}),
    ...(imageUrls.length > 0 && !isHappyHorseReferenceMode ? { image_urls: imageUrls } : {}),
    ...(videoUrls.length > 0 ? { reference_video_urls: videoUrls } : {}),
    ...(audioUrls.length > 0 ? { reference_audio_urls: audioUrls } : {}),
    sceneKey: "canvas.video",
    featureKey: "canvas.video"
  };
}

export function resolveCanvasVideoReferenceLimit(
  option: Partial<CanvasVideoModelOption> | null | undefined,
  payload: Record<string, unknown> | null = null
) {
  const modeCapability = resolveCanvasVideoModeParameterProfile(option, normalizeString(payload?.generationMode || payload?.referenceMode || payload?.mode))?.capabilityProfile;
  if (modeCapability || option?.capabilityProfile) return (modeCapability || option?.capabilityProfile)!.referenceImageLimit;
  const payloadModel = normalizeString(payload?.model);
  const payloadMode = normalizeString(payload?.generationMode || payload?.mode).toLowerCase();
  const payloadVariantMatches = Object.values(option?.videoModeVariants || {}).filter(
    (variant) => normalizeString(variant.model) === payloadModel
  );
  const payloadVariant =
    (payloadVariantMatches.length === 1 ? payloadVariantMatches[0] : null) ||
    option?.videoModeVariants?.[payloadMode];
  return readConfiguredVideoReferencePolicy({
    targetTool: option?.tool || "",
    modelProfile: payloadVariant?.modelProfile || option?.modelProfile,
    payload: payload || {
      model: option?.model || "",
      mode: "i2v"
    }
  }).imageLimit;
}

export function buildCanvasVideoModelOptions(
  options: ProviderModelOption[], groups: readonly ModelChannelGroup[] = []
): CanvasVideoModelOption[] {
  const channelFor = createModelChannelLookup(groups);
  return buildVideoGenerationModelChoiceGroups(options)
    .map(({ choice, members }) => {
      const tool = choice.tool;
      const fixedHappyHorseMode = choice.videoModeModels || choice.videoModeVariants
        ? null
        : resolveFixedHappyHorseMode(tool, choice.model, choice.modelProfile);
      const videoModeModels = fixedHappyHorseMode
        ? undefined
        : choice.videoModeModels || buildVideoModeModels(choice.model);
      const videoModeRouteKeys =
        buildVideoVariantRouteKeys(choice.videoModeVariants) ||
        buildVideoModeRouteKeys(members, videoModeModels);
      const parameterModel = normalizeString(choice.modelProfile) || choice.model;
      const baseProfile = buildCanvasVideoModeParameterProfile({
        tool,
        providerId: choice.providerId,
        model: choice.model,
        modelProfile: choice.modelProfile,
        modelCapability: choice.modelCapability
      });
      const modelCapability = choice.modelCapability
        ? readPublicModelCapabilityContract(choice.modelCapability)
        : null;
      const capabilityProfile = modelCapability?.schema.inputContractVersion === "video.v1"
        ? resolveVideoCapabilityProfile(modelCapability) : null;
      const baseBody = buildConfiguredDefaultPayload({
        primary: "video",
        videoTool: tool,
        videoModel: choice.model,
        videoModelProfile: choice.modelProfile,
        videoProviderId: choice.providerId,
        imageTool: "image_nano",
        imageModel: "",
        currentPayload: null
      }).payload;
      const baseDerivedState = buildCanvasVideoDerivedState(
        tool,
        choice.providerId,
        choice.model,
        baseBody,
        choice.modelProfile
      );
      const modeParameterProfiles = choice.videoModeVariants
        ? Object.fromEntries(
            Object.entries(choice.videoModeVariants).map(([mode, variant]) => [
              mode,
              buildCanvasVideoModeParameterProfile({
                tool,
                providerId: choice.providerId,
                model: variant.model,
                modelProfile: variant.modelProfile,
                modelCapability: variant.modelCapability
              })
            ])
          )
        : undefined;
      const configured = !!capabilityProfile;
      const generationModeOptions = choice.videoFamily && choice.videoModeVariants
        ? Object.entries(choice.videoModeVariants).map(([value, variant]) => ({ value, label: variant.label }))
        : configured ? configuredVideoModes(capabilityProfile) : choice.videoModeVariants
        ? Object.entries(choice.videoModeVariants).map(([value, variant]) => ({
            value,
            label: variant.label
          }))
        : fixedHappyHorseMode
          ? [{
              value: fixedHappyHorseMode,
              label: fixedHappyHorseMode === "i2v" ? "图生视频" : "文生视频"
            }]
          : buildVideoGenerationModeOptions(
              tool,
              parameterModel,
              baseDerivedState.showModeToggle,
              baseDerivedState.isImageToVideo ? "i2v" : "t2v"
            );
      const showGenerationModeControl = configured ? generationModeOptions.length > 1 : choice.videoModeVariants
        ? generationModeOptions.length > 1
        : !fixedHappyHorseMode &&
          generationModeOptions.length > 1 &&
          (
            baseDerivedState.showModeToggle ||
            Boolean(findGenerationModeField(tool)) ||
            Boolean(findReferenceModeField(tool))
          );
      const defaultGenerationModeValue =
        (configured ? generationModeOptions[0]?.value : "") || (choice.videoModeVariants?.t2v ? "t2v" : "") ||
        fixedHappyHorseMode ||
        normalizeString(findGenerationModeField(tool)?.defaultValue) ||
        normalizeString(findReferenceModeField(tool)?.defaultValue) ||
        generationModeOptions[0]?.value ||
        "t2v";
      const defaultGenerationMode = resolveCanvasVideoGenerationMode(
        {
          generationModeOptions,
          defaultGenerationMode: defaultGenerationModeValue
        },
        ""
      );

      const channelGroup = channelFor(choice.routeKey || choice.model, videoModeRouteKeys);
      return {
        ...(channelGroup ? { channelGroup } : {}),
        value: choice.value,
        label: normalizeString(choice.label) || choice.model,
        channelLabel: choice.channelLabel,
        badgeText: choice.badgeText || null,
        capabilityTags: choice.capabilityTags,
        description: choice.description || null,
        routeKey: choice.routeKey,
        model: choice.model,
        modelProfile: choice.modelProfile,
        videoFamily: choice.videoFamily,
        providerId: choice.providerId,
        credentialLabel: choice.credentialLabel,
        tool,
        ...(videoModeModels ? { videoModeModels } : {}),
        ...(choice.videoModeVariants ? { videoModeVariants: choice.videoModeVariants } : {}),
        ...(videoModeRouteKeys ? { videoModeRouteKeys } : {}),
        ...(modeParameterProfiles ? { modeParameterProfiles } : {}),
        durationOptions: capabilityProfile
          ? videoCapabilityDurationOptions(capabilityProfile)
          : baseProfile.durationOptions,
        aspectRatioOptions: capabilityProfile
          ? [...capabilityProfile.aspectRatioOptions] : baseProfile.aspectRatioOptions,
        aspectRatioOptionsByResolution: capabilityProfile?.aspectRatioOptionsByResolution,
        resolutionOptions: capabilityProfile
          ? [...capabilityProfile.resolutionOptions] : baseProfile.resolutionOptions,
        fieldVisibility: baseProfile.fieldVisibility,
        generationModeOptions,
        showGenerationModeControl,
        advancedFields: baseProfile.advancedFields,
        mediaSlots: capabilityProfile ? baseProfile.mediaSlots.map((slot) => ({ ...slot,
          limit: slot.mediaType === "image" ? capabilityProfile.referenceImageLimit
            : slot.mediaType === "video" ? capabilityProfile.referenceVideoLimit
              : capabilityProfile.referenceAudioLimit })).filter((slot) => slot.limit > 0)
          : baseProfile.mediaSlots,
        defaultDuration: capabilityProfile
          ? String(capabilityProfile.defaultDurationSeconds) : baseProfile.defaultDuration,
        defaultAspectRatio: capabilityProfile?.defaultAspectRatio || baseProfile.defaultAspectRatio,
        defaultResolution: capabilityProfile?.defaultResolution || baseProfile.defaultResolution,
        defaultGenerationMode,
        ...(modelCapability && capabilityProfile ? { modelCapability, capabilityProfile } : {})
      };
    })
    .filter((option) => option.value && option.label);
}
