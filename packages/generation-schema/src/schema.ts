// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import type { PrimaryTool, GenerationSubTool } from "./types";
import { GENERATION_COPY } from "./copy";
import { addReferenceUrl } from "./referenceState";
import {
  GLOBAL_UPLOAD_SIZE_LIMIT_BYTES,
  getGlobalUploadSizeLimitLabel
} from "./uploadLimits";

const runtimeKey = (...parts: string[]) => parts.join("");
const SCENE_ELEMENTS_PAYLOAD_KEY = runtimeKey("kli", "ng_elements");
const SCENE_QUALITY_PAYLOAD_KEY = runtimeKey("kli", "ng_mode");

export type VideoTool = Extract<
  GenerationSubTool,
  "sora_series" | "sora_stable" | "sora_storyboard" | "seedance_video" | "kling_video" | "grok_video" | "happyhorse_video" | "gemini_omni_video" | "veo_video" | "wan27_video" | "motion" | "avatar"
>;

export type ImageTool = Extract<
  GenerationSubTool,
  "image_nano" | "image_nano_edit" | "image_nano_pro" | "image_nano_2" | "image_gpt_image_2" | "image_seedream_lite"
>;

export type UploadMode = "image" | "media";
export type AssetLibraryType = "image" | "video" | "audio" | "all";

export type ModelChoice = {
  value: string;
  label: string;
};

export type GenericGenerationFieldKey =
  | "duration"
  | "aspectRatio"
  | "videoQuality"
  | "resolution"
  | "outputFormat"
  | "quality"
  | "googleSearch"
  | "grokMode"
  | "characterOrientation"
  | "nFrames";

export type GenericGenerationFieldVisibilityPredicate =
  | "model-includes-pro"
  | "grok-text-only-aspect-ratio"
  | "happyhorse-duration-supported"
  | "happyhorse-aspect-ratio-supported"
  | "wan27-aspect-ratio-supported";

export type GenericGenerationFieldVisibility = {
  enabled?: boolean;
  predicate?: GenericGenerationFieldVisibilityPredicate;
};

export type UploadFieldMeta = {
  label: string;
  button: string;
  accept: string;
  mode: UploadMode;
  libraryType: AssetLibraryType;
  helperText?: string;
  maxFileSizeBytes?: number;
};

export type PromptUiConfig = {
  show: boolean;
  label?: string;
  className?: string;
  helperText?: string;
  maxLength?: number;
};

export type ReferenceUploadConfig = UploadFieldMeta & {
  limit?: number | null;
};

export type ReferenceInputConfig = ReferenceUploadConfig & {
  key: string;
  binding: PayloadStringBinding | PayloadStringListBinding;
  helperText?: string;
  visibility?: ToolVisibilityRule;
  durationValidation?: ToolMediaDurationValidationSchema;
};

export type ToolMediaSlotSchema = UploadFieldMeta & {
  key: string;
  kind: "single" | "multi";
  binding: PayloadStringBinding | PayloadStringListBinding;
  limit?: number | null;
  helperText?: string;
  durationValidation?: ToolMediaDurationValidationSchema;
};

export type ToolMediaDurationValidationRule =
  | {
      type: "fixed";
      maxSeconds: number;
    }
  | {
      type: "fieldValueMap";
      binding: PayloadFieldBinding;
      maxSecondsByValue: Record<string, number>;
      defaultSeconds: number;
    };

export type ToolMediaDurationValidationSchema = {
  mediaKind: "video" | "audio";
  messageKind: "motion-drive" | "avatar-audio";
  rule: ToolMediaDurationValidationRule;
};

export type PayloadStringBindingTarget =
  | { type: "string"; key: string }
  | { type: "firstStringArray"; key: string }
  | { type: "storyboardScene" };

export type PayloadStringBinding = {
  read: readonly PayloadStringBindingTarget[];
  write: readonly PayloadStringBindingTarget[];
};

export type PayloadStringListBinding = {
  key: string;
};

export type PayloadFieldBinding = {
  key: string;
};

export type StoryboardShotValue = {
  scene: string;
  duration: number | "";
  sceneElements?: unknown[];
};

export type ToolVisibilityRule =
  | "never"
  | "always"
  | "image-to-video"
  | "reference-mode"
  | "veo-reference-mode"
  | "scene-single-shot-image-to-video-only"
  | "scene-single-shot-only"
  | "scene-multi-shot-only"
  | "seedance2-only"
  | "seedance15-only"
  | "seedance15-image-to-video-only"
  | "seedance2-first-last-only"
  | "seedance2-multimodal-only"
  | "seedance2-standard-multimodal-only"
  | "happyhorse-reference-to-video"
  | "happyhorse-video-edit"
  | "wan27-text-to-video"
  | "wan27-image-to-video"
  | "wan27-reference-to-video"
  | "wan27-video-edit";

export type ToolUiSchema = {
  showModeToggle?: boolean;
  primaryUploadVisibility?: ToolVisibilityRule;
  secondaryUploadVisibility?: ToolVisibilityRule;
  genericReferenceUploadVisibility?: ToolVisibilityRule;
  hideAssetLabels?: boolean;
};

export type ToolFieldConfig = {
  durationOptions?: readonly string[];
  aspectRatioOptions?: readonly string[];
  aspectRatioOptionsByResolution?: Record<string, readonly string[]>;
  resolutionOptions?: readonly string[];
  qualityOptions?: readonly { value: string; label: string }[];
  aspectRatioBinding?: PayloadStringBinding;
  resolutionBinding?: PayloadStringBinding;
  videoQualityBinding?: PayloadStringBinding;
  outputFormatBinding?: PayloadStringBinding;
  qualityBinding?: PayloadStringBinding;
  grokModeBinding?: PayloadStringBinding;
  googleSearchBinding?: PayloadFieldBinding;
  modeField?: "mode" | "generationType";
  showSecondaryAsset?: boolean;
  visibility?: Partial<Record<GenericGenerationFieldKey, GenericGenerationFieldVisibility>>;
};

export type StoryboardPanelSchema = {
  durationOptions: readonly string[];
  aspectRatioOptions: readonly { value: string; label: string }[];
  uploadLimit: number;
  shotPromptMaxLength?: number;
  nFramesBinding: PayloadFieldBinding;
  aspectRatioBinding: PayloadFieldBinding;
  shotsField: string;
  imageBinding?: PayloadStringListBinding;
};

export type GenerationModeOptionRestriction = {
  fieldKey: string;
  effect: "disable" | "hide";
  values: readonly string[];
};

export type GenerationModeMediaSchema =
  | {
      kind: "none";
    }
  | {
      kind: "dual-asset";
      label: string;
      primarySlot: ToolMediaSlotSchema;
      secondarySlot: ToolMediaSlotSchema;
    }
  | {
      kind: "reference-upload";
      slot: ToolMediaSlotSchema;
    };

export type GenerationModeSchema = {
  value: string;
  aliases?: readonly string[];
  media: GenerationModeMediaSchema;
  minImages?: number;
  maxImages?: number;
  optionRestrictions?: readonly GenerationModeOptionRestriction[];
};

export type GenerationPanelSchema = {
  headerFields: readonly ToolOptionFieldSchema[];
  footerFields?: readonly ToolOptionFieldSchema[];
  modes: readonly GenerationModeSchema[];
};

export type ToolOptionFieldControl = "select" | "toggle" | "button-group";

export type ToolOptionFieldSchema = {
  key: string;
  label: string;
  control: ToolOptionFieldControl;
  options: readonly ModelChoice[];
  binding: PayloadFieldBinding;
  helperText?: string;
  defaultValue?: string;
  className?: string;
  visibility?: "seedance2-only" | "seedance15-only" | "happyhorse-video-edit";
};

export type ToolOptionPanelSchema = {
  key: string;
  columns?: 1 | 2;
  placement?: "default" | "pre-prompt";
  className?: string;
  fields: readonly ToolOptionFieldSchema[];
};

type DefaultConfig = {
  endpoint: string;
  body: Record<string, unknown>;
};

export type VideoToolSchema = {
  prompt: PromptUiConfig;
  promptBinding?: PayloadStringBinding;
  defaultConfig: DefaultConfig;
  ui?: ToolUiSchema;
  generationPanel?: GenerationPanelSchema;
  optionPanels?: ToolOptionPanelSchema[];
  storyboardPanel?: StoryboardPanelSchema;
  referenceUpload?: ReferenceUploadConfig | null;
  primaryAsset?: UploadFieldMeta | null;
  primaryAssetBinding?: PayloadStringBinding;
  secondaryAsset?: UploadFieldMeta | null;
  secondaryAssetBinding?: PayloadStringBinding;
  referenceUploadBinding?: PayloadStringListBinding;
  referenceInputs?: ReferenceInputConfig[];
  fields?: ToolFieldConfig;
};

export type ImageToolSchema = {
  prompt: PromptUiConfig;
  promptBinding?: PayloadStringBinding;
  defaultConfig: DefaultConfig;
  ui?: ToolUiSchema;
  referenceUpload?: ReferenceUploadConfig | null;
  referenceUploadBinding?: PayloadStringListBinding;
  referenceInputs?: ReferenceInputConfig[];
  fields?: ToolFieldConfig;
};

