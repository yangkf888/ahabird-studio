import { getProviderModelOptionKey, type ProviderModelOption } from "./publicProviders";
import { resolveImageToolFromOption, resolveVideoToolFromOption } from "./publicGenerationModels";
import type { ImageTool, VideoTool } from "@ahabird/generation-schema/schema";
export type ResolvedGenerationModelChoice<TTool extends string, TCapability = unknown> = {
  value: string;
  label: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  description?: string | null;
  model: string;
  tool: TTool;
  providerId?: string;
  providerLabel?: string;
  credentialLabel?: string;
  routeKey?: string;
  routeKeys?: string[];
  isDefault?: boolean;
  isDefaultModel?: boolean;
  modelProfile?: string;
  modelCapability?: TCapability;
  imageFamily?: string;
  imageMode?: "t2i" | "i2i";
  videoFamily?: string;
  videoMode?: "t2v" | "frames" | "multimodal";
  imageModeVariants?: Partial<Record<"t2i" | "i2i", ResolvedGenerationModelChoice<TTool, TCapability>>>;
  videoModeModels?: {
    t2v: string;
    i2v: string;
  };
  videoModeVariants?: Record<string, ResolvedVideoModeVariant<TCapability>>;
  imageModeModels?: {
    t2i: string;
    i2i: string;
  };
};

export type ResolvedGenerationModelChoiceGroup<
  TTool extends string,
  TMember = ProviderModelOption,
  TCapability = unknown
> = {
  choice: ResolvedGenerationModelChoice<TTool, TCapability>;
  members: TMember[];
};

export type ResolvedVideoModeVariant<TCapability = unknown> = {
  model: string;
  label: string;
  routeKey?: string;
  modelProfile?: string;
  providerId?: string;
  credentialLabel?: string;
  modelCapability?: TCapability;
  videoMode?: "t2v" | "frames" | "multimodal";
};


const normalize = (value: string | null | undefined) => String(value || "").trim();
const publicAlias = (value: string | null | undefined) => normalize(value).startsWith("msr_");
const keySegment = (value: string) => encodeURIComponent(value);
const compareDefaults = (left: ProviderModelOption | ResolvedGenerationModelChoice<string>, right: ProviderModelOption | ResolvedGenerationModelChoice<string>) =>
  Number(Boolean(right.isDefaultModel)) - Number(Boolean(left.isDefaultModel)) ||
  Number(Boolean(right.isDefault)) - Number(Boolean(left.isDefault));

type Mode = "t2i" | "i2i" | "t2v" | "i2v" | "reference" | "edit" | "frames" | "multimodal";
const IMAGE_MODE_PROFILES: Readonly<Record<string, Mode>> = { ip_t2i_v1: "t2i", ip_i2i_v1: "i2i" };
const VIDEO_MODE_PROFILES: Readonly<Record<string, Mode>> = {
  vp_imgref7_t2v_v1: "t2v", vp_imgref7_i2v_v1: "i2v",
  vp_flex_v1: "t2v", vp_taudio_v1: "t2v", vp_img1_v1: "i2v", vp_frame2_v1: "i2v", vp_refpack_v1: "reference",
  vp_refmedia_v1: "reference", vp_editref_v1: "edit", vp_srcedit_v1: "edit"
};
const IMAGE_PAIR_TOOLS = new Set<string>(["image_nano_edit", "image_gpt_image_2", "image_seedream_lite"]);
const VIDEO_FAMILY_TOOLS = new Set<string>(["happyhorse_video", "wan27_video"]);
const VIDEO_MODES: Readonly<Record<string, string>> = { t2v: "文生视频", i2v: "图生视频", reference: "全能参考", edit: "视频编辑", frames: "首尾帧", multimodal: "全能参考" };

