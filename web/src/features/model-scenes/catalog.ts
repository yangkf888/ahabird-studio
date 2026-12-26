import type { ModelChannelGroup, ModelChannelSection } from "@ahabird/frontend-core/model-channel-groups";
import type { ProviderCapability, ProviderModelOption } from "../providers/catalog";
import type { V2PublicModelCapabilityContract } from "./model-capability";
import { resolvePublicGenerationToolAlias } from "./publicToolAliases";

// The public catalog counts routes per scene. One model may publish several modes.
export const MAX_MODEL_SCENE_OPTIONS = 10_000;

export function createModelChannelLookup(groups: readonly ModelChannelGroup[]) {
  const channels = new Map<string, ModelChannelSection>();
  groups.forEach(({ members, ...group }, order) => {
    const section = { ...group, order };
    for (const alias of members) channels.set(alias, section);
  });
  return (route: string, variants?: Readonly<Record<string, string>>) =>
    channels.get(route) ?? Object.values(variants || {}).map(alias => channels.get(alias)).find(Boolean);
}

export type RuntimeModelSceneCapability = Extract<
  ProviderCapability,
  "prompt" | "image" | "video" | "audio"
>;

export type RuntimeModelSceneOption = {
  bindingId: string;
  routeKey?: string;
  model: string;
  label: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  priceText?: string;
  referenceVideoBySecond?: true;
  capabilityTags?: readonly string[];
  description?: string | null;
  providerId: string;
  providerLabel?: string;
  credentialLabel?: string;
  isDefault?: boolean;
  generationTool?: string;
  generationLabel?: string;
  modelProfile?: string;
  modelCapability?: V2PublicModelCapabilityContract;
  imageFamily?: string;
  imageMode?: "t2i" | "i2i";
  videoFamily?: string;
  videoMode?: "t2v" | "frames" | "multimodal";
};

export type RuntimeModelScene = {
  sceneKey: string;
  sceneName: string;
  sceneGroup: string;
  sceneType: "fixed" | "selectable";
  capability: RuntimeModelSceneCapability;
  visibleToUser: boolean;
  allowUserSelection: boolean;
  defaultBindingId: string;
  defaultRouteKey?: string;
  defaultOption?: RuntimeModelSceneOption | null;
  channelGroups?: readonly ModelChannelGroup[];
  options: RuntimeModelSceneOption[];
};

export type RuntimeModelSceneCatalogResponse = {
  catalogVersion?: string;
  scenes: Record<string, RuntimeModelScene>;
};

const normalizeString = (value: string | null | undefined) => String(value || "").trim();

export function getRuntimeModelScene(
  catalog: RuntimeModelSceneCatalogResponse | null,
  sceneKey: string | null | undefined
) {
  const normalizedSceneKey = normalizeString(sceneKey);
  if (!catalog || !normalizedSceneKey) {
    return null;
  }

  return catalog.scenes[normalizedSceneKey] || null;
}

export function toProviderModelOptionFromSceneOption(
  _scene: RuntimeModelScene,
  option: RuntimeModelSceneOption
): ProviderModelOption {
  return {
    value: option.model,
    label: option.label,
    description: normalizeString(option.description),
    channelLabel: option.channelLabel,
    badgeText: option.priceText || option.badgeText,
    capabilityTags: option.capabilityTags,
    providerId: option.providerId,
    providerLabel: option.providerLabel,
    credentialLabel: option.credentialLabel,
    routeKey: normalizeString(option.routeKey) || option.bindingId,
    isDefault: option.isDefault,
    isDefaultModel: option.isDefault,
    generationTool: resolvePublicGenerationToolAlias(option.generationTool),
    generationLabel: option.generationLabel || option.label,
    modelProfile: option.modelProfile,
    modelCapability: option.modelCapability,
    imageFamily: option.imageFamily,
    imageMode: option.imageMode,
    videoFamily: option.videoFamily,
    videoMode: option.videoMode,
    hideProviderLabel: true,
    respectOptionLabel: true
  };
}

export function getModelSceneProviderModelOptions(
  catalog: RuntimeModelSceneCatalogResponse | null,
  sceneKey: string | null | undefined
) {
  const scene = getRuntimeModelScene(catalog, sceneKey);
  if (!scene) {
    return [];
  }

  return (Array.isArray(scene.options) ? scene.options : []).map((option) =>
    toProviderModelOptionFromSceneOption(scene, option)
  );
}
