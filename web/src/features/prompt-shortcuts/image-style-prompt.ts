import {
  IMAGE_STYLE_PRESETS,
  IMAGE_STYLE_PRESET_ENGLISH_LABELS,
  type ImageStylePresetId
} from "./image-style-presets";

const styleTokenIds = new Map<string, ImageStylePresetId>(
  IMAGE_STYLE_PRESETS.flatMap((preset) => [
    [`【风格：${preset.label}】`, preset.id],
    [`[Style: ${IMAGE_STYLE_PRESET_ENGLISH_LABELS[preset.id]}]`, preset.id]
  ] as [string, ImageStylePresetId][])
);

const STYLE_TOKEN_PATTERN = /【风格：[^【】\r\n]+】|\[Style:[^[\]\r\n]+\]/gu;

export function readImageStylePrompt(prompt: string): ImageStylePresetId | null {
  for (const match of prompt.matchAll(STYLE_TOKEN_PATTERN)) {
    const presetId = styleTokenIds.get(match[0]);
    if (presetId) return presetId;
  }
  return null;
}

export function setImageStylePrompt(
  prompt: string,
  presetId: ImageStylePresetId | null
): string {
  const preset = IMAGE_STYLE_PRESETS.find((item) => item.id === presetId);
  const token = preset
    ? `【风格：${preset.label}】`
    : "";
  let replaced = false;
  const nextPrompt = prompt.replace(STYLE_TOKEN_PATTERN, (match) => {
    if (!styleTokenIds.has(match)) return match;
    // Keep the first known token's position and collapse any duplicated presets.
    const replacement = replaced ? "" : token;
    replaced = true;
    return replacement;
  });
  if (replaced || !token) return nextPrompt;
  const separator = prompt.length === 0 || /\s$/u.test(prompt) ? "" : " ";
  return `${prompt}${separator}${token}`;
}