function choiceFromOption<TTool extends string, TCapability>(option: ProviderModelOption<TCapability>, tool: TTool): ResolvedGenerationModelChoice<TTool, TCapability> {
  return {
    value: getProviderModelOptionKey(option), model: option.value, tool,
    label: option.label || option.generationLabel || option.value,
    description: option.description, channelLabel: option.channelLabel, badgeText: option.badgeText, capabilityTags: option.capabilityTags,
    providerId: option.providerId, providerLabel: option.providerLabel, credentialLabel: option.credentialLabel,
    routeKey: option.routeKey, isDefault: option.isDefault, isDefaultModel: option.isDefaultModel,
    modelProfile: option.modelProfile, modelCapability: option.modelCapability,
    imageFamily: option.imageFamily, imageMode: option.imageMode,
    videoFamily: option.videoFamily, videoMode: option.videoMode
  };
}

function modeOf(choice: ResolvedGenerationModelChoice<string>, kind: "image" | "video"): Mode | undefined {
  return kind === "image" ? choice.imageMode || IMAGE_MODE_PROFILES[normalize(choice.modelProfile)]
    : choice.videoMode || VIDEO_MODE_PROFILES[normalize(choice.modelProfile)];
}

function groupKey(choice: ResolvedGenerationModelChoice<string>, kind: "image" | "video" | "audio") {
  let family = "";
  if (kind === "image" && choice.imageFamily) {
    return ["aggregate", kind, choice.tool, choice.imageFamily].map(keySegment).join("::");
  }
  if (kind === "video" && choice.videoFamily) {
    return ["aggregate", kind, choice.tool, choice.videoFamily].map(keySegment).join("::");
  }
  if (kind === "image" && IMAGE_PAIR_TOOLS.has(choice.tool) && publicAlias(choice.model)) {
    family = "ip_mode_pair_v1";
  }
  if (kind === "video" && publicAlias(choice.model)) {
    const profile = normalize(choice.modelProfile);
    if (["vp_imgref7_v1", "vp_imgref7_t2v_v1", "vp_imgref7_i2v_v1"].includes(profile)) family = "vp_imgref7_v1";
    if (modeOf(choice, "video") && !family) family = "public-video-modes";
  }
  // Distinct merchant products retain their labels even with equal capabilities.
  return ["aggregate", kind, choice.tool, family || choice.model, ...(family ? [choice.label] : []),
    ...(family && normalize(choice.channelLabel) ? [normalize(choice.channelLabel)] : []),
    ...(kind === "image" ? [choice.providerId || "", choice.credentialLabel || ""] : [])]
    .map(keySegment).join("::");
}

const routeKeysOf = (choices: readonly ResolvedGenerationModelChoice<string>[]) => Array.from(new Set(
  choices.flatMap((choice) => [choice.routeKey, choice.value, ...(choice.routeKeys || [])]).map(normalize).filter(Boolean)
));

