import { describe, expect, it } from "vitest";

import { createV2CanvasSeedanceIntent, readV2CanvasSeedanceCatalog,
  resolveV2CanvasSeedanceReferenceMode } from "./v2-canvas-seedance";
import { getModelSceneProviderModelOptions } from "../model-scenes/catalog";
import { buildCanvasVideoModelOptions, resolveCanvasVideoParameters, resolveCanvasVideoRouteKey } from "./canvasVideoModelOptions";

const route = (suffix: string) => `msr_${suffix.repeat(24)}`;
const capability = (resolutions: string[]) => ({ contractVersion: `mcv1.${"m".repeat(24)}`,
  schema: { schemaVersion: "model-capability.v1", inputContractVersion: "video.v1", fields: [
    { path: "prompt", type: "string", required: true, min: 1, max: 20000,
      ui: { control: "prompt", label: "提示词" } },
    { path: "aspectRatio", type: "enum", required: true, default: "16:9",
      enum: ["16:9", "4:3", "1:1", "3:4", "9:16"], ui: { control: "select", label: "比例" } },
    { path: "resolution", type: "enum", required: true, default: "720p", enum: resolutions,
      ui: { control: "select", label: "分辨率" } },
    { path: "durationSeconds", type: "integer", required: true, default: 5, min: 4, max: 15,
      step: 1, ui: { control: "number", label: "时长" } },
    { path: "referenceMode", type: "enum", required: true, default: "none",
      enum: ["none", "first_frame", "first_last_frame", "multimodal", "video_reference"],
      ui: { control: "select", label: "参考模式" } },
    { path: "generateAudio", type: "boolean", required: true, default: true,
      ui: { control: "toggle", label: "音频" } },
    { path: "watermark", type: "boolean", required: true, default: false,
      ui: { control: "toggle", label: "水印" } },
    ...(["images", "videos", "audios"] as const).map((kind) => ({ path: `references.${kind}`,
      type: "asset_list", required: true, default: [], min: 0, max: kind === "images" ? 9 : 3,
      itemKind: kind.slice(0, -1), unique: true, ui: { control: "asset_picker", label: kind } }))
  ], constraints: [
    { kind: "sum_max", paths: ["references.images", "references.videos", "references.audios"], max: 15 },
    { kind: "requires_non_empty", ifPath: "references.audios", thenPath: "references.images" },
    { kind: "forbid_non_empty_when", when: { path: "referenceMode", op: "eq", value: "none" },
      paths: ["references.images", "references.videos", "references.audios"] },
    { kind: "count_when", when: { path: "referenceMode", op: "eq", value: "first_last_frame" },
      path: "references.images", min: 2, max: 2 }
  ] } });
const catalog = {
  catalogVersion: `v1.${"v".repeat(24)}`,
  scenes: {
    "canvas.video": {
      sceneKey: "canvas.video", sceneName: "画布视频", sceneGroup: "canvas",
      sceneType: "selectable", capability: "video", visibleToUser: true,
      allowUserSelection: true, defaultBindingId: route("a"), defaultRouteKey: route("a"),
      defaultOption: { bindingId: route("a"), routeKey: route("a"), model: route("a"),
        label: "Seedance 2.0", badgeText: null, capabilityTags: [], description: null,
        providerId: "", providerLabel: "", credentialLabel: "", isDefault: true,
        modelProfile: "vp_ia9_multires_5ratio_v1",
        modelCapability: capability(["480p", "720p", "1080p"]) },
      options: [
        { bindingId: route("a"), routeKey: route("a"), model: route("a"), label: "Seedance 2.0",
          badgeText: null, capabilityTags: [], description: null, providerId: "", providerLabel: "",
          credentialLabel: "", isDefault: true, modelProfile: "vp_ia9_multires_5ratio_v1",
          modelCapability: capability(["480p", "720p", "1080p"]) },
        { bindingId: route("b"), routeKey: route("b"), model: route("b"), label: "Seedance Fast",
          badgeText: null, capabilityTags: [], description: null, providerId: "", providerLabel: "",
          credentialLabel: "", isDefault: false, modelProfile: "vp_ia9_dualres_5ratio_v1",
          modelCapability: capability(["480p", "720p"]) },
        { bindingId: route("c"), routeKey: route("c"), model: route("c"), label: "Seedance Mini",
          badgeText: null, capabilityTags: [], description: null, providerId: "", providerLabel: "",
          credentialLabel: "", isDefault: false, modelProfile: "vp_mm9_dualres_5ratio_v1",
          modelCapability: capability(["480p", "720p"]) }
      ]
    }
  }
} as const;