export const SORA_DURATION_OPTIONS = ["10", "15"] as const;
export const VIDEO_OPTION_FIELD_KEYS = {
  motionOrientation: "motion-orientation",
  motionMode: "motion-mode",
  avatarModel: "avatar-model",
  flexModelVariant: "flex-model-variant",
  referenceModeValue: "reference-mode",
  flexFixedLens: "flex-fixed-lens",
  flexGenerateAudio: "flex-generate-audio",
  sceneShotMode: "scene-shot-mode",
  happyHorseAudioSetting: "happyhorse-audio-setting"
} as const;
export const GENERATION_OPTION_FIELD_KEYS = {
  type: "generation-type",
  model: "generation-model",
  aspectRatio: "generation-aspect-ratio"
} as const;
export const GENERATION_MODE_VALUES = {
  text: "TEXT_2_VIDEO",
  firstLastFrames: "FIRST_AND_LAST_FRAMES_2_VIDEO",
  image2VideoAlias: "IMAGE_2_VIDEO",
  reference: "REFERENCE_2_VIDEO"
} as const;
export const STORYBOARD_DURATION_OPTIONS = ["10", "15", "25"] as const;
export const STORYBOARD_ASPECT_RATIO_OPTIONS = [
  { value: "portrait", label: GENERATION_COPY.schema.storyboardAspectPortrait },
  { value: "landscape", label: GENERATION_COPY.schema.storyboardAspectLandscape }
] as const;
export const STORYBOARD_UPLOAD_LIMIT = 1;
export const KLING_STORYBOARD_SHOT_PROMPT_MAX_LENGTH = 500;
export const GROK_DURATION_OPTIONS = ["6", "10"] as const;
export const GROK_FLEXIBLE_DURATION_OPTIONS = Object.freeze(
  Array.from({ length: 25 }, (_, index) => String(index + 6))
);
export const SORA_ASPECT_RATIO_OPTIONS = ["9:16", "16:9"] as const;
export const GROK_ASPECT_RATIO_OPTIONS = ["2:3", "3:2", "1:1", "9:16", "16:9"] as const;
export const GROK_IMAGE_REFERENCE_7_DEFAULT_ASPECT_RATIO_OPTIONS = ["16:9", "9:16"] as const;
export const GROK_IMAGE_REFERENCE_7_DEFAULT_RESOLUTION_OPTIONS = ["default"] as const;
export const GROK_RESOLUTION_OPTIONS = ["480p", "720p"] as const;
export const GEMINI_OMNI_DURATION_OPTIONS = ["10"] as const;
export const GEMINI_OMNI_ASPECT_RATIO_OPTIONS = ["16:9", "9:16"] as const;
export const GEMINI_OMNI_RESOLUTION_OPTIONS = ["720p", "1080p", "4k"] as const;
export const HAPPYHORSE_DURATION_OPTIONS = [
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15"
] as const;
export const HAPPYHORSE_ASPECT_RATIO_OPTIONS = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;
export const HAPPYHORSE_1_1_ASPECT_RATIO_OPTIONS = [
  "16:9",
  "9:16",
  "1:1",
  "4:3",
  "3:4",
  "4:5",
  "5:4",
  "9:21",
  "21:9"
] as const;
export const HAPPYHORSE_RESOLUTION_OPTIONS = ["720p", "1080p"] as const;
export const HAPPYHORSE_AUDIO_SETTING_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "origin", label: "Origin" }
] as const;
export const KLING_DURATION_OPTIONS = [
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15"
] as const;
export const KLING_ASPECT_RATIO_OPTIONS = ["16:9", "9:16", "1:1"] as const;
export const KLING_MODE_OPTIONS = ["std", "pro", "4K"] as const;
export const KLING_SHOT_MODE_OPTIONS = [
  { value: "false", label: "单镜头" },
  { value: "true", label: "多镜头" }
] as const;
export const SEEDANCE_15_DURATION_OPTIONS = ["4", "8", "12"] as const;
export const SEEDANCE_2_DURATION_OPTIONS = [
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15"
] as const;
export const SEEDANCE_DURATION_OPTIONS = SEEDANCE_15_DURATION_OPTIONS;
export const SEEDANCE_15_ASPECT_RATIO_OPTIONS = ["16:9", "9:16"] as const;
export const SEEDANCE_2_ASPECT_RATIO_OPTIONS = ["1:1", "4:3", "3:4", "16:9", "9:16", "21:9", "adaptive"] as const;
export const SEEDANCE_ASPECT_RATIO_OPTIONS = SEEDANCE_15_ASPECT_RATIO_OPTIONS;
export const SEEDANCE_RESOLUTION_OPTIONS = ["480p", "720p"] as const;
export const NANO_BANANA_2_ASPECT_RATIO_OPTIONS = [
  "1:1",
  "1:4",
  "1:8",
  "2:3",
  "3:2",
  "3:4",
  "4:1",
  "4:3",
  "4:5",
  "5:4",
  "8:1",
  "9:16",
  "16:9",
  "21:9",
  "auto"
] as const;
export const NANO_BANANA_2_RESOLUTION_OPTIONS = ["1K", "2K", "4K"] as const;
export const GPT_IMAGE_2_ASPECT_RATIO_OPTIONS_BY_RESOLUTION = {
  "1K": ["auto", "1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16", "2:1", "1:2", "3:1", "1:3", "21:9", "9:21"],
  "2K": ["1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16", "2:1", "1:2", "3:1", "1:3", "21:9", "9:21"],
  "4K": ["3:2", "2:3", "4:3", "3:4", "16:9", "9:16", "2:1", "1:2", "3:1", "1:3", "21:9", "9:21"]
} as const;
export const GPT_IMAGE_2_ASPECT_RATIO_OPTIONS = [
  ...GPT_IMAGE_2_ASPECT_RATIO_OPTIONS_BY_RESOLUTION["1K"]
] as const;
export const GPT_IMAGE_2_REFERENCE_LIMIT = 16;
export const SEEDREAM_5_SIZE_OPTIONS = ["2K", "3K"] as const;
export const SEEDREAM_5_ASPECT_RATIO_OPTIONS = [
  "1:1",
  "4:3",
  "3:4",
  "16:9",
  "9:16",
  "3:2",
  "2:3",
  "21:9"
] as const;
export const VIDEO_QUALITY_OPTIONS = [
  { value: "standard", label: GENERATION_COPY.schema.videoQualityStandard },
  { value: "high", label: GENERATION_COPY.schema.videoQualityHigh }
] as const;
export const GROK_MODE_OPTIONS = [
  { value: "fun", label: "Fun" },
  { value: "normal", label: "Normal" },
  { value: "spicy", label: "Spicy" }
] as const;

export const DEFAULT_VIDEO_REFERENCE_META: UploadFieldMeta = {
  label: GENERATION_COPY.schema.upload.referenceImage,
  button: GENERATION_COPY.schema.upload.referenceImage,
  accept: "image/*",
  mode: "image",
  libraryType: "image"
};

export const DEFAULT_PROMPT_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "prompt" }],
  write: [{ type: "string", key: "prompt" }]
};

export const STORYBOARD_PROMPT_BINDING: PayloadStringBinding = {
  read: [{ type: "storyboardScene" }],
  write: [{ type: "storyboardScene" }]
};

export const IMAGE_URL_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "image_url" }],
  write: [{ type: "string", key: "image_url" }]
};

export const IMAGE_SIZE_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "image_size" }],
  write: [{ type: "string", key: "image_size" }]
};

export const ASPECT_RATIO_STRING_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "aspect_ratio" }],
  write: [{ type: "string", key: "aspect_ratio" }]
};

export const INPUT_URLS_BINDING: PayloadStringBinding = {
  read: [{ type: "firstStringArray", key: "input_urls" }],
  write: [{ type: "firstStringArray", key: "input_urls" }]
};

export const VIDEO_URLS_BINDING: PayloadStringBinding = {
  read: [{ type: "firstStringArray", key: "video_urls" }],
  write: [{ type: "firstStringArray", key: "video_urls" }]
};

export const VIDEO_URL_BINDING: PayloadStringBinding = {
  read: [
    { type: "string", key: "video_url" },
    { type: "firstStringArray", key: "video_urls" }
  ],
  write: [{ type: "string", key: "video_url" }]
};

export const AUDIO_URL_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "audio_url" }],
  write: [{ type: "string", key: "audio_url" }]
};

export const IMAGE_URLS_LIST_BINDING: PayloadStringListBinding = {
  key: "image_urls"
};

export const REFERENCE_IMAGE_URLS_LIST_BINDING: PayloadStringListBinding = {
  key: "reference_image_urls"
};

export const REFERENCE_VIDEO_URLS_LIST_BINDING: PayloadStringListBinding = {
  key: "reference_video_urls"
};

export const REFERENCE_AUDIO_URLS_LIST_BINDING: PayloadStringListBinding = {
  key: "reference_audio_urls"
};

export const IMAGE_INPUT_LIST_BINDING: PayloadStringListBinding = {
  key: "image_input"
};

export const N_FRAMES_BINDING: PayloadFieldBinding = {
  key: "n_frames"
};

export const SIZE_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "size" }],
  write: [{ type: "string", key: "size" }]
};

export const MODEL_BINDING: PayloadFieldBinding = {
  key: "model"
};

export const REFERENCE_MODE_BINDING: PayloadFieldBinding = {
  key: "seedance_reference_mode"
};

export const GENERATION_TYPE_BINDING: PayloadFieldBinding = {
  key: "generationType"
};

export const ASPECT_RATIO_BINDING: PayloadFieldBinding = {
  key: "aspect_ratio"
};

export const CHARACTER_ORIENTATION_BINDING: PayloadFieldBinding = {
  key: "character_orientation"
};

export const MODE_BINDING: PayloadFieldBinding = {
  key: "mode"
};

export const FIXED_LENS_BINDING: PayloadFieldBinding = {
  key: "fixed_lens"
};

export const GENERATE_AUDIO_BINDING: PayloadFieldBinding = {
  key: "generate_audio"
};

export const HAPPYHORSE_AUDIO_SETTING_BINDING: PayloadFieldBinding = {
  key: "audio_setting"
};

export const DURATION_BINDING: PayloadFieldBinding = {
  key: "duration"
};

export const KLING_MULTI_SHOTS_BINDING: PayloadFieldBinding = {
  key: "multi_shots"
};

export const RESOLUTION_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "resolution" }],
  write: [{ type: "string", key: "resolution" }]
};

export const KLING_MODE_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: SCENE_QUALITY_PAYLOAD_KEY }],
  write: [{ type: "string", key: SCENE_QUALITY_PAYLOAD_KEY }]
};

export const OUTPUT_FORMAT_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "output_format" }],
  write: [{ type: "string", key: "output_format" }]
};

export const GROK_MODE_BINDING: PayloadStringBinding = {
  read: [{ type: "string", key: "grok_mode" }],
  write: [{ type: "string", key: "grok_mode" }]
};

export const GOOGLE_SEARCH_BINDING: PayloadFieldBinding = {
  key: "google_search"
};

export const VEO_GENERATION_OPTIONS = [
  { value: "TEXT_2_VIDEO", label: GENERATION_COPY.schema.veo.textToVideo },
  { value: "FIRST_AND_LAST_FRAMES_2_VIDEO", label: GENERATION_COPY.schema.veo.firstLastFramesToVideo },
  { value: "REFERENCE_2_VIDEO", label: GENERATION_COPY.schema.veo.referenceToVideo }
] as const;

export const VEO_ASPECT_RATIO_OPTIONS = ["16:9", "9:16"] as const;

export const VEO_REFERENCE_UPLOAD: ReferenceUploadConfig = {
  label: GENERATION_COPY.schema.veo.referenceUploadLabel,
  button: GENERATION_COPY.schema.upload.chooseReferenceImage,
  accept: "image/*",
  mode: "image",
  libraryType: "image",
  limit: 3
};

export const MOTION_ORIENTATION_OPTIONS = [
  { value: "image", label: GENERATION_COPY.schema.motion.imageDrive10s },
  { value: "video", label: GENERATION_COPY.schema.motion.videoDrive30s }
] as const;

export const MOTION_MODE_OPTIONS = ["720p", "1080p"] as const;

export const WAN_27_DURATION_OPTIONS = [
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15"
] as const;
export const WAN_27_ASPECT_RATIO_OPTIONS = ["16:9", "9:16"] as const;
export const WAN_27_RESOLUTION_OPTIONS = ["720p", "1080p"] as const;