function buildGroups<TTool extends string, TCapability>(options: ProviderModelOption<TCapability>[], kind: "image" | "video", resolveTool: (option: ProviderModelOption<TCapability>) => TTool): ResolvedGenerationModelChoiceGroup<TTool, ProviderModelOption<TCapability>, TCapability>[] {
  const groups = new Map<string, { option: ProviderModelOption<TCapability>; choice: ResolvedGenerationModelChoice<TTool, TCapability> }[]>();
  for (const option of options) {
    if (option.generationTool === "character") continue;
    const choice = choiceFromOption(option, resolveTool(option));
    const key = groupKey(choice, kind);
    const current = groups.get(key) || [];
    current.push({ option, choice });
    groups.set(key, current);
  }
  return Array.from(groups, ([key, records]) => {
    const ordered = [...records].sort((left, right) => compareDefaults(left.choice, right.choice) ||
      (kind === "image" ? Number(modeOf(right.choice, "image") === "t2i") - Number(modeOf(left.choice, "image") === "t2i") : 0) ||
      left.choice.label.localeCompare(right.choice.label, "zh-CN"));
    const representative = ordered[0]!.choice;
    const members = records.map((record) => record.option);
    if (records.length === 1 && !(representative.imageFamily || representative.videoFamily)) return { choice: representative, members };
    const choice: ResolvedGenerationModelChoice<TTool, TCapability> = {
      ...representative, value: records.length === 1 ? representative.value : key,
      routeKey: records.length === 1 ? representative.routeKey : undefined, routeKeys: routeKeysOf(records.map((record) => record.choice))
    };
    const byMode: Partial<Record<Mode, string>> = {};
    for (const record of ordered) {
      const mode = modeOf(record.choice, kind);
      if (mode) byMode[mode] ||= record.choice.model;
    }
    if (kind === "image") {
      if (!byMode.t2i && !byMode.i2i && publicAlias(representative.model) && IMAGE_PAIR_TOOLS.has(representative.tool)) {
        const models = Array.from(new Set(ordered.map((record) => record.choice.model)));
        if (models.length >= 2) [byMode.t2i, byMode.i2i] = models;
      }
      if (byMode.t2i && byMode.i2i && byMode.t2i !== byMode.i2i) {
        choice.imageModeModels = { t2i: byMode.t2i, i2i: byMode.i2i };
        choice.imageModeVariants = Object.fromEntries(["t2i", "i2i"].map((mode) => [mode,
          ordered.find((record) => record.choice.model === byMode[mode as "t2i" | "i2i"])!.choice]));
        choice.label = choice.label.replace(/\s*(?:[·•|/-]\s*)?(?:文生图|图生图|参考图|text.to.image|image.to.image)\s*$/iu, "").trim();
      }
      if (choice.imageFamily) {
        choice.imageModeVariants = Object.fromEntries(ordered.filter(record => record.choice.imageMode)
          .map(record => [record.choice.imageMode!, record.choice]));
      }
    } else {
      if (byMode.t2v && byMode.i2v && byMode.t2v !== byMode.i2v) choice.videoModeModels = { t2v: byMode.t2v, i2v: byMode.i2v };
      if (normalize(representative.modelProfile).startsWith("vp_imgref7_")) choice.modelProfile = "vp_imgref7_v1";
      if (VIDEO_FAMILY_TOOLS.has(representative.tool) || choice.videoFamily) {
        const variants: Record<string, ResolvedVideoModeVariant<TCapability>> = {};
        for (const record of ordered) {
          const mode = modeOf(record.choice, "video");
          if (!mode || variants[mode]) continue;
          variants[mode] = {
            model: record.choice.model,
            label: mode === "i2v" && representative.tool === "wan27_video" ? "图生视频 / 首尾帧" : VIDEO_MODES[mode] || record.choice.label,
            routeKey: record.choice.routeKey, modelProfile: record.choice.modelProfile,
            modelCapability: record.choice.modelCapability, videoMode: record.choice.videoMode
          };
        }
        if (Object.keys(variants).length) choice.videoModeVariants = variants;
      }
    }
    return { choice, members };
  });
}

export const buildImageGenerationModelChoiceGroups = <TCapability = unknown>(options: ProviderModelOption<TCapability>[]) => buildGroups<ImageTool, TCapability>(options, "image", resolveImageToolFromOption);
export const buildVideoGenerationModelChoiceGroups = <TCapability = unknown>(options: ProviderModelOption<TCapability>[]) => buildGroups<VideoTool, TCapability>(options, "video", resolveVideoToolFromOption);
export const buildImageGenerationModelChoices = <TCapability = unknown>(options: ProviderModelOption<TCapability>[]) => buildImageGenerationModelChoiceGroups(options).map((group) => group.choice);
// Keep the product selection stable while selecting the complete execution variant.
export function resolveGenerationImageModeChoice<TTool extends string, TCapability>(
  choice: ResolvedGenerationModelChoice<TTool, TCapability>, hasReferenceImages: boolean
): ResolvedGenerationModelChoice<TTool, TCapability> {
  const variant = choice.imageModeVariants?.[hasReferenceImages ? "i2i" : "t2i"];
  return variant ? { ...choice, ...variant, value: choice.value, label: choice.label, channelLabel: choice.channelLabel,
    imageModeModels: choice.imageModeModels, imageModeVariants: choice.imageModeVariants,
    routeKeys: choice.routeKeys } : choice;
}
export function hasGenerationImageReferences(payload: Record<string, unknown> | null | undefined): boolean {
  if (!payload) return false;
  const nested = payload.references && typeof payload.references === "object"
    ? (payload.references as Record<string, unknown>).images : undefined;
  return [nested, payload.image_urls, payload.image_input, payload.imageInput, payload.imageUrls,
    payload.images].some((value) => Array.isArray(value) &&
      value.some((reference) => typeof reference === "string" && reference.trim().length > 0));
}
export const buildVideoGenerationModelChoices = <TCapability = unknown>(options: ProviderModelOption<TCapability>[]) => buildVideoGenerationModelChoiceGroups(options).map((group) => group.choice);
export const buildAudioGenerationModelChoices = <TCapability = unknown>(options: ProviderModelOption<TCapability>[]): ResolvedGenerationModelChoice<"tts" | "music", TCapability>[] => {
  const groups = new Map<string, ResolvedGenerationModelChoice<"tts" | "music", TCapability>[]>();
  for (const option of options) {
    const choice = choiceFromOption(option, option.generationTool === "music" ? "music" : "tts");
    const key = groupKey(choice, "audio");
    groups.set(key, [...(groups.get(key) || []), choice]);
  }
  return Array.from(groups, ([key, choices]) => ({
    ...[...choices].sort((left, right) => compareDefaults(left, right) || left.label.localeCompare(right.label, "zh-CN"))[0]!,
    value: key, routeKeys: routeKeysOf(choices)
  }));
};

