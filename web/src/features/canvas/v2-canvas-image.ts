import { canvasStandardImageOutput, type CanvasImageValues } from "./canvas-image-values";
import { MAX_MODEL_SCENE_OPTIONS, type RuntimeModelSceneCatalogResponse } from "../model-scenes/catalog";
import { readPublicModelCapabilityContract, resolveImageCapabilityProfile, resolveDynamicImageCapabilityProfile,
  type V2ImageCapabilityProfile, type V2DynamicImageCapabilityProfile, type V2PublicModelCapabilityContract } from
  "../model-scenes/model-capability";
import { createV2DynamicImageIntent, type V2DynamicImageValues } from "../generation-composer/submission/dynamic-image-generation";

const ROUTE_KEY = /^msr_[A-Za-z0-9_-]{24}$/u;
const CATALOG_VERSION = /^v1\.[A-Za-z0-9_-]{24}$/u;

export type V2CanvasImageCatalog = Readonly<{
  catalogVersion: string;
  sceneKey: "canvas.image";
  routeKey: string;
  label: string;
  modelCapability: V2PublicModelCapabilityContract;
  capabilityProfile: V2ImageCapabilityProfile | V2DynamicImageCapabilityProfile;
}>;

const invalid = (): never => { throw new TypeError("Canvas Image catalog is unavailable"); };

export function readV2CanvasImageCatalog(
  catalog: RuntimeModelSceneCatalogResponse, requestedRouteKey?: string
): V2CanvasImageCatalog {
  const scene = catalog?.scenes?.["canvas.image"];
  if (!CATALOG_VERSION.test(String(catalog?.catalogVersion || "")) || !scene ||
    scene.sceneKey !== "canvas.image" || scene.capability !== "image" ||
    scene.sceneType !== "selectable" || !scene.visibleToUser || !scene.allowUserSelection ||
    !Array.isArray(scene.options) || scene.options.length < 1 || scene.options.length > MAX_MODEL_SCENE_OPTIONS ||
    new Set(scene.options.map(item => item.routeKey)).size !== scene.options.length) return invalid();
  const option = scene.options.find(item => item.routeKey === (requestedRouteKey ?? scene.defaultRouteKey));
  if (!option || !ROUTE_KEY.test(String(option.routeKey || "")) ||
    option.bindingId !== option.routeKey || option.model !== option.routeKey || !option.label ||
    option.providerId !== "" || String(option.providerLabel || "") !== "" ||
    String(option.credentialLabel || "") !== "" ||
    scene.defaultBindingId !== scene.defaultRouteKey || scene.defaultOption?.routeKey !== scene.defaultRouteKey ||
    !scene.options.some(item => item.routeKey === scene.defaultRouteKey && item.isDefault)) return invalid();
  const modelCapability = readPublicModelCapabilityContract(option.modelCapability);
  if (!["image.v1", "image.v2"].includes(modelCapability.schema.inputContractVersion)) return invalid();
  const capabilityProfile = modelCapability.schema.inputContractVersion === "image.v2"
    ? resolveDynamicImageCapabilityProfile(modelCapability) : resolveImageCapabilityProfile(modelCapability);
  if (capabilityProfile.promptMaxLength === null) return invalid();
  return Object.freeze({ catalogVersion: String(catalog.catalogVersion),
    sceneKey: "canvas.image", routeKey: String(option.routeKey), label: option.label,
    modelCapability, capabilityProfile });
}

export function createV2CanvasImageIntent({ catalog, aspectRatio, resolution, imageValues, outputSettings }: {
  catalog: V2CanvasImageCatalog;
  aspectRatio: string;
  resolution: string;
  imageValues?: V2DynamicImageValues;
  outputSettings?: CanvasImageValues;
}) {
  if ("width" in catalog.capabilityProfile) {
    const profile = catalog.capabilityProfile;
    const values = imageValues ?? { width: profile.width.defaultValue, height: profile.height.defaultValue,
      quality: profile.defaultQuality, outputFormat: profile.defaultOutputFormat, ...(profile.supportsGoogleSearch ? { googleSearch: false } : {}) };
    // The Canvas owner supplies the real prompt and references under its lock.
    // Reuse the existing pixel/quality/format validator for visible controls.
    const checked = createV2DynamicImageIntent({ catalog: { catalogVersion: catalog.catalogVersion, sceneKey: "generation.image",
      defaultRouteKey: catalog.routeKey, choices: [{ ...catalog, capabilityProfile: profile }] }, routeKey: catalog.routeKey, prompt: "Canvas controls", values });
    return Object.freeze({ catalogVersion: catalog.catalogVersion, sceneKey: "canvas.image" as const, routeKey: catalog.routeKey,
      type: "image" as const, params: Object.freeze({ requestCount: 1 as const, width: checked.params.width, height: checked.params.height,
        quality: checked.params.quality, outputFormat: checked.params.outputFormat, ...(profile.supportsGoogleSearch ? { googleSearch: checked.params.googleSearch } : {}) }) });
  }
  if (catalog.sceneKey !== "canvas.image" || !CATALOG_VERSION.test(catalog.catalogVersion) ||
    !ROUTE_KEY.test(catalog.routeKey) ||
    !catalog.capabilityProfile.aspectRatioOptions.includes(aspectRatio) ||
    !catalog.capabilityProfile.resolutionOptions.includes(resolution)) {
    throw new TypeError("Canvas Image intent is invalid");
  }
  return Object.freeze({ catalogVersion: catalog.catalogVersion, sceneKey: "canvas.image" as const,
    routeKey: catalog.routeKey, type: "image" as const, params: Object.freeze({ requestCount: 1 as const,
      aspectRatio, resolution, ...canvasStandardImageOutput(catalog.capabilityProfile, outputSettings ?? {}),
      ...(catalog.capabilityProfile.supportsGoogleSearch ? { googleSearch: false } : {}) }) });
}
