export type ProviderCapability = "chat" | "prompt" | "image" | "video" | "audio" | "upload";

export type ProviderCatalogItem = {
  id: string;
  label: string;
  status: string;
  notes: string;
  capabilities: Record<string, boolean>;
  enabledCapabilities: string[];
  models: Record<string, string[]>;
  modelMetadata?: Record<string, Record<string, ProviderModelMetadata>>;
  modelFamilies?: Record<string, ProviderModelFamily[]>;
};

export type ProviderModelMetadata = {
  label?: string;
  generationTool?: string;
  generationLabel?: string;
  hideProviderLabel?: boolean;
  respectOptionLabel?: boolean;
};

export type ProviderModelFamily = {
  generationTool?: string;
  generationLabel?: string;
  match?: {
    equals?: string[];
    prefixes?: string[];
    includes?: string[];
  };
};

export type ProviderCatalogModelPoolItem = {
  id: string;
  capability: string;
  providerId: string;
  providerLabel: string;
  credentialLabel: string;
  model: string;
  generationSupported?: boolean;
  enabled: boolean;
  isDefaultRoute: boolean;
  isDefaultModel: boolean;
};

export type ProviderCatalogResponse = {
  providers: ProviderCatalogItem[];
  defaults: Record<string, string>;
  defaultCredentialLabels: Record<string, string>;
  defaultModels: Record<string, string>;
  modelPool?: Record<string, ProviderCatalogModelPoolItem[]>;
  allModelPool?: Record<string, ProviderCatalogModelPoolItem[]>;
};

export type ProviderModelOption<TCapability = unknown> = {
  value: string;
  label: string;
  description: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  providerId?: string;
  providerLabel?: string;
  credentialLabel?: string;
  routeKey?: string;
  isDefault?: boolean;
  isDefaultModel?: boolean;
  generationSupported?: boolean;
  generationTool?: string;
  generationLabel?: string;
  modelProfile?: string;
  imageFamily?: string;
  imageMode?: "t2i" | "i2i";
  videoFamily?: string;
  videoMode?: "t2v" | "frames" | "multimodal";
  modelCapability?: TCapability;
  hideProviderLabel?: boolean;
  respectOptionLabel?: boolean;
};

export const capabilityLabelMap: Record<ProviderCapability, string> = {
  chat: "Chat",
  prompt: "Prompt",
  image: "Image",
  video: "Video",
  audio: "Audio",
  upload: "参考素材上传"
};

const normalizeId = (value: string | null | undefined) =>
  String(value || "").trim().toLowerCase();

const normalizeModelId = (value: string | null | undefined) =>
  String(value || "").trim();

const GENERIC_MODEL_SEGMENTS = new Set([
  "video",
  "image",
  "text-to-video",
  "image-to-video",
  "text2video",
  "image2video"
]);

const MODEL_TOKEN_REPLACEMENTS: ReadonlyMap<string, string> = new Map(Object.entries({
  ai: "AI",
  api: "API",
  gpt: "GPT",
  veo: "VEO"
}));

