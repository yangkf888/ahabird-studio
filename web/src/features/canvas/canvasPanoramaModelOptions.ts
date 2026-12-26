import { resolveDynamicImageCapabilityProfile, type V2DynamicImageCapabilityProfile } from "../model-scenes/model-capability";
import type { V2DynamicImageValues } from "../generation-composer/submission/dynamic-image-generation";
import type { CanvasImageValues } from "./canvas-image-values";
import { findCanvasImageModelOption, resolveCanvasImageModeParameterProfile, resolveCanvasImageParameters,
  type CanvasImageModelOption, type CanvasImageParameterValues } from "./canvasImageModelOptions";

const PANORAMA_RATIO = "2:1";
const PANORAMA_COMPATIBLE_RATIO = "21:9";
// Reserve room for the server's fixed projection instructions and separator in either panorama mode.
export const CANVAS_PANORAMA_PROMPT_RESERVED_LENGTH = 512;

/** Both numeric controls must step through sizes allowed by both dimension grids. */
export function resolveCanvasPanoramaImageParameterProfile(
  profile: V2DynamicImageCapabilityProfile
): V2DynamicImageCapabilityProfile | null {
  if (profile.maximumAspectRatio.numerator < 2 * profile.maximumAspectRatio.denominator ||
    profile.width.step <= 0 || profile.height.step <= 0) return null;
  const lowerHeight = Math.max(profile.height.minimum, Math.ceil(profile.width.minimum / 2),
    Math.ceil(Math.sqrt(profile.minimumPixels / 2)));
  const upperHeight = Math.min(profile.height.maximum, Math.floor(profile.width.maximum / 2),
    Math.floor(Math.sqrt(profile.maximumPixels / 2)));
  const firstHeight = profile.height.minimum +
    Math.ceil((lowerHeight - profile.height.minimum) / profile.height.step) * profile.height.step;
  let first: number | null = null;
  let last = 0;
  let step = 0;
  for (let candidate = firstHeight; candidate <= upperHeight; candidate += profile.height.step) {
    if ((2 * candidate - profile.width.minimum) % profile.width.step !== 0) continue;
    if (first === null) first = candidate;
    else if (!step) step = candidate - first;
    last = candidate;
  }
  if (first === null) return null;
  step ||= profile.height.step;
  const defaultHeight = Math.max(first, Math.min(last,
    first + Math.round((profile.height.defaultValue - first) / step) * step));
  return { ...profile,
    width: { minimum: first * 2, maximum: last * 2, step: step * 2, defaultValue: defaultHeight * 2 },
    height: { minimum: first, maximum: last, step, defaultValue: defaultHeight } };
}

/** Resolve one size for the panel, quote and submission. A panorama never falls back to a square. */
export function resolveCanvasPanoramaImageValues(
  profile: V2DynamicImageCapabilityProfile,
  data: CanvasImageValues,
  changedDimension?: "width" | "height"
): V2DynamicImageValues | null {
  const panoramaProfile = resolveCanvasPanoramaImageParameterProfile(profile);
  if (!panoramaProfile) return null;
  const preferredHeight = changedDimension === "width" && Number.isFinite(data.imageWidth)
    ? Number(data.imageWidth) / 2
    : Number.isFinite(data.imageHeight) ? Number(data.imageHeight) : panoramaProfile.height.defaultValue;
  const { minimum, maximum, step } = panoramaProfile.height;
  const height = Math.max(minimum, Math.min(maximum, minimum + Math.round((preferredHeight - minimum) / step) * step));
  return {
    width: height * 2, height,
    quality: profile.qualityOptions.includes(String(data.imageQuality)) ? String(data.imageQuality) : profile.defaultQuality,
    outputFormat: profile.outputFormatOptions.includes(String(data.imageOutputFormat)) ? String(data.imageOutputFormat) : profile.defaultOutputFormat,
    ...(profile.supportsGoogleSearch ? { googleSearch: data.imageGoogleSearch === true } : {})
  };
}

