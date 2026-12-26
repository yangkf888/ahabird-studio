import * as shared from "@ahabird/model-catalog/public-providers";
import type { V2PublicModelCapabilityContract } from "../model-scenes/model-capability";

export type {
  ProviderCapability, ProviderCatalogItem, ProviderModelMetadata, ProviderModelFamily,
  ProviderCatalogModelPoolItem, ProviderCatalogResponse, ProviderModelSelection
} from "@ahabird/model-catalog/public-providers";
export {
  capabilityLabelMap, formatProviderModelLabel, getProviderModelDisplayLabel,
  formatProviderDisplayLabel, getProviderModelMetadata, getProviderModelFamilyMatch,
  getProviderModelGenerationBinding, isExperimentalProviderModel, findProviderById,
  getCapabilityModelPool, getAllCapabilityModelPool, buildCapabilityRouteKey
} from "@ahabird/model-catalog/public-providers";

// The host owns its capability contract. The shared catalog only carries it.
export type ProviderModelOption = shared.ProviderModelOption<V2PublicModelCapabilityContract>;
export const getProviderModelOptions = shared.getProviderModelOptions<V2PublicModelCapabilityContract>;
export const getGenerationProviderModelOptions = shared.getGenerationProviderModelOptions<V2PublicModelCapabilityContract>;
export const getProviderModelOptionKey = shared.getProviderModelOptionKey<V2PublicModelCapabilityContract>;

type HostSelector = <TOption extends ProviderModelOption>(
  options: readonly TOption[], selection?: shared.ProviderModelSelection
) => TOption | null;
export const findProviderModelOption: HostSelector = shared.findProviderModelOption;
export const getPreferredProviderModelOption: HostSelector = shared.getPreferredProviderModelOption;