const toDisplayToken = (token: string) => {
  const normalized = String(token || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }
  const replacement = MODEL_TOKEN_REPLACEMENTS.get(normalized);
  if (replacement) {
    return replacement;
  }
  if (/^[a-z]+[0-9]+(\.[0-9]+)?$/i.test(normalized)) {
    return normalized.replace(/^([a-z]+)([0-9]+(?:\.[0-9]+)?)$/i, (_, prefix, version) => {
      const replacement =
        MODEL_TOKEN_REPLACEMENTS.get(prefix.toLowerCase()) ||
        `${prefix.charAt(0).toUpperCase()}${prefix.slice(1).toLowerCase()}`;
      return `${replacement} ${version}`;
    });
  }
  if (/^[0-9]+(\.[0-9]+)?$/.test(normalized)) {
    return normalized;
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

const pickModelLabelSegment = (model: string, compact: boolean) => {
  const segments = normalizeModelId(model)
    .split("/")
    .map((item) => item.trim())
    .filter(Boolean);
  if (segments.length <= 1) {
    return segments[0] || "";
  }
  if (!compact) {
    return segments[segments.length - 1];
  }
  const lastSegment = segments[segments.length - 1].toLowerCase();
  if (GENERIC_MODEL_SEGMENTS.has(lastSegment)) {
    return segments[0];
  }
  return segments[segments.length - 1];
};

export const formatProviderModelLabel = (
  model: string,
  options: {
    compact?: boolean;
  } = {}
) => {
  const normalized = normalizeModelId(model);
  if (!normalized) {
    return "未命名模型";
  }

  const compact = options.compact === true;
  const baseSegment = pickModelLabelSegment(normalized, compact) || normalized;
  const tokens = baseSegment
    .split(/[^a-z0-9.]+/i)
    .map((item) => toDisplayToken(item))
    .filter(Boolean);

  if (tokens.length === 0) {
    return normalized;
  }

  return (compact ? tokens.slice(0, 2) : tokens).join(" ");
};

export const getProviderModelDisplayLabel = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability,
  providerId: string | null | undefined,
  model: string | null | undefined,
  options: {
    compact?: boolean;
  } = {}
) =>
  getProviderModelMetadata(catalog, capability, providerId, model)?.label ||
  formatProviderModelLabel(String(model || ""), options);

// Public clients have no provider registry or upstream model-name mapping.
export const formatProviderDisplayLabel = (providerId: string | null | undefined) => {
  const normalized = normalizeId(providerId);
  return normalized
    ? normalized.split(/[^a-z0-9]+/i).filter(Boolean)
      .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1)).join(" ")
    : "未命名 Provider";
};

export const getProviderModelMetadata = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability,
  providerId: string | null | undefined,
  model: string | null | undefined
) => {
  const provider = findProviderById(catalog, providerId);
  const modelKey = normalizeModelId(model);
  if (!provider || !modelKey) {
    return null;
  }
  return provider.modelMetadata?.[capability]?.[modelKey] || null;
};

export const getProviderModelFamilyMatch = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability,
  providerId: string | null | undefined,
  model: string | null | undefined
) => {
  const provider = findProviderById(catalog, providerId);
  const modelKey = normalizeModelId(model).toLowerCase();
  if (!provider || !modelKey) {
    return null;
  }

  const families = Array.isArray(provider.modelFamilies?.[capability])
    ? provider.modelFamilies?.[capability] || []
    : [];

  return (
    families.find((family) => {
      const equals = Array.isArray(family.match?.equals) ? family.match.equals : [];
      const prefixes = Array.isArray(family.match?.prefixes) ? family.match.prefixes : [];
      const includes = Array.isArray(family.match?.includes) ? family.match.includes : [];
      return (
        equals.some((item) => normalizeModelId(item).toLowerCase() === modelKey) ||
        prefixes.some((item) => modelKey.startsWith(normalizeModelId(item).toLowerCase())) ||
        includes.some((item) => modelKey.includes(normalizeModelId(item).toLowerCase()))
      );
    }) || null
  );
};

export const getProviderModelGenerationBinding = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability,
  providerId: string | null | undefined,
  model: string | null | undefined
) => {
  const metadata = getProviderModelMetadata(catalog, capability, providerId, model);
  const familyMatch = getProviderModelFamilyMatch(catalog, capability, providerId, model);
  return {
    generationTool: metadata?.generationTool || familyMatch?.generationTool || undefined,
    generationLabel: metadata?.generationLabel || familyMatch?.generationLabel || undefined,
    hideProviderLabel: metadata?.hideProviderLabel || undefined,
    respectOptionLabel: metadata?.respectOptionLabel || undefined,
    metadata,
    familyMatch
  };
};

const EXPERIMENTAL_PROVIDER_MODEL_KEYS = new Set<string>([]);

const buildExperimentalProviderModelKey = ({
  capability = "",
  providerId = "",
  model = ""
}: {
  capability?: string | null | undefined;
  providerId?: string | null | undefined;
  model?: string | null | undefined;
}) =>
  [
    normalizeId(capability),
    normalizeId(providerId),
    normalizeModelId(model).toLowerCase()
  ].join("::");

export const isExperimentalProviderModel = ({
  capability = "",
  providerId = "",
  model = ""
}: {
  capability?: string | null | undefined;
  providerId?: string | null | undefined;
  model?: string | null | undefined;
}) =>
  EXPERIMENTAL_PROVIDER_MODEL_KEYS.has(
    buildExperimentalProviderModelKey({ capability, providerId, model })
  );

