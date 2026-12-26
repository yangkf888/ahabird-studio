import type { GenerationSubTool } from "./generation-tools";

const PUBLIC_GENERATION_TOOL_ALIAS_MAP: Record<string, GenerationSubTool | "tts" | "music" | "character"> = {
  wbt_01: "sora_series",
  wbt_02: "sora_stable",
  wbt_03: "sora_storyboard",
  wbt_04: "seedance_video",
  wbt_05: "kling_video",
  wbt_06: "grok_video",
  wbt_07: "happyhorse_video",
  wbt_08: "gemini_omni_video",
  wbt_09: "veo_video",
  wbt_11: "wan27_video",
  wbt_13: "motion",
  wbt_14: "avatar",
  wbt_15: "image_nano",
  wbt_16: "image_nano_edit",
  wbt_17: "image_nano_pro",
  wbt_18: "image_nano_2",
  wbt_19: "image_gpt_image_2",
  wbt_21: "image_seedream_lite",
  wbt_22: "tts",
  wbt_23: "music",
  wbt_24: "character"
};

export function resolvePublicGenerationToolAlias(value: string | null | undefined) {
  const normalized = String(value || "").trim();
  return PUBLIC_GENERATION_TOOL_ALIAS_MAP[normalized] || normalized;
}