export const VIDEO_MODEL_PARAMETER_PROFILES = {
  videoFlexibleV1: "vp_flex_v1",
  videoSingleImageV1: "vp_img1_v1",
  videoReferencePackV1: "vp_refpack_v1",
  videoEditReferenceV1: "vp_editref_v1",
  videoDualFrameV1: "vp_frame2_v1",
  videoReferenceMediaV1: "vp_refmedia_v1",
  videoSourceEditV1: "vp_srcedit_v1",
  videoTextAudioV1: "vp_taudio_v1",
  videoImageReference7V1: "vp_imgref7_v1",
  videoImageReference7TextV1: "vp_imgref7_t2v_v1",
  videoImageReference7ImageV1: "vp_imgref7_i2v_v1",
  videoImageReference7DefaultV1: "vp_imgref7_default_v1",
  videoGenerationReferenceCapableV1: "vp_genref_v1",
  videoGenerationReferenceRestrictedV1: "vp_genref_no_ref_v1",
  videoFixed10V1: "vp_fixed10_v1",
  videoReferenceV2Standard: "vp_ref_v2_std",
  videoReferenceV2Quad720Wide: "vp_mm4_720_wide_v1",
  videoReferenceV2NineFullMedia: "vp_mm9_full_v1",
  videoReferenceV2NineMultiResolution: "vp_mm9_multires_v1",
  videoReferenceV2Nine720: "vp_mm9_720_v1",
  videoReferenceV2Nine720FiveFifteen: "vp_mm9_720_5_15_v1",
  videoReferenceV2Nine720TenFifteen: "vp_mm9_720_10_15_v1",
  videoReferenceV2NineImageOnly720: "vp_img9_720_v1",
  videoReferenceV2NineImageOnly720FiveFifteen: "vp_img9_720_5_15_v1",
  videoReferenceV2Quad720TenFifteen: "vp_mm4_720_10_15_v1",
  videoReferenceV2Quad720: "vp_mm4_720_v1",
  videoReferenceV2NineImageAudioMultiResolution: "vp_ia9_multires_v1",
  videoReferenceV2NineImageAudioMultiResolutionFiveRatios: "vp_ia9_multires_5ratio_v1",
  videoReferenceV2NineImageAudioDualResolutionFiveRatios: "vp_ia9_dualres_5ratio_v1",
  videoReferenceV2NineFullMultiResolutionWide: "vp_mm9_multires_wide_v1",
  videoReferenceV2NineFullDualResolutionWide: "vp_mm9_dualres_wide_v1",
  videoReferenceV2NineFullDualResolutionFiveRatios: "vp_mm9_dualres_5ratio_v1",
  videoReferenceV2NineFullFixed2kWide: "vp_mm9_fixed2k_4_15_wide_v1",
  videoReferenceV2ThirtyImageAudioDualResolutionWide: "vp_ia30_dualres_4_30_wide_v1",
  videoReferenceV2ThirtyImageTenVideoTenAudioTriResolutionWide:
    "vp_i30_v10_a10_trires_4_29_wide_v1",
  videoHappyHorseAllModesWideV1: "vp_hh_all_wide_v1"
} as const;
export const REFERENCE_MODE_VALUES = {
  frames: "frames",
  multimodal: "multimodal"
} as const;
export const REFERENCE_MODE_OPTIONS = [
  { value: REFERENCE_MODE_VALUES.frames, label: "首尾帧" },
  { value: REFERENCE_MODE_VALUES.multimodal, label: "全能参考" }
] as const;

const normalizeModelProfile = (value: string | null | undefined) =>
  String(value || "").trim().toLowerCase();

type ReferenceVideoParameterProfile = { nineImage: boolean; imageOnly: boolean; videoDisabled: boolean; fourImage: boolean; thirtyImageAudio: boolean; thirtyFullMedia: boolean; resolution: readonly string[]; duration: readonly string[]; aspectRatio: readonly string[] };

const REFERENCE_VIDEO_PARAMETER_PROFILES: Record<string, ReferenceVideoParameterProfile> = {
  "vp_mm4_720_wide_v1": {"nineImage": false, "imageOnly": false, "videoDisabled": false, "fourImage": true, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "21:9"]},
  "vp_mm9_full_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p", "1080p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["21:9", "16:9", "9:16", "1:1"]},
  "vp_mm9_multires_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p", "1080p", "4k"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_mm9_720_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_mm9_720_5_15_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_mm9_720_10_15_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_img9_720_v1": {"nineImage": true, "imageOnly": true, "videoDisabled": true, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_img9_720_5_15_v1": {"nineImage": true, "imageOnly": true, "videoDisabled": true, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_mm4_720_10_15_v1": {"nineImage": false, "imageOnly": false, "videoDisabled": false, "fourImage": true, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["10", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_mm4_720_v1": {"nineImage": false, "imageOnly": false, "videoDisabled": false, "fourImage": true, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1"]},
  "vp_ia9_multires_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": true, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p", "1080p", "4k"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9", "21:9", "adaptive"]},
  "vp_ia9_multires_5ratio_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["480p", "720p", "1080p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9"]},
  "vp_ia9_dualres_5ratio_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["480p", "720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9"]},
  "vp_mm9_multires_wide_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["480p", "720p", "1080p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9", "21:9"]},
  "vp_mm9_dualres_wide_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["720p", "1080p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9", "21:9"]},
  "vp_mm9_dualres_5ratio_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["480p", "720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["1:1", "3:4", "4:3", "9:16", "16:9"]},
  "vp_mm9_fixed2k_4_15_wide_v1": {"nineImage": true, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": false, "resolution": ["2k"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"], "aspectRatio": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]},
  "vp_ia30_dualres_4_30_wide_v1": {"nineImage": false, "imageOnly": false, "videoDisabled": true, "fourImage": false, "thirtyImageAudio": true, "thirtyFullMedia": false, "resolution": ["480p", "720p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30"], "aspectRatio": ["16:9", "9:16", "21:9", "1:1", "4:3"]},
  "vp_i30_v10_a10_trires_4_29_wide_v1": {"nineImage": false, "imageOnly": false, "videoDisabled": false, "fourImage": false, "thirtyImageAudio": false, "thirtyFullMedia": true, "resolution": ["480p", "720p", "1080p"], "duration": ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29"], "aspectRatio": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]},
};

const referenceVideoProfile = (value: string | null | undefined) =>
  REFERENCE_VIDEO_PARAMETER_PROFILES[normalizeModelProfile(value)];

export function isHappyHorseImageToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoSingleImageV1;
}
export function isHappyHorseTextToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoFlexibleV1;
}
export function isHappyHorseReferenceToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoReferencePackV1;
}
export function isHappyHorseVideoEditModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoEditReferenceV1;
}
export function isHappyHorseUnifiedModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoHappyHorseAllModesWideV1;
}
export function isWan27TextToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoTextAudioV1;
}
export function isWan27ImageToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoDualFrameV1;
}
export function isWan27ReferenceToVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoReferenceMediaV1;
}
export function isWan27VideoEditModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoSourceEditV1;
}
export function isGrokImageReference7FlexibleDurationModel(value: string | null | undefined): boolean {
  const profile = normalizeModelProfile(value);
  return ([VIDEO_MODEL_PARAMETER_PROFILES.videoImageReference7V1,
    VIDEO_MODEL_PARAMETER_PROFILES.videoImageReference7TextV1,
    VIDEO_MODEL_PARAMETER_PROFILES.videoImageReference7ImageV1] as readonly string[]).includes(profile);
}
export function isGrokImageReference7DefaultModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoImageReference7DefaultV1;
}
export function isVeoReferenceRestrictedModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoGenerationReferenceRestrictedV1;
}
export function isFixedTenSecondVideoModel(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoFixed10V1;
}
export function isSeedance2ModelProfile(value: string | null | undefined): boolean {
  return normalizeModelProfile(value) === VIDEO_MODEL_PARAMETER_PROFILES.videoReferenceV2Standard;
}
export function isSeedance2Model(value: string): boolean {
  return isSeedance2ModelProfile(value) || isReferenceVideoProfile(value);
}
export function isReferenceVideoProfile(value: string | null | undefined): boolean {
  return Boolean(referenceVideoProfile(value));
}
export function isNineImageReferenceProfile(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.nineImage === true;
}
export function isImageOnlyReferenceProfile(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.imageOnly === true;
}
export function isVideoReferenceDisabled(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.videoDisabled === true;
}
export function isFourImageReferenceProfile(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.fourImage === true;
}
export function isThirtyImageAudioProfile(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.thirtyImageAudio === true;
}
export function isThirtyImageFullMediaProfile(value: string | null | undefined): boolean {
  return referenceVideoProfile(value)?.thirtyFullMedia === true;
}
export function getReferenceVideoResolutionOptions(value: string): readonly string[] {
  return referenceVideoProfile(value)?.resolution ?? ["720p"];
}
export function getReferenceVideoDurationOptions(value: string): readonly string[] {
  return referenceVideoProfile(value)?.duration ?? SEEDANCE_2_DURATION_OPTIONS;
}
export function getReferenceVideoAspectRatioOptions(value: string): readonly string[] {
  return referenceVideoProfile(value)?.aspectRatio ?? SEEDANCE_2_ASPECT_RATIO_OPTIONS;
}
export function isSeedance2ReferenceVideoUploadDisabled(
  _providerId: string | null | undefined,
  value: string | null | undefined
): boolean {
  return isSeedance2ModelProfile(value) || isVideoReferenceDisabled(value);
}

export function getSeedanceDurationOptions(model: string): readonly string[] {
  if (isReferenceVideoProfile(model)) {
    return getReferenceVideoDurationOptions(model);
  }
  return isSeedance2Model(model) ? SEEDANCE_2_DURATION_OPTIONS : SEEDANCE_15_DURATION_OPTIONS;
}

export function getSeedanceAspectRatioOptions(model: string): readonly string[] {
  if (isReferenceVideoProfile(model)) {
    return getReferenceVideoAspectRatioOptions(model);
  }
  return isSeedance2Model(model) ? SEEDANCE_2_ASPECT_RATIO_OPTIONS : SEEDANCE_15_ASPECT_RATIO_OPTIONS;
}