function narrowPanoramaProfile<T extends Partial<CanvasImageModelOption>>(option: T): T | null {
  if (option.modelCapability?.schema.inputContractVersion === "image.v2") {
    try {
      const profile = resolveDynamicImageCapabilityProfile(option.modelCapability);
      return resolveCanvasPanoramaImageValues(profile, {})
        ? { ...option, aspectRatioOptions: [PANORAMA_RATIO], defaultAspectRatio: PANORAMA_RATIO } : null;
    } catch { return null; }
  }
  const resolutionsForRatio = (ratio: string) => (option.resolutionOptions || []).filter(resolution => {
    const matrix = option.aspectRatioOptionsByResolution;
    const key = Object.keys(matrix || {}).find(value => value.toLowerCase() === resolution.toLowerCase());
    const ratios = matrix ? key ? matrix[key] : [] : option.aspectRatioOptions || [];
    return ratios.includes(ratio);
  });
  const exactResolutions = resolutionsForRatio(PANORAMA_RATIO);
  const ratio = exactResolutions.length ? PANORAMA_RATIO : PANORAMA_COMPATIBLE_RATIO;
  const resolutionOptions = exactResolutions.length ? exactResolutions : resolutionsForRatio(ratio);
  if (!resolutionOptions.length) return null;
  return { ...option, resolutionOptions, aspectRatioOptions: [ratio],
    aspectRatioOptionsByResolution: Object.fromEntries(resolutionOptions.map(value => [value, [ratio]])),
    defaultResolution: resolutionOptions.includes(option.defaultResolution || "") ? option.defaultResolution : resolutionOptions[0],
    defaultAspectRatio: ratio };
}

/** Resolve the real advertised ratio after selecting the execution mode's profile. */
export function resolveCanvasPanoramaParameters(
  option: Partial<CanvasImageModelOption> | null | undefined,
  values: CanvasImageParameterValues = {}
) {
  const narrowed = option ? narrowPanoramaProfile(option) : null;
  if (!narrowed) return null;
  return { ...resolveCanvasImageParameters(narrowed, values), aspectRatio: String(narrowed.defaultAspectRatio) };
}

/** A saved modern route requires a new explicit choice if its model leaves the available catalog. */
export function isCanvasPanoramaModelSelectionUnavailable(
  options: Array<Pick<CanvasImageModelOption, "value"> & Partial<CanvasImageModelOption>>,
  routeKey: string | null | undefined
) {
  const route = String(routeKey || "").trim();
  return (/^msr_[A-Za-z0-9_-]{24}$/u.test(route) || route.startsWith("aggregate::")) &&
    !findCanvasImageModelOption(options, route);
}

/** Check the execution mode selected by references; keep both mode profiles for later mode changes. */
export function buildCanvasPanoramaModelOptions<T extends Pick<CanvasImageModelOption, "value" | "label"> & Partial<CanvasImageModelOption>>(
  options: T[], referenceCount = 0
): T[] {
  return options.flatMap(option => {
    const active = resolveCanvasImageModeParameterProfile(option, { hasReferenceImages: referenceCount > 0 });
    if (!active) return [];
    const limit = active.modelCapability?.schema.fields.find(field => field.path === "references.images")?.max ?? active.referenceImageLimit;
    if (referenceCount > 0 && (!Number.isSafeInteger(limit) || referenceCount > Number(limit))) return [];
    const narrowed = narrowPanoramaProfile(active);
    if (!narrowed) return [];
    const modes = option.imageModeParameterProfiles;
    return [{ ...option, ...narrowed, value: option.value, label: option.label,
      // The product upload limit also allows a text-only mode to enter edit mode.
      referenceImageLimit: option.referenceImageLimit,
      ...(modes ? { imageModeParameterProfiles: {
        t2i: narrowPanoramaProfile(modes.t2i) || modes.t2i,
        i2i: narrowPanoramaProfile(modes.i2i) || modes.i2i
      } } : {}) }];
  });
}
