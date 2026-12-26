import {
  getPreferredGenerationModelChoice,
  type ResolvedGenerationModelChoice
} from "./provider-model-choices";
import type { PrimaryTool } from "./generation-tools";
import type { ImageTool, VideoTool } from "./generation-schema";
import { isVideoPayloadModelScopedToGenerationChoice } from "./provider-model-choices";

type ResolveSelectedGenerationChoiceParams<TTool extends string> = {
  choices: Array<ResolvedGenerationModelChoice<TTool>>;
  selectedValue?: string | null;
  payloadModel?: string | null;
  defaultRouteKey?: string | null;
  defaultModel?: string | null;
  providerId?: string | null;
  credentialLabel?: string | null;
};

const normalize = (value: string | null | undefined) => String(value || "").trim();

type PrimaryGenerationModelChoice =
  | ResolvedGenerationModelChoice<VideoTool>
  | ResolvedGenerationModelChoice<ImageTool>;

type BuildGenerationPrimaryModelChoiceStateParams = {
  activePrimary: PrimaryTool;
  videoModelOptions: Array<ResolvedGenerationModelChoice<VideoTool>>;
  imageModelOptions: Array<ResolvedGenerationModelChoice<ImageTool>>;
  selectedVideoChoice: string;
  selectedImageChoice: string;
  selectedVideoConfig: ResolvedGenerationModelChoice<VideoTool>;
  selectedImageConfig: ResolvedGenerationModelChoice<ImageTool>;
};

type GenerationPrimaryModelChoiceState = {
  primaryModelChoices: PrimaryGenerationModelChoice[];
  currentPrimaryChoiceValue: string;
  selectedPrimaryModelChoice: PrimaryGenerationModelChoice | null;
};

export function resolveSelectedGenerationChoice<TTool extends string>({
  choices,
  selectedValue = "",
  payloadModel = "",
  defaultRouteKey = "",
  defaultModel = "",
  providerId = "",
  credentialLabel = ""
}: ResolveSelectedGenerationChoiceParams<TTool>): ResolvedGenerationModelChoice<TTool> | null {
  const normalizedSelectedValue = normalize(selectedValue);
  if (normalizedSelectedValue) {
    return getPreferredGenerationModelChoice(choices, { routeKey: normalizedSelectedValue });
  }

  const normalizedPayloadModel = normalize(payloadModel);
  if (normalizedPayloadModel) {
    const payloadChoice = getPreferredGenerationModelChoice(choices, {
      model: normalizedPayloadModel,
      providerId,
      credentialLabel
    });
    if (payloadChoice && normalize(payloadChoice.model) === normalizedPayloadModel) {
      return payloadChoice;
    }
  }

  if (!normalize(defaultRouteKey) && !normalize(defaultModel) && !normalize(providerId)) {
    return choices[0] || null;
  }

  return getPreferredGenerationModelChoice(choices, {
    routeKey: defaultRouteKey,
    model: defaultModel,
    providerId,
    credentialLabel
  });
}

export function buildGenerationPrimaryModelChoiceState({
  activePrimary,
  videoModelOptions,
  imageModelOptions,
  selectedVideoChoice,
  selectedImageChoice,
  selectedVideoConfig,
  selectedImageConfig
}: BuildGenerationPrimaryModelChoiceStateParams): GenerationPrimaryModelChoiceState {
  const catalogChoices: PrimaryGenerationModelChoice[] =
    activePrimary === "video"
      ? videoModelOptions
      : activePrimary === "image"
        ? imageModelOptions
        : [];
  const primaryModelChoices = catalogChoices;

  let currentPrimaryChoiceValue = "";
  if (activePrimary === "video") {
    currentPrimaryChoiceValue = videoModelOptions.some((item) => item.value === selectedVideoChoice)
      ? selectedVideoChoice
      : selectedVideoConfig.value || videoModelOptions[0]?.value || "";
  } else if (activePrimary === "image") {
    currentPrimaryChoiceValue = imageModelOptions.some((item) => item.value === selectedImageChoice)
      ? selectedImageChoice
      : selectedImageConfig.value || imageModelOptions[0]?.value || "";
  }

  const selectedPrimaryModelChoice =
    (activePrimary === "image" && selectedImageConfig.value === currentPrimaryChoiceValue ? selectedImageConfig : null) ||
    primaryModelChoices.find((item) => item.value === currentPrimaryChoiceValue) ||
    (activePrimary === "video"
      ? selectedVideoConfig
      : activePrimary === "image"
        ? selectedImageConfig
        : null);

  return {
    primaryModelChoices,
    currentPrimaryChoiceValue,
    selectedPrimaryModelChoice
  };
}


const SEEDANCE_REFERENCE_DURATION_PROFILES = new Set([
  "vp_ia9_multires_5ratio_v1",
  "vp_ia9_dualres_5ratio_v1"
]);

export function isMotionControlModel(model: unknown): boolean {
  return String(model || "").trim().toLowerCase() === "motion";
}

export function isAvatarModel(model: unknown): boolean {
  return String(model || "").trim().toLowerCase() === "avatar";
}

export function requiresSeedanceReferenceDurationCheck(value: unknown): boolean {
  return SEEDANCE_REFERENCE_DURATION_PROFILES.has(
    String(value || "").trim().toLowerCase()
  );
}

export function resolveScopedVideoModelForSelection({
  currentPayload,
  selectedVideoConfig,
  videoModelOptions
}: {
  currentPayload: Record<string, unknown> | null;
  selectedVideoConfig: ResolvedGenerationModelChoice<VideoTool>;
  videoModelOptions: Array<ResolvedGenerationModelChoice<VideoTool>>;
}) {
  const payloadModel = typeof currentPayload?.model === "string" ? normalize(currentPayload.model) : "";
  if (!payloadModel) {
    return selectedVideoConfig.model;
  }

  if (
    isVideoPayloadModelScopedToGenerationChoice(
      videoModelOptions,
      selectedVideoConfig,
      payloadModel
    )
  ) {
    return payloadModel;
  }

  return selectedVideoConfig.model;
}
