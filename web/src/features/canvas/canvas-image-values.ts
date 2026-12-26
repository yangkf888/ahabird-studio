import { resolveImageCapabilityProfile, type V2ImageCapabilityProfile, type V2PublicModelCapabilityContract, type V2DynamicImageCapabilityProfile } from "../model-scenes/model-capability";
import type { V2DynamicImageValues } from "../generation-composer/submission/dynamic-image-generation";
export type CanvasImageValues = {
  imageCount?: number; imageTransparentBackground?: boolean;
  imageWidth?: number; imageHeight?: number; imageQuality?: string; imageOutputFormat?: string; imageGoogleSearch?: boolean;
};
export const canvasImageValues = (profile: V2DynamicImageCapabilityProfile, data: CanvasImageValues): V2DynamicImageValues => ({
  width: data.imageWidth ?? profile.width.defaultValue, height: data.imageHeight ?? profile.height.defaultValue,
  quality: data.imageQuality ?? profile.defaultQuality, outputFormat: data.imageOutputFormat ?? profile.defaultOutputFormat,
  ...(profile.supportsGoogleSearch ? { googleSearch: data.imageGoogleSearch ?? false } : {})
});
export const canvasImageValuesPatch = (patch: Partial<V2DynamicImageValues>): CanvasImageValues => Object.fromEntries(Object.entries(patch)
  .map(([key, value]) => [`image${key[0].toUpperCase()}${key.slice(1)}`, value]));

export function canvasStandardImageProfile(contract?: V2PublicModelCapabilityContract) {
  return contract?.schema.inputContractVersion === "image.v1" ? resolveImageCapabilityProfile(contract) : null;
}

export function canvasStandardImageOutput(profile: V2ImageCapabilityProfile, data: CanvasImageValues) {
  const transparent = profile.supportsTransparentBackground && data.imageTransparentBackground === true;
  const format = profile.defaultOutputFormat;
  const outputFormat = transparent && !["png", "webp"].includes(format.toLowerCase())
    ? profile.outputFormatOptions.find(value => ["png", "webp"].includes(value.toLowerCase())) : format;
  if (!outputFormat) throw new TypeError("透明背景需要 PNG 或 WebP 输出格式。");
  const count = data.imageCount ?? 1;
  const quality = data.imageQuality ?? "";
  return {
    outputFormat,
    ...(profile.maxOutputs ? { outputCount: Number.isInteger(count) && count >= 1 && count <= profile.maxOutputs ? count : 1 } : {}),
    ...(profile.qualityOptions ? { quality: profile.qualityOptions.includes(quality) ? quality : profile.defaultQuality } : {}),
    ...(profile.supportsTransparentBackground ? { background: transparent ? "transparent" as const : "opaque" as const } : {})
  };
}