const appendExperimentalTag = (label: string, experimental: boolean) =>
  experimental ? `${label} (experimental)` : label;

export const findProviderById = (
  catalog: ProviderCatalogResponse | null,
  providerId: string | null | undefined
) => {
  const normalizedId = normalizeId(providerId);
  if (!normalizedId || !catalog) {
    return null;
  }
  return catalog.providers.find((provider) => provider.id === normalizedId) || null;
};

export const getCapabilityModelPool = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability
) =>
  Array.isArray(catalog?.modelPool?.[capability])
    ? catalog?.modelPool?.[capability] || []
    : [];

export const getAllCapabilityModelPool = (
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability
) =>
  Array.isArray(catalog?.allModelPool?.[capability])
    ? catalog?.allModelPool?.[capability] || []
    : getCapabilityModelPool(catalog, capability);

export const getProviderModelOptionKey = <TCapability = unknown>(
  option: Partial<ProviderModelOption<TCapability>> | null | undefined
) => {
  const routeKey = normalizeModelId(option?.routeKey);
  if (routeKey) {
    return routeKey;
  }

  return [
    normalizeId(option?.providerId),
    normalizeId(option?.credentialLabel),
    normalizeModelId(option?.value)
  ].join("::");
};

export const buildCapabilityRouteKey = (
  capability: ProviderCapability,
  {
    providerId = "",
    credentialLabel = "",
    model = ""
  }: {
    providerId?: string | null | undefined;
    credentialLabel?: string | null | undefined;
    model?: string | null | undefined;
  }
) => {
  const normalizedCapability = normalizeId(capability);
  const normalizedProviderId = normalizeId(providerId);
  const normalizedCredentialLabel = normalizeId(credentialLabel);
  const normalizedModel = normalizeModelId(model);

  if (
    !normalizedCapability ||
    !normalizedProviderId ||
    !normalizedCredentialLabel ||
    !normalizedModel
  ) {
    return "";
  }

  return [
    normalizedCapability,
    normalizedProviderId,
    normalizedCredentialLabel,
    normalizedModel
  ].join("::");
};

export type ProviderModelSelection = {
  routeKey?: string | null;
  model?: string | null;
  providerId?: string | null;
  credentialLabel?: string | null;
};

export const findProviderModelOption = <TOption extends ProviderModelOption>(
  options: readonly TOption[],
  {
    routeKey = "",
    model = "",
    providerId = "",
    credentialLabel = ""
  }: ProviderModelSelection = {}
): TOption | null => {
  const normalizedRouteKey = normalizeModelId(routeKey);
  if (normalizedRouteKey) {
    const routeMatch = options.find((option) => getProviderModelOptionKey(option) === normalizedRouteKey);
    if (routeMatch) {
      return routeMatch;
    }
  }

  const normalizedModel = normalizeModelId(model);
  if (!normalizedModel) {
    return null;
  }

  const normalizedProviderId = normalizeId(providerId);
  const normalizedCredentialLabel = normalizeId(credentialLabel);

  const exactMatch = options.find((option) => {
    if (normalizeModelId(option.value) !== normalizedModel) {
      return false;
    }
    if (normalizedProviderId && normalizeId(option.providerId) !== normalizedProviderId) {
      return false;
    }
    if (
      normalizedCredentialLabel &&
      normalizeId(option.credentialLabel) !== normalizedCredentialLabel
    ) {
      return false;
    }
    return true;
  });

  if (exactMatch) {
    return exactMatch;
  }

  const defaultModelMatch = options.find(
    (option) => normalizeModelId(option.value) === normalizedModel && option.isDefaultModel
  );
  if (defaultModelMatch) {
    return defaultModelMatch;
  }

  const defaultRouteMatch = options.find(
    (option) => normalizeModelId(option.value) === normalizedModel && option.isDefault
  );
  if (defaultRouteMatch) {
    return defaultRouteMatch;
  }

  return options.find((option) => normalizeModelId(option.value) === normalizedModel) || null;
};

