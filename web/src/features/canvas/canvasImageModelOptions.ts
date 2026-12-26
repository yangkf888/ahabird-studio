import type { ModelChannelGroup, ModelChannelSection } from "@ahabird/frontend-core/model-channel-groups";
import { createModelChannelLookup } from "../model-scenes/catalog";
import { ratios, resolutions } from "../../app/ui/creation-defaults";
import {
  getProviderModelOptionKey,
  type ProviderModelOption
} from "../providers/catalog";
import { resolveImageCapabilityProfile, resolveDynamicImageCapabilityProfile,
  type V2PublicModelCapabilityContract } from "../model-scenes/model-capability";
import { buildImageGenerationModelChoiceGroups } from "../model-scenes/provider-model-choices";
import { getImageToolSchema, type ImageTool, type ImageToolSchema } from "../model-scenes/generation-schema";
import { V2_IMAGE_PROMPT_ONLY_PROFILE,
  V2_IMAGE_RATIOS, V2_IMAGE_RESOLUTIONS } from
  "../model-scenes/image-generation-profile";

export type CanvasImageAspectRatioOptionsByResolution = Record<string, string[]>;

export type CanvasImageModelOption = {
  channelGroup?: ModelChannelSection;
  value: string;
  label: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  description?: string | null;
  routeKey?: string;
  model: string;
  providerId?: string;
  credentialLabel?: string;
  tool: ImageTool;
  imageModeModels?: {
    t2i: string;
    i2i: string;
  };
  imageModeRouteKeys?: {
    t2i: string;
    i2i: string;
  };
  imageModeParameterProfiles?: {
    t2i: Omit<CanvasImageModelOption, "imageModeParameterProfiles">;
    i2i: Omit<CanvasImageModelOption, "imageModeParameterProfiles">;
  };
  showGenerationModeControl?: boolean;
  resolutionOptions: string[];
  aspectRatioOptions: string[];
  aspectRatioOptionsByResolution?: CanvasImageAspectRatioOptionsByResolution;
  referenceImageLimit?: number | null;
  outputFormatOptions?: string[];
  defaultOutputFormat?: string;
  modelCapability?: V2PublicModelCapabilityContract;
  defaultResolution: string;
  defaultAspectRatio: string;
};

export type CanvasImageParameterValues = {
  routeKey?: string;
  aspectRatio?: string;
  resolution?: string;
};

const fallbackImageAspectRatioOptions = ["1:1", ...ratios.filter(value => value !== "1:1")];
const fallbackImageResolutionOptions = [...resolutions.image];

const normalizeString = (value: string | null | undefined) => String(value || "").trim();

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

function normalizeOptionsByResolution(
  value: Record<string, readonly string[]> | undefined
): CanvasImageAspectRatioOptionsByResolution | undefined {
  if (!value) {
    return undefined;
  }

  return Object.entries(value).reduce<CanvasImageAspectRatioOptionsByResolution>(
    (result, [resolution, options]) => {
      const key = normalizeString(resolution);
      const normalizedOptions = uniqueStrings(options, []);
      if (key && normalizedOptions.length > 0) {
        result[key] = normalizedOptions;
      }
      return result;
    },
    {}
  );
}

function normalizePositiveInteger(value: unknown): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.floor(parsed);
}

function resolveReferenceImageLimitFromSchema(schema: ImageToolSchema): number | null {
  const directLimit = normalizePositiveInteger(schema.referenceUpload?.limit);
  if (directLimit) {
    return directLimit;
  }

  const inputLimits = (schema.referenceInputs || [])
    .map((input) => normalizePositiveInteger(input.limit))
    .filter((limit): limit is number => Boolean(limit));
  if (inputLimits.length > 0) {
    return Math.max(...inputLimits);
  }

  return null;
}

function readDefaultBodyString(body: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = normalizeString(body[key] as string | undefined);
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

function buildImageModeRouteKeys(
  options: ProviderModelOption[],
  imageModeModels: CanvasImageModelOption["imageModeModels"]
) {
  if (!imageModeModels) {
    return undefined;
  }
  const t2i = findRouteKeyByModel(options, imageModeModels.t2i);
  const i2i = findRouteKeyByModel(options, imageModeModels.i2i);
  if (!t2i || !i2i || t2i === i2i) {
    return undefined;
  }
  return { t2i, i2i };
}

export function findCanvasImageModelOption<
  T extends Pick<CanvasImageModelOption, "value"> & Partial<CanvasImageModelOption>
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
        option.imageModeRouteKeys?.t2i,
        option.imageModeRouteKeys?.i2i
      ];
      return candidates.some((candidate) => normalizeString(candidate).toLowerCase() === normalizedValue);
    }) || null
  );
}

export function resolveCanvasImageRouteKey(
  option: Partial<CanvasImageModelOption> | null | undefined,
  values: { hasReferenceImages?: boolean } = {}
) {
  const mode = values.hasReferenceImages ? "i2i" : "t2i";
  const fallbackValue = normalizeString(option?.value);
  return (
    normalizeString(option?.imageModeRouteKeys?.[mode]) ||
    normalizeString(option?.routeKey) ||
    (fallbackValue.startsWith("aggregate::") ? "" : fallbackValue)
  );
}

