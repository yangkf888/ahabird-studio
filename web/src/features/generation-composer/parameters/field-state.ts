import {
  GROK_MODE_OPTIONS,
  VIDEO_QUALITY_OPTIONS,
  readBoundBooleanValue,
  readBoundFieldValue,
  readBoundStringValue,
  readBoundStoryboardFirstDuration,
  writeBoundBooleanValue,
  writeBoundFieldValue,
  writeBoundStringValue,
  writeBoundStoryboardFirstDuration,
  type PayloadFieldBinding,
  type PayloadStringBinding,
  type GenericGenerationFieldKey,
  type ToolFieldConfig
} from "../../model-scenes/generation-schema";

type SelectOption = { value: string; label: string };

export type GenerationFieldVisibilityMap = Record<GenericGenerationFieldKey, boolean>;

export type GenerationFieldValueMap = {
  duration: string;
  aspectRatio: string;
  videoQuality: string;
  resolution: string;
  outputFormat: string;
  quality: string;
  googleSearch: boolean;
  grokMode: string;
  characterOrientation: string;
  nFrames: string;
};

export type GenerationFieldOptionMap = {
  duration: string[];
  aspectRatio: string[];
  videoQuality: SelectOption[];
  resolution: string[];
  quality: SelectOption[];
  grokMode: SelectOption[];
};

export type GenerationFieldActionMap = {
  duration: (value: string) => void;
  aspectRatio: (value: string) => void;
  videoQuality: (value: string) => void;
  resolution: (value: string) => void;
  outputFormat: (value: string) => void;
  quality: (value: string) => void;
  googleSearch: (value: string) => void;
  grokMode: (value: string) => void;
  characterOrientation: (value: string) => void;
  nFrames: (value: string) => void;
};

type BuildGenerationFieldStateParams = {
  payloadObj: Record<string, unknown> | null;
  fieldVisibility: Record<
    "duration" | "aspectRatio" | "videoQuality" | "resolution" | "outputFormat" | "quality" | "googleSearch" | "grokMode" | "characterOrientation" | "nFrames",
    boolean
  >;
  isImageToVideo: boolean;
  isMotionTool: boolean;
  durationOptions: string[];
  aspectRatioOptions: string[];
  aspectRatioOptionsByResolution?: Readonly<Record<string, readonly string[]>>;
  defaultAspectRatio?: string;
  resolutionOptions: string[];
  qualityOptions: Array<{ value: string; label: string }>;
  activeFieldConfig: ToolFieldConfig;
  motionOrientationBinding?: PayloadFieldBinding;
  motionModeBinding?: PayloadFieldBinding;
  storyboardNFramesBinding?: PayloadFieldBinding;
  storyboardShotsField?: string;
  updatePayload: (mutate: (payload: Record<string, unknown>) => void) => void;
};

export type GenerationFieldState = {
  visibility: GenerationFieldVisibilityMap;
  values: GenerationFieldValueMap;
  options: GenerationFieldOptionMap;
  actions: GenerationFieldActionMap;
};

function readDurationValue(payloadObj: Record<string, unknown> | null, storyboardShotsField?: string): string {
  if (Array.isArray(payloadObj?.shots)) {
    return readBoundStoryboardFirstDuration(payloadObj, storyboardShotsField) || "";
  }
  const value = payloadObj?.duration;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") return value;
  return "";
}

function writeStringBinding(
  updatePayload: (mutate: (payload: Record<string, unknown>) => void) => void,
  binding: PayloadStringBinding | null | undefined
) {
  return (value: string) =>
    updatePayload((payload) => {
      writeBoundStringValue(payload, binding, value);
    });
}

function writeFieldBinding(
  updatePayload: (mutate: (payload: Record<string, unknown>) => void) => void,
  binding: PayloadFieldBinding | null | undefined
) {
  return (value: string) =>
    updatePayload((payload) => {
      writeBoundFieldValue(payload, binding, value);
    });
}

function normalizeSelectableValue(value: string, options: string[]): string {
  const normalizedValue = String(value || "").trim();
  if (!normalizedValue) {
    return "";
  }
  const normalizedOptions = options.map((option) => String(option || "").trim().toLowerCase());
  if (normalizedOptions.includes(normalizedValue.toLowerCase())) {
    return normalizedValue;
  }
  return options[0] || "";
}

function includesSelectableValue(value: string, options: string[]): boolean {
  const normalizedValue = String(value || "").trim().toLowerCase();
  return Boolean(normalizedValue) && options.some((option) => option.trim().toLowerCase() === normalizedValue);
}

function resolveOptionsByResolution(
  optionsByResolution: Readonly<Record<string, readonly string[]>> | undefined,
  resolution: string,
  fallbackOptions: string[]
): string[] {
  if (!optionsByResolution) {
    return fallbackOptions;
  }
  const normalizedResolution = String(resolution || "").trim().toLowerCase();
  const matchedKey = Object.keys(optionsByResolution).find(
    (key) => key.trim().toLowerCase() === normalizedResolution
  );
  return matchedKey ? [...(optionsByResolution[matchedKey] || [])] : fallbackOptions;
}

