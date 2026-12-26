import { describe, expect, it } from "vitest";
import { buildCanvasPanoramaModelOptions, resolveCanvasPanoramaImageValues, resolveCanvasPanoramaParameters } from "./canvasPanoramaModelOptions";
import { resolveCanvasImageModeParameterProfile, type CanvasImageModelOption } from "./canvasImageModelOptions";
import { resolveDynamicImageCapabilityProfile, type V2PublicModelCapabilityContract } from "../model-scenes/model-capability";

const option = (patch: Partial<CanvasImageModelOption> = {}): CanvasImageModelOption => ({
  value: "msr_example", label: "任意图片模型", model: "msr_example", tool: "image_gpt_image_2",
  resolutionOptions: ["1K", "2K", "4K"], aspectRatioOptions: ["1:1", "2:1"],
  defaultResolution: "1K", defaultAspectRatio: "1:1", referenceImageLimit: 3, ...patch
});
const pixelCapability: V2PublicModelCapabilityContract = {
  contractVersion: `mcv2.${"p".repeat(24)}`, schema: {
    schemaVersion: "model-capability.v2", inputContractVersion: "image.v2", fields: [
      { path: "prompt", type: "string", required: true, min: 1, max: 20000, ui: { control: "prompt", label: "提示词" } },
      ...(["dimensions.width", "dimensions.height"] as const).map(path => ({ path, type: "integer" as const,
        required: true, default: 1024, min: 256, max: 4096, step: 64, ui: { control: "number" as const, label: path } })),
      { path: "quality", type: "enum", required: true, default: "standard", enum: ["standard", "high"], ui: { control: "select", label: "质量" } },
      { path: "outputFormat", type: "enum", required: true, default: "png", enum: ["png", "webp"], ui: { control: "select", label: "格式" } },
      { path: "references.images", type: "asset_list", required: true, default: [], min: 0, max: 3,
        itemKind: "image", unique: true, ui: { control: "asset_picker", label: "参考图" } }
    ], constraints: [{ kind: "pixel_count_range", min: 65536, max: 4194304 },
      { kind: "aspect_ratio_max", numerator: 4, denominator: 1 }] }
};

