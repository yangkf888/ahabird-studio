// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { formatProviderModelLabel, type ProviderModelOption } from "./publicProviders";
import type { ImageTool, VideoTool } from "@ahabird/generation-schema/schema";

const VIDEO_TOOLS = new Set<string>([
  "sora_series", "sora_stable", "sora_storyboard", "seedance_video", "kling_video",
  "grok_video", "happyhorse_video", "gemini_omni_video", "veo_video", "wan27_video", "motion", "avatar"
]);
const IMAGE_TOOLS = new Set<string>([
  "image_nano", "image_nano_edit", "image_nano_pro", "image_nano_2", "image_gpt_image_2", "image_seedream_lite"
]);

export const FALLBACK_VIDEO_TOOL: VideoTool = "sora_series";
export const FALLBACK_IMAGE_TOOL: ImageTool = "image_nano";
export const isVideoGenerationTool = (value: string | undefined): value is VideoTool => VIDEO_TOOLS.has(value || "");
export const isImageGenerationTool = (value: string | undefined): value is ImageTool => IMAGE_TOOLS.has(value || "");
export const isUnsupportedCharacterGenerationModel = (model: string | null | undefined) => model === "character";

// Tool identity comes from the public capability contract, never an upstream ID.
export const resolveVideoToolByModel = (model: string): VideoTool | null => isVideoGenerationTool(model) ? model : null;
export const resolveImageToolByModel = (model: string): ImageTool | null => isImageGenerationTool(model) ? model : null;
export const resolveVideoLabelByModel = (model: string): string => formatProviderModelLabel(model);
export const resolveImageLabelByModel = (model: string): string => formatProviderModelLabel(model);
export const resolveVideoToolFromOption = (option: Pick<ProviderModelOption, "value" | "generationTool">): VideoTool =>
  isVideoGenerationTool(option.generationTool) ? option.generationTool : FALLBACK_VIDEO_TOOL;
export const resolveImageToolFromOption = (option: Pick<ProviderModelOption, "value" | "generationTool">): ImageTool =>
  isImageGenerationTool(option.generationTool) ? option.generationTool : FALLBACK_IMAGE_TOOL;
type LabelOption = Pick<ProviderModelOption, "value" | "label" | "generationLabel" | "generationTool" | "respectOptionLabel">;
export const resolveVideoLabelFromOption = (option: LabelOption): string => option.label || option.generationLabel || formatProviderModelLabel(option.value);
export const resolveImageLabelFromOption = resolveVideoLabelFromOption;