export const videoToolSchemas: Record<VideoTool, VideoToolSchema> = {
  sora_series: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: IMAGE_URL_BINDING,
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "image-to-video",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_url: "",
        duration: 10,
        aspect_ratio: "9:16"
      }
    },
    primaryAsset: DEFAULT_VIDEO_REFERENCE_META,
    fields: {
      durationOptions: SORA_DURATION_OPTIONS,
      aspectRatioOptions: SORA_ASPECT_RATIO_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      videoQualityBinding: SIZE_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        videoQuality: { enabled: true, predicate: "model-includes-pro" }
      }
    }
  },
  sora_stable: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: IMAGE_URL_BINDING,
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "image-to-video",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_url: "",
        duration: 10,
        aspect_ratio: "9:16"
      }
    },
    primaryAsset: DEFAULT_VIDEO_REFERENCE_META,
    fields: {
      durationOptions: SORA_DURATION_OPTIONS,
      aspectRatioOptions: SORA_ASPECT_RATIO_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      videoQualityBinding: SIZE_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        videoQuality: { enabled: true, predicate: "model-includes-pro" }
      }
    }
  },
  sora_storyboard: {
    promptBinding: STORYBOARD_PROMPT_BINDING,
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    storyboardPanel: {
      durationOptions: STORYBOARD_DURATION_OPTIONS,
      aspectRatioOptions: STORYBOARD_ASPECT_RATIO_OPTIONS,
      uploadLimit: STORYBOARD_UPLOAD_LIMIT,
      nFramesBinding: N_FRAMES_BINDING,
      aspectRatioBinding: ASPECT_RATIO_BINDING,
      shotsField: "shots",
      imageBinding: IMAGE_URLS_LIST_BINDING
    },
    prompt: { show: false },
    defaultConfig: {
      endpoint: "/storyboard/create",
      body: {
        model: "generation-model",
        n_frames: "15",
        aspect_ratio: "landscape",
        shots: [
          { Scene: "", duration: 7.5 },
          { Scene: "", duration: 7.5 }
        ],
        image_urls: []
      }
    },
    primaryAsset: {
      label: GENERATION_COPY.schema.upload.storyboardReferenceImageUrl,
      button: GENERATION_COPY.schema.upload.uploadStoryboardReferenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image"
    },
    fields: {
      durationOptions: STORYBOARD_DURATION_OPTIONS,
      aspectRatioOptions: STORYBOARD_ASPECT_RATIO_OPTIONS.map((item) => item.value),
      visibility: {
        nFrames: { enabled: true }
      }
    }
  },
  seedance_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceUpload: null,
    referenceInputs: [
      {
        key: "seedance-legacy-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 2,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: "Seedance 1.5 最多支持 1-2 张参考图。",
        visibility: "seedance15-image-to-video-only"
      },
      {
        key: "seedance-first-last-frames",
        label: "首帧 / 尾帧",
        button: "选择首帧 / 尾帧",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 2,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: "按上传顺序使用：第 1 张作为首帧，第 2 张作为尾帧；不上传则按文生视频处理。",
        visibility: "seedance2-first-last-only"
      },
      {
        key: "seedance-reference-images",
        label: "参考图片",
        button: "选择参考图片",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 7,
        binding: REFERENCE_IMAGE_URLS_LIST_BINDING,
        helperText: "Seedance 2.0 多模态参考图，最多 7 张。",
        visibility: "seedance2-standard-multimodal-only"
      },
      {
        key: "seedance-reference-videos",
        label: "参考视频",
        button: "选择参考视频",
        accept: "video/*",
        mode: "media",
        libraryType: "video",
        limit: 3,
        binding: REFERENCE_VIDEO_URLS_LIST_BINDING,
        helperText: "Seedance 2.0 多模态参考视频，最多 3 段；单段 2–15 秒，总时长必须小于 15 秒。",
        visibility: "seedance2-multimodal-only"
      },
      {
        key: "seedance-reference-audios",
        label: "参考音频",
        button: "选择参考音频",
        accept: "audio/*",
        mode: "media",
        libraryType: "audio",
        limit: 3,
        binding: REFERENCE_AUDIO_URLS_LIST_BINDING,
        helperText: "Seedance 2.0 多模态参考音频，最多 3 段，总时长不超过 15 秒。",
        visibility: "seedance2-multimodal-only"
      }
    ],
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    optionPanels: [
      {
        key: "seedance-2-mode",
        columns: 2,
        placement: "pre-prompt",
        className: "w-full max-w-[520px] border-0 bg-transparent p-0 shadow-none",
        fields: [
          {
            key: VIDEO_OPTION_FIELD_KEYS.referenceModeValue,
            label: "参考模式",
            control: "select",
            options: REFERENCE_MODE_OPTIONS,
            binding: REFERENCE_MODE_BINDING,
            defaultValue: REFERENCE_MODE_VALUES.multimodal,
            visibility: "seedance2-only"
          }
        ]
      },
      {
        key: "seedance-15-options",
        columns: 2,
        placement: "pre-prompt",
        className: "w-full max-w-[520px] border-0 bg-transparent p-0 shadow-none",
        fields: [
          {
            key: VIDEO_OPTION_FIELD_KEYS.flexFixedLens,
            label: "固定镜头",
            control: "select",
            options: [
              { value: "false", label: "关闭" },
              { value: "true", label: "开启" }
            ],
            binding: FIXED_LENS_BINDING,
            defaultValue: "false",
            visibility: "seedance15-only"
          },
          {
            key: VIDEO_OPTION_FIELD_KEYS.flexGenerateAudio,
            label: "生成音频",
            control: "select",
            options: [
              { value: "false", label: "关闭" },
              { value: "true", label: "开启" }
            ],
            binding: GENERATE_AUDIO_BINDING,
            defaultValue: "false",
            visibility: "seedance15-only"
          },
        ]
      },
    ],
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_urls: [],
        duration: 4,
        aspect_ratio: "16:9",
        resolution: "480p",
        fixed_lens: "false",
        generate_audio: "false"
      }
    },
    fields: {
      durationOptions: SEEDANCE_DURATION_OPTIONS,
      aspectRatioOptions: SEEDANCE_ASPECT_RATIO_OPTIONS,
      resolutionOptions: SEEDANCE_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true },
        resolution: { enabled: true }
      }
    }
  },
  kling_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceUpload: null,
    referenceInputs: [
      {
        key: "scene-single-shot-frames",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 2,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: "可选。最多上传 2 张参考图，第 1 张作为首帧，第 2 张作为尾帧。",
        visibility: "scene-single-shot-only"
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    optionPanels: [
      {
        key: "scene-options",
        columns: 2,
        placement: "pre-prompt",
        className: "w-full max-w-[520px] border-0 bg-transparent p-0 shadow-none",
        fields: [
          {
            key: VIDEO_OPTION_FIELD_KEYS.sceneShotMode,
            label: "镜头模式",
            control: "select",
            options: KLING_SHOT_MODE_OPTIONS,
            binding: KLING_MULTI_SHOTS_BINDING,
            defaultValue: "false"
          }
        ]
      }
    ],
    storyboardPanel: {
      durationOptions: KLING_DURATION_OPTIONS,
      aspectRatioOptions: KLING_ASPECT_RATIO_OPTIONS.map((item) => ({ value: item, label: item })),
      uploadLimit: 1,
      shotPromptMaxLength: KLING_STORYBOARD_SHOT_PROMPT_MAX_LENGTH,
      nFramesBinding: DURATION_BINDING,
      aspectRatioBinding: ASPECT_RATIO_BINDING,
      shotsField: "multi_prompt",
      imageBinding: IMAGE_URLS_LIST_BINDING
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        [SCENE_QUALITY_PAYLOAD_KEY]: "pro",
        sound: true,
        [SCENE_ELEMENTS_PAYLOAD_KEY]: []
      }
    },
    fields: {
      durationOptions: KLING_DURATION_OPTIONS,
      aspectRatioOptions: KLING_ASPECT_RATIO_OPTIONS,
      resolutionOptions: KLING_MODE_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: KLING_MODE_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true },
        resolution: { enabled: true }
      }
    }
  },
  grok_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceUpload: {
      ...DEFAULT_VIDEO_REFERENCE_META,
      limit: 7,
      helperText: "最多上传 7 张参考图，可在提示词中用 @图片1 到 @图片7 指定引用。"
    },
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "image-to-video"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_urls: [],
        duration: 6,
        aspect_ratio: "2:3",
        grok_mode: "normal",
        resolution: "480p"
      }
    },
    fields: {
      durationOptions: GROK_DURATION_OPTIONS,
      aspectRatioOptions: GROK_ASPECT_RATIO_OPTIONS,
      resolutionOptions: GROK_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      grokModeBinding: GROK_MODE_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        grokMode: { enabled: true }
      }
    }
  },
  happyhorse_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: VIDEO_URL_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceUpload: null,
    referenceInputs: [
      {
        key: "happyhorse-image-input",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 1,
        binding: IMAGE_URLS_LIST_BINDING,
        visibility: "image-to-video"
      },
      {
        key: "happyhorse-reference-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 9,
        binding: REFERENCE_IMAGE_URLS_LIST_BINDING,
        visibility: "happyhorse-reference-to-video"
      },
      {
        key: "happyhorse-edit-reference-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 5,
        binding: REFERENCE_IMAGE_URLS_LIST_BINDING,
        visibility: "happyhorse-video-edit"
      }
    ],
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "happyhorse-video-edit",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    optionPanels: [
      {
        key: "happyhorse-edit-options",
        columns: 1,
        placement: "pre-prompt",
        className: "w-full max-w-[260px] border-0 bg-transparent p-0 shadow-none",
        fields: [
          {
            key: VIDEO_OPTION_FIELD_KEYS.happyHorseAudioSetting,
            label: "Audio",
            control: "select",
            options: HAPPYHORSE_AUDIO_SETTING_OPTIONS,
            binding: HAPPYHORSE_AUDIO_SETTING_BINDING,
            defaultValue: "auto",
            visibility: "happyhorse-video-edit"
          }
        ]
      }
    ],
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_urls: [],
        video_url: "",
        reference_image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p",
        audio_setting: "auto"
      }
    },
    primaryAsset: {
      label: GENERATION_COPY.schema.upload.referenceVideoUrl,
      button: GENERATION_COPY.schema.upload.uploadReferenceVideo,
      accept: "video/*",
      mode: "media",
      libraryType: "video"
    },
    fields: {
      durationOptions: HAPPYHORSE_DURATION_OPTIONS,
      aspectRatioOptions: HAPPYHORSE_ASPECT_RATIO_OPTIONS,
      resolutionOptions: HAPPYHORSE_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true, predicate: "happyhorse-duration-supported" },
        aspectRatio: { enabled: true, predicate: "happyhorse-aspect-ratio-supported" },
        resolution: { enabled: true }
      }
    }
  },
  gemini_omni_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceInputs: [
      {
        key: "gemini-omni-images",
        label: "参考图片",
        button: "选择参考图片",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 7,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: "可选。最多 7 个素材单位；1 张图按 1 个单位计。"
      },
      {
        key: "gemini-omni-video",
        label: "参考视频",
        button: "选择参考视频",
        accept: "video/*",
        mode: "media",
        libraryType: "video",
        limit: 1,
        binding: VIDEO_URL_BINDING,
        helperText: "可选。1 段视频按 2 个素材单位计；总素材单位不能超过 7。"
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_urls: [],
        video_url: "",
        duration: 10,
        aspect_ratio: "16:9",
        resolution: "720p"
      }
    },
    fields: {
      durationOptions: GEMINI_OMNI_DURATION_OPTIONS,
      aspectRatioOptions: GEMINI_OMNI_ASPECT_RATIO_OPTIONS,
      resolutionOptions: GEMINI_OMNI_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      modeField: "mode",
      visibility: {
        aspectRatio: { enabled: true },
        resolution: { enabled: true }
      }
    }
  },
  veo_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: IMAGE_URL_BINDING,
    secondaryAssetBinding: VIDEO_URLS_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceInputs: [
      {
        key: "veo-reference-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.chooseReferenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 3,
        binding: IMAGE_URLS_LIST_BINDING,
        visibility: "reference-mode"
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "reference-mode"
    },
    generationPanel: {
      headerFields: [
        {
          key: GENERATION_OPTION_FIELD_KEYS.type,
          label: GENERATION_COPY.schema.veo.generationMode,
          control: "select",
          options: VEO_GENERATION_OPTIONS,
          binding: GENERATION_TYPE_BINDING,
          defaultValue: "TEXT_2_VIDEO"
        }
      ],
      footerFields: [
        {
          key: GENERATION_OPTION_FIELD_KEYS.aspectRatio,
          label: GENERATION_COPY.schema.veo.frameRatio,
          control: "toggle",
          options: VEO_ASPECT_RATIO_OPTIONS.map((item) => ({ value: item, label: item })),
          binding: ASPECT_RATIO_BINDING,
          defaultValue: "16:9"
        }
      ],
      modes: [
        {
          value: GENERATION_MODE_VALUES.text,
          media: { kind: "none" }
        },
        {
          value: GENERATION_MODE_VALUES.firstLastFrames,
          aliases: [GENERATION_MODE_VALUES.image2VideoAlias],
          media: {
            kind: "dual-asset",
            label: GENERATION_COPY.schema.veo.firstAndLastFrame,
            primarySlot: {
              key: "generation-first-frame",
              kind: "single",
              label: GENERATION_COPY.schema.veo.firstFrame,
              button: GENERATION_COPY.schema.veo.uploadFirstFrame,
              accept: "image/*",
              mode: "image",
              libraryType: "image",
              limit: 1,
              binding: IMAGE_URL_BINDING
            },
            secondarySlot: {
              key: "generation-last-frame",
              kind: "single",
              label: GENERATION_COPY.schema.veo.lastFrame,
              button: GENERATION_COPY.schema.veo.uploadLastFrameOptional,
              accept: "image/*",
              mode: "image",
              libraryType: "image",
              limit: 1,
              binding: VIDEO_URLS_BINDING
            }
          },
          minImages: 1,
          maxImages: 2
        },
        {
          value: GENERATION_MODE_VALUES.reference,
          media: {
            kind: "reference-upload",
            slot: {
              key: "generation-reference-images",
              kind: "multi",
              binding: IMAGE_URLS_LIST_BINDING,
              ...VEO_REFERENCE_UPLOAD
            }
          },
          minImages: 1,
          maxImages: 3,
          optionRestrictions: [
            {
              fieldKey: GENERATION_OPTION_FIELD_KEYS.model,
              effect: "disable",
              values: [VIDEO_MODEL_PARAMETER_PROFILES.videoGenerationReferenceRestrictedV1]
            }
          ]
        }
      ]
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        model: "generation-model",
        prompt: "",
        generationType: "TEXT_2_VIDEO",
        aspect_ratio: "16:9",
        image_url: ""
      }
    },
    fields: {
      durationOptions: ["8"],
      modeField: "generationType"
    }
  },
  wan27_video: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: VIDEO_URL_BINDING,
    referenceUploadBinding: REFERENCE_IMAGE_URLS_LIST_BINDING,
    referenceUpload: null,
    referenceInputs: [
      {
        key: "wan27-text-to-video-audio",
        label: "背景音频",
        button: "选择背景音频",
        accept: "audio/*",
        mode: "media",
        libraryType: "audio",
        limit: 1,
        binding: AUDIO_URL_BINDING,
        helperText: "可选。为 Wan 2.7 文生视频附带一条自定义音轨。",
        visibility: "wan27-text-to-video"
      },
      {
        key: "wan27-i2v-frames",
        label: "首帧 / 尾帧",
        button: "选择首帧 / 尾帧",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 2,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: "上传 1 张图做首帧，上传 2 张图做首尾帧；与续写视频二选一。",
        visibility: "wan27-image-to-video"
      },
      {
        key: "wan27-i2v-continuation",
        label: "续写视频",
        button: "选择续写视频",
        accept: "video/*",
        mode: "media",
        libraryType: "video",
        limit: 1,
        binding: VIDEO_URL_BINDING,
        helperText: "如果要走视频续写，请上传 1 段参考视频；与首尾帧二选一。",
        visibility: "wan27-image-to-video"
      },
      {
        key: "wan27-r2v-first-frame",
        label: "首帧（可选）",
        button: "选择首帧",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 1,
        binding: IMAGE_URL_BINDING,
        visibility: "wan27-reference-to-video"
      },
      {
        key: "wan27-r2v-images",
        label: "参考图片",
        button: "选择参考图片",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 7,
        binding: REFERENCE_IMAGE_URLS_LIST_BINDING,
        helperText: "Reference to Video 最多可附带 7 张参考图。",
        visibility: "wan27-reference-to-video"
      },
      {
        key: "wan27-r2v-videos",
        label: "参考视频",
        button: "选择参考视频",
        accept: "video/*",
        mode: "media",
        libraryType: "video",
        limit: 3,
        binding: REFERENCE_VIDEO_URLS_LIST_BINDING,
        helperText: "可选。最多附带 3 段参考视频。",
        visibility: "wan27-reference-to-video"
      },
      {
        key: "wan27-r2v-audios",
        label: "参考音频",
        button: "选择参考音频",
        accept: "audio/*",
        mode: "media",
        libraryType: "audio",
        limit: 1,
        binding: REFERENCE_AUDIO_URLS_LIST_BINDING,
        helperText: "可选。上传 1 段参考音频作为参考 voice。",
        visibility: "wan27-reference-to-video"
      },
      {
        key: "wan27-videoedit-reference-image",
        label: "参考图片",
        button: "选择参考图片",
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 1,
        binding: REFERENCE_IMAGE_URLS_LIST_BINDING,
        helperText: "可选。上传 1 张参考图给 Video Edit 做局部替换或风格约束。",
        visibility: "wan27-video-edit"
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "wan27-video-edit",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/video/create",
      body: {
        mode: "t2v",
        model: "generation-model",
        prompt: "",
        image_url: "",
        image_urls: [],
        video_url: "",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        audio_url: "",
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p",
        audio_setting: "auto"
      }
    },
    primaryAsset: {
      label: "源视频",
      button: "上传源视频",
      accept: "video/*",
      mode: "media",
      libraryType: "video",
      helperText: "Wan 2.7 Video Edit 需要一段待编辑的视频。"
    },
    fields: {
      durationOptions: WAN_27_DURATION_OPTIONS,
      aspectRatioOptions: WAN_27_ASPECT_RATIO_OPTIONS,
      resolutionOptions: WAN_27_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      modeField: "mode",
      visibility: {
        duration: { enabled: true },
        aspectRatio: { enabled: true, predicate: "wan27-aspect-ratio-supported" },
        resolution: { enabled: true }
      }
    }
  },
  motion: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: INPUT_URLS_BINDING,
    secondaryAssetBinding: VIDEO_URLS_BINDING,
    referenceInputs: [
      {
        key: "motion-source",
        label: GENERATION_COPY.schema.motion.sourceImage,
        button: GENERATION_COPY.schema.motion.chooseSourceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 1,
        binding: INPUT_URLS_BINDING,
        helperText: GENERATION_COPY.schema.motion.sourceImageHelper
      },
      {
        key: "motion-reference",
        label: GENERATION_COPY.schema.motion.referenceVideo,
        button: GENERATION_COPY.schema.motion.chooseReferenceVideo,
        accept: "video/*",
        mode: "media",
        libraryType: "video",
        limit: 1,
        binding: VIDEO_URLS_BINDING,
        helperText: GENERATION_COPY.schema.motion.referenceVideoHelper,
        durationValidation: {
          mediaKind: "video",
          messageKind: "motion-drive",
          rule: {
            type: "fieldValueMap",
            binding: CHARACTER_ORIENTATION_BINDING,
            maxSecondsByValue: {
              image: 10,
              video: 30
            },
            defaultSeconds: 10
          }
        }
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "always",
      secondaryUploadVisibility: "always",
      genericReferenceUploadVisibility: "never",
      hideAssetLabels: true
    },
    optionPanels: [
      {
        key: "motion-options",
        fields: [
          {
            key: VIDEO_OPTION_FIELD_KEYS.motionOrientation,
            label: GENERATION_COPY.schema.motion.orientation,
            control: "toggle",
            options: MOTION_ORIENTATION_OPTIONS,
            binding: CHARACTER_ORIENTATION_BINDING,
            defaultValue: "image"
          },
          {
            key: VIDEO_OPTION_FIELD_KEYS.motionMode,
            label: GENERATION_COPY.schema.motion.outputSpec,
            control: "toggle",
            options: MOTION_MODE_OPTIONS.map((item) => ({ value: item, label: item })),
            binding: MODE_BINDING,
            defaultValue: "720p"
          }
        ]
      }
    ],
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/motion/create",
      body: {
        model: "generation-model",
        prompt: "",
        input_urls: [""],
        video_urls: [""],
        character_orientation: "video",
        mode: "720p"
      }
    },
    primaryAsset: {
      label: GENERATION_COPY.schema.upload.sourceImageUrl,
      button: GENERATION_COPY.schema.upload.uploadSourceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image"
    },
    secondaryAsset: {
      label: GENERATION_COPY.schema.upload.referenceVideoUrl,
      button: GENERATION_COPY.schema.upload.uploadReferenceVideo,
      accept: "video/*",
      mode: "media",
      libraryType: "video"
    },
    fields: {
      resolutionOptions: ["720p", "1080p"],
      showSecondaryAsset: true,
      visibility: {}
    }
  },
  avatar: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    primaryAssetBinding: IMAGE_URL_BINDING,
    secondaryAssetBinding: AUDIO_URL_BINDING,
    referenceInputs: [
      {
        key: "avatar-image",
        label: GENERATION_COPY.schema.avatar.imageLabel,
        button: GENERATION_COPY.schema.avatar.chooseImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 1,
        binding: IMAGE_URL_BINDING,
        helperText: GENERATION_COPY.schema.avatar.imageHelper
      },
      {
        key: "avatar-audio",
        label: GENERATION_COPY.schema.avatar.driveAudio,
        button: GENERATION_COPY.schema.avatar.chooseAudio,
        accept: "audio/*",
        mode: "media",
        libraryType: "audio",
        limit: 1,
        binding: AUDIO_URL_BINDING,
        helperText: GENERATION_COPY.schema.avatar.audioDurationHelper,
        durationValidation: {
          mediaKind: "audio",
          messageKind: "avatar-audio",
          rule: {
            type: "fixed",
            maxSeconds: 15
          }
        }
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "always",
      secondaryUploadVisibility: "always",
      genericReferenceUploadVisibility: "never",
      hideAssetLabels: true
    },
    optionPanels: [],
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/avatar/create",
      body: { model: "generation-model", prompt: "", image_url: "", audio_url: "" }
    },
    primaryAsset: {
      label: GENERATION_COPY.schema.upload.avatarImageUrl,
      button: GENERATION_COPY.schema.upload.uploadAvatarImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image"
    },
    secondaryAsset: {
      label: GENERATION_COPY.schema.upload.dubbingAudioUrl,
      button: GENERATION_COPY.schema.upload.uploadDubbingAudio,
      accept: "audio/*",
      mode: "media",
      libraryType: "audio",
      helperText: GENERATION_COPY.schema.avatar.audioDurationHelper
    },
    fields: {
      showSecondaryAsset: true,
      visibility: {}
    }
  }
};