export function resolveCanvasImageResolutionOptions(
  option: Partial<CanvasImageModelOption> | null | undefined
) {
  return uniqueStrings(option?.resolutionOptions, fallbackImageResolutionOptions);
}

export function resolveCanvasImageAspectRatioOptions(
  option: Partial<CanvasImageModelOption> | null | undefined,
  resolution: string | null | undefined
) {
  const normalizedResolution = normalizeString(resolution).toLowerCase();
  const byResolution = option?.aspectRatioOptionsByResolution || {};
  const matchedResolutionKey = Object.keys(byResolution).find(
    (key) => key.trim().toLowerCase() === normalizedResolution
  );
  if (matchedResolutionKey) {
    return uniqueStrings(byResolution[matchedResolutionKey], fallbackImageAspectRatioOptions);
  }
  return uniqueStrings(option?.aspectRatioOptions, fallbackImageAspectRatioOptions);
}

export function resolveCanvasImageParameters(
  option: Partial<CanvasImageModelOption> | null | undefined,
  values: CanvasImageParameterValues = {}
) {
  const resolutionOptions = resolveCanvasImageResolutionOptions(option);
  const preferredResolution = normalizeString(values.resolution);
  const defaultResolution = normalizeString(option?.defaultResolution);
  const resolution =
    resolutionOptions.find((item) => item.toLowerCase() === preferredResolution.toLowerCase()) ||
    resolutionOptions.find((item) => item.toLowerCase() === defaultResolution.toLowerCase()) ||
    resolutionOptions[0] ||
    fallbackImageResolutionOptions[0];

  const aspectRatioOptions = resolveCanvasImageAspectRatioOptions(option, resolution);
  const preferredAspectRatio = normalizeString(values.aspectRatio);
  const defaultAspectRatio = normalizeString(option?.defaultAspectRatio);
  const aspectRatio =
    aspectRatioOptions.find((item) => item.toLowerCase() === preferredAspectRatio.toLowerCase()) ||
    aspectRatioOptions.find((item) => item.toLowerCase() === defaultAspectRatio.toLowerCase()) ||
    aspectRatioOptions[0] ||
    fallbackImageAspectRatioOptions[0];

  return {
    aspectRatio,
    resolution
  };
}

export function resolveCanvasImageParametersForAspectRatio(
  option: Partial<CanvasImageModelOption> | null | undefined,
  aspectRatio: string,
  preferredResolution?: string | null
) {
  const normalizedAspectRatio = normalizeString(aspectRatio).toLowerCase();
  const resolutionOptions = resolveCanvasImageResolutionOptions(option);
  const defaultResolution = normalizeString(option?.defaultResolution);
  const candidates = uniqueStrings(
    [normalizeString(preferredResolution), defaultResolution, ...resolutionOptions],
    resolutionOptions
  );
  const resolution =
    candidates.find((candidate) =>
      resolveCanvasImageAspectRatioOptions(option, candidate).some(
        (item) => item.toLowerCase() === normalizedAspectRatio
      )
    ) || resolutionOptions[0] || fallbackImageResolutionOptions[0];

  return resolveCanvasImageParameters(option, { aspectRatio, resolution });
}

export function resolveCanvasImageReferenceLimit(
  option: Partial<CanvasImageModelOption> | null | undefined
) {
  const limit = option?.referenceImageLimit;
  return Number.isSafeInteger(limit) && Number(limit) >= 0 ? Number(limit) : null;
}

export function resolveCanvasImageModeParameterProfile<T extends Partial<CanvasImageModelOption>>(
  option: T | null | undefined,
  values: { hasReferenceImages?: boolean; mode?: string | null } = {}
): T | null | undefined {
  if (!option?.imageModeParameterProfiles) return option;
  const mode = values.hasReferenceImages ? "i2i" : "t2i";
  const profile = option.imageModeParameterProfiles[mode];
  return { ...option, ...profile, value: option.value, label: option.label, channelLabel: option.channelLabel,
    showGenerationModeControl: option.showGenerationModeControl,
    aspectRatioOptionsByResolution: profile.aspectRatioOptionsByResolution,
    referenceImageLimit: profile.referenceImageLimit,
    outputFormatOptions: profile.outputFormatOptions,
    defaultOutputFormat: profile.defaultOutputFormat,
    modelCapability: profile.modelCapability };
}

