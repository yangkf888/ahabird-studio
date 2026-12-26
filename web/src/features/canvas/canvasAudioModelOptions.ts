import type { V2PublicModelCapabilityContract } from "../model-scenes/model-capability";
import { resolveCanvasSpeechValues } from "./v2-canvas-audio";
import type { ProviderModelOption } from "../providers/catalog";
import { buildAudioGenerationModelChoices } from "../model-scenes/provider-model-choices";
import {
  AUDIO_INPUT_MAX_LENGTH,
  getMusicPromptLimit
} from "../generation-composer/submission/submit-state";

export const CANVAS_AUDIO_SCENE_KEY = "canvas.audio";
export const CANVAS_AUDIO_SPEAKER_SLOT_KEY = "speaker-audio";
export const CANVAS_AUDIO_EMOTION_SLOT_KEY = "emotion-audio";

export type CanvasAudioTool = "tts" | "music";

export type CanvasAudioMediaSlot = {
  key: string;
  label: string;
  button: string;
  accept: string;
  mediaType: "audio";
  limit: number;
};

export type CanvasAudioModelOption = {
  value: string;
  label: string;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  description?: string | null;
  routeKey?: string;
  model: string;
  modelProfile?: string;
  providerId?: string;
  credentialLabel?: string;
  tool: CanvasAudioTool;
  modelCapability?: V2PublicModelCapabilityContract;
};

export type CanvasAudioParameterValues = {
  voice?: string; rate?: string; instruction?: string; voiceCloneName?: string;
  routeKey?: string;
  customMode?: boolean;
  instrumental?: boolean;
  style?: string;
  title?: string;
  titleText?: string;
  negativeTags?: string;
  vocalGender?: string;
  sampleRate?: string | number;
  speed?: string | number;
  gain?: string | number;
  intervalSilence?: string | number;
  emotionText?: string | null;
};

const normalizeString = (value: unknown) => String(value || "").trim();

function coerceBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
  }
  return fallback;
}

function normalizeVocalGender(value: unknown) {
  const normalized = normalizeString(value).toLowerCase();
  return normalized === "m" || normalized === "f" ? normalized : "";
}

function normalizeOptionalNumber(
  value: string | number | null | undefined,
  fallback: number
) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function isCanvasAudioTtsOption(
  option: Partial<CanvasAudioModelOption> | null | undefined
) {
  return option?.tool === "tts";
}

export function resolveCanvasAudioMediaSlots(
  option: Partial<CanvasAudioModelOption> | null | undefined
): CanvasAudioMediaSlot[] {
  if (!isCanvasAudioTtsOption(option)) {
    return [];
  }
  const voiceField = option?.modelCapability?.schema.fields.find(field => field.path === "voice");
  if (voiceField) return voiceField.allowCustomVoices === true ? [{
    key: CANVAS_AUDIO_SPEAKER_SLOT_KEY, label: "参考音色", button: "参考音色", accept: "audio/wav,audio/mpeg,audio/mp4,.m4a", mediaType: "audio", limit: 1
  }] : [];
  return [
    {
      key: CANVAS_AUDIO_SPEAKER_SLOT_KEY,
      label: "说话人音频",
      button: "说话人音频",
      accept: "audio/*",
      mediaType: "audio",
      limit: 1
    },
    {
      key: CANVAS_AUDIO_EMOTION_SLOT_KEY,
      label: "情感音频",
      button: "情感音频",
      accept: "audio/*",
      mediaType: "audio",
      limit: 1
    }
  ];
}

export function findCanvasAudioModelOption<
  T extends Pick<CanvasAudioModelOption, "value"> & Partial<CanvasAudioModelOption>
>(options: T[], value: string | null | undefined): T | null {
  const normalizedValue = normalizeString(value).toLowerCase();
  if (!normalizedValue) {
    return null;
  }
  return (
    options.find((option) => {
      const candidates = [option.value, option.routeKey];
      return candidates.some((candidate) => normalizeString(candidate).toLowerCase() === normalizedValue);
    }) || null
  );
}

export function resolveCanvasAudioRouteKey(
  option: Partial<CanvasAudioModelOption> | null | undefined
) {
  const fallbackValue = normalizeString(option?.value);
  return (
    normalizeString(option?.routeKey) ||
    (fallbackValue.startsWith("aggregate::") ? "" : fallbackValue)
  );
}

export function resolveCanvasAudioParameters(
  option: Partial<CanvasAudioModelOption> | null | undefined,
  values: CanvasAudioParameterValues = {}
) {
  return {
    ...resolveCanvasSpeechValues(option?.modelCapability, values), voiceCloneName: String(values.voiceCloneName || ""),
    customMode: coerceBoolean(values.customMode, false),
    instrumental: coerceBoolean(values.instrumental, false),
    style: normalizeString(values.style),
    title: normalizeString(values.title || values.titleText),
    negativeTags: normalizeString(values.negativeTags),
    vocalGender: normalizeVocalGender(values.vocalGender),
    sampleRate: normalizeOptionalNumber(values.sampleRate, 22050),
    speed: normalizeOptionalNumber(values.speed, 1),
    gain: normalizeOptionalNumber(values.gain, 1),
    intervalSilence: normalizeOptionalNumber(values.intervalSilence, 200),
    emotionText: normalizeString(values.emotionText)
  };
}

export function resolveCanvasAudioPromptLimit(
  option: Partial<CanvasAudioModelOption> | null | undefined,
  values: Pick<CanvasAudioParameterValues, "customMode"> = {}
) {
  if (isCanvasAudioTtsOption(option)) {
    return Number(option?.modelCapability?.schema.fields.find(field => field.path === "text")?.max ?? AUDIO_INPUT_MAX_LENGTH);
  }
  return getMusicPromptLimit(coerceBoolean(values.customMode, false));
}

export function buildCanvasAudioModelOptions(
  options: ProviderModelOption[]
): CanvasAudioModelOption[] {
  return buildAudioGenerationModelChoices(options)
    .filter(choice => choice.tool !== "tts" || choice.modelProfile === "ap_speech_31_v1")
    .map((choice) => {
      const sourceOption = options.find((option) =>
        (option.generationTool === "music" ? "music" : "tts") === choice.tool &&
        normalizeString(option.value) === normalizeString(choice.model) &&
        normalizeString(option.providerId).toLowerCase() === normalizeString(choice.providerId).toLowerCase() &&
        normalizeString(option.credentialLabel).toLowerCase() === normalizeString(choice.credentialLabel).toLowerCase()
      );
      return {
        value: choice.value,
        label: normalizeString(choice.label) || choice.model,
        channelLabel: choice.channelLabel,
        badgeText: choice.badgeText || null,
        capabilityTags: choice.capabilityTags,
        description: choice.description || null,
        routeKey: normalizeString(choice.routeKey) || normalizeString(sourceOption?.routeKey),
        model: choice.model,
        modelProfile: choice.modelProfile,
        providerId: choice.providerId,
        credentialLabel: choice.credentialLabel,
        modelCapability: choice.modelCapability,
        tool: choice.tool
      };
    })
    .filter((option) => option.value && option.label && option.model);
}