describe("Canvas panorama model capabilities", () => {
  it("accepts arbitrary model names and narrows the resolution matrix to real 2:1 choices", () => {
    const source = option({ aspectRatioOptionsByResolution: { "1K": ["1:1"], "2K": ["1:1", "2:1"], "4K": ["2:1"] } });
    expect(buildCanvasPanoramaModelOptions([source, option({ value: "nano", aspectRatioOptions: ["16:9"] })]))
      .toEqual([expect.objectContaining({ value: "msr_example", defaultAspectRatio: "2:1", defaultResolution: "2K",
        resolutionOptions: ["2K", "4K"], aspectRatioOptions: ["2:1"], aspectRatioOptionsByResolution: { "2K": ["2:1"], "4K": ["2:1"] } })]);
    expect(source.resolutionOptions).toEqual(["1K", "2K", "4K"]);
  });

  it("does not invent support for a resolution missing from a declared capability matrix", () => {
    expect(buildCanvasPanoramaModelOptions([option({ aspectRatioOptionsByResolution: { "2K": ["2:1"] } })]))
      .toEqual([expect.objectContaining({ resolutionOptions: ["2K"], defaultResolution: "2K" })]);
  });

  it("prefers genuine 2:1 support over a saved 21:9 resolution", () => {
    const source = option({ aspectRatioOptionsByResolution: { "1K": ["21:9"], "2K": ["21:9"], "4K": ["2:1", "21:9"] } });
    expect(buildCanvasPanoramaModelOptions([source])).toEqual([expect.objectContaining({
      aspectRatioOptions: ["2:1"], resolutionOptions: ["4K"], defaultResolution: "4K" })]);
    expect(resolveCanvasPanoramaParameters(source, { aspectRatio: "21:9", resolution: "1K" }))
      .toEqual({ aspectRatio: "2:1", resolution: "4K" });
  });

  it("uses real 21:9 only when no legal resolution supports 2:1 and does not mutate the source", () => {
    const source = option({ aspectRatioOptions: ["2:1", "21:9"],
      aspectRatioOptionsByResolution: { "2K": ["21:9"], "4K": ["21:9", "1:1"] } });
    expect(buildCanvasPanoramaModelOptions([source])).toEqual([expect.objectContaining({
      aspectRatioOptions: ["21:9"], resolutionOptions: ["2K", "4K"], defaultAspectRatio: "21:9",
      aspectRatioOptionsByResolution: { "2K": ["21:9"], "4K": ["21:9"] } })]);
    expect(resolveCanvasPanoramaParameters(source, { aspectRatio: "2:1", resolution: "4K" }))
      .toEqual({ aspectRatio: "21:9", resolution: "4K" });
    expect(source.aspectRatioOptions).toEqual(["2:1", "21:9"]);
    expect(source.defaultAspectRatio).toBe("1:1");
    expect(resolveCanvasPanoramaParameters(option({ aspectRatioOptions: ["16:9"] }), {})).toBeNull();
  });

  it("chooses true 2:1 or compatible 21:9 from the active reference mode independently", () => {
    const text = option({ value: "text", referenceImageLimit: 0 });
    const edit = option({ value: "edit", referenceImageLimit: 1, aspectRatioOptions: ["21:9"] });
    const grouped = option({ imageModeParameterProfiles: { t2i: text, i2i: edit } });
    expect(buildCanvasPanoramaModelOptions([grouped])[0].defaultAspectRatio).toBe("2:1");
    const edited = buildCanvasPanoramaModelOptions([grouped], 1)[0];
    expect(edited.defaultAspectRatio).toBe("21:9");
    expect(resolveCanvasPanoramaParameters(resolveCanvasImageModeParameterProfile(edited, { hasReferenceImages: true }), {}))
      .toEqual({ aspectRatio: "21:9", resolution: "1K" });
    expect(buildCanvasPanoramaModelOptions([grouped], 2)).toEqual([]);
  });

  it("uses the referenced mode's capability without borrowing support or limits from text mode", () => {
    const text = option({ referenceImageLimit: 0, resolutionOptions: ["1K"], defaultResolution: "1K" });
    const edit = option({ value: "msr_edit", referenceImageLimit: 2, resolutionOptions: ["4K"], defaultResolution: "4K" });
    const grouped = option({ value: "aggregate::example", imageModeRouteKeys: { t2i: text.value, i2i: edit.value },
      imageModeParameterProfiles: { t2i: text, i2i: edit } });
    const [result] = buildCanvasPanoramaModelOptions([grouped], 1);
    expect(resolveCanvasImageModeParameterProfile(result, { hasReferenceImages: true })?.resolutionOptions).toEqual(["4K"]);
    expect(resolveCanvasImageModeParameterProfile(result)?.resolutionOptions).toEqual(["1K"]);
    expect(buildCanvasPanoramaModelOptions([grouped], 3)).toEqual([]);
    expect(buildCanvasPanoramaModelOptions([option({ referenceImageLimit: 0 })], 1)).toEqual([]);
    expect(buildCanvasPanoramaModelOptions([option({ ...grouped,
      imageModeParameterProfiles: { t2i: text, i2i: { ...edit, aspectRatioOptions: ["16:9"] } } })], 1)).toEqual([]);
  });

  it("recognizes dynamic pixel contracts only when their dimensions permit a legal 2:1 image", () => {
    const source = option({ modelCapability: pixelCapability, aspectRatioOptions: ["1:1"] });
    expect(buildCanvasPanoramaModelOptions([source])).toHaveLength(1);
    const blocked = { ...pixelCapability, schema: { ...pixelCapability.schema,
      constraints: [{ kind: "pixel_count_range", min: 65536, max: 4194304 },
        { kind: "aspect_ratio_max", numerator: 1, denominator: 1 }] } };
    expect(buildCanvasPanoramaModelOptions([{ ...source, modelCapability: blocked }])).toEqual([]);
  });

  it("keeps dynamic pixel dimensions authoritative over legacy ratio metadata", () => {
    expect(resolveCanvasPanoramaParameters(option({ modelCapability: pixelCapability,
      aspectRatioOptionsByResolution: { "1K": ["1:1"] } }), {})).toEqual({ aspectRatio: "2:1", resolution: "1K" });
  });
});

describe("Canvas panorama pixel values", () => {
  const profile = resolveDynamicImageCapabilityProfile(pixelCapability);
  it("provides a legal 2:1 default and keeps a valid user's size", () => {
    expect(resolveCanvasPanoramaImageValues(profile, {})).toEqual({ width: 2048, height: 1024, quality: "standard", outputFormat: "png" });
    expect(resolveCanvasPanoramaImageValues(profile, { imageWidth: 1536, imageHeight: 768,
      imageQuality: "high", imageOutputFormat: "webp" })).toEqual({ width: 1536, height: 768, quality: "high", outputFormat: "webp" });
  });
  it("links either dimension at 2:1 and repairs stale quality/format on a model change", () => {
    expect(resolveCanvasPanoramaImageValues(profile, { imageWidth: 1536, imageHeight: 1024,
      imageQuality: "unsupported", imageOutputFormat: "jpg" }, "width"))
      .toEqual({ width: 1536, height: 768, quality: "standard", outputFormat: "png" });
    expect(resolveCanvasPanoramaImageValues(profile, { imageWidth: 1536, imageHeight: 640 }, "height"))
      .toMatchObject({ width: 1280, height: 640 });
  });
  it("obeys both dimension grids and pixel bounds, and returns null instead of a non-panorama fallback", () => {
    const restricted = { ...profile, maximumPixels: 800000, width: { ...profile.width, minimum: 320, step: 192 } };
    const result = resolveCanvasPanoramaImageValues(restricted, { imageWidth: 4096, imageHeight: 2048 });
    expect(result).not.toBeNull();
    expect(result!.width).toBe(result!.height * 2);
    expect((result!.width - restricted.width.minimum) % restricted.width.step).toBe(0);
    expect(result!.width * result!.height).toBeLessThanOrEqual(restricted.maximumPixels);
    expect(resolveCanvasPanoramaImageValues({ ...profile, maximumAspectRatio: { numerator: 1, denominator: 1 } }, {})).toBeNull();
  });
});
