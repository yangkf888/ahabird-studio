import { describe, expect, it } from "vitest";

import { createV2CanvasImageIntent, readV2CanvasImageCatalog } from
  "./v2-canvas-image";

const routeKey = "msr_444444444444444444444444";
const modelCapability = { contractVersion: `mcv1.${"i".repeat(24)}`, schema: {
  schemaVersion: "model-capability.v1", inputContractVersion: "image.v1", fields: [
    { path: "prompt", type: "string", required: true, min: 1, max: 5000,
      ui: { control: "prompt", label: "提示词" } },
    { path: "aspectRatio", type: "enum", required: true, default: "9:16",
      enum: ["1:1", "9:16", "16:9"], ui: { control: "select", label: "比例" } },
    { path: "resolution", type: "enum", required: true, default: "1K",
      enum: ["1K", "2K"], ui: { control: "select", label: "分辨率" } },
    { path: "outputFormat", type: "enum", required: true, default: "png",
      enum: ["png"], ui: { control: "select", label: "格式" } },
    { path: "references.images", type: "asset_list", required: true, default: [], min: 0,
      max: 0, itemKind: "image", unique: true, ui: { control: "asset_picker", label: "参考图" } }
  ], constraints: [] } } as const;
const option = { bindingId: routeKey, routeKey, model: routeKey,
  label: "Nano Banana 2", providerId: "", providerLabel: "", credentialLabel: "",
  isDefault: true, modelProfile: "ip_nb2_t2i_single_v1", generationTool: "wbt_18",
  modelCapability };
const catalog = { catalogVersion: `v1.${"a".repeat(24)}`, scenes: {
  "canvas.image": { sceneKey: "canvas.image", sceneName: "Canvas Image",
    sceneGroup: "canvas", sceneType: "selectable" as const, capability: "image" as const,
    visibleToUser: true, allowUserSelection: true, defaultBindingId: routeKey,
    defaultRouteKey: routeKey, defaultOption: option, options: [option] }
} };

describe("V2 Canvas Image", () => {
  it("selects the saved image route from a multi-model catalog with reference images", () => {
    const secondRoute = "msr_555555555555555555555555";
    const selected = { ...option, routeKey: secondRoute, bindingId: secondRoute, model: secondRoute, label: "GPT Image 2", modelProfile: "ip_demo_image_ref16_v1", isDefault: false,
      modelCapability: { ...modelCapability, schema: { ...modelCapability.schema, fields: modelCapability.schema.fields.map(f => f.path === "references.images" ? { ...f, max: 9 } : f) } } };
    const multiple = { ...catalog, scenes: { "canvas.image": { ...catalog.scenes["canvas.image"], options: [option, selected] } } };
    const parsed = readV2CanvasImageCatalog(multiple, secondRoute);
    expect(parsed.routeKey).toBe(secondRoute);
    expect(parsed.capabilityProfile.referenceImageLimit).toBe(9);
  });
  it("reads one exact public prompt-only profile", () => {
    expect(readV2CanvasImageCatalog(catalog)).toMatchObject({
      catalogVersion: catalog.catalogVersion, sceneKey: "canvas.image", routeKey,
      label: "Nano Banana 2", capabilityProfile: { aspectRatioOptions: ["1:1", "9:16", "16:9"],
        resolutionOptions: ["1K", "2K"], outputFormatOptions: ["png"], referenceImageLimit: 0 }
    });
  });

  it("builds one prompt-free signed quote intent from visible parameters", () => {
    expect(createV2CanvasImageIntent({ catalog: readV2CanvasImageCatalog(catalog),
      aspectRatio: "9:16", resolution: "2K" })).toEqual({
      catalogVersion: catalog.catalogVersion, sceneKey: "canvas.image", routeKey,
      type: "image", params: { requestCount: 1, aspectRatio: "9:16",
        resolution: "2K", outputFormat: "png" }
    });
  });

  it("rejects private facts, references, wrong profiles, and unsupported parameters", () => {
    for (const mutate of [
      (value: typeof catalog) => { value.scenes["canvas.image"].options[0].providerId = "example-gamma"; },
      (value: typeof catalog) => { delete (value.scenes["canvas.image"].options[0] as
        { modelCapability?: unknown }).modelCapability; },
      (value: typeof catalog) => { value.scenes["canvas.image"].options[0].modelCapability = {
        contractVersion: `mcv2.${"v".repeat(24)}`,
        schema: { schemaVersion: "model-capability.v2", inputContractVersion: "image.v2",
          fields: [], constraints: [] }
      } as never; },
      (value: typeof catalog) => { value.scenes["canvas.image"].options.push(option); }
    ]) {
      const drifted = structuredClone(catalog);
      mutate(drifted);
      expect(() => readV2CanvasImageCatalog(drifted)).toThrow();
    }
    const parsed = readV2CanvasImageCatalog(catalog);
    expect(() => createV2CanvasImageIntent({ catalog: parsed,
      aspectRatio: "1:8", resolution: "2K" })).toThrow();
    expect(() => createV2CanvasImageIntent({ catalog: parsed,
      aspectRatio: "1:1", resolution: "8K" })).toThrow();
  });
});
