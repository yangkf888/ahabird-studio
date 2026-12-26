import * as shared from "@ahabird/model-catalog/public-generation-choices";
import type { V2PublicModelCapabilityContract } from "./model-capability";
import type { ProviderModelOption } from "../providers/catalog";
import type { VideoTool } from "./generation-schema";

export type ResolvedVideoModeVariant = shared.ResolvedVideoModeVariant<V2PublicModelCapabilityContract>;

// Capability validation remains with each host; the shared catalog only carries it.
export type ResolvedGenerationModelChoice<TTool extends string> =
  shared.ResolvedGenerationModelChoice<TTool, V2PublicModelCapabilityContract>;
export type ResolvedGenerationModelChoiceGroup<TTool extends string, TMember = ProviderModelOption> =
  shared.ResolvedGenerationModelChoiceGroup<TTool, TMember, V2PublicModelCapabilityContract>;

export const buildVideoGenerationModelChoiceGroups = shared.buildVideoGenerationModelChoiceGroups<V2PublicModelCapabilityContract>;
export const buildVideoGenerationModelChoices = shared.buildVideoGenerationModelChoices<V2PublicModelCapabilityContract>;
export const buildImageGenerationModelChoiceGroups = shared.buildImageGenerationModelChoiceGroups<V2PublicModelCapabilityContract>;
export const buildImageGenerationModelChoices = shared.buildImageGenerationModelChoices<V2PublicModelCapabilityContract>;
export const resolveGenerationImageModeChoice = shared.resolveGenerationImageModeChoice;
export const resolveGenerationVideoModeChoice = shared.resolveGenerationVideoModeChoice;
export const hasGenerationImageReferences = shared.hasGenerationImageReferences;
export const buildAudioGenerationModelChoices = shared.buildAudioGenerationModelChoices<V2PublicModelCapabilityContract>;

type HostChoiceSelector<TTool extends string, TSelection> = <
  TChoice extends ResolvedGenerationModelChoice<TTool>
>(choices: TChoice[], selection?: TSelection) => TChoice | null;

export const getPreferredGenerationModelChoice: HostChoiceSelector<
  string, Parameters<typeof shared.getPreferredGenerationModelChoice>[1]
> = shared.getPreferredGenerationModelChoice;

type HostModeLookup<TResult> = <TTool extends string>(
  choice: Partial<ResolvedGenerationModelChoice<TTool>> | null | undefined,
  value: string | null | undefined
) => TResult;
export const resolveGenerationVideoModeVariant: HostModeLookup<
  ResolvedVideoModeVariant | null
> = shared.resolveGenerationVideoModeVariant;
export const resolveGenerationVideoModeByModel: HostModeLookup<
  ReturnType<typeof shared.resolveGenerationVideoModeByModel>
> = shared.resolveGenerationVideoModeByModel;
export const isVideoPayloadModelScopedToGenerationChoice: (
  choices: ResolvedGenerationModelChoice<VideoTool>[],
  selectedChoice: ResolvedGenerationModelChoice<VideoTool> | null | undefined,
  payloadModel: string | null | undefined
) => boolean = shared.isVideoPayloadModelScopedToGenerationChoice;