export const getPreferredProviderModelOption = <TOption extends ProviderModelOption>(
  options: readonly TOption[],
  {
    routeKey = "",
    model = "",
    providerId = "",
    credentialLabel = ""
  }: ProviderModelSelection = {}
): TOption | null =>
  findProviderModelOption(options, { routeKey, model, providerId, credentialLabel }) ||
  options.find((option) => option.isDefaultModel) ||
  options.find((option) => option.isDefault) ||
  options[0] ||
  null;

const buildProviderRouteDescription = (
  capability: ProviderCapability,
  option: ProviderCatalogModelPoolItem
) => {
  const parts = [
    option.providerLabel ||
      formatProviderDisplayLabel(option.providerId) ||
      capabilityLabelMap[capability] ||
      capability
  ];
  if (normalizeId(option.credentialLabel)) {
    parts.push(option.credentialLabel);
  }
  if (option.isDefaultModel) {
    parts.push("默认模型");
  } else if (option.isDefaultRoute) {
    parts.push("默认通道");
  }
  return parts.join(" / ");
};

export const getProviderModelOptions = <TCapability = unknown>(
  catalog: ProviderCatalogResponse | null,
  capability: ProviderCapability,
  fallbackOptions: ProviderModelOption<TCapability>[] = []
): ProviderModelOption<TCapability>[] => {
  if (!catalog) {
    return fallbackOptions;
  }

  const modelPool = getCapabilityModelPool(catalog, capability);
  if (modelPool.length > 0) {
    return modelPool.map((item) => {
      const binding = getProviderModelGenerationBinding(
        catalog,
        capability,
        item.providerId,
        item.model
      );
      const isExperimental = isExperimentalProviderModel({
        capability,
        providerId: item.providerId,
        model: item.model
      });

      return {
        value: item.model,
        label: appendExperimentalTag(
          binding.metadata?.label || formatProviderModelLabel(item.model),
          isExperimental
        ),
        description: `${buildProviderRouteDescription(capability, item)}${
          isExperimental ? " / experimental" : ""
        }`,
        providerId: item.providerId,
        providerLabel: item.providerLabel,
        credentialLabel: item.credentialLabel,
        routeKey: item.id,
        isDefault: item.isDefaultRoute,
        isDefaultModel: item.isDefaultModel,
        generationSupported: item.generationSupported,
        generationTool: binding.generationTool,
        generationLabel: binding.generationLabel,
        hideProviderLabel: binding.hideProviderLabel,
        respectOptionLabel: binding.respectOptionLabel
      };
    });
  }

  const defaultProviderId = normalizeId(catalog.defaults?.[capability]);
  const defaultProvider = findProviderById(catalog, defaultProviderId);
  const provider = defaultProvider || catalog.providers.find((item) => item.capabilities?.[capability]) || null;
  const models = Array.isArray(provider?.models?.[capability]) ? provider.models[capability] : [];

  if (!models.length) {
    return fallbackOptions;
  }

  return models.map((model) => {
    const binding = getProviderModelGenerationBinding(
      catalog,
      capability,
      provider?.id,
      model
    );
    const isExperimental = isExperimentalProviderModel({
      capability,
      providerId: provider?.id,
      model
    });

    return {
      value: model,
      label: appendExperimentalTag(
        binding.metadata?.label || formatProviderModelLabel(model),
        isExperimental
      ),
      description: `${provider ? `来自 ${provider.label || formatProviderDisplayLabel(provider.id)}` : capabilityLabelMap[capability]}${
        isExperimental ? " / experimental" : ""
      }`,
      providerId: provider?.id,
      providerLabel: provider?.label,
      credentialLabel: String(catalog.defaultCredentialLabels?.[capability] || "").trim() || undefined,
      isDefault: provider?.id === defaultProviderId,
      isDefaultModel: normalizeModelId(catalog.defaultModels?.[capability]) === normalizeModelId(model),
      generationSupported: true,
      generationTool: binding.generationTool,
      generationLabel: binding.generationLabel,
      hideProviderLabel: binding.hideProviderLabel,
      respectOptionLabel: binding.respectOptionLabel
    };
  });
};

export const getGenerationProviderModelOptions = <TCapability = unknown>(
  catalog: ProviderCatalogResponse | null,
  capability: Extract<ProviderCapability, "image" | "video">
) =>
  getProviderModelOptions<TCapability>(catalog, capability).filter((option) => {
    return option.generationSupported !== false;
  });