describe("V2 Canvas Seedance catalog", () => {
  it("accepts a single configured video without a legacy profile and honors its default", () => {
    const manual = { ...catalog.scenes["canvas.video"].options[1], isDefault: true };
    delete (manual as { modelProfile?: string }).modelProfile;
    const configured = { ...catalog, scenes: { "canvas.video": { ...catalog.scenes["canvas.video"],
      options: [manual], defaultOption: manual, defaultRouteKey: manual.routeKey, defaultBindingId: manual.routeKey } } };
    const parsed = readV2CanvasSeedanceCatalog(configured as never);
    expect(parsed.defaultRouteKey).toBe(manual.routeKey);
    expect(parsed.choices).toHaveLength(1);
    const [choice] = buildCanvasVideoModelOptions(getModelSceneProviderModelOptions(configured as never, "canvas.video"));
    expect(choice.generationModeOptions.map(mode => mode.value)).toEqual(["t2v", "frames", "multimodal"]);
  });
  it("builds one quote intent without prompt, Provider, or browser references", () => {
    const parsed = readV2CanvasSeedanceCatalog(catalog as never);
    const intent = createV2CanvasSeedanceIntent({
      catalog: parsed,
      routeKey: route("a"),
      durationSeconds: 5,
      resolution: "720p",
      aspectRatio: "16:9",
      referenceMode: "none",
      generateAudio: true,
      watermark: false
    });

    expect(intent).toEqual({
      catalogVersion: catalog.catalogVersion,
      sceneKey: "canvas.video",
      routeKey: route("a"),
      type: "video",
      params: {
        durationSeconds: 5, resolution: "720p", aspectRatio: "16:9",
        referenceMode: "none", generateAudio: true, watermark: false
      }
    });
    expect(JSON.stringify(intent)).not.toMatch(/prompt|provider|url/i);
  });

  it("requires the exact public video capability instead of hard-coded profile defaults", () => {
    const missing = structuredClone(catalog);
    delete (missing.scenes["canvas.video"].options[0] as { modelCapability?: unknown }).modelCapability;
    expect(() => readV2CanvasSeedanceCatalog(missing as never)).toThrow();
    const parsed = readV2CanvasSeedanceCatalog(catalog as never);
    expect(parsed.choices[0].capabilityProfile).toMatchObject({ defaultDurationSeconds: 5,
      defaultAspectRatio: "16:9", resolutionOptions: ["480p", "720p", "1080p"] });
  });

  it("maps existing Canvas generation modes and reference counts to canonical video modes", () => {
    const parsed = readV2CanvasSeedanceCatalog(catalog as never);
    const mode = (generationMode: string, images: number, videos = 0, audios = 0) =>
      resolveV2CanvasSeedanceReferenceMode({ catalog: parsed, routeKey: route("a"),
        generationMode, referenceImageCount: images, referenceVideoCount: videos,
        referenceAudioCount: audios });
    expect(mode("t2v", 0)).toBe("none");
    expect(mode("frames", 1)).toBe("first_frame");
    expect(mode("frames", 2)).toBe("first_last_frame");
    expect(mode("multimodal", 0, 1)).toBe("video_reference");
    expect(() => mode("frames", 3)).toThrow();
  });

  it("maps the public aliases into the existing Canvas video parameter profiles", () => {
    const options = buildCanvasVideoModelOptions(
      getModelSceneProviderModelOptions(catalog as never, "canvas.video")
    );
    expect(options).toHaveLength(3);
    const parameters = resolveCanvasVideoParameters(options[0], {});
    expect(parameters).toMatchObject({ aspectRatio: "16:9", resolution: "720p", duration: "5" });
    expect(resolveCanvasVideoRouteKey(options[0], {
      hasReferenceImages: false,
      generationMode: parameters.generationMode
    })).toBe(route("a"));
  });
});
