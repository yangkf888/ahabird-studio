import type { GenerationImageModelProfile } from "../modelProfiles";
import { buildGenerationImageParameterFields as buildProfileImageParameterFields } from "../visualParameterFields";
import type { GenerationParameterField } from "../GenerationParameterFields";
import type { GenerationFieldState } from "./field-state";
import type { ToolMediaSlotSchema } from "../../model-scenes/generation-schema";
import { resolveDynamicImageCapabilityProfile,
  type V2DynamicImageCapabilityProfile,
  type V2PublicModelCapabilityContract } from "../../model-scenes/model-capability";
import type { V2DynamicImageValues } from "../submission/dynamic-image-generation";

export function buildGenerationImageMediaSlotSchemas({
  slots,
  modelOption
}: {
  slots: readonly ToolMediaSlotSchema[];
  modelOption: Partial<GenerationImageModelProfile> | null | undefined;
}): ToolMediaSlotSchema[] {
  const limit = modelOption?.referenceImageLimit;
  if (!Number.isSafeInteger(limit) || Number(limit) < 0) return [...slots];
  if (limit === 0) return [];
  return slots.map((slot) => slot.libraryType === "image"
    ? { ...slot, limit: Number(limit) }
    : slot);
}

export const resolveGenerationImageParameterProfile = (
  dynamicProfile: V2DynamicImageCapabilityProfile | null,
  standardProfile: Partial<GenerationImageModelProfile> | null | undefined
) => dynamicProfile ? { referenceImageLimit: dynamicProfile.referenceImageLimit } : standardProfile;

export function buildGenerationImageParameterFields({
  modelOption,
  fieldState
}: {
  modelOption: GenerationImageModelProfile | null | undefined;
  fieldState: GenerationFieldState;
}): GenerationParameterField[] {
  const fields = buildProfileImageParameterFields({
    modelProfile: modelOption,
    values: {
      aspectRatio: fieldState.values.aspectRatio,
      resolution: fieldState.values.resolution
    },
    callbacks: {
      onAspectRatioChange: fieldState.actions.aspectRatio,
      onResolutionChange: fieldState.actions.resolution
    }
  });
  const outputFormats = modelOption?.outputFormatOptions || [];
  if (outputFormats.length === 0) return fields;
  const selected = outputFormats.includes(fieldState.values.outputFormat)
    ? fieldState.values.outputFormat
    : modelOption?.defaultOutputFormat || outputFormats[0] || "";
  return [...fields, {
    id: "output-format",
    label: "输出格式",
    type: "choices",
    value: selected,
    options: outputFormats.map((value) => ({ value, label: value })),
    onChange: fieldState.actions.outputFormat
  }];
}

export function resolveGenerationDynamicImageProfile(
  capability: V2PublicModelCapabilityContract | null | undefined
) {
  if (capability?.schema.inputContractVersion !== "image.v2") return null;
  try { return resolveDynamicImageCapabilityProfile(capability); } catch { return null; }
}

export function buildGenerationDynamicImageParameterFields({ profile, payload, updatePayload }: {
  profile: V2DynamicImageCapabilityProfile;
  payload: Record<string, unknown> | null;
  updatePayload: (mutate: (value: Record<string, unknown>) => void) => void;
}) {
  const read = (value: unknown, fallback: number) => Number.isSafeInteger(value)
    ? Number(value) : fallback;
  const quality = String(payload?.quality || "");
  const outputFormat = String(payload?.output_format || payload?.outputFormat || "").toLowerCase();
  return buildDynamicImageParameterFields({ profile, values: {
    width: read(payload?.width, profile.width.defaultValue),
    height: read(payload?.height, profile.height.defaultValue),
    quality: profile.qualityOptions.includes(quality) ? quality : profile.defaultQuality,
    outputFormat: profile.outputFormatOptions.includes(outputFormat)
      ? outputFormat : profile.defaultOutputFormat
  }, onChange: (patch) => updatePayload((value) => {
    if (patch.width !== undefined) value.width = patch.width;
    if (patch.height !== undefined) value.height = patch.height;
    if (patch.quality !== undefined) value.quality = patch.quality;
    if (patch.outputFormat !== undefined) value.output_format = patch.outputFormat;
  }) });
}


export function buildDynamicImageParameterFields({ profile, values, onChange }:
  { profile: V2DynamicImageCapabilityProfile; values: V2DynamicImageValues;
    onChange: (patch: Partial<V2DynamicImageValues>) => void }): GenerationParameterField[] {
  return [{ id: "width", label: "宽度", type: "number", value: values.width,
    min: profile.width.minimum, max: profile.width.maximum, step: profile.width.step,
    valueSuffix: "px", onChange: (width) => onChange({ width }) },
  { id: "height", label: "高度", type: "number", value: values.height,
    min: profile.height.minimum, max: profile.height.maximum, step: profile.height.step,
    valueSuffix: "px", onChange: (height) => onChange({ height }) },
  { id: "quality", label: "质量", type: "choices", value: values.quality,
    options: profile.qualityOptions.map((value) => ({ value, label: value })),
    onChange: (quality) => onChange({ quality }) },
  { id: "output-format", label: "输出格式", type: "choices", value: values.outputFormat,
    options: profile.outputFormatOptions.map((value) => ({ value, label: value })),
    onChange: (outputFormat) => onChange({ outputFormat }) },
  ...(profile.supportsGoogleSearch ? [{ id: "google-search", label: "联网搜索",
    type: "choices" as const, value: values.googleSearch ? "true" : "false",
    options: [{ value: "false", label: "关闭" }, { value: "true", label: "开启" }],
    onChange: (value: string) => onChange({ googleSearch: value === "true" }) }] : [])];
}