export const imageToolSchemas: Record<ImageTool, ImageToolSchema> = {
  image_nano: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "never"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: { model: "generation-model", prompt: "", image_size: "1:1", output_format: "png" }
    },
    referenceUpload: null,
    fields: {
      aspectRatioOptions: ["1:1", "3:4", "4:3", "9:16", "16:9"],
      resolutionOptions: ["1K", "2K"],
      aspectRatioBinding: IMAGE_SIZE_BINDING,
      outputFormatBinding: OUTPUT_FORMAT_BINDING,
      visibility: {
        aspectRatio: { enabled: true },
        outputFormat: { enabled: true }
      }
    }
  },
  image_nano_edit: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceInputs: [
      {
        key: "nano-edit-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.referenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 10,
        binding: IMAGE_URLS_LIST_BINDING
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "always"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: { model: "generation-model", prompt: "", image_size: "1:1", output_format: "png", image_urls: [""] }
    },
    referenceUpload: {
      label: GENERATION_COPY.schema.upload.referenceImage,
      button: GENERATION_COPY.schema.upload.referenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image",
      limit: 10
    },
    fields: {
      aspectRatioOptions: ["1:1", "3:4", "4:3", "9:16", "16:9"],
      resolutionOptions: ["1K", "2K"],
      aspectRatioBinding: IMAGE_SIZE_BINDING,
      outputFormatBinding: OUTPUT_FORMAT_BINDING,
      visibility: {
        aspectRatio: { enabled: true },
        outputFormat: { enabled: true }
      }
    }
  },
  image_nano_pro: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_INPUT_LIST_BINDING,
    referenceInputs: [
      {
        key: "nano-pro-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.referenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 8,
        binding: IMAGE_INPUT_LIST_BINDING
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "always"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: { model: "generation-model", prompt: "", aspect_ratio: "9:16", resolution: "1K", output_format: "png", image_input: [] }
    },
    referenceUpload: {
      label: GENERATION_COPY.schema.upload.referenceImage,
      button: GENERATION_COPY.schema.upload.referenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image",
      limit: 8
    },
    fields: {
      aspectRatioOptions: ["9:16", "16:9"],
      resolutionOptions: ["1K", "2K", "4K"],
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      outputFormatBinding: OUTPUT_FORMAT_BINDING,
      visibility: {
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        outputFormat: { enabled: true }
      }
    }
  },
  image_nano_2: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_INPUT_LIST_BINDING,
    referenceInputs: [
      {
        key: "nano-2-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.referenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 14,
        binding: IMAGE_INPUT_LIST_BINDING
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "always"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: {
        model: "generation-model",
        prompt: "",
        aspect_ratio: "9:16",
        resolution: "1K",
        output_format: "png",
        google_search: false,
        image_input: []
      }
    },
    referenceUpload: {
      label: GENERATION_COPY.schema.upload.referenceImage,
      button: GENERATION_COPY.schema.upload.referenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image",
      limit: 14
    },
    fields: {
      aspectRatioOptions: NANO_BANANA_2_ASPECT_RATIO_OPTIONS,
      resolutionOptions: NANO_BANANA_2_RESOLUTION_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: RESOLUTION_BINDING,
      outputFormatBinding: OUTPUT_FORMAT_BINDING,
      googleSearchBinding: GOOGLE_SEARCH_BINDING,
      visibility: {
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        outputFormat: { enabled: true },
        googleSearch: { enabled: true }
      }
    }
  },
  image_gpt_image_2: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceInputs: [
      {
        key: "gpt-image-2-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.referenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: GPT_IMAGE_2_REFERENCE_LIMIT,
        binding: IMAGE_URLS_LIST_BINDING,
        helperText: `最多上传 16 张；单图不超过 ${getGlobalUploadSizeLimitLabel("image")}。`,
        maxFileSizeBytes: GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.image
      }
    ],
    ui: {
      showModeToggle: false,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "always"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: {
        model: "generation-model",
        mode: "t2i",
        prompt: "",
        aspect_ratio: "auto",
        resolution: "1K",
        image_urls: []
      }
    },
    referenceUpload: {
      label: GENERATION_COPY.schema.upload.referenceImage,
      button: GENERATION_COPY.schema.upload.referenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image",
      limit: GPT_IMAGE_2_REFERENCE_LIMIT,
      helperText: `最多上传 16 张；单图不超过 ${getGlobalUploadSizeLimitLabel("image")}。`,
      maxFileSizeBytes: GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.image
    },
    fields: {
      aspectRatioOptions: GPT_IMAGE_2_ASPECT_RATIO_OPTIONS,
      aspectRatioOptionsByResolution: GPT_IMAGE_2_ASPECT_RATIO_OPTIONS_BY_RESOLUTION,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionOptions: ["1K", "2K", "4K"],
      resolutionBinding: RESOLUTION_BINDING,
      modeField: "mode",
      visibility: {
        aspectRatio: { enabled: true },
        resolution: { enabled: true }
      }
    }
  },
  image_seedream_lite: {
    promptBinding: DEFAULT_PROMPT_BINDING,
    referenceUploadBinding: IMAGE_URLS_LIST_BINDING,
    referenceInputs: [
      {
        key: "seedream-lite-images",
        label: GENERATION_COPY.schema.upload.referenceImage,
        button: GENERATION_COPY.schema.upload.referenceImage,
        accept: "image/*",
        mode: "image",
        libraryType: "image",
        limit: 14,
        binding: IMAGE_URLS_LIST_BINDING
        ,
        visibility: "image-to-video"
      }
    ],
    ui: {
      showModeToggle: true,
      primaryUploadVisibility: "never",
      secondaryUploadVisibility: "never",
      genericReferenceUploadVisibility: "image-to-video"
    },
    prompt: { show: true, className: "min-h-24" },
    defaultConfig: {
      endpoint: "/image/create",
      body: {
        model: "generation-model",
        mode: "t2i",
        prompt: "",
        aspect_ratio: "1:1",
        size: "2K",
        output_format: "png",
        response_format: "url",
        watermark: false,
        image_urls: []
      }
    },
    referenceUpload: {
      label: GENERATION_COPY.schema.upload.referenceImage,
      button: GENERATION_COPY.schema.upload.referenceImage,
      accept: "image/*",
      mode: "image",
      libraryType: "image",
      limit: 14
    },
    fields: {
      aspectRatioOptions: SEEDREAM_5_ASPECT_RATIO_OPTIONS,
      resolutionOptions: SEEDREAM_5_SIZE_OPTIONS,
      aspectRatioBinding: ASPECT_RATIO_STRING_BINDING,
      resolutionBinding: SIZE_BINDING,
      outputFormatBinding: OUTPUT_FORMAT_BINDING,
      modeField: "mode",
      visibility: {
        aspectRatio: { enabled: true },
        resolution: { enabled: true },
        outputFormat: { enabled: true }
      }
    }
  }
};