export function resolveGenerationVideoModeVariant<TTool extends string, TCapability>(choice: Partial<ResolvedGenerationModelChoice<TTool, TCapability>> | null | undefined, mode: string | null | undefined) {
  const variants = choice?.videoModeVariants;
  return variants ? variants[normalize(mode).toLowerCase()] || variants.t2v || Object.values(variants)[0] || null : null;
}
export function resolveGenerationVideoModeChoice<TTool extends string, TCapability>(
  choice: ResolvedGenerationModelChoice<TTool, TCapability>, mode: string | null | undefined
): ResolvedGenerationModelChoice<TTool, TCapability> {
  const variant = resolveGenerationVideoModeVariant(choice, mode);
  return variant ? { ...choice, ...variant, value: choice.value, label: choice.label } : choice;
}
export function resolveGenerationVideoModeByModel<TTool extends string>(choice: Partial<ResolvedGenerationModelChoice<TTool>> | null | undefined, model: string | null | undefined) {
  const target = normalize(model);
  const matches = Object.entries(choice?.videoModeVariants || {}).filter(([, variant]) => normalize(variant.model) === target || normalize(variant.modelProfile) === target);
  return target && matches.length === 1 ? matches[0]![0] : "";
}
function containsModel(choice: ResolvedGenerationModelChoice<string>, model: string) {
  return normalize(choice.model) === model || Object.values(choice.imageModeModels || {}).includes(model) ||
    Object.values(choice.videoModeModels || {}).includes(model) ||
    Object.values(choice.videoModeVariants || {}).some((variant) => variant.model === model || variant.routeKey === model);
}
export function getPreferredGenerationModelChoice<TChoice extends ResolvedGenerationModelChoice<string>>(choices: TChoice[], selection: { routeKey?: string | null; model?: string | null; providerId?: string | null; credentialLabel?: string | null } = {}): TChoice | null {
  const routeKey = normalize(selection.routeKey);
  const model = normalize(selection.model);
  return (routeKey ? choices.find((choice) => choice.value === routeKey || choice.routeKey === routeKey || choice.routeKeys?.includes(routeKey)) : null) ||
    (model ? choices.find((choice) => containsModel(choice, model)) : null) ||
    choices.find((choice) => choice.isDefaultModel) || choices.find((choice) => choice.isDefault) || choices[0] || null;
}
export function isVideoPayloadModelScopedToGenerationChoice(choices: ResolvedGenerationModelChoice<VideoTool>[], selectedChoice: ResolvedGenerationModelChoice<VideoTool> | null | undefined, payloadModel: string | null | undefined) {
  const target = normalize(payloadModel);
  return Boolean(selectedChoice && target && choices.some((choice) => choice.value === selectedChoice.value && containsModel(choice, target)));
}
