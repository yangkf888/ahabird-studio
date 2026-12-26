import type { V2DynamicImageCapabilityProfile, V2PublicModelCapabilityContract } from
  "../../model-scenes/model-capability";

const DURABLE_ASSET =
  /^ahabird-asset:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value &&
  typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype);

export type V2DynamicImageGenerationChoice = Readonly<{ routeKey: string; label: string;
  modelCapability: V2PublicModelCapabilityContract;
  capabilityProfile: V2DynamicImageCapabilityProfile }>;
export type V2DynamicImageGenerationCatalog = Readonly<{ catalogVersion: string;
  sceneKey: "generation.image"; defaultRouteKey: string;
  choices: readonly V2DynamicImageGenerationChoice[] }>;
export type V2DynamicImageValues = Readonly<{ width: number; height: number; quality: string;
  outputFormat: string; googleSearch?: boolean }>;

const validDimensions = (profile: V2DynamicImageCapabilityProfile, width: number, height: number) =>
  Number.isSafeInteger(width) && Number.isSafeInteger(height) &&
  width >= profile.width.minimum && width <= profile.width.maximum &&
  (width - profile.width.minimum) % profile.width.step === 0 &&
  height >= profile.height.minimum && height <= profile.height.maximum &&
  (height - profile.height.minimum) % profile.height.step === 0 &&
  width * height >= profile.minimumPixels && width * height <= profile.maximumPixels &&
  Math.max(width, height) * profile.maximumAspectRatio.denominator <=
    Math.min(width, height) * profile.maximumAspectRatio.numerator;

export function createV2DynamicImageIntent({ catalog, routeKey, prompt, values,
  referenceImages = [] }: { catalog: V2DynamicImageGenerationCatalog; routeKey: string;
  prompt: string; values: V2DynamicImageValues; referenceImages?: readonly string[] }) {
  const choice = catalog.choices.find((item) => item.routeKey === routeKey);
  const normalizedPrompt = prompt.trim();
  const valueKeys = choice?.capabilityProfile.supportsGoogleSearch
    ? ["width", "height", "quality", "outputFormat", "googleSearch"]
    : ["width", "height", "quality", "outputFormat"];
  if (!choice || !plain(values) || Object.keys(values).length !== valueKeys.length ||
    Object.keys(values).some((key) => !valueKeys.includes(key)) ||
    !normalizedPrompt || normalizedPrompt.length > choice.capabilityProfile.promptMaxLength ||
    !validDimensions(choice.capabilityProfile, values.width, values.height) ||
    !choice.capabilityProfile.qualityOptions.includes(values.quality) ||
    !choice.capabilityProfile.outputFormatOptions.includes(values.outputFormat) ||
    (choice.capabilityProfile.supportsGoogleSearch
      ? typeof values.googleSearch !== "boolean" : values.googleSearch !== undefined) ||
    !Array.isArray(referenceImages) ||
    referenceImages.length > choice.capabilityProfile.referenceImageLimit ||
    referenceImages.some((item, index) => !Object.hasOwn(referenceImages, index) ||
      !DURABLE_ASSET.test(item)) || new Set(referenceImages).size !== referenceImages.length) {
    throw new TypeError("Dynamic Image Generation intent is invalid");
  }
  return Object.freeze({ catalogVersion: catalog.catalogVersion, sceneKey: "generation.image" as const,
    routeKey: choice.routeKey, type: "image" as const, params: Object.freeze({
      prompt: normalizedPrompt, width: values.width, height: values.height,
      quality: values.quality, outputFormat: values.outputFormat,
      ...(choice.capabilityProfile.supportsGoogleSearch
        ? { googleSearch: values.googleSearch as boolean } : {}),
      imageInput: Object.freeze([...referenceImages])
    }) });
}