// Mode variants come from public route choices; Product never infers upstream IDs.
export const VIDEO_MODE_MODEL_PAIRS: Record<string, { t2v: string; i2v: string }> = {};
export const IMAGE_MODE_MODEL_PAIRS: Record<string, { t2i: string; i2i: string }> = {};

export function getVideoToolSchema(tool: VideoTool): VideoToolSchema {
  return videoToolSchemas[tool];
}

export function findVideoToolOptionField(
  schema: VideoToolSchema,
  fieldKey: string
): ToolOptionFieldSchema | null {
  for (const panel of schema.optionPanels || []) {
    const field = panel.fields.find((item) => item.key === fieldKey);
    if (field) {
      return field;
    }
  }
  return null;
}

export function findGenerationPanelField(
  schema: GenerationPanelSchema | null | undefined,
  fieldKey: string
): ToolOptionFieldSchema | null {
  if (!schema) return null;
  for (const field of schema.headerFields || []) {
    if (field.key === fieldKey) {
      return field;
    }
  }
  for (const field of schema.footerFields || []) {
    if (field.key === fieldKey) {
      return field;
    }
  }
  return null;
}

export function normalizeGenerationModeValue(value: string): string {
  const normalized = String(value || "").trim();
  if (normalized === GENERATION_MODE_VALUES.image2VideoAlias) {
    return GENERATION_MODE_VALUES.firstLastFrames;
  }
  return normalized;
}

export function findGenerationMode(
  schema: GenerationPanelSchema | null | undefined,
  modeValue: string
): GenerationModeSchema | null {
  if (!schema) return null;
  const normalizedModeValue = normalizeGenerationModeValue(modeValue);
  for (const mode of schema.modes || []) {
    if (mode.value === normalizedModeValue) {
      return mode;
    }
    if ((mode.aliases || []).includes(normalizedModeValue)) {
      return mode;
    }
  }
  return null;
}

export function getGenerationModeMediaSlotSchemas(
  mode: GenerationModeSchema | null | undefined
): ToolMediaSlotSchema[] {
  if (!mode) return [];
  if (mode.media.kind === "dual-asset") {
    return [mode.media.primarySlot, mode.media.secondarySlot];
  }
  if (mode.media.kind === "reference-upload") {
    return [mode.media.slot];
  }
  return [];
}

export function resolveToolMediaDurationLimit(
  payload: Record<string, unknown> | null,
  validation: ToolMediaDurationValidationSchema | null | undefined
): {
  maxSeconds: number;
  selectorValue: string;
} | null {
  if (!validation) return null;
  if (validation.rule.type === "fixed") {
    return {
      maxSeconds: validation.rule.maxSeconds,
      selectorValue: ""
    };
  }

  const selectorValue = readBoundFieldValue(payload, validation.rule.binding) || "";
  return {
    maxSeconds: validation.rule.maxSecondsByValue[selectorValue] || validation.rule.defaultSeconds,
    selectorValue
  };
}

export function readGenerationModeImageUrls(
  payload: Record<string, unknown> | null,
  mode: GenerationModeSchema | null | undefined
): string[] {
  const mediaSlots = getGenerationModeMediaSlotSchemas(mode);
  if (mediaSlots.length === 0) {
    return [];
  }
  const values = mediaSlots.flatMap((slot) =>
    slot.kind === "multi"
      ? readBoundStringList(payload, slot.binding as PayloadStringListBinding)
      : readBoundReferenceValues(payload, slot.binding as PayloadStringBinding)
  );
  const normalized = values.map((item) => String(item || "").trim()).filter(Boolean);
  const maxImages = mode && Number.isFinite(mode.maxImages) ? Number(mode.maxImages) : normalized.length;
  return normalized.slice(0, maxImages);
}

export function getImageToolSchema(tool: ImageTool): ImageToolSchema {
  return imageToolSchemas[tool];
}

export function getImageModePairPrimaryModel(model: string): string {
  return String(model || "").trim();
}
export function mapImageModelByMode(model: string, mode: "t2i" | "i2i"): string;
export function mapImageModelByMode(model: string): string {
  return String(model || "").trim();
}

export function buildDefaultConfig(
  primary: PrimaryTool,
  videoTool: VideoTool,
  imageTool: ImageTool
): DefaultConfig {
  if (primary === "video") return videoToolSchemas[videoTool].defaultConfig;
  if (primary === "image") return imageToolSchemas[imageTool].defaultConfig;
  return videoToolSchemas[videoTool].defaultConfig;
}

export function mapModelByMode(model: string, mode: "t2v" | "i2v"): string;
export function mapModelByMode(model: string): string {
  return String(model || "").trim();
}

