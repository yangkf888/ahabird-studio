import type { GenerationParameterField } from "./GenerationParameterFields";
import { ratioLabel } from "../../app/ui/creation-defaults";
import {
  resolveGenerationImageAspectRatioOptions,
  resolveGenerationImageParameters,
  resolveGenerationImageResolutionOptions,
  resolveGenerationVideoFieldVisibility,
  resolveGenerationVideoModeParameterProfile,
  resolveGenerationVideoParameters,
  type GenerationImageModelProfile,
  type GenerationImageParameterValues,
  type GenerationVideoModelProfile,
  type GenerationVideoParameterValues
} from "./modelProfiles";

export type GenerationImageParameterCallbacks = {
  onAspectRatioChange: (value: string) => void;
  onResolutionChange: (value: string) => void;
};

export type GenerationVideoParameterCallbacks = {
  onAspectRatioChange: (value: string) => void;
  onResolutionChange: (value: string) => void;
  onDurationChange: (value: string) => void;
  onAdvancedChange: (fieldId: string, value: string) => void;
};

export function buildGenerationImageParameterFields({
  modelProfile,
  values,
  callbacks
}: {
  modelProfile: Partial<GenerationImageModelProfile> | null | undefined;
  values?: GenerationImageParameterValues;
  callbacks: GenerationImageParameterCallbacks;
}): GenerationParameterField[] {
  if (!modelProfile) return [];

  const parameters = resolveGenerationImageParameters(modelProfile, values);
  const aspectRatioOptions = resolveGenerationImageAspectRatioOptions(
    modelProfile,
    parameters.resolution
  );
  const resolutionOptions = resolveGenerationImageResolutionOptions(modelProfile);

  return [
    {
      id: "aspect-ratio",
      label: "比例",
      type: "choices",
      value: parameters.aspectRatio,
      options: aspectRatioOptions.map((value) => ({ value, label: ratioLabel(value) })),
      onChange: callbacks.onAspectRatioChange
    },
    {
      id: "resolution",
      label: "清晰度",
      type: "choices",
      value: parameters.resolution,
      options: resolutionOptions.map((value) => ({ value, label: value })),
      onChange: callbacks.onResolutionChange
    }
  ];
}

export function buildGenerationVideoParameterFields({
  modelProfile,
  values,
  callbacks,
  includeCollapsedAdvanced = true
}: {
  modelProfile: Partial<GenerationVideoModelProfile> | null | undefined;
  values?: GenerationVideoParameterValues;
  callbacks: GenerationVideoParameterCallbacks;
  includeCollapsedAdvanced?: boolean;
}): GenerationParameterField[] {
  if (!modelProfile) return [];

  const parameters = resolveGenerationVideoParameters(modelProfile, values);
  const activeProfile =
    resolveGenerationVideoModeParameterProfile(modelProfile, parameters.generationMode) ||
    modelProfile;
  const visibility = resolveGenerationVideoFieldVisibility(modelProfile, {
    generationMode: parameters.generationMode
  });
  const fields: GenerationParameterField[] = [];

  const aspectRatioOptions = activeProfile.aspectRatioOptionsByResolution?.[parameters.resolution] || activeProfile.aspectRatioOptions || [];
  const resolutionOptions = activeProfile.resolutionOptions || [];
  const durationOptions = activeProfile.durationOptions || [];
  const advancedFields = activeProfile.advancedFields || [];

  if (visibility.aspectRatio && aspectRatioOptions.length > 0) {
    fields.push({
      id: "aspect-ratio",
      label: "比例",
      type: "choices",
      value: parameters.aspectRatio,
      options: aspectRatioOptions.map((value) => ({ value, label: ratioLabel(value) })),
      onChange: callbacks.onAspectRatioChange
    });
  }

  if (visibility.resolution && resolutionOptions.length > 0) {
    fields.push({
      id: "resolution",
      label: "清晰度",
      type: "choices",
      value: parameters.resolution,
      options: resolutionOptions.map((value) => ({ value, label: /^\d+k$/i.test(value) ? value.toUpperCase() : value })),
      onChange: callbacks.onResolutionChange
    });
  }

  if (visibility.duration && durationOptions.length > 0) {
    fields.push({
      id: "duration",
      label: "视频时长",
      type: "discrete-range",
      value: parameters.duration,
      options: durationOptions.map((value) => ({ value, label: value })),
      valueSuffix: "s",
      onChange: callbacks.onDurationChange
    });
  }

  for (const field of advancedFields) {
    if (field.collapsed && !includeCollapsedAdvanced) continue;
    fields.push({
      id: field.key,
      label: field.label,
      type: "choices",
      value: parameters.advanced[field.key] || field.defaultValue,
      options: field.options,
      onChange: (value) => callbacks.onAdvancedChange(field.key, value)
    });
  }

  return fields;
}
