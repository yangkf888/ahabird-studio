import { describe, expect, it, vi } from "vitest";
import { createV2DynamicImageIntent } from "./dynamic-image-generation";
import { readV2CanvasImageCatalog } from "../../canvas/v2-canvas-image";
import { buildDynamicImageParameterFields } from "../parameters/image-parameter-adapter";

const routeKey = `msr_${"d".repeat(24)}`;
const capability = { contractVersion: `mcv2.${"c".repeat(24)}`, schema: {
  schemaVersion: "model-capability.v2", inputContractVersion: "image.v2", fields: [
    { path: "prompt", type: "string", required: true, min: 1, max: 5000,
      ui: { control: "prompt", label: "提示词" } },
    { path: "dimensions.width", type: "integer", required: true, default: 1024,
      min: 256, max: 4096, step: 64, ui: { control: "number", label: "宽度" } },
    { path: "dimensions.height", type: "integer", required: true, default: 1024,
      min: 256, max: 4096, step: 64, ui: { control: "number", label: "高度" } },
    { path: "quality", type: "enum", required: true, default: "standard",
      enum: ["standard", "high"], ui: { control: "select", label: "质量" } },
    { path: "outputFormat", type: "enum", required: true, default: "png",
      enum: ["png", "webp"], ui: { control: "select", label: "格式" } },
    { path: "references.images", type: "asset_list", required: true, default: [],
      min: 0, max: 2, itemKind: "image", unique: true,
      ui: { control: "asset_picker", label: "参考图" } }
  ], constraints: [
    { kind: "pixel_count_range", min: 65_536, max: 4_194_304 },
    { kind: "aspect_ratio_max", numerator: 4, denominator: 1 }
  ] } };
const option = { bindingId: routeKey, routeKey, model: routeKey, label: "Dynamic Image",
  badgeText: null, capabilityTags: [], description: null, providerId: "", providerLabel: "",
  credentialLabel: "", isDefault: true, modelCapability: capability };
const catalog = { catalogVersion: `v1.${"v".repeat(24)}`, scenes: { "generation.image": {
  sceneKey: "generation.image", sceneName: "Image", sceneGroup: "generation",
  sceneType: "selectable", capability: "image", visibleToUser: true, allowUserSelection: true,
  defaultBindingId: routeKey, defaultRouteKey: routeKey, defaultOption: option, options: [option]
} } };

function readDynamicCatalogFixture() {
  const imageScene = catalog.scenes["generation.image"];
  const current = readV2CanvasImageCatalog({ ...catalog, scenes: {
    "canvas.image": { ...imageScene, sceneKey: "canvas.image" }
  } } as never);
  if (!("width" in current.capabilityProfile)) throw new TypeError("Expected numeric image controls");
  return { catalogVersion: current.catalogVersion, sceneKey: "generation.image" as const,
    defaultRouteKey: current.routeKey, choices: [{ ...current, capabilityProfile: current.capabilityProfile }] };
}

describe("V2 Dynamic Image Generation", () => {
  it("builds one exact image.v2 intent from numeric capability controls", () => {
    const parsed = readDynamicCatalogFixture();
    expect(parsed.choices[0].capabilityProfile).toMatchObject({
      width: { minimum: 256, maximum: 4096, step: 64, defaultValue: 1024 },
      height: { minimum: 256, maximum: 4096, step: 64, defaultValue: 1024 },
      qualityOptions: ["standard", "high"], referenceImageLimit: 2
    });
    expect(createV2DynamicImageIntent({ catalog: parsed, routeKey, prompt: " dynamic image ",
      values: { width: 1536, height: 1024, quality: "high", outputFormat: "webp" },
      referenceImages: ["ahabird-asset:11111111-1111-4111-8111-111111111111"] }))
      .toEqual({ catalogVersion: catalog.catalogVersion, sceneKey: "generation.image", routeKey,
        type: "image", params: { prompt: "dynamic image", width: 1536, height: 1024,
          quality: "high", outputFormat: "webp",
          imageInput: ["ahabird-asset:11111111-1111-4111-8111-111111111111"] } });
  });

  it("rejects invalid dimensions, preview URLs, and old image.v1 fields", () => {
    const parsed = readDynamicCatalogFixture();
    const base = { catalog: parsed, routeKey, prompt: "image",
      values: { width: 1024, height: 1024, quality: "standard", outputFormat: "png" } };
    expect(() => createV2DynamicImageIntent({ ...base,
      values: { ...base.values, width: 1000 } })).toThrow();
    expect(() => createV2DynamicImageIntent({ ...base,
      values: { ...base.values, width: 4096, height: 512 } })).toThrow();
    expect(() => createV2DynamicImageIntent({ ...base,
      referenceImages: ["https://signed.example/ref.png"] })).toThrow();
    expect(() => createV2DynamicImageIntent({ ...base,
      values: { ...base.values, aspectRatio: "1:1" } as never })).toThrow();
  });

  it("renders width, height, quality, and format fields without ratio/resolution", () => {
    const profile = readDynamicCatalogFixture()
      .choices[0].capabilityProfile;
    const onChange = vi.fn();
    const fields = buildDynamicImageParameterFields({ profile,
      values: { width: 1024, height: 1024, quality: "standard", outputFormat: "png" }, onChange });
    expect(fields.map(({ id }) => id)).toEqual(["width", "height", "quality", "output-format"]);
    expect(fields.some(({ id }) => ["aspect-ratio", "resolution"].includes(id))).toBe(false);
    const width = fields[0];
    if (width.type !== "number") throw new TypeError("width field unavailable");
    width.onChange(1536);
    expect(onChange).toHaveBeenCalledWith({ width: 1536 });
  });
});
