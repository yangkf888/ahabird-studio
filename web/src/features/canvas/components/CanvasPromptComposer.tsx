import { useCanvasSpeechControls } from "../hooks/useCanvasSpeechControls";
import { ratioLabel } from "../../../app/ui/creation-defaults";
import { getCanvasVideoReferenceMode } from "../canvasConnectionModes";
import { CanvasReferenceUsage } from "./CanvasReferenceUsage";
import { readConfiguredVideoMode } from "../../model-scenes/configured-video-ui";
import { resolveQwenSpeechModel } from "../../speech/qwen-voice-catalog";
import { removeQwenDialectInstruction } from "../../speech/qwen-dialect-presets";
import { useEffect, useRef, useState } from "react";
import type { CanvasSkillAction } from "../canvas-agent-skill";
import { readImageStylePrompt, setImageStylePrompt } from "../../prompt-shortcuts/image-style-prompt";
import {
  FileText,
  Plus,
  SlidersHorizontal,
  Trash2,
  X
} from "lucide-react";
import { GENERATION_PROMPT_MAX_LENGTH } from "../../../lib/generation-prompt-limits";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../../../components/ui/select";
import type { PromptMentionSuggestion, PromptMentionSelectHandler } from "../../../lib/prompt-mentions";
import { resolveRuntimeUrl } from "../../../lib/runtime";
import {
  GENERATION_AUDIO_EMOTION_SLOT_KEY as CANVAS_AUDIO_EMOTION_SLOT_KEY,
  findGenerationImageModelProfile as findCanvasImageModelOption,
  findGenerationAudioModelProfile as findCanvasAudioModelOption,
  findGenerationVideoModelProfile as findCanvasVideoModelOption,
  resolveGenerationAudioParameters as resolveCanvasAudioParameters,
  resolveGenerationAudioPromptLimit as resolveCanvasAudioPromptLimit,
  resolveGenerationImageAspectRatioOptions as resolveCanvasImageAspectRatioOptions,
  resolveGenerationImageParameters as resolveCanvasImageParameters,
  resolveGenerationImageModeParameterProfile as resolveCanvasImageModeParameterProfile,
  resolveGenerationVideoFieldVisibility as resolveCanvasVideoFieldVisibility,
  resolveGenerationVideoMediaSlots as resolveCanvasVideoMediaSlots,
  resolveGenerationVideoModeParameterProfile as resolveCanvasVideoModeParameterProfile,
  resolveGenerationVideoParameters as resolveCanvasVideoParameters,
  type GenerationImageModelProfile as CanvasImageModelOption,
  type GenerationAudioModelProfile as CanvasAudioModelOption,
  type GenerationVideoAdvancedField as CanvasVideoAdvancedField,
  type GenerationVideoMediaSlot as CanvasVideoMediaSlot,
  type GenerationVideoModelProfile as CanvasVideoModelOption
} from "../../generation-composer/modelProfiles";
import {
  IMAGE_PROMPT_SHORTCUTS,
  IMAGE_STORYBOARD_STYLE_OPTIONS,
  normalizeImagePromptShortcutId,
  normalizeImageStoryboardStyleId,
  type ImagePromptShortcutId,
  type ImageStoryboardStyleId
} from "../../prompt-shortcuts/image-prompt-shortcuts";
import {
  IMAGE_STYLE_PRESETS,
  normalizeImageStylePresetId,
  type ImageStylePresetId
} from "../../prompt-shortcuts/image-style-presets";
import { KLING_STORYBOARD_SHOT_PROMPT_MAX_LENGTH } from "../../model-scenes/generation-schema";
import {
  type GenerationComposerControl,
  type GenerationComposerOption
} from "../../generation-composer/GenerationComposer";
import {
  ImagePromptShortcutAccessory,
  ImageStylePresetAccessory
} from "../../generation-composer/ImagePromptShortcutControls";
import { GenerationPromptTools } from "../../generation-composer/GenerationPromptTools";
import { GenerationParameterFields, type GenerationParameterField } from "../../generation-composer/GenerationParameterFields";
import { GenerationParameterPopoverPanel } from "../../generation-composer/GenerationParameterPopoverPanel";
import { resolveDynamicImageCapabilityProfile } from "../../model-scenes/model-capability";
import { CANVAS_PANORAMA_PROMPT_RESERVED_LENGTH, buildCanvasPanoramaModelOptions, isCanvasPanoramaModelSelectionUnavailable, resolveCanvasPanoramaParameters,
  resolveCanvasPanoramaImageParameterProfile, resolveCanvasPanoramaImageValues } from "../canvasPanoramaModelOptions";
import { buildDynamicImageParameterFields } from "../../generation-composer/parameters/image-parameter-adapter";
import { canvasImageValues, canvasImageValuesPatch, canvasStandardImageProfile, canvasStandardImageOutput, type CanvasImageValues } from "../canvas-image-values";
import { GenerationPlayground } from "../../generation-composer/GenerationPlayground";
import {
  GenerationReferenceSlots,
  type GenerationReferenceSlot
} from "../../generation-composer/GenerationReferenceSlots";
import {
  buildGenerationImageParameterFields,
  buildGenerationVideoParameterFields
} from "../../generation-composer/visualParameterFields";
import {
  buildGenerationMusicParameterFields,
  buildGenerationSpeechParameterFields
} from "../../generation-composer/audioParameterFields";
import type { CanvasCatalog } from "../../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import fallbackGenerationCatalog from "../../../localization/catalogs/generationFallback";
import { useCatalog } from "../../../localization/useCatalog";
import {
  localizeDirectGenerationModeOptions,
  localizeGenerationParameterFields
} from "../../generation-composer/parameters/parameter-localization";

export type CanvasPromptComposerVariant = "default" | "image" | "video" | "audio";
export type CanvasPromptComposerImageFeatureMode = "full" | "references" | "prompt-only";
export type CanvasModelCatalogStatus = "idle" | "loading" | "ready" | "error";

export type CanvasPromptComposerParameters = CanvasImageValues & {
  voice?: string; rate?: string; instruction?: string; voiceCloneName?: string;
  routeKey?: string;
  aspectRatio?: string;
  resolution?: string;
  duration?: string;
  generationMode?: string;
  advanced?: Record<string, string>;
  multiPrompt?: CanvasPromptComposerShot[];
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
  emotionText?: string;
  imagePromptShortcutId?: ImagePromptShortcutId | null;
  imageStoryboardStyleId?: ImageStoryboardStyleId;
  imageStylePresetId?: ImageStylePresetId | null;
};

export type CanvasPromptComposerShot = {
  prompt: string;
  duration: string;
};

type CanvasModelAvailability = Pick<GenerationComposerOption, "disabled" | "disabledReason">;
type CanvasPromptComposerImageModelOption = CanvasModelAvailability & Pick<CanvasImageModelOption, "value" | "label"> &
  Partial<Omit<CanvasImageModelOption, "value" | "label">>;
type CanvasPromptComposerVideoModelOption = CanvasModelAvailability & Pick<CanvasVideoModelOption, "value" | "label"> &
  Partial<Omit<CanvasVideoModelOption, "value" | "label">>;
type CanvasPromptComposerAudioModelOption = CanvasModelAvailability & Pick<CanvasAudioModelOption, "value" | "label"> &
  Partial<Omit<CanvasAudioModelOption, "value" | "label">>;

export type CanvasPromptComposerModelOption =
  | CanvasPromptComposerImageModelOption
  | CanvasPromptComposerVideoModelOption
  | CanvasPromptComposerAudioModelOption;

export interface CanvasPromptComposerProps {
  speechToken?: string | null; speechScopeKey?: string;
  onSelectSpeechSample?: () => void; beforeCreateSpeechVoice?: () => Promise<boolean>;
  ariaLabel: string;
  label: string;
  modeLabel: string;
  value: string;
  placeholder: string;
  templates?: string[];
  variant?: CanvasPromptComposerVariant;
  videoModelNotice?: string;
  imageFeatureMode?: CanvasPromptComposerImageFeatureMode;
  panorama720?: boolean;
  referenceImageCount?: number;
  modelCatalogStatus?: CanvasModelCatalogStatus;
  onSkillSelect?: (action: CanvasSkillAction) => void;
  parameters?: CanvasPromptComposerParameters;
  modelOptions?: CanvasPromptComposerModelOption[];
  hideParameterSettings?: boolean;
  mentionSuggestions?: PromptMentionSuggestion[];
  getMentionSuggestions?: () => PromptMentionSuggestion[];
  onMentionSelect?: PromptMentionSelectHandler;
  mentionScopeKey?: string;
  onChange: (value: string) => void;
  onParameterChange?: (patch: Partial<CanvasPromptComposerParameters>) => void;
  onSubmit?: () => void;
  onManualSubmit?: () => void;
  manualSubmitLabel?: string;
  manualSubmitAriaLabel?: string;
  manualSubmitTitle?: string;
  submitting?: boolean;
  referenceImageUrls?: string[];
  referenceImageOriginalUrls?: string[];
  referenceSlots?: CanvasPromptComposerReferenceSlot[];
  sourceMedia?: CanvasPromptComposerSourceMedia[];
  onReferenceImageRemove?: (imageUrl?: string) => void;
  onReferenceImageReorder?: (orderedUrls: string[]) => void;
}