export function buildCanvasImageModelOptions(
  options: ProviderModelOption[], groups: readonly ModelChannelGroup[] = []
): CanvasImageModelOption[] {
  const channelFor = createModelChannelLookup(groups);
  return buildImageGenerationModelChoiceGroups(options)
    .map(({ choice, members }) => {
      const tool = choice.tool;
      const schema = getImageToolSchema(tool);
      const body = schema.defaultConfig?.body || {};
      const isPromptOnlyImage = choice.modelProfile === V2_IMAGE_PROMPT_ONLY_PROFILE;
      const capabilityProfile = choice.modelCapability?.schema.inputContractVersion === "image.v1"
        ? resolveImageCapabilityProfile(choice.modelCapability)
        : null;
      const pixelProfile = choice.modelCapability?.schema.inputContractVersion === "image.v2" ? resolveDynamicImageCapabilityProfile(choice.modelCapability) : null;
      const imageModeModels = choice.imageModeModels;
      const imageModeRouteKeys = buildImageModeRouteKeys(members, imageModeModels);
      const resolutionOptions = capabilityProfile
        ? [...capabilityProfile.resolutionOptions]
        : isPromptOnlyImage
          ? [...V2_IMAGE_RESOLUTIONS]
          : uniqueStrings(schema.fields?.resolutionOptions, fallbackImageResolutionOptions);
      const aspectRatioOptionsByResolution = normalizeOptionsByResolution(
        capabilityProfile ? capabilityProfile.aspectRatioOptionsByResolution :
          schema.fields?.aspectRatioOptionsByResolution
      );
      const bodyResolution = readDefaultBodyString(body, ["resolution"]);
      const defaultResolution = capabilityProfile?.defaultResolution ||
        resolutionOptions.find((item) => item.toLowerCase() === bodyResolution.toLowerCase()) ||
        resolutionOptions[0] ||
        fallbackImageResolutionOptions[0];
      const aspectRatioOptions = aspectRatioOptionsByResolution
        ? resolveCanvasImageAspectRatioOptions(
            { aspectRatioOptionsByResolution } as CanvasImageModelOption,
            defaultResolution
          )
        : capabilityProfile
          ? [...capabilityProfile.aspectRatioOptions]
          : isPromptOnlyImage
          ? [...V2_IMAGE_RATIOS]
          : uniqueStrings(schema.fields?.aspectRatioOptions, fallbackImageAspectRatioOptions);
      const bodyAspectRatio = readDefaultBodyString(body, ["aspect_ratio", "aspectRatio"]);
      const defaultAspectRatio = capabilityProfile?.defaultAspectRatio ||
        aspectRatioOptions.find((item) => item.toLowerCase() === bodyAspectRatio.toLowerCase()) ||
        aspectRatioOptions[0] ||
        fallbackImageAspectRatioOptions[0];
      const referenceImageLimit = capabilityProfile?.referenceImageLimit ?? pixelProfile?.referenceImageLimit ??
        (isPromptOnlyImage ? null : resolveReferenceImageLimitFromSchema(schema));

      const modeMember = (mode: "t2i" | "i2i") => members.find((member) => member.value === imageModeModels?.[mode]);
      const textMember = imageModeModels ? modeMember("t2i") : undefined;
      const editMember = imageModeModels ? modeMember("i2i") : undefined;
      const textProfile = textMember ? buildCanvasImageModelOptions([textMember])[0] : undefined;
      const editProfile = editMember ? buildCanvasImageModelOptions([editMember])[0] : undefined;
      const imageModeParameterProfiles = textProfile && editProfile
        ? { t2i: textProfile, i2i: editProfile } : undefined;
      // Keep reference input available so an empty text-mode product can enter edit mode.
      const modeReferenceLimits = [textProfile?.referenceImageLimit, editProfile?.referenceImageLimit]
        .filter((limit): limit is number => Number.isSafeInteger(limit) && Number(limit) >= 0);
      const uploadReferenceLimit = modeReferenceLimits.length > 0 ? Math.max(...modeReferenceLimits) : referenceImageLimit;

      const channelGroup = channelFor(choice.routeKey || choice.model, imageModeRouteKeys);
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
        providerId: choice.providerId,
        credentialLabel: choice.credentialLabel,
        tool,
        ...(imageModeModels ? { imageModeModels } : {}),
        ...(imageModeRouteKeys ? { imageModeRouteKeys } : {}),
        ...(imageModeParameterProfiles ? { imageModeParameterProfiles } : {}),
        showGenerationModeControl: false,
        resolutionOptions,
        aspectRatioOptions,
        ...(aspectRatioOptionsByResolution ? { aspectRatioOptionsByResolution } : {}),
        ...(uploadReferenceLimit !== null ? { referenceImageLimit: uploadReferenceLimit } : {}),
        ...(capabilityProfile ? {
          outputFormatOptions: [...capabilityProfile.outputFormatOptions],
          defaultOutputFormat: capabilityProfile.defaultOutputFormat,
          modelCapability: choice.modelCapability
        } : {}),
        ...(pixelProfile ? { modelCapability: choice.modelCapability, outputFormatOptions: [...pixelProfile.outputFormatOptions], defaultOutputFormat: pixelProfile.defaultOutputFormat } : {}),
        defaultResolution,
        defaultAspectRatio
      };
    })
    .filter((option) => option.value && option.label);
}