function normalizeDurationValue(value: string, options: string[]): string {
  const normalizedValue = String(value || "").trim();
  if (!normalizedValue) {
    return "";
  }

  const normalizedOptions = options.map((option) => String(option || "").trim());
  if (normalizedOptions.includes(normalizedValue)) {
    return normalizedValue;
  }

  const parsedValue = Number(normalizedValue);
  const numericOptions = normalizedOptions
    .map((option) => Number(option))
    .filter((option) => Number.isFinite(option));

  if (Number.isFinite(parsedValue) && numericOptions.length > 0) {
    const fallback = numericOptions
      .sort((left, right) => left - right)
      .reduce((closest, current) => {
        const closestDiff = Math.abs(closest - parsedValue);
        const currentDiff = Math.abs(current - parsedValue);
        if (currentDiff < closestDiff) {
          return current;
        }
        if (currentDiff === closestDiff && current > closest) {
          return current;
        }
        return closest;
      }, numericOptions[0]!);

    return String(fallback);
  }

  return normalizedOptions[0] || "";
}

export function buildGenerationFieldState({
  payloadObj,
  fieldVisibility,
  isImageToVideo,
  isMotionTool,
  durationOptions,
  aspectRatioOptions,
  aspectRatioOptionsByResolution,
  defaultAspectRatio,
  resolutionOptions,
  qualityOptions,
  activeFieldConfig,
  motionOrientationBinding,
  motionModeBinding,
  storyboardNFramesBinding,
  storyboardShotsField,
  updatePayload
}: BuildGenerationFieldStateParams): GenerationFieldState {
  const visibility: GenerationFieldVisibilityMap = { ...fieldVisibility };

  const selectedResolution = normalizeSelectableValue(
    readBoundStringValue(payloadObj, activeFieldConfig.resolutionBinding) ||
      (isMotionTool ? readBoundFieldValue(payloadObj, motionModeBinding) : ""),
    resolutionOptions
  );
  const effectiveAspectRatioOptions = resolveOptionsByResolution(
    aspectRatioOptionsByResolution ?? activeFieldConfig.aspectRatioOptionsByResolution,
    selectedResolution,
    aspectRatioOptions
  );
  const values: GenerationFieldValueMap = {
    duration: normalizeDurationValue(readDurationValue(payloadObj, storyboardShotsField), durationOptions),
    aspectRatio: normalizeSelectableValue(
      readBoundStringValue(payloadObj, activeFieldConfig.aspectRatioBinding),
      effectiveAspectRatioOptions
    ),
    videoQuality: readBoundStringValue(payloadObj, activeFieldConfig.videoQualityBinding) || (isImageToVideo ? "standard" : "high"),
    resolution: selectedResolution,
    outputFormat: readBoundStringValue(payloadObj, activeFieldConfig.outputFormatBinding),
    quality: readBoundStringValue(payloadObj, activeFieldConfig.qualityBinding) || qualityOptions[0]?.value || "basic",
    googleSearch: readBoundBooleanValue(payloadObj, activeFieldConfig.googleSearchBinding),
    grokMode: readBoundStringValue(payloadObj, activeFieldConfig.grokModeBinding),
    characterOrientation: readBoundFieldValue(payloadObj, motionOrientationBinding),
    nFrames: readBoundFieldValue(payloadObj, storyboardNFramesBinding)
  };

  const options: GenerationFieldOptionMap = {
    duration: [...durationOptions],
    aspectRatio: [...effectiveAspectRatioOptions],
    videoQuality: VIDEO_QUALITY_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
    resolution: [...resolutionOptions],
    quality: qualityOptions.map((option) => ({ value: option.value, label: option.label })),
    grokMode: GROK_MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))
  };

  const actions: GenerationFieldActionMap = {
    duration: (value) => {
      if (!value) return;
      updatePayload((payload) => {
        if (Array.isArray(payload.shots) && payload.shots.length > 0) {
          writeBoundStoryboardFirstDuration(payload, storyboardShotsField, value);
          return;
        }
        payload.duration = Number(value);
      });
    },
    aspectRatio: writeStringBinding(updatePayload, activeFieldConfig.aspectRatioBinding),
    videoQuality: writeStringBinding(updatePayload, activeFieldConfig.videoQualityBinding),
    resolution: (value) => {
      updatePayload((payload) => {
        writeBoundStringValue(payload, activeFieldConfig.resolutionBinding, value);
        const nextAspectRatioOptions = resolveOptionsByResolution(
          aspectRatioOptionsByResolution ?? activeFieldConfig.aspectRatioOptionsByResolution,
          value,
          aspectRatioOptions
        );
        const currentAspectRatio = readBoundStringValue(payload, activeFieldConfig.aspectRatioBinding);
        const nextDefaultAspectRatio = nextAspectRatioOptions.find((option) =>
          option.trim().toLowerCase() === String(defaultAspectRatio || "").trim().toLowerCase()
        ) || nextAspectRatioOptions[0] || "";
        if (
          nextAspectRatioOptions.length > 0 &&
          !includesSelectableValue(currentAspectRatio, nextAspectRatioOptions)
        ) {
          writeBoundStringValue(payload, activeFieldConfig.aspectRatioBinding, nextDefaultAspectRatio);
        }
        if (isMotionTool && motionModeBinding && !("resolution" in payload)) {
          writeBoundFieldValue(payload, motionModeBinding, value);
        }
      });
    },
    outputFormat: writeStringBinding(updatePayload, activeFieldConfig.outputFormatBinding),
    quality: writeStringBinding(updatePayload, activeFieldConfig.qualityBinding),
    googleSearch: (value) =>
      updatePayload((payload) => {
        writeBoundBooleanValue(payload, activeFieldConfig.googleSearchBinding, value === "true");
      }),
    grokMode: writeStringBinding(updatePayload, activeFieldConfig.grokModeBinding),
    characterOrientation: writeFieldBinding(updatePayload, motionOrientationBinding),
    nFrames: writeFieldBinding(updatePayload, storyboardNFramesBinding)
  };

  return { visibility, values, options, actions };
}