export type CanvasPromptComposerReferenceSlot = CanvasVideoMediaSlot & {
  urls: string[];
  assetIds?: string[];
  originalUrls?: string[];
  onRemove?: (url?: string) => void;
  onReorder?: (orderedUrls: string[]) => void;
};

export type CanvasPromptComposerSourceMedia = {
  nodeId?: string;
  mediaType: "image" | "video";
  url: string;
  title?: string;
  assetId?: string;
};

function normalizeNumberParameter(value: string | number | null | undefined, fallback: number) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

const canvasModelMojibakePattern = /[\uE000-\uF8FF\u20AC]|[鏂囩敓瑙嗎瀹樻柟娓犻亾绋冲畾鍏ㄨ兘鍙傝棣栧熬甯]/;
let gb18030ReverseMap: Map<string, number[]> | null = null;

function getGb18030ReverseMap() {
  if (gb18030ReverseMap) {
    return gb18030ReverseMap;
  }

  const decoder = new TextDecoder("gb18030");
  const nextMap = new Map<string, number[]>();
  for (let byte = 0; byte <= 0xff; byte += 1) {
    const decoded = decoder.decode(Uint8Array.from([byte]));
    if (decoded && decoded !== "\uFFFD" && !nextMap.has(decoded)) {
      nextMap.set(decoded, [byte]);
    }
  }
  for (let first = 0x81; first <= 0xfe; first += 1) {
    for (let second = 0x40; second <= 0xfe; second += 1) {
      if (second === 0x7f) {
        continue;
      }
      const decoded = decoder.decode(Uint8Array.from([first, second]));
      if (decoded && decoded.length === 1 && decoded !== "\uFFFD" && !nextMap.has(decoded)) {
        nextMap.set(decoded, [first, second]);
      }
    }
  }
  gb18030ReverseMap = nextMap;
  return nextMap;
}

function repairCanvasModelText(value: string | null | undefined) {
  const text = String(value || "").trim();
  if (!text || !canvasModelMojibakePattern.test(text)) {
    return text;
  }

  const reverseMap = getGb18030ReverseMap();
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code <= 0x7f) {
      bytes.push(code);
      continue;
    }
    const mappedBytes = reverseMap.get(char);
    if (!mappedBytes) {
      return text;
    }
    bytes.push(...mappedBytes);
  }

  try {
    const repaired = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes)).trim();
    return repaired && !canvasModelMojibakePattern.test(repaired) ? repaired : text;
  } catch {
    return text;
  }
}

function repairCanvasModelDisplayOption<T extends CanvasPromptComposerModelOption>(
  option: T
): T {
  const label = repairCanvasModelText(option.label);
  const description = repairCanvasModelText(option.description);
  const badgeText = repairCanvasModelText(option.badgeText);
  if (label === option.label && description === option.description && badgeText === option.badgeText) {
    return option;
  }
  return {
    ...option,
    label,
    description,
    badgeText
  };
}

function resolveCanvasReferencePreviewUrl(value: string): string {
  const raw = String(value || "").trim();
  return raw.startsWith("/") ? raw : resolveRuntimeUrl(raw);
}