function readStringValue(payload: Record<string, unknown> | null, key: string): string {
  if (!payload) return "";
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function readStringArrayValue(payload: Record<string, unknown> | null, key: string): string[] {
  if (!payload) return [];
  const value = payload[key];
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
}

function isPayloadStringListBinding(
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
): binding is PayloadStringListBinding {
  return Boolean(binding && typeof binding === "object" && "key" in binding && !("read" in binding));
}

function hasEquivalentReferenceBinding(
  left: PayloadStringBinding | PayloadStringListBinding,
  right: PayloadStringBinding | PayloadStringListBinding
): boolean {
  if (isPayloadStringListBinding(left) || isPayloadStringListBinding(right)) {
    return isPayloadStringListBinding(left) && isPayloadStringListBinding(right) && left.key === right.key;
  }
  return JSON.stringify(left.read) === JSON.stringify(right.read) && JSON.stringify(left.write) === JSON.stringify(right.write);
}

function readStoryboardSceneValue(payload: Record<string, unknown> | null): string {
  if (!payload || !Array.isArray(payload.shots) || payload.shots.length === 0) return "";
  const first = payload.shots[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) return "";
  const firstRecord = first as Record<string, unknown>;
  const value = firstRecord.Scene ?? firstRecord.scene ?? firstRecord.prompt;
  return typeof value === "string" ? value : "";
}

export function getPayloadVideoMode(
  payload: Record<string, unknown> | null,
  videoTool: VideoTool
): "t2v" | "i2v" | "first-last-frame" | "reference" | "extend" {
  if (!payload) return "t2v";
  if (videoTool === "grok_video" && readStringValue(payload, "mode") === "extend") {
    return "extend";
  }
  if (
    videoTool === "happyhorse_video" &&
    (
      readStringValue(payload, "mode") === "reference" ||
      readStringValue(payload, "mode") === "first-last-frame"
    )
  ) {
    return readStringValue(payload, "mode") as "reference" | "first-last-frame";
  }
  if (videoTool === "veo_video") {
    return readStringValue(payload, "generationType") === "IMAGE_2_VIDEO" ? "i2v" : "t2v";
  }
  if (videoTool === "seedance_video" && isSeedance2Model(readStringValue(payload, "model"))) {
    const referenceMode = readStringValue(payload, REFERENCE_MODE_BINDING.key);
    if (referenceMode === REFERENCE_MODE_VALUES.multimodal) {
      return "t2v";
    }
    return readStringArrayValue(payload, "image_urls").length > 0 ? "i2v" : "t2v";
  }
  return readStringValue(payload, "mode") === "i2v" ? "i2v" : "t2v";
}

export function getGenericReferenceUploadConfigs(
  primary: PrimaryTool,
  activeImageSchema: ImageToolSchema,
  activeVideoSchema: VideoToolSchema,
  {
    isImageToVideo = false,
    isReferenceMode = false,
    activeVideoTool,
    modelValue = "",
    referenceModeValue = REFERENCE_MODE_VALUES.multimodal,
    isSceneMultiShot = false
  }: {
    isImageToVideo?: boolean;
    isReferenceMode?: boolean;
    activeVideoTool?: VideoTool;
    modelValue?: string;
    referenceModeValue?: string;
    isSceneMultiShot?: boolean;
  } = {}
): ReferenceInputConfig[] {
  if (primary === "image") {
    if (Array.isArray(activeImageSchema.referenceInputs) && activeImageSchema.referenceInputs.length > 0) {
      return activeImageSchema.referenceInputs.filter((item) =>
        matchesToolVisibility(item.visibility || "always", {
          isImageToVideo,
          isReferenceMode,
          activeVideoTool,
          modelValue,
          referenceModeValue,
          isSceneMultiShot
        })
      );
    }
    if (!matchesToolVisibility(activeImageSchema.ui?.genericReferenceUploadVisibility || "never", {
      isImageToVideo,
      isReferenceMode,
      activeVideoTool,
      modelValue,
      referenceModeValue,
      isSceneMultiShot
    })) {
      return [];
    }
    return activeImageSchema.referenceUpload && activeImageSchema.referenceUploadBinding
      ? [{
          key: activeImageSchema.referenceUploadBinding.key,
          binding: activeImageSchema.referenceUploadBinding,
          ...activeImageSchema.referenceUpload
        }]
      : [];
  }
  if (primary === "video") {
    if (Array.isArray(activeVideoSchema.referenceInputs) && activeVideoSchema.referenceInputs.length > 0) {
      return activeVideoSchema.referenceInputs.filter((item) =>
        matchesToolVisibility(item.visibility || "always", {
          isImageToVideo,
          isReferenceMode,
          activeVideoTool,
          modelValue,
          referenceModeValue,
          isSceneMultiShot
        })
      );
    }
    if (!matchesToolVisibility(activeVideoSchema.ui?.genericReferenceUploadVisibility || "never", {
      isImageToVideo,
      isReferenceMode,
      activeVideoTool,
      modelValue,
      referenceModeValue,
      isSceneMultiShot
    })) {
      return [];
    }
    return activeVideoSchema.referenceUpload && activeVideoSchema.referenceUploadBinding
      ? [{
          key: activeVideoSchema.referenceUploadBinding.key,
          binding: activeVideoSchema.referenceUploadBinding,
          ...activeVideoSchema.referenceUpload
        }]
      : [];
  }
  return [];
}

export function getVisibleToolMediaSlotSchemas(
  primary: PrimaryTool,
  activeImageSchema: ImageToolSchema,
  activeVideoSchema: VideoToolSchema,
  {
    isImageToVideo = false,
    isReferenceMode = false,
    excludeVideoGenerationPanel = false,
    activeVideoTool,
    modelValue = "",
    videoModeValue = "",
    referenceModeValue = REFERENCE_MODE_VALUES.multimodal,
    isSceneMultiShot = false
  }: {
    isImageToVideo?: boolean;
    isReferenceMode?: boolean;
    excludeVideoGenerationPanel?: boolean;
    activeVideoTool?: VideoTool;
    modelValue?: string;
    videoModeValue?: string;
    referenceModeValue?: string;
    isSceneMultiShot?: boolean;
  } = {}
): ToolMediaSlotSchema[] {
  if (primary === "image") {
    const references = getGenericReferenceUploadConfigs(
      primary,
      activeImageSchema,
      activeVideoSchema,
      {
        isImageToVideo,
        isReferenceMode,
        activeVideoTool,
        modelValue,
        referenceModeValue,
        isSceneMultiShot
      }
    );
    return references.map((item) => ({
      key: item.key,
      kind: "multi",
      binding: item.binding,
      label: item.label,
      button: item.button,
      accept: item.accept,
      mode: item.mode,
      libraryType: item.libraryType,
      limit: item.limit,
      helperText: item.helperText,
      maxFileSizeBytes: item.maxFileSizeBytes,
      durationValidation: item.durationValidation
    }));
  }

  if (primary === "video") {
    if (excludeVideoGenerationPanel && activeVideoSchema.generationPanel) {
      return [];
    }

    const slots: ToolMediaSlotSchema[] = [];
    const primaryAssetBinding = activeVideoSchema.primaryAssetBinding;
    const secondaryAssetBinding = activeVideoSchema.secondaryAssetBinding;
    const referenceInputs = getGenericReferenceUploadConfigs(
      primary,
      activeImageSchema,
      activeVideoSchema,
      {
        isImageToVideo,
        isReferenceMode,
        activeVideoTool,
        modelValue,
        referenceModeValue,
        isSceneMultiShot
      }
    );

    const isHappyHorseFirstLastFrame =
      activeVideoTool === "happyhorse_video" &&
      isHappyHorseUnifiedModel(modelValue) &&
      videoModeValue === "first-last-frame";
    referenceInputs.forEach((item) => {
      const modeSpecificItem =
        isHappyHorseFirstLastFrame && item.key === "happyhorse-image-input"
          ? {
              ...item,
              label: "首帧 / 尾帧",
              button: "选择首帧 / 尾帧",
              limit: 2,
              helperText: "请按顺序上传两张图片：第 1 张为首帧，第 2 张为尾帧。"
            }
          : item;
      slots.push({
        key: modeSpecificItem.key,
        kind: "multi",
        binding: modeSpecificItem.binding,
        label: modeSpecificItem.label,
        button: modeSpecificItem.button,
        accept: modeSpecificItem.accept,
        mode: modeSpecificItem.mode,
        libraryType: modeSpecificItem.libraryType,
        limit: modeSpecificItem.limit,
        helperText: modeSpecificItem.helperText,
        maxFileSizeBytes: modeSpecificItem.maxFileSizeBytes,
        durationValidation: modeSpecificItem.durationValidation
      });
    });

    if (
      activeVideoSchema.primaryAsset &&
      primaryAssetBinding &&
      !referenceInputs.some((item) => hasEquivalentReferenceBinding(item.binding, primaryAssetBinding)) &&
      matchesToolVisibility(activeVideoSchema.ui?.primaryUploadVisibility || "always", {
        isImageToVideo,
        isReferenceMode,
        activeVideoTool,
        modelValue,
        referenceModeValue,
        isSceneMultiShot
      })
    ) {
      slots.push({
        key: `${primaryAssetBinding.write[0]?.type === "string" ? primaryAssetBinding.write[0].key : "primary-asset"}-single`,
        kind: "single",
        binding: primaryAssetBinding,
        limit: 1,
        ...activeVideoSchema.primaryAsset
      });
    }

    if (
      activeVideoSchema.secondaryAsset &&
      secondaryAssetBinding &&
      !referenceInputs.some((item) => hasEquivalentReferenceBinding(item.binding, secondaryAssetBinding)) &&
      matchesToolVisibility(activeVideoSchema.ui?.secondaryUploadVisibility || "never", {
        isImageToVideo,
        isReferenceMode,
        activeVideoTool,
        modelValue,
        referenceModeValue,
        isSceneMultiShot
      })
    ) {
      slots.push({
        key: `${secondaryAssetBinding.write[0]?.type === "string" ? secondaryAssetBinding.write[0].key : "secondary-asset"}-single`,
        kind: "single",
        binding: secondaryAssetBinding,
        limit: 1,
        ...activeVideoSchema.secondaryAsset
      });
    }

    return slots;
  }

  return [];
}

export function matchesToolVisibility(
  rule: ToolVisibilityRule,
  {
    isImageToVideo = false,
    isReferenceMode = false,
    activeVideoTool,
    modelValue = "",
    referenceModeValue = REFERENCE_MODE_VALUES.multimodal,
    isSceneMultiShot = false
  }: {
    isImageToVideo?: boolean;
    isReferenceMode?: boolean;
    activeVideoTool?: VideoTool;
    modelValue?: string;
    referenceModeValue?: string;
    isSceneMultiShot?: boolean;
  } = {}
): boolean {
  const normalizedModel = String(modelValue || "").trim().toLowerCase();
  if (rule === "always") return true;
  if (rule === "image-to-video") return isImageToVideo;
  if (rule === "reference-mode" || rule === "veo-reference-mode") return isReferenceMode;
  if (rule === "happyhorse-reference-to-video") {
    return (
      activeVideoTool === "happyhorse_video" &&
      (
        isHappyHorseReferenceToVideoModel(normalizedModel) ||
        (isHappyHorseUnifiedModel(normalizedModel) && isReferenceMode)
      )
    );
  }
  if (rule === "happyhorse-video-edit") {
    return (
      activeVideoTool === "happyhorse_video" &&
      isHappyHorseVideoEditModel(normalizedModel)
    );
  }
  if (rule === "wan27-text-to-video") {
    return (
      activeVideoTool === "wan27_video" &&
      isWan27TextToVideoModel(normalizedModel)
    );
  }
  if (rule === "wan27-image-to-video") {
    return (
      activeVideoTool === "wan27_video" &&
      isWan27ImageToVideoModel(normalizedModel)
    );
  }
  if (rule === "wan27-reference-to-video") {
    return (
      activeVideoTool === "wan27_video" &&
      isWan27ReferenceToVideoModel(normalizedModel)
    );
  }
  if (rule === "wan27-video-edit") {
    return (
      activeVideoTool === "wan27_video" &&
      isWan27VideoEditModel(normalizedModel)
    );
  }
  if (rule === "scene-single-shot-image-to-video-only") {
    return activeVideoTool === "kling_video" && !isSceneMultiShot && isImageToVideo;
  }
  if (rule === "scene-single-shot-only") {
    return activeVideoTool === "kling_video" && !isSceneMultiShot;
  }
  if (rule === "scene-multi-shot-only") {
    return activeVideoTool === "kling_video" && isSceneMultiShot;
  }
  if (rule === "seedance2-only") {
    return activeVideoTool === "seedance_video" && isSeedance2Model(modelValue);
  }
  if (rule === "seedance15-only") {
    return activeVideoTool === "seedance_video" && !isSeedance2Model(modelValue);
  }
  if (rule === "seedance15-image-to-video-only") {
    return (
      activeVideoTool === "seedance_video" &&
      !isSeedance2Model(modelValue) &&
      isImageToVideo
    );
  }
  if (rule === "seedance2-first-last-only") {
    return (
      activeVideoTool === "seedance_video" &&
      isSeedance2Model(modelValue) &&
      referenceModeValue === REFERENCE_MODE_VALUES.frames
    );
  }
  if (rule === "seedance2-multimodal-only") {
    return (
      activeVideoTool === "seedance_video" &&
      isSeedance2Model(modelValue) &&
      referenceModeValue === REFERENCE_MODE_VALUES.multimodal
    );
  }
  if (rule === "seedance2-standard-multimodal-only") {
    return (
      activeVideoTool === "seedance_video" &&
      isSeedance2Model(modelValue) &&
      referenceModeValue === REFERENCE_MODE_VALUES.multimodal
    );
  }
  return false;
}

export function readBoundStringValue(
  payload: Record<string, unknown> | null,
  binding: PayloadStringBinding | null | undefined
): string {
  if (!binding) return "";
  for (const source of binding.read) {
    if (source.type === "string") {
      const value = readStringValue(payload, source.key);
      if (value) return value;
      continue;
    }
    if (source.type === "firstStringArray") {
      const value = readStringArrayValue(payload, source.key)[0] || "";
      if (value) return value;
      continue;
    }
    const value = readStoryboardSceneValue(payload);
    if (value) return value;
  }
  return "";
}

export function writeBoundStringValue(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | null | undefined,
  nextValue: string
) {
  if (!binding) return;
  for (const target of binding.write) {
    if (target.type === "string") {
      payload[target.key] = nextValue;
      continue;
    }
    if (target.type === "firstStringArray") {
      payload[target.key] = nextValue.trim() ? [nextValue.trim()] : [];
      continue;
    }
    if (!Array.isArray(payload.shots) || payload.shots.length === 0) continue;
    const first = payload.shots[0];
    if (!first || typeof first !== "object" || Array.isArray(first)) continue;
    const firstRecord = first as Record<string, unknown>;
    firstRecord.Scene = nextValue;
    if ("scene" in firstRecord) {
      firstRecord.scene = nextValue;
    }
    payload.shots[0] = firstRecord;
  }
}

export function readBoundStringList(
  payload: Record<string, unknown> | null,
  binding: PayloadStringListBinding | null | undefined
): string[] {
  if (!binding) return [];
  return readStringArrayValue(payload, binding.key);
}

export function readBoundReferenceValues(
  payload: Record<string, unknown> | null,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined
): string[] {
  if (!binding) return [];
  if (isPayloadStringListBinding(binding)) {
    return readBoundStringList(payload, binding);
  }
  const value = readBoundStringValue(payload, binding);
  return value ? [value] : [];
}

export function readBoundFieldValue(
  payload: Record<string, unknown> | null,
  binding: PayloadFieldBinding | null | undefined
): string {
  if (!binding) return "";
  const value = payload?.[binding.key];
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value : "";
}

export function writeBoundFieldValue(
  payload: Record<string, unknown>,
  binding: PayloadFieldBinding | null | undefined,
  nextValue: string
) {
  if (!binding) return;
  payload[binding.key] = nextValue;
}

export function readBoundBooleanValue(
  payload: Record<string, unknown> | null,
  binding: PayloadFieldBinding | null | undefined
): boolean {
  if (!binding) return false;
  return payload?.[binding.key] === true;
}

export function writeBoundBooleanValue(
  payload: Record<string, unknown>,
  binding: PayloadFieldBinding | null | undefined,
  nextValue: boolean
) {
  if (!binding) return;
  payload[binding.key] = nextValue;
}

export function readBoundStoryboardShots(
  payload: Record<string, unknown> | null,
  shotsField: string | null | undefined
): StoryboardShotValue[] {
  if (!payload || !shotsField) return [];
  const rawShots = payload[shotsField];
  if (!Array.isArray(rawShots)) return [];
  const shots: StoryboardShotValue[] = [];
  rawShots.forEach((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return;
    const shot = item as Record<string, unknown>;
    const scene =
      typeof shot.Scene === "string"
        ? shot.Scene
        : typeof shot.scene === "string"
          ? shot.scene
          : typeof shot.prompt === "string"
            ? shot.prompt
            : "";
    const rawDuration = shot.duration;
    const sceneElements = Array.isArray(shot[SCENE_ELEMENTS_PAYLOAD_KEY])
      ? shot[SCENE_ELEMENTS_PAYLOAD_KEY]
      : undefined;
    if (typeof rawDuration === "number" && Number.isFinite(rawDuration)) {
      shots.push({ scene, duration: rawDuration, ...(sceneElements ? { sceneElements } : {}) });
      return;
    }
    if (typeof rawDuration === "string" && rawDuration.trim()) {
      const parsed = Number(rawDuration);
      if (Number.isFinite(parsed)) {
        shots.push({ scene, duration: parsed, ...(sceneElements ? { sceneElements } : {}) });
        return;
      }
    }
    shots.push({ scene, duration: "", ...(sceneElements ? { sceneElements } : {}) });
  });
  return shots;
}

export function writeBoundStoryboardShots(
  payload: Record<string, unknown>,
  shotsField: string | null | undefined,
  shots: StoryboardShotValue[]
) {
  if (!shotsField) return;
  const sceneKey = shotsField === "multi_prompt" ? "prompt" : "Scene";
  payload[shotsField] = shots.map((shot) => {
    const duration = Number(shot.duration);
    return {
      [sceneKey]: String(shot.scene || ""),
      duration: Number.isFinite(duration) ? duration : 0,
      ...(Array.isArray(shot.sceneElements) ? { [SCENE_ELEMENTS_PAYLOAD_KEY]: shot.sceneElements } : {})
    };
  });
}

export function readBoundStoryboardFirstDuration(
  payload: Record<string, unknown> | null,
  shotsField: string | null | undefined
): string {
  return readBoundStoryboardShots(payload, shotsField)[0]?.duration?.toString() || "";
}

export function writeBoundStoryboardFirstDuration(
  payload: Record<string, unknown>,
  shotsField: string | null | undefined,
  nextValue: string
) {
  const shots = readBoundStoryboardShots(payload, shotsField);
  if (shots.length === 0) return;
  const parsed = Number(nextValue);
  const nextShots = shots.map((shot, index) =>
    index === 0
      ? {
          ...shot,
          duration: Number.isFinite(parsed) ? parsed : shot.duration
        }
      : shot
  );
  writeBoundStoryboardShots(payload, shotsField, nextShots);
}

export function appendBoundStringListValue(
  payload: Record<string, unknown>,
  binding: PayloadStringListBinding | null | undefined,
  nextValue: string,
  limit?: number | null
) {
  if (!binding) return;
  const parsedLimit = Number(limit);
  const finiteLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : null;
  const nextPayload = addReferenceUrl({
    payload,
    key: binding.key,
    url: nextValue,
    limit: finiteLimit
  });
  payload[binding.key] = nextPayload[binding.key];
}

export function appendBoundReferenceValue(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined,
  nextValue: string,
  limit?: number | null
) {
  if (!binding) return;
  if (isPayloadStringListBinding(binding)) {
    appendBoundStringListValue(payload, binding, nextValue, limit);
    return;
  }
  writeBoundStringValue(payload, binding, nextValue);
}

export function removeBoundStringListValue(
  payload: Record<string, unknown>,
  binding: PayloadStringListBinding | null | undefined,
  index: number
) {
  if (!binding) return;
  const current = readStringArrayValue(payload, binding.key);
  payload[binding.key] = current.filter((_, itemIndex) => itemIndex !== index);
}

export function removeBoundReferenceValue(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined,
  index: number
) {
  if (!binding) return;
  if (isPayloadStringListBinding(binding)) {
    removeBoundStringListValue(payload, binding, index);
    return;
  }
  if (index === 0) {
    writeBoundStringValue(payload, binding, "");
    binding.read.forEach((source) => {
      if (source.type === "string") {
        payload[source.key] = "";
        return;
      }
      if (source.type === "firstStringArray") {
        payload[source.key] = [];
      }
    });
  }
}

export function replaceBoundReferenceValue(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined,
  index: number,
  nextValue: string
) {
  if (!binding || index < 0) return;
  if (isPayloadStringListBinding(binding)) {
    const current = readStringArrayValue(payload, binding.key);
    if (index >= current.length) return;
    payload[binding.key] = current.map((value, itemIndex) =>
      itemIndex === index ? nextValue : value
    );
    return;
  }
  if (index === 0) writeBoundStringValue(payload, binding, nextValue);
}

export function reorderBoundReferenceValue(
  payload: Record<string, unknown>,
  binding: PayloadStringBinding | PayloadStringListBinding | null | undefined,
  fromIndex: number,
  toIndex: number
) {
  if (
    !binding ||
    !isPayloadStringListBinding(binding) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0
  ) {
    return;
  }
  const current = readStringArrayValue(payload, binding.key);
  if (fromIndex >= current.length || toIndex >= current.length) {
    return;
  }
  const next = [...current];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  payload[binding.key] = next;
}

export function clearBoundStringList(
  payload: Record<string, unknown>,
  binding: PayloadStringListBinding | null | undefined
) {
  if (!binding) return;
  payload[binding.key] = [];
}