function normalizeReferenceImageUrls(urls: string[]) {
  const seen = new Set<string>();
  return urls
    .map((url) => String(url || "").trim())
    .filter((url) => {
      if (!url) {
        return false;
      }
      const key = url.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function moveReferenceUrl(urls: string[], fromIndex: number, toIndex: number) {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= urls.length ||
    toIndex >= urls.length
  ) {
    return urls;
  }
  const nextUrls = [...urls];
  const [movedUrl] = nextUrls.splice(fromIndex, 1);
  nextUrls.splice(toIndex, 0, movedUrl);
  return nextUrls;
}

function normalizeSourceMedia(items: CanvasPromptComposerSourceMedia[] | undefined) {
  if (!Array.isArray(items)) {
    return [];
  }

  const seen = new Set<string>();
  return items.filter((item) => {
    const url = String(item?.url || "").trim();
    const mediaType = String(item?.mediaType || "").trim();
    if (!url || (mediaType !== "image" && mediaType !== "video")) {
      return false;
    }
    const nodeId = String(item.nodeId || "").trim();
    const key = nodeId ? `node:${nodeId}` : `url:${url.toLowerCase()}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

type CanvasReferenceMentionSource = {
  mediaType: CanvasVideoMediaSlot["mediaType"];
  url: string;
  key: string;
};

function buildCanvasReferenceMentionSuggestions(
  sources: CanvasReferenceMentionSource[],
  copy: CanvasCatalog["promptComposer"]["references"]
): PromptMentionSuggestion[] {
  const counts: Record<CanvasVideoMediaSlot["mediaType"], number> = {
    image: 0,
    video: 0,
    audio: 0
  };
  const seen = new Set<string>();

  return sources.flatMap((source, index) => {
    const url = String(source.url || "").trim();
    if (!url) {
      return [];
    }

    const mediaType = source.mediaType;
    const seenKey = `${mediaType}:${url.toLowerCase()}`;
    if (seen.has(seenKey)) {
      return [];
    }
    seen.add(seenKey);

    counts[mediaType] += 1;
    const mentionIndex = counts[mediaType];
    const text = copy.kinds[mediaType];
    const label = `@${text.label}${mentionIndex}`;

    return [{
      id: `canvas-reference-${source.key || index}`,
      value: label,
      label,
      description: `${text.description} ${mentionIndex}`,
      previewUrl: resolveCanvasReferencePreviewUrl(url),
      mediaType
    }];
  });
}

function getVideoAdvancedFieldValueLabel(field: CanvasVideoAdvancedField, value: string | undefined) {
  const selectedValue = value || field.defaultValue;
  return field.options.find((option) => option.value === selectedValue)?.label || selectedValue;
}

function localizeCanvasVideoAdvancedFields(
  fields: CanvasVideoAdvancedField[],
  copy: Parameters<typeof localizeGenerationParameterFields>[1]
): CanvasVideoAdvancedField[] {
  return fields.map((field) => {
    const localized = localizeGenerationParameterFields([{
      id: field.key,
      label: field.label,
      type: "select",
      value: field.defaultValue,
      options: field.options,
      onChange: () => undefined
    }], copy)[0];
    if (!localized || (localized.type !== "select" && localized.type !== "choices")) {
      return field;
    }
    return {
      ...field,
      label: String(localized.label),
      options: localized.options.map((option) => ({ ...option, label: String(option.label) }))
    };
  });
}

function normalizeComposerShots(value: CanvasPromptComposerParameters["multiPrompt"] | undefined): CanvasPromptComposerShot[] {
  return (Array.isArray(value) ? value : [])
    .map((shot) => ({
      prompt: String(shot?.prompt || ""),
      duration: String(shot?.duration || "").trim() || "3"
    }))
    .filter((shot) => shot.prompt.trim() || shot.duration);
}

export function CanvasPromptComposer({
  speechToken, speechScopeKey = "canvas", onSelectSpeechSample, beforeCreateSpeechVoice,
  ariaLabel,
  label,
  value,
  placeholder,
  variant = "default",
  videoModelNotice,
  imageFeatureMode = "full",
  panorama720 = false,
  referenceImageCount = 0,
  modelCatalogStatus,
  onSkillSelect,
  parameters = {},
  modelOptions = [],
  hideParameterSettings = false,
  onChange,
  mentionSuggestions,
  getMentionSuggestions,
  onMentionSelect,
  mentionScopeKey,
  onParameterChange,
  onSubmit,
  onManualSubmit,
  manualSubmitLabel: manualSubmitLabelProp,
  manualSubmitAriaLabel: manualSubmitAriaLabelProp,
  manualSubmitTitle: manualSubmitTitleProp,
  submitting = false,
  referenceImageUrls = [],
  referenceImageOriginalUrls = [],
  referenceSlots = [],
  sourceMedia = [],
  onReferenceImageRemove,
  onReferenceImageReorder
}: CanvasPromptComposerProps) {
  const canvasCatalog = useCatalog("canvas") || defaultCanvasCatalog;
  const generationCatalog = useCatalog("generation") || fallbackGenerationCatalog;
  const copy = canvasCatalog.promptComposer;
  const generationCopy = generationCatalog.generationDock;
  const manualSubmitLabel = manualSubmitLabelProp || copy.manualText;
  const manualSubmitAriaLabel = manualSubmitAriaLabelProp || copy.createManualText;
  const manualSubmitTitle = manualSubmitTitleProp || copy.createManualText;
  const canManualSubmit = Boolean(onManualSubmit && !submitting);
  const isImageComposer = variant === "image";
  const isVideoComposer = variant === "video";
  const isAudioComposer = variant === "audio";
  const isMediaComposer = isImageComposer || isVideoComposer || isAudioComposer;
  const imageReferenceCount = Math.max(normalizeReferenceImageUrls(referenceImageUrls).length, referenceImageCount);
  const listedModelOptions = modelOptions.filter((option) => option.value && option.label);
  const safeModelOptions = isImageComposer && panorama720
    ? buildCanvasPanoramaModelOptions(listedModelOptions as CanvasPromptComposerImageModelOption[], imageReferenceCount)
    : listedModelOptions;
  const hasUnavailableModel = isMediaComposer && !safeModelOptions.some(option => !option.disabled);
  const modelAvailabilityLabel = !safeModelOptions.length && modelCatalogStatus === "loading" ? "正在加载模型" : !safeModelOptions.length && modelCatalogStatus === "error" ? "无法读取本地模型设置" : panorama720 ? "暂无支持 2:1 或 21:9 全景的可用模型" : "暂无可用模型";
  const [parameterAdjustment, setParameterAdjustment] = useState<string | null>(null);
  useEffect(() => {
    if (!parameterAdjustment) return;
    const timer = window.setTimeout(() => setParameterAdjustment(null), 3500);
    return () => window.clearTimeout(timer);
  }, [parameterAdjustment]);
  const supportsImageEnhancements = !isImageComposer || imageFeatureMode === "full" || Boolean(onSkillSelect);
  const supportsImageReferences = !isImageComposer || imageFeatureMode !== "prompt-only";
  const hasUnsupportedPromptOnlyImageReferences =
    isImageComposer &&
    !supportsImageReferences &&
    (
      normalizeReferenceImageUrls(referenceImageUrls).length > 0 ||
      referenceSlots.some((slot) => normalizeReferenceImageUrls(slot.urls || []).length > 0)
    );
  const explicitRouteKey = String(parameters.routeKey || "").trim();
  const modelSelectOptions = safeModelOptions;
  const imageModelSelectOptions = modelSelectOptions as CanvasPromptComposerImageModelOption[];
  const videoModelSelectOptions = modelSelectOptions as CanvasPromptComposerVideoModelOption[];
  const audioModelSelectOptions = modelSelectOptions as CanvasPromptComposerAudioModelOption[];
  const explicitModelOption = isVideoComposer
    ? findCanvasVideoModelOption(videoModelSelectOptions, explicitRouteKey)
    : isAudioComposer
      ? findCanvasAudioModelOption(audioModelSelectOptions, explicitRouteKey)
    : findCanvasImageModelOption(imageModelSelectOptions, explicitRouteKey);
  const hasRetiredPanoramaSelection = isImageComposer && panorama720 &&
    isCanvasPanoramaModelSelectionUnavailable(imageModelSelectOptions, explicitRouteKey);
  const selectedRouteKey =
    explicitModelOption
      ? explicitModelOption.value
      : hasRetiredPanoramaSelection ? explicitRouteKey : modelSelectOptions[0]?.value || "";
  const selectedImageModelOption = isImageComposer ? resolveCanvasImageModeParameterProfile(
    findCanvasImageModelOption(imageModelSelectOptions, selectedRouteKey),
    { hasReferenceImages: imageReferenceCount > 0 }
  ) : null;
  const pixelProfile = selectedImageModelOption?.modelCapability?.schema.inputContractVersion === "image.v2"
    ? resolveDynamicImageCapabilityProfile(selectedImageModelOption.modelCapability) : null;
  const selectedPixelValues = pixelProfile ? panorama720
    ? resolveCanvasPanoramaImageValues(pixelProfile, parameters)
    : canvasImageValues(pixelProfile, parameters) : null;
  const pixelParameterProfile = pixelProfile && panorama720 ? resolveCanvasPanoramaImageParameterProfile(pixelProfile) : pixelProfile;
  const selectedVideoModelOption =
    isVideoComposer ? findCanvasVideoModelOption(videoModelSelectOptions, selectedRouteKey) : null;
  const hasVideoReferences = isVideoComposer && (referenceImageCount > 0 || referenceImageUrls.some(Boolean) ||
    referenceSlots.some(slot => slot.urls.some(Boolean) || slot.assetIds?.some(Boolean)) ||
    mentionSuggestions?.some(mention => mention.group === "connected" && Boolean(mention.mediaType)));
  const requiredVideoReferenceMode = hasVideoReferences ? getCanvasVideoReferenceMode(selectedVideoModelOption) : null;
  const selectedAudioModelOption =
    isAudioComposer ? findCanvasAudioModelOption(audioModelSelectOptions, selectedRouteKey) : null;
  const isAudioTtsModel = isAudioComposer && selectedAudioModelOption?.tool === "tts";
  const isSystemSpeech = isAudioTtsModel && Boolean(selectedAudioModelOption?.modelCapability?.schema.fields.some(field => field.path === "voice"));
  const speechControls = useCanvasSpeechControls({ enabled: isSystemSpeech, model: resolveQwenSpeechModel(selectedAudioModelOption?.modelProfile), token: speechToken, scopeKey: speechScopeKey, capability: selectedAudioModelOption?.modelCapability, parameters, referenceSlots, onChange: onParameterChange, onSelectSample: onSelectSpeechSample, beforeCreate: beforeCreateSpeechVoice });
  const selectedModelOption =
    (isVideoComposer ? selectedVideoModelOption : isAudioComposer ? selectedAudioModelOption : selectedImageModelOption) || null;
  const hasUsableModel = !isMediaComposer || Boolean(selectedModelOption && !selectedModelOption.disabled &&
    (!pixelProfile || selectedPixelValues));
  const modelNotice = hasRetiredPanoramaSelection && modelCatalogStatus !== "loading"
    ? "原模型已下架或不再支持当前全景设置，请重新选择模型"
    : hasUnavailableModel && safeModelOptions.length > 0 ? modelAvailabilityLabel
    : isMediaComposer && selectedModelOption?.disabled
      ? selectedModelOption.disabledReason || "当前模型不可用，请选择其他模型"
      : null;
  const selectedModelDisplayOption = selectedModelOption
    ? repairCanvasModelDisplayOption(selectedModelOption)
    : null;
  const selectedParameters: CanvasPromptComposerParameters & {
    aspectRatio: string;
    resolution: string;
    duration?: string;
    generationMode?: string;
    advanced: Record<string, string>;
    customMode?: boolean;
    instrumental?: boolean;
    style?: string;
    title?: string;
    negativeTags?: string;
    vocalGender?: string;
    sampleRate?: string | number;
    speed?: string | number;
    gain?: string | number;
    intervalSilence?: string | number;
    emotionText?: string;
  } = isVideoComposer
    ? resolveCanvasVideoParameters(selectedVideoModelOption, {
        ...parameters, generationMode: requiredVideoReferenceMode || parameters.generationMode
      })
    : isAudioComposer
      ? {
          ...resolveCanvasAudioParameters(selectedAudioModelOption, parameters),
          aspectRatio: "",
          resolution: "",
          duration: parameters.duration,
          generationMode: parameters.generationMode,
          advanced: parameters.advanced || {}
        }
    : {
        ...(panorama720 ? resolveCanvasPanoramaParameters(selectedImageModelOption, parameters) || { aspectRatio: "", resolution: "" }
          : resolveCanvasImageParameters(selectedImageModelOption, parameters)),
        ...(panorama720 && selectedPixelValues ? canvasImageValuesPatch(selectedPixelValues) : {}),
        duration: parameters.duration,
        generationMode: parameters.generationMode,
        advanced: parameters.advanced || {}
      };
  const videoFieldVisibility = isVideoComposer
    ? resolveCanvasVideoFieldVisibility(selectedVideoModelOption, {
        generationMode: selectedParameters.generationMode
      })
    : {
        duration: true,
        aspectRatio: true,
        resolution: true
      };
  const videoDurationOptions =
    selectedVideoModelOption?.durationOptions || [];
  const videoGenerationModeOptions = localizeDirectGenerationModeOptions(
    (selectedVideoModelOption?.generationModeOptions || [{ value: "t2v", label: generationCopy.generationModes.textToVideo }])
      .filter(mode => !requiredVideoReferenceMode || mode.value === requiredVideoReferenceMode),
    generationCopy.generationModes
  );
  const videoAdvancedFields = localizeCanvasVideoAdvancedFields(
    selectedVideoModelOption?.advancedFields || [],
    generationCopy.parameters.advanced
  );
  const videoInlineAdvancedFields = videoAdvancedFields.filter((field) => !field.collapsed);
  const videoSceneShotField = videoAdvancedFields.find((field) => field.collapsed && field.key === "scene-shot-mode") || null;
  const videoCollapsedAdvancedFields = videoAdvancedFields.filter(
    (field) => field.collapsed && field.key !== "scene-shot-mode"
  );
  const selectedAdvancedValues = selectedParameters.advanced || {};
  const isSceneMultiShot = videoSceneShotField
    ? (selectedAdvancedValues[videoSceneShotField.key] || videoSceneShotField.defaultValue) === "true"
    : false;
  const selectedVideoParameterSummary = [
    videoFieldVisibility.aspectRatio ? ratioLabel(selectedParameters.aspectRatio) : "",
    videoFieldVisibility.resolution ? selectedParameters.resolution : "",
    videoFieldVisibility.duration ? `${selectedParameters.duration}s` : "",
    ...videoInlineAdvancedFields.map((field) => getVideoAdvancedFieldValueLabel(field, selectedAdvancedValues[field.key]))
  ].filter(Boolean).join(" · ");
  const standardProfile = canvasStandardImageProfile(selectedImageModelOption?.modelCapability);
  const imageOutput = standardProfile && canvasStandardImageOutput(standardProfile, parameters);
  const selectedImageParameterSummary = selectedPixelValues
    ? `${selectedPixelValues.width} × ${selectedPixelValues.height} px${panorama720 ? " · 2:1" : ""}` : [
    ratioLabel(selectedParameters.aspectRatio),
    selectedParameters.resolution,
    imageOutput?.outputCount && imageOutput.outputCount > 1 ? `${imageOutput.outputCount} 张` : ""
  ].filter(Boolean).join(" · ");
  const selectedAudioParameterSummary = [
    selectedParameters.customMode ? copy.audioSummary.custom : copy.audioSummary.simple,
    selectedParameters.instrumental ? copy.audioSummary.instrumental : copy.audioSummary.vocals
  ].filter(Boolean).join(" / ");
  const selectedTtsSampleRate = normalizeNumberParameter(selectedParameters.sampleRate, 22050);
  const selectedTtsSpeed = normalizeNumberParameter(selectedParameters.speed, 1);
  const selectedTtsGain = normalizeNumberParameter(selectedParameters.gain, 1);
  const selectedTtsIntervalSilence = normalizeNumberParameter(selectedParameters.intervalSilence, 200);
  const selectedTtsEmotionText = String(selectedParameters.emotionText || "");
  const videoPromptCapability = resolveCanvasVideoModeParameterProfile(
    selectedVideoModelOption, selectedParameters.generationMode
  )?.modelCapability ?? selectedVideoModelOption?.modelCapability;
  const mediaPromptLimit = (isImageComposer ? selectedImageModelOption?.modelCapability : videoPromptCapability)?.schema.fields.find(field => field.path === "prompt")?.max;
  const modelPromptMaxLength = isAudioComposer
    ? resolveCanvasAudioPromptLimit(selectedAudioModelOption, selectedParameters)
    : isImageComposer || isVideoComposer
      ? Number.isSafeInteger(mediaPromptLimit) && Number(mediaPromptLimit) > 0 ? Number(mediaPromptLimit) : GENERATION_PROMPT_MAX_LENGTH
    : undefined;
  const promptMaxLength = isImageComposer && panorama720
    ? Math.max(0, (modelPromptMaxLength ?? GENERATION_PROMPT_MAX_LENGTH) - CANVAS_PANORAMA_PROMPT_RESERVED_LENGTH)
    : modelPromptMaxLength;
  // Connected text, saved drafts and model changes can supply a value longer
  // than the editor's maxLength without going through a native input event.
  const promptTooLong = (isImageComposer || isVideoComposer) && promptMaxLength !== undefined && value.length > promptMaxLength;
  const promptLengthNotice = promptTooLong ? isImageComposer && panorama720
    ? `全景描述最多 ${promptMaxLength} 字符，请缩短后生成。`
    : `提示词当前 ${value.length} 字符，最多 ${promptMaxLength} 字符，请缩短后生成。` : null;
  const canSubmit = Boolean(onSubmit && value.trim() && !submitting && !promptTooLong &&
    !hasUnsupportedPromptOnlyImageReferences && hasUsableModel);
  const [sceneShotPanelOpen, setSceneShotPanelOpen] = useState(false);
  const sceneShotTriggerRef = useRef<HTMLButtonElement>(null);
  const [draftSceneShots, setDraftSceneShots] = useState<CanvasPromptComposerShot[]>([]);
  const selectedModelTitle = [
    selectedModelDisplayOption?.label,
    ...(isImageComposer || isVideoComposer ? [] : [selectedModelDisplayOption?.badgeText]),
    selectedModelDisplayOption?.description
  ].filter(Boolean).join(isImageComposer || isVideoComposer ? "\n" : " / ");
  const selectedModelLabel = selectedModelDisplayOption?.label || (isVideoComposer ? copy.defaultModel.video : isAudioComposer ? copy.defaultModel.audio : copy.defaultModel.image);
  const normalizedReferenceSlots = referenceSlots
    .map((slot) => ({
      ...slot,
      urls: normalizeReferenceImageUrls(slot.urls || [])
    }))
    .filter((slot) => slot.key && slot.label && (slot.urls.length > 0 || slot.assetIds?.length));
  const hasReferenceSlots = normalizedReferenceSlots.length > 0;
  const slottedReferenceImageUrls = normalizeReferenceImageUrls(
    normalizedReferenceSlots
      .filter((slot) => slot.mediaType === "image")
      .flatMap((slot) => slot.urls)
  );
  const slottedReferenceImageUrlKeys = new Set(
    slottedReferenceImageUrls.map((url) => url.toLowerCase())
  );
  const unslottedReferenceImageUrls = normalizeReferenceImageUrls(referenceImageUrls)
    .filter((url) => !slottedReferenceImageUrlKeys.has(url.toLowerCase()));
  const displayedReferenceImageUrls = normalizeReferenceImageUrls([
    ...slottedReferenceImageUrls,
    ...unslottedReferenceImageUrls
  ]);
  const normalizedSourceMedia = isMediaComposer ? [] : normalizeSourceMedia(sourceMedia);
  const hasSourceMedia = normalizedSourceMedia.length > 0;
  const referenceMentionSources: CanvasReferenceMentionSource[] = !supportsImageReferences
    ? []
    : hasReferenceSlots
    ? [
        ...normalizedReferenceSlots.flatMap((slot) =>
          slot.urls.map((url, index) => ({
            mediaType: slot.mediaType,
            url,
            key: `${slot.key}-${index}`
          }))
        ),
        ...unslottedReferenceImageUrls.map((url, index) => ({
          mediaType: "image" as const,
          url,
          key: `fallback-image-${index}`
        }))
      ]
    : hasSourceMedia
      ? normalizedSourceMedia.map((item, index) => ({
          mediaType: item.mediaType,
          url: item.url,
          key: `${item.nodeId || item.url || index}`
        }))
      : displayedReferenceImageUrls.map((url, index) => ({
          mediaType: "image" as const,
          url,
          key: `image-${index}`
        }));
  const referenceMentionSuggestions = buildCanvasReferenceMentionSuggestions(referenceMentionSources, copy.references);
  const selectedImagePromptShortcutId = isImageComposer
    ? normalizeImagePromptShortcutId(parameters.imagePromptShortcutId ?? null)
    : null;
  const selectedImageStoryboardStyleId = normalizeImageStoryboardStyleId(parameters.imageStoryboardStyleId);
  const selectedImageStoryboardStyle =
    IMAGE_STORYBOARD_STYLE_OPTIONS.find((style) => style.id === selectedImageStoryboardStyleId) ||
    IMAGE_STORYBOARD_STYLE_OPTIONS[0];
  const selectedImagePromptShortcut = selectedImagePromptShortcutId
    ? IMAGE_PROMPT_SHORTCUTS.find((shortcut) => shortcut.id === selectedImagePromptShortcutId) || null
    : null;
  // V2 submits the saved node prompt; style metadata is only used by configured payload generation.
  const usesInlineImageStyle = imageFeatureMode !== "full" || Boolean(onSkillSelect);
  const selectedImageStylePresetId = isImageComposer
    ? usesInlineImageStyle
      ? readImageStylePrompt(value)
      : normalizeImageStylePresetId(String(parameters.imageStylePresetId || ""))
    : null;
  const selectedImageStylePreset = selectedImageStylePresetId
    ? IMAGE_STYLE_PRESETS.find((preset) => preset.id === selectedImageStylePresetId) || null
    : null;

  const handleImagePromptShortcutToggle = (shortcutId: ImagePromptShortcutId) => {
    if (onSkillSelect) { onSkillSelect({ shortcutId }); return; }
    const isSelected = selectedImagePromptShortcutId === shortcutId;
    onParameterChange?.(
      isSelected
        ? {
            imagePromptShortcutId: null,
            imageStoryboardStyleId: "auto"
          }
        : {
            imagePromptShortcutId: shortcutId,
            imageStoryboardStyleId:
              shortcutId === "storyboard-sheet" ? selectedImageStoryboardStyleId : "auto"
          }
    );
  };

  const handleComposerSubmit = () => { if (canSubmit && !usageIssue) onSubmit?.(); };

  const handleStoryboardShortcutOpen = () => {
    if (onSkillSelect) return;
    if (selectedImagePromptShortcutId === "storyboard-sheet") {
      return;
    }
    onParameterChange?.({
      imagePromptShortcutId: "storyboard-sheet",
      imageStoryboardStyleId: selectedImageStoryboardStyleId
    });
  };

  const handleStoryboardStyleChange = (value: string) => {
    if (onSkillSelect) { onSkillSelect({ shortcutId: "storyboard-sheet", storyboardStyleId: normalizeImageStoryboardStyleId(value) }); return; }
    onParameterChange?.({
      imagePromptShortcutId: "storyboard-sheet",
      imageStoryboardStyleId: normalizeImageStoryboardStyleId(value)
    });
  };

  const handleImagePromptShortcutClear = () => {
    onParameterChange?.({
      imagePromptShortcutId: null,
      imageStoryboardStyleId: "auto"
    });
  };

  const handleImageStylePresetChange = (presetId: ImageStylePresetId | null) => {
    if (usesInlineImageStyle) {
      const nextPrompt = setImageStylePrompt(value, presetId);
      if (promptMaxLength === undefined || nextPrompt.length <= promptMaxLength) onChange(nextPrompt);
      return;
    }
    onParameterChange?.({ imageStylePresetId: presetId });
  };

  const openSceneShotPanel = () => {
    const existingShots = normalizeComposerShots(parameters.multiPrompt);
    setDraftSceneShots(
      existingShots.length > 0
        ? existingShots
        : [{ prompt: value.trim(), duration: selectedParameters.duration || "5" }]
    );
    setSceneShotPanelOpen(true);
  };
  const closeSceneShotPanel = () => setSceneShotPanelOpen(false);

  const handleImageModelChange = (routeKey: string) => {
    const nextModelOption = isVideoComposer
      ? findCanvasVideoModelOption(videoModelSelectOptions, routeKey)
      : isAudioComposer
        ? findCanvasAudioModelOption(audioModelSelectOptions, routeKey)
      : findCanvasImageModelOption(imageModelSelectOptions, routeKey);
    if (!nextModelOption || nextModelOption.disabled) return;
    const nextParameters: CanvasPromptComposerParameters & {
      aspectRatio: string;
      resolution: string;
      duration?: string;
      generationMode?: string;
      advanced?: Record<string, string>;
      customMode?: boolean;
      instrumental?: boolean;
      style?: string;
      title?: string;
      negativeTags?: string;
      vocalGender?: string;
      sampleRate?: string | number;
      speed?: string | number;
      gain?: string | number;
      intervalSilence?: string | number;
      emotionText?: string;
    } = isVideoComposer
      ? resolveCanvasVideoParameters(nextModelOption as CanvasPromptComposerVideoModelOption | null, {
          aspectRatio: selectedParameters.aspectRatio,
          resolution: selectedParameters.resolution,
          duration: selectedParameters.duration,
          generationMode: hasVideoReferences ? getCanvasVideoReferenceMode(nextModelOption as CanvasPromptComposerVideoModelOption) || undefined : undefined
        })
      : isAudioComposer
        ? {
            ...resolveCanvasAudioParameters(nextModelOption as CanvasPromptComposerAudioModelOption | null, selectedParameters),
            aspectRatio: selectedParameters.aspectRatio,
            resolution: selectedParameters.resolution,
            duration: selectedParameters.duration,
            advanced: selectedParameters.advanced
          }
      : { ...((panorama720 ? resolveCanvasPanoramaParameters : resolveCanvasImageParameters)(resolveCanvasImageModeParameterProfile(
          nextModelOption as CanvasPromptComposerImageModelOption | null,
          { hasReferenceImages: imageReferenceCount > 0 }
        ), {
          aspectRatio: selectedParameters.aspectRatio,
          resolution: selectedParameters.resolution
        }) || { aspectRatio: "", resolution: "" }), duration: selectedParameters.duration, advanced: selectedParameters.advanced };
    if (isImageComposer && panorama720) {
      const nextImageProfile = resolveCanvasImageModeParameterProfile(nextModelOption as CanvasPromptComposerImageModelOption,
        { hasReferenceImages: imageReferenceCount > 0 });
      if (nextImageProfile?.modelCapability?.schema.inputContractVersion === "image.v2") {
        const values = resolveCanvasPanoramaImageValues(resolveDynamicImageCapabilityProfile(nextImageProfile.modelCapability), parameters);
        if (!values) return;
        Object.assign(nextParameters, canvasImageValuesPatch(values));
      }
    }
    // A removed saved route may display the current default. Compare the saved
    // identity, not that display fallback, before keeping a model-bound voice.
    if (isAudioComposer && routeKey !== explicitRouteKey) {
      const previousAudioModel = findCanvasAudioModelOption(audioModelSelectOptions, explicitRouteKey);
      const nextAudioModel = nextModelOption as CanvasPromptComposerAudioModelOption;
      const sameAudioModel = Boolean(previousAudioModel?.modelProfile && previousAudioModel.modelProfile === nextAudioModel.modelProfile);
      const nextVoiceField = nextAudioModel.modelCapability?.schema.fields.find(field => field.path === "voice");
      if (nextVoiceField) {
        const voice = String(nextParameters.voice || "");
        nextParameters.voice = sameAudioModel && (nextVoiceField.enum?.includes(voice) || nextVoiceField.allowCustomVoices === true && voice.startsWith("cloned:"))
          ? voice : String(nextVoiceField.default || "");
        nextParameters.instruction = removeQwenDialectInstruction(String(nextParameters.instruction || ""));
      }
    }
    const adjusted = [
      nextParameters.aspectRatio !== selectedParameters.aspectRatio ? ratioLabel(nextParameters.aspectRatio) : "",
      nextParameters.resolution !== selectedParameters.resolution ? nextParameters.resolution : "",
      isVideoComposer && nextParameters.duration !== selectedParameters.duration && nextParameters.duration
        ? `${nextParameters.duration}秒` : ""
    ].filter(Boolean);
    setParameterAdjustment(onParameterChange && adjusted.length > 0
      ? `已调整为 ${adjusted.join(" · ")}` : null);
    onParameterChange?.({
      routeKey,
      resolution: nextParameters.resolution,
      aspectRatio: nextParameters.aspectRatio,
      ...(isImageComposer && panorama720 ? {
        imageWidth: nextParameters.imageWidth, imageHeight: nextParameters.imageHeight,
        imageQuality: nextParameters.imageQuality, imageOutputFormat: nextParameters.imageOutputFormat,
        imageGoogleSearch: nextParameters.imageGoogleSearch
      } : {}),
      ...(isVideoComposer ? {
        duration: nextParameters.duration,
        generationMode: nextParameters.generationMode,
        advanced: nextParameters.advanced
      } : {}),
      ...(isAudioComposer ? {
        voice: nextParameters.voice, rate: nextParameters.rate, instruction: nextParameters.instruction,
        customMode: nextParameters.customMode,
        instrumental: nextParameters.instrumental,
        style: nextParameters.style,
        titleText: nextParameters.title,
        negativeTags: nextParameters.negativeTags,
        vocalGender: nextParameters.vocalGender,
        sampleRate: nextParameters.sampleRate,
        speed: nextParameters.speed,
        gain: nextParameters.gain,
        intervalSilence: nextParameters.intervalSilence,
        emotionText: nextParameters.emotionText
      } : {})
    });
  };

  const handleImageResolutionChange = (resolution: string) => {
    if (isVideoComposer) {
      onParameterChange?.({ resolution });
      return;
    }
    const nextAspectRatioOptions = resolveCanvasImageAspectRatioOptions(
      selectedImageModelOption,
      resolution
    );
    const nextAspectRatio = nextAspectRatioOptions.some(
      (option) => option.toLowerCase() === selectedParameters.aspectRatio.toLowerCase()
    )
      ? selectedParameters.aspectRatio
      : nextAspectRatioOptions[0] || selectedParameters.aspectRatio;
    onParameterChange?.({
      resolution,
      aspectRatio: nextAspectRatio
    });
  };

  const outputFields: GenerationParameterField[] = [];
  if (standardProfile?.maxOutputs && standardProfile.maxOutputs > 1) {
    outputFields.push({ id: "output-count", label: "生成数量", type: "choices", value: String(imageOutput?.outputCount),
      options: Array.from({ length: standardProfile.maxOutputs }, (_, i) => ({ value: String(i + 1), label: `${i + 1} 张` })),
      onChange: value => onParameterChange?.({ imageCount: Number(value) }) });
  }
  if (standardProfile?.qualityOptions) {
    outputFields.push({ id: "image-quality", label: "质量档位", type: "choices", value: imageOutput?.quality ?? "",
      options: standardProfile.qualityOptions.map(value => ({ value, label: value })),
      onChange: imageQuality => onParameterChange?.({ imageQuality }) });
  }
  if (standardProfile?.supportsTransparentBackground) {
    outputFields.push({ id: "transparent-background", label: "透明背景", type: "toggle", value: imageOutput?.background === "transparent",
      onChange: imageTransparentBackground => onParameterChange?.({ imageTransparentBackground }) });
  }
  const sharedImageParameterFields = localizeGenerationParameterFields(pixelProfile && pixelParameterProfile && selectedPixelValues ? buildDynamicImageParameterFields({ profile: pixelParameterProfile,
    values: selectedPixelValues, onChange: patch => {
      if (!panorama720) { onParameterChange?.(canvasImageValuesPatch(patch)); return; }
      const nextValues = resolveCanvasPanoramaImageValues(pixelProfile,
        { ...canvasImageValuesPatch(selectedPixelValues), ...canvasImageValuesPatch(patch) },
        patch.width !== undefined ? "width" : patch.height !== undefined ? "height" : undefined);
      if (nextValues) onParameterChange?.(canvasImageValuesPatch(nextValues));
    } })
    : buildGenerationImageParameterFields({
    modelProfile: selectedImageModelOption,
    values: selectedParameters,
    callbacks: {
      onAspectRatioChange: (aspectRatio) => onParameterChange?.({ aspectRatio }),
      onResolutionChange: handleImageResolutionChange
    }
  }).concat(outputFields), generationCopy.parameters.advanced).filter(field =>
    !panorama720 || (field.id !== "aspect-ratio" && field.id !== "height")
  );
  const sharedVideoParameterFields = localizeGenerationParameterFields(buildGenerationVideoParameterFields({
    modelProfile: selectedVideoModelOption,
    values: selectedParameters,
    callbacks: {
      onAspectRatioChange: (aspectRatio) => onParameterChange?.({ aspectRatio }),
      onResolutionChange: (resolution) => onParameterChange?.({ resolution }),
      onDurationChange: (duration) => onParameterChange?.({ duration }),
      onAdvancedChange: (fieldId, value) => onParameterChange?.({
        advanced: {
          ...selectedAdvancedValues,
          [fieldId]: value
        }
      })
    },
    includeCollapsedAdvanced: false
  }), generationCopy.parameters.advanced);
  const rawSharedAudioParameterFields = isAudioTtsModel
    ? buildGenerationSpeechParameterFields(
        {
          sampleRate: selectedTtsSampleRate,
          speed: selectedTtsSpeed,
          gain: selectedTtsGain,
          intervalSilence: selectedTtsIntervalSilence,
          emotionText: selectedTtsEmotionText,
          emotionReferenceSelected: normalizedReferenceSlots.some(
            (slot) => slot.key === CANVAS_AUDIO_EMOTION_SLOT_KEY && slot.urls.length > 0
          )
        },
        {
          onSampleRateChange: (sampleRate) => onParameterChange?.({ sampleRate: Number(sampleRate) }),
          onSpeedChange: (speed) => onParameterChange?.({ speed }),
          onGainChange: (gain) => onParameterChange?.({ gain }),
          onIntervalSilenceChange: (intervalSilence) => onParameterChange?.({ intervalSilence }),
          onEmotionTextChange: (emotionText) => onParameterChange?.({ emotionText })
        }
      )
    : isAudioComposer
      ? buildGenerationMusicParameterFields(
          {
            customMode: Boolean(selectedParameters.customMode),
            instrumental: Boolean(selectedParameters.instrumental),
            style: selectedParameters.style || "",
            title: selectedParameters.title || "",
            negativeTags: selectedParameters.negativeTags || "",
            vocalGender: selectedParameters.vocalGender || ""
          },
          {
            onInstrumentalChange: (instrumental) => onParameterChange?.({ instrumental }),
            onStyleChange: (style) => onParameterChange?.({ style }),
            onTitleChange: (titleText) => onParameterChange?.({ titleText }),
            onNegativeTagsChange: (negativeTags) => onParameterChange?.({ negativeTags }),
            onVocalGenderChange: (vocalGender) => onParameterChange?.({ vocalGender })
          }
        )
      : [];
  const sharedAudioParameterFields = localizeGenerationParameterFields(
    rawSharedAudioParameterFields,
    generationCopy.parameters.advanced
  );

  const handleSaveSceneShots = (enabled: boolean) => {
    if (!videoSceneShotField) {
      return;
    }
    const nextShots = enabled
      ? draftSceneShots
          .map((shot) => ({
            prompt: shot.prompt.trim(),
            duration: String(shot.duration || selectedParameters.duration || "3").trim()
          }))
          .filter((shot) => shot.prompt)
      : [];
    onParameterChange?.({
      advanced: {
        ...selectedAdvancedValues,
        [videoSceneShotField.key]: enabled ? "true" : "false"
      },
      multiPrompt: nextShots
    });
    closeSceneShotPanel();
  };

  const imagePromptShortcutControls = isImageComposer && supportsImageEnhancements ? (
    <GenerationPromptTools kind="image" imageControls={{
      shortcuts: onSkillSelect ? [] : undefined,
      selectedId: onSkillSelect ? null : selectedImagePromptShortcutId,
      storyboardStyleId: selectedImageStoryboardStyle.id,
      onChange: (shortcutId) => {
        if (shortcutId === "storyboard-sheet") {
          handleStoryboardShortcutOpen();
          return;
        }
        if (shortcutId) {
          handleImagePromptShortcutToggle(shortcutId);
          return;
        }
        handleImagePromptShortcutClear();
      },
      onStoryboardStyleChange: handleStoryboardStyleChange,
      stylePresetId: selectedImageStylePresetId,
      onStylePresetChange: handleImageStylePresetChange,
      copy: generationCopy.imageShortcuts
    }} />
  ) : null;
  const videoCameraMotionControls = isVideoComposer
    ? <GenerationPromptTools kind="video" /> : null;

  const referenceCapability = isVideoComposer
    ? resolveCanvasVideoModeParameterProfile(selectedVideoModelOption, selectedParameters.generationMode)?.capabilityProfile ||
      selectedVideoModelOption?.capabilityProfile : null;
  const isFrameReferenceMode = Boolean(referenceCapability && readConfiguredVideoMode(
    { generationMode: selectedParameters.generationMode }, referenceCapability
  ) === "frames");
  const playgroundReferenceSlots: GenerationReferenceSlot[] = supportsImageReferences
    ? normalizedReferenceSlots.map((slot) => ({
      id: slot.key,
      kind: slot.mediaType,
      label: slot.label,
      assets: slot.urls.map((url, index) => ({
        id: `${slot.key}:${url}`,
        label: isFrameReferenceMode && slot.mediaType === "image" && index < 2
          ? index === 0 ? "首帧" : "尾帧" : `${slot.label} ${index + 1}`,
        ...(isFrameReferenceMode && slot.mediaType === "image" && index < 2
          ? { badgeLabel: index === 0 ? "首帧" : "尾帧" } : {}),
        previewUrl: resolveCanvasReferencePreviewUrl(url),
        originalUrl: resolveCanvasReferencePreviewUrl(slot.originalUrls?.[index] || url),
        onRemove: slot.onRemove ? () => slot.onRemove?.(url) : undefined
      })),
      supported: false,
      limit: slot.limit,
      onReorder: slot.onReorder
        ? (fromIndex, toIndex) =>
            slot.onReorder?.(moveReferenceUrl(slot.urls, fromIndex, toIndex))
        : undefined
      }))
    : [];
  if (!isMediaComposer && normalizedSourceMedia.length > 0) {
    (["image", "video"] as const).forEach((mediaType) => {
      const assets = normalizedSourceMedia
        .filter((item) => item.mediaType === mediaType)
        .map((item, index) => ({
          id: item.nodeId || `${mediaType}:${item.url}:${index}`,
          label: item.title || `${copy.references.kinds[mediaType].label} ${index + 1}`,
          previewUrl: resolveCanvasReferencePreviewUrl(item.url)
        }));
      if (assets.length > 0) {
        playgroundReferenceSlots.push({
          id: `connected-${mediaType}`,
          kind: mediaType,
          label: mediaType === "image" ? copy.references.connectedImage : copy.references.connectedVideo,
          assets,
          supported: false,
          limit: assets.length
        });
      }
    });
  }
  if (supportsImageReferences && !hasSourceMedia && unslottedReferenceImageUrls.length > 0) {
    playgroundReferenceSlots.push({
      id: "fallback-images",
      kind: "image",
      label: copy.references.kinds.image.label,
      assets: unslottedReferenceImageUrls.map((url, index) => ({
        id: `reference:${url}`,
        label: copy.references.referenceImage(index + 1),
        previewUrl: resolveCanvasReferencePreviewUrl(url),
        originalUrl: resolveCanvasReferencePreviewUrl(
          referenceImageOriginalUrls[referenceImageUrls.indexOf(url)] || url
        ),
        onRemove: onReferenceImageRemove
          ? () => onReferenceImageRemove(url)
          : undefined
      })),
      supported: false,
      onReorder: onReferenceImageReorder
        ? (fromIndex, toIndex) =>
            onReferenceImageReorder(
              moveReferenceUrl(unslottedReferenceImageUrls, fromIndex, toIndex)
            )
        : undefined
    });
  }
  const referenceMediaSlots = referenceCapability
    ? resolveCanvasVideoMediaSlots(selectedVideoModelOption, selectedParameters) : [];
  const referenceCounts = (["image", "video", "audio"] as const).map(kind => ({ kind,
    count: Math.max(kind === "image" ? referenceImageCount : 0,
      normalizedReferenceSlots.filter(slot => slot.mediaType === kind).reduce((total, slot) => total + Math.max(
        new Set(slot.assetIds?.filter(Boolean) || []).size, slot.urls.length
      ), 0) + (kind === "image" ? unslottedReferenceImageUrls.length : 0)),
    limit: referenceMediaSlots.filter(slot => slot.mediaType === kind).reduce((total, slot) => total + slot.limit, 0)
  }));
  const referenceTotalLimit = Math.min(referenceCapability?.referenceTotalLimit ?? 0,
    referenceCounts.reduce((total, item) => total + item.limit, 0));
  const referenceTotalCount = referenceCounts.reduce((total, item) => total + item.count, 0);
  const frameNotice = isFrameReferenceMode && referenceCapability
    ? referenceCapability.referenceModeOptions.includes("first_frame")
      ? referenceCapability.referenceModeOptions.includes("first_last_frame") ? "首帧必填，尾帧可选。" : "需要 1 张首帧图片。"
      : "首帧和尾帧均为必填，第一张为首帧，第二张为尾帧。"
    : null;
  const frameImageCount = referenceCounts.find(item => item.kind === "image")?.count || 0;
  const overLimitReference = referenceCounts.find(item => item.count > item.limit);
  const usageIssue = videoModelNotice || (referenceCapability && referenceTotalCount > referenceTotalLimit
    ? `当前模式最多同时使用 ${referenceTotalLimit} 个参考素材，已选择 ${referenceTotalCount} 个，请移除多余素材。`
    : referenceCapability && overLimitReference
      ? `${copy.references.kinds[overLimitReference.kind].label}参考最多 ${overLimitReference.limit} 个，已选择 ${overLimitReference.count} 个，请移除多余素材。`
    : isFrameReferenceMode && frameImageCount === 1 && !referenceCapability?.referenceModeOptions.includes("first_frame")
      ? "当前模型需要首帧和尾帧，请再添加 1 张尾帧图片。" : null);
  useEffect(() => {
    if (!submitting && !usageIssue && requiredVideoReferenceMode && parameters.generationMode !== requiredVideoReferenceMode) {
      onParameterChange?.({ generationMode: requiredVideoReferenceMode,
        aspectRatio: selectedParameters.aspectRatio, resolution: selectedParameters.resolution,
        duration: selectedParameters.duration, advanced: selectedParameters.advanced });
    }
  }, [submitting, usageIssue, requiredVideoReferenceMode, parameters.generationMode, onParameterChange,
    selectedParameters.aspectRatio, selectedParameters.resolution, selectedParameters.duration, selectedParameters.advanced]);
  const referenceUsage = referenceCapability && referenceCounts.some(item => item.limit > 0 || item.count > 0)
    ? <CanvasReferenceUsage counts={referenceCounts} notice={usageIssue || frameNotice || (referenceCapability.referenceTotalLimit <
      referenceCounts.reduce((total, item) => total + item.limit, 0)
      ? `各类参考素材最多同时使用 ${referenceCapability.referenceTotalLimit} 个。` : null)} /> : null;
  const playgroundReferenceContent = isSystemSpeech ? speechControls.referenceContent
    : usageIssue || referenceTotalLimit > 0 || playgroundReferenceSlots.length > 0 ? <>
      {usageIssue && <p className="generation-composer__error" role="status">{usageIssue}</p>}
      {playgroundReferenceSlots.length > 0 && <GenerationReferenceSlots
        slots={playgroundReferenceSlots}
        ariaLabel={generationCopy.references.ariaLabel}
        copy={generationCopy.references}
        showHoverPreviews
        showOrderBadges
      />}
    </> : null;
  const playgroundPromptPrefix =
    isImageComposer && !onSkillSelect && supportsImageEnhancements && (selectedImagePromptShortcut || selectedImageStylePreset) ? (
      <>
        {selectedImagePromptShortcut ? (
          <ImagePromptShortcutAccessory
            shortcutId={selectedImagePromptShortcut.id}
            storyboardStyleId={selectedImageStoryboardStyle.id}
            className="canvas-prompt-composer__active-shortcut"
            onClear={handleImagePromptShortcutClear}
            copy={generationCopy.imageShortcuts}
          />
        ) : null}
        {selectedImageStylePreset ? (
          <ImageStylePresetAccessory
            presetId={selectedImageStylePreset.id}
            className="canvas-prompt-composer__active-shortcut"
            onClear={() => handleImageStylePresetChange(null)}
            copy={generationCopy.imageShortcuts}
          />
        ) : null}
      </>
    ) : null;
  const playgroundParameterFields = isVideoComposer
    ? sharedVideoParameterFields
    : isImageComposer
      ? sharedImageParameterFields
      : isAudioComposer
        ? sharedAudioParameterFields
        : [];
  const playgroundParameterContent = isSystemSpeech ? speechControls.parameterContent : playgroundParameterFields.length > 0 ? (
    <GenerationParameterFields groups={[{
      id: isVideoComposer ? "video" : isImageComposer ? "image" : isAudioComposer ? "audio" : "text",
      fields: playgroundParameterFields
    }]} emptyLabel={generationCopy.parameters.empty} />
  ) : null;
  const hasPlaygroundToolbarExtras =
    (isVideoComposer &&
      (videoCollapsedAdvancedFields.length > 0 || Boolean(videoSceneShotField))) ||
    Boolean(onManualSubmit);
  const playgroundToolbarExtras = hasPlaygroundToolbarExtras ? (
    <>
      {isVideoComposer && videoCollapsedAdvancedFields.length > 0 ? (
        <div className="canvas-prompt-composer__advanced">
          {videoCollapsedAdvancedFields.map((field) => (
            <Select
              key={field.key}
              value={selectedAdvancedValues[field.key] || field.defaultValue}
              onValueChange={(value) => onParameterChange?.({
                advanced: { ...selectedAdvancedValues, [field.key]: value }
              })}
            >
              <SelectTrigger aria-label={field.label}>
                <SelectValue>{getVideoAdvancedFieldValueLabel(field, selectedAdvancedValues[field.key])}</SelectValue>
              </SelectTrigger>
              <SelectContent portal maxHeight={220}>
                {field.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>
      ) : null}
      {isVideoComposer && videoSceneShotField ? (
        <div className="canvas-prompt-composer__advanced canvas-prompt-composer__shot-mode">
          <button
            ref={sceneShotTriggerRef}
            type="button"
            className={["canvas-prompt-composer__advanced-toggle", "ui-composer-tool", isSceneMultiShot ? "is-active" : ""].filter(Boolean).join(" ")}
            aria-expanded={sceneShotPanelOpen}
            aria-label={copy.storyboard.title}
            onClick={() => sceneShotPanelOpen ? closeSceneShotPanel() : openSceneShotPanel()}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>{copy.storyboard.title}</span>
          </button>
          {sceneShotPanelOpen ? (
            <GenerationParameterPopoverPanel
              ariaLabel={copy.storyboard.title}
              className="canvas-prompt-composer__shot-panel"
              anchorRef={sceneShotTriggerRef}
              triggerRef={sceneShotTriggerRef}
              onClose={closeSceneShotPanel}
              preferredWidth={520}
            >
              <div className="canvas-prompt-composer__shot-panel-header">
                <span>{copy.storyboard.title}</span>
                <button type="button" aria-label={copy.storyboard.close} onClick={closeSceneShotPanel}>
                  <X size={16} />
                </button>
              </div>
              <div className="canvas-prompt-composer__shot-list">
                {draftSceneShots.map((shot, index) => (
                  <div key={`shot-${index}`} className="canvas-prompt-composer__shot-item">
                    <div className="canvas-prompt-composer__shot-item-header">
                      <span>{copy.storyboard.shot(index + 1)}</span>
                      <button
                        type="button"
                        aria-label={copy.storyboard.deleteShot(index + 1)}
                        onClick={() => setDraftSceneShots((current) =>
                          current.length > 1 ? current.filter((_, shotIndex) => shotIndex !== index) : current
                        )}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <textarea
                      value={shot.prompt}
                      maxLength={KLING_STORYBOARD_SHOT_PROMPT_MAX_LENGTH}
                      aria-label={copy.storyboard.shotPrompt(index + 1)}
                      placeholder={copy.storyboard.shotPlaceholder}
                      onChange={(event) => {
                        const nextPrompt = event.currentTarget.value;
                        setDraftSceneShots((current) =>
                          current.map((item, shotIndex) =>
                            shotIndex === index ? { ...item, prompt: nextPrompt } : item
                          )
                        );
                      }}
                    />
                    <Select
                      value={shot.duration}
                      onValueChange={(duration) => setDraftSceneShots((current) =>
                        current.map((item, shotIndex) =>
                          shotIndex === index ? { ...item, duration } : item
                        )
                      )}
                    >
                      <SelectTrigger aria-label={copy.storyboard.shotDuration(index + 1)}>
                        <SelectValue>{shot.duration}s</SelectValue>
                      </SelectTrigger>
                      <SelectContent portal maxHeight={220}>
                        {videoDurationOptions.map((option) => (
                          <SelectItem key={option} value={option}>{option}s</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
              <div className="canvas-prompt-composer__shot-footer">
                <button
                  type="button"
                  onClick={() => setDraftSceneShots((current) => [
                    ...current,
                    { prompt: "", duration: selectedParameters.duration || videoDurationOptions[0] || "3" }
                  ])}
                >
                  <Plus size={14} /> {copy.storyboard.addShot}
                </button>
                <span>{copy.storyboard.totalDuration(draftSceneShots.reduce((sum, shot) => sum + (Number(shot.duration) || 0), 0))}</span>
                <button type="button" onClick={() => handleSaveSceneShots(false)}>{copy.storyboard.closeAction}</button>
                <button type="button" onClick={() => handleSaveSceneShots(true)}>{copy.storyboard.save}</button>
              </div>
            </GenerationParameterPopoverPanel>
          ) : null}
        </div>
      ) : null}
      {onManualSubmit ? (
        <button
          type="button"
          className="generation-composer__secondary-action ui-composer-tool"
          aria-label={manualSubmitAriaLabel}
          title={manualSubmitTitle}
          disabled={!canManualSubmit}
          onClick={(event) => {
            event.stopPropagation();
            onManualSubmit();
          }}
        >
          <FileText size={14} /> <span>{manualSubmitLabel}</span>
        </button>
      ) : null}
    </>
  ) : null;

  const sharedModelControl: GenerationComposerControl = {
    ariaLabel: copy.modelSelection(selectedModelLabel),
    value: selectedRouteKey,
    options: modelSelectOptions.map(
      (option) => repairCanvasModelDisplayOption(option) as GenerationComposerOption
    ),
    onChange: handleImageModelChange,
    tooltip: selectedModelTitle
  };
  {
    const playgroundKind = isVideoComposer
      ? "video"
      : isImageComposer
        ? "image"
          : isAudioComposer
            ? isAudioTtsModel ? "audio" : "music"
            : "text";
    const playgroundGenerationModeValue = isVideoComposer
      ? selectedParameters.generationMode
      : isAudioComposer && !isAudioTtsModel
        ? selectedParameters.customMode ? "custom" : "simple"
        : "";
    const playgroundGenerationModeOptions = isVideoComposer
      ? videoGenerationModeOptions
      : isAudioComposer && !isAudioTtsModel
        ? [
            { value: "simple", label: generationCopy.generationModes.simple },
            { value: "custom", label: generationCopy.generationModes.custom }
          ]
        : [];
    return (
      <GenerationPlayground
        ariaLabel={ariaLabel}
        className="canvas-generation-playground"
        density="compact"
        kindValue={playgroundKind}
        kindOptions={[]}
        onKindChange={() => undefined}
        modelChannelBoard={isImageComposer || isVideoComposer ? variant : undefined}
        modelValue={isMediaComposer ? selectedRouteKey : undefined}
        modelOptions={isMediaComposer ? sharedModelControl.options : undefined}
        onModelChange={isMediaComposer ? handleImageModelChange : undefined}
        modelTooltip={isMediaComposer ? selectedModelTitle : undefined}
        modelUnavailableLabel={hasUnavailableModel ? modelAvailabilityLabel : undefined}
        generationModeValue={playgroundGenerationModeValue}
        generationModeOptions={!hasUsableModel ? [] : playgroundGenerationModeOptions}
        showGenerationModeControl={Boolean(requiredVideoReferenceMode)}
        onGenerationModeChange={
          isVideoComposer
            ? (generationMode) => onParameterChange?.({ generationMode })
            : isAudioComposer && !isAudioTtsModel
              ? (generationMode) => onParameterChange?.({ customMode: generationMode === "custom" })
              : undefined
        }
        promptLabel={label}
        promptValue={value}
        promptPlaceholder={placeholder}
        promptMaxLength={promptMaxLength}
        mentionSuggestions={mentionSuggestions ?? referenceMentionSuggestions}
        getMentionSuggestions={getMentionSuggestions}
        mentionSourceMenu={Boolean(onMentionSelect)}
        onMentionSelect={onMentionSelect}
        mentionScopeKey={mentionScopeKey}
        promptPrefix={playgroundPromptPrefix}
        leadingContent={playgroundReferenceContent}
        presetControls={imagePromptShortcutControls || videoCameraMotionControls}
        headerStatus={referenceUsage}
        toolbarExtras={playgroundToolbarExtras}
        notice={hasUnavailableModel && !safeModelOptions.length && modelCatalogStatus !== "loading" ?
          <button type="button" className="st-link" onClick={()=>window.dispatchEvent(new Event("studio:settings"))}>配置模型服务</button> :
          modelNotice || promptLengthNotice || (!hasUnavailableModel && parameterAdjustment) || panorama720
          ? <span role="status">{modelNotice || promptLengthNotice || parameterAdjustment || (selectedParameters.aspectRatio === "21:9"
            ? "21:9 宽幅兼容模式：系统会要求生成完整球面展开与连续接缝，原始图片保持 21:9。"
            : "只需描述场景，系统会自动添加 2:1 球面全景投影与接缝连续要求。")}</span> : undefined}
        parameterSummary={
          isVideoComposer
            ? selectedVideoParameterSummary
            : isImageComposer
              ? selectedImageParameterSummary
              : isAudioComposer
                ? isAudioTtsModel
                  ? isSystemSpeech ? `${selectedParameters.rate || "1"}× · 语音合成` : `${selectedTtsSampleRate} Hz · ${selectedTtsSpeed.toFixed(2)}x`
                  : selectedAudioParameterSummary
                : undefined
        }
        parameterContent={hideParameterSettings || !hasUsableModel ? null : playgroundParameterContent}
        parameterLabel={
          isVideoComposer ? copy.parameters.video : isImageComposer ? copy.parameters.image : isAudioComposer ? copy.parameters.audio : undefined
        }
        submitting={submitting}
        submitDisabled={!canSubmit || Boolean(usageIssue)}
        submitLabel={copy.submitPrompt}
        controlLabels={generationCopy.controls}
        mentionReferenceLabel={generationCopy.controls.reference}
        mentionPosition="start"
        promptFieldCopy={generationCopy.promptField}
        onPromptChange={onChange}
        onSubmit={handleComposerSubmit}
      />
    );
  }

}
