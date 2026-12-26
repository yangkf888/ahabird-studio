import { describe, expect, it } from "vitest";

import { createV2SeedanceGenerationIntentFromPayload, readV2SeedanceGenerationCatalog } from "./video-generation-intent";
import type { V2PublicModelCapabilityContract } from "../../model-scenes/model-capability";

const V2_SEEDANCE_PROFILES = {
  standard: "vp_ia9_multires_5ratio_v1", fast: "vp_ia9_dualres_5ratio_v1", mini: "vp_mm9_dualres_5ratio_v1"
} as const;
const aliases = {
  standard: "msr_111111111111111111111111",
  fast: "msr_222222222222222222222222",
  mini: "msr_333333333333333333333333",
  happyHorse: "msr_444444444444444444444444",
  wan30: "msr_555555555555555555555555"
};

const profileResolutions: Record<string, string[]> = {
  [V2_SEEDANCE_PROFILES.standard]: ["480p", "720p", "1080p"],
  [V2_SEEDANCE_PROFILES.fast]: ["480p", "720p"],
  [V2_SEEDANCE_PROFILES.mini]: ["480p", "720p"]
};
const capability = (resolutions: string[]): V2PublicModelCapabilityContract => ({
  contractVersion: `mcv1.${"v".repeat(24)}`,
  schema: { schemaVersion: "model-capability.v1", inputContractVersion: "video.v1", fields: [
    { path: "prompt", type: "string", required: true, min: 1, max: 20000,
      ui: { control: "prompt", label: "提示词" } },
    { path: "aspectRatio", type: "enum", required: true, default: "16:9",
      enum: ["16:9", "4:3", "1:1", "3:4", "9:16"], ui: { control: "select", label: "比例" } },
    { path: "resolution", type: "enum", required: true, default: "720p", enum: resolutions,
      ui: { control: "select", label: "分辨率" } },
    { path: "durationSeconds", type: "integer", required: true, default: 5,
      min: 4, max: 15, step: 1, ui: { control: "number", label: "时长" } },
    { path: "referenceMode", type: "enum", required: true, default: "none",
      enum: ["none", "first_frame", "first_last_frame", "multimodal", "video_reference"],
      ui: { control: "select", label: "参考模式" } },
    { path: "generateAudio", type: "boolean", required: true, default: true,
      ui: { control: "toggle", label: "生成音频" } },
    { path: "watermark", type: "boolean", required: true, default: false,
      ui: { control: "toggle", label: "水印" } },
    ...(["images", "videos", "audios"] as const).map((kind) => ({
      path: `references.${kind}`, type: "asset_list", required: true, default: [], min: 0,
      max: kind === "images" ? 9 : 3, itemKind: kind.slice(0, -1), unique: true,
      ui: { control: "asset_picker", label: kind } }))
  ], constraints: [
    { kind: "sum_max", paths: ["references.images", "references.videos", "references.audios"], max: 15 },
    { kind: "requires_non_empty", ifPath: "references.audios", thenPath: "references.images" },
    { kind: "forbid_non_empty_when", when: { path: "referenceMode", op: "eq", value: "none" },
      paths: ["references.images", "references.videos", "references.audios"] },
    { kind: "count_when", when: { path: "referenceMode", op: "eq", value: "first_last_frame" },
      path: "references.images", min: 2, max: 2 }
  ] } } as unknown as V2PublicModelCapabilityContract);

const option = ({
  routeKey,
  label,
  profile,
  isDefault = false
}: {
  routeKey: string;
  label: string;
  profile: string;
  isDefault?: boolean;
}) => ({
  bindingId: routeKey,
  routeKey,
  model: routeKey,
  label,
  badgeText: isDefault ? "推荐" : null,
  capabilityTags: ["video"],
  description: `${label} prompt-only video`,
  providerId: "" as const,
  providerLabel: "" as const,
  credentialLabel: "" as const,
  isDefault,
  modelProfile: profile,
  modelCapability: capability(profileResolutions[profile] || ["720p"])
});

const standard = option({
  routeKey: aliases.standard,
  label: "Seedance 2.0",
  profile: V2_SEEDANCE_PROFILES.standard,
  isDefault: true
});
const fast = option({
  routeKey: aliases.fast,
  label: "Seedance 2.0 Fast",
  profile: V2_SEEDANCE_PROFILES.fast
});
const mini = option({
  routeKey: aliases.mini,
  label: "Seedance 2.0 Mini",
  profile: V2_SEEDANCE_PROFILES.mini
});

const catalog = {
  catalogVersion: "v1.123456789012345678901234",
  scenes: {
    "generation.video": {
      sceneKey: "generation.video",
      sceneName: "视频生成",
      sceneGroup: "generation",
      sceneType: "selectable" as const,
      capability: "video" as const,
      visibleToUser: true,
      allowUserSelection: true,
      defaultBindingId: aliases.standard,
      defaultRouteKey: aliases.standard,
      defaultOption: standard,
      options: [standard, fast, mini]
    }
  }
};

describe("V2 Seedance Generation catalog", () => {
  it("quotes a manually added video with an explicit capability contract and no legacy profile", () => {
    const expanded = structuredClone(catalog);
    const manual = option({ routeKey: "msr_666666666666666666666666", label: "Example video model", profile: "" });
    delete (manual as { modelProfile?: string }).modelProfile;
    expanded.scenes["generation.video"].options.push(manual);
    const parsed = readV2SeedanceGenerationCatalog(expanded);
    expect(parsed.choices).toHaveLength(4);
    const intent = createV2SeedanceGenerationIntentFromPayload({ catalog: parsed, routeKey: manual.routeKey,
      payload: { model: manual.routeKey, prompt: "paper bird", duration: 5, resolution: "720p", ratio: "16:9" } });
    expect(intent).toMatchObject({ catalogVersion: catalog.catalogVersion, type: "video", routeKey: manual.routeKey,
      params: { prompt: "paper bird", durationSeconds: 5, resolution: "720p" } });
    delete (manual as { modelCapability?: unknown }).modelCapability;
    expect(() => readV2SeedanceGenerationCatalog(expanded)).toThrow();
  });
  it("resolves the exact three public profiles with standard as default", () => {
    const result = readV2SeedanceGenerationCatalog(catalog);

    expect(result.defaultRouteKey).toBe(aliases.standard);
    expect(result.choices.map(({ label, profile, resolutions }) => ({
      label,
      profile,
      resolutions
    }))).toEqual([
      {
        label: "Seedance 2.0",
        profile: V2_SEEDANCE_PROFILES.standard,
        resolutions: ["480p", "720p", "1080p"]
      },
      {
        label: "Seedance 2.0 Fast",
        profile: V2_SEEDANCE_PROFILES.fast,
        resolutions: ["480p", "720p"]
      },
      {
        label: "Seedance 2.0 Mini",
        profile: V2_SEEDANCE_PROFILES.mini,
        resolutions: ["480p", "720p"]
      }
    ]);
    expect(JSON.stringify(result)).not.toMatch(/example-alpha|doubao|credential|provider/iu);
  });

  it("accepts an ordered capability-driven model list and an operator-selected default", () => {
    const expanded = structuredClone(catalog);
    const happyHorse = option({ routeKey: aliases.happyHorse, label: "Happy Horse 1.1",
      profile: "vp_i9_multires_9ratio_3_15_v1" });
    happyHorse.modelCapability = capability(["480p", "720p", "1080p"]);
    const wan30 = option({ routeKey: aliases.wan30, label: "Example Video Wide",
      profile: "vp_i10_v5_a5_multires_2_30_v1", isDefault: true });
    wan30.modelCapability = capability(["480p", "720p", "1080p"]);
    expanded.scenes["generation.video"].options[0].isDefault = false;
    expanded.scenes["generation.video"].options[0].badgeText = null;
    expanded.scenes["generation.video"].options.push(happyHorse, wan30);
    expanded.scenes["generation.video"].defaultBindingId = aliases.wan30;
    expanded.scenes["generation.video"].defaultRouteKey = aliases.wan30;
    expanded.scenes["generation.video"].defaultOption = wan30;

    const result = readV2SeedanceGenerationCatalog(expanded);

    expect(result.defaultRouteKey).toBe(aliases.wan30);
    expect(result.choices.map(({ routeKey, profile }) => ({ routeKey, profile }))).toEqual([
      { routeKey: aliases.standard, profile: V2_SEEDANCE_PROFILES.standard },
      { routeKey: aliases.fast, profile: V2_SEEDANCE_PROFILES.fast },
      { routeKey: aliases.mini, profile: V2_SEEDANCE_PROFILES.mini },
      { routeKey: aliases.happyHorse, profile: "vp_i9_multires_9ratio_3_15_v1" },
      { routeKey: aliases.wan30, profile: "vp_i10_v5_a5_multires_2_30_v1" }
    ]);
  });

  it("builds one canonical prompt-only video intent from the selected public alias", () => {
    const generationCatalog = readV2SeedanceGenerationCatalog(catalog);

    expect(createV2SeedanceGenerationIntentFromPayload({
      catalog: generationCatalog,
      routeKey: aliases.standard,
      payload: {
        prompt: "  A paper bird crossing a jade sky  ",
        duration: 6,
        resolution: "1080p",
        ratio: "9:16",
        generateAudio: true,
        watermark: false
      }
    })).toEqual({
      catalogVersion: catalog.catalogVersion,
      sceneKey: "generation.video",
      routeKey: aliases.standard,
      type: "video",
      params: {
        prompt: "A paper bird crossing a jade sky",
        durationSeconds: 6,
        resolution: "1080p",
        aspectRatio: "9:16",
        referenceMode: "none",
        generateAudio: true,
        watermark: false,
        referenceImages: [],
        referenceVideos: [],
        referenceAudios: []
      }
    });
  });

  it("adapts the existing Generation payload behind the public alias", () => {
    const generationCatalog = readV2SeedanceGenerationCatalog(catalog);

    expect(createV2SeedanceGenerationIntentFromPayload({
      catalog: generationCatalog,
      routeKey: aliases.standard,
      payload: {
        model: aliases.standard,
        routeKey: aliases.standard,
        provider: "",
        prompt: "  A paper bird crossing a jade sky  ",
        duration: 6,
        resolution: "1080p",
        aspect_ratio: "9:16",
        generate_audio: "true",
        watermark: false,
        return_last_frame: false,
        reference_image_urls: ["https://media.example/reference.png"],
        reference_video_urls: [],
        reference_audio_urls: []
      },
      resolveReference: () => "ahabird-asset:77777777-7777-4777-8777-777777777777"
    })).toEqual({
      catalogVersion: catalog.catalogVersion,
      sceneKey: "generation.video",
      routeKey: aliases.standard,
      type: "video",
      params: {
        prompt: "A paper bird crossing a jade sky",
        durationSeconds: 6,
        resolution: "1080p",
        aspectRatio: "9:16",
        referenceMode: "multimodal",
        generateAudio: true,
        watermark: false,
        referenceImages: ["ahabird-asset:77777777-7777-4777-8777-777777777777"],
        referenceVideos: [], referenceAudios: []
      }
    });
  });

  it("maps the existing frames mode and image_urls to first-last-frame canonical references", () => {
    const generationCatalog = readV2SeedanceGenerationCatalog(catalog);
    const previews = ["https://media.example/first.png", "https://media.example/last.png"];
    const durable = [
      "ahabird-asset:77777777-7777-4777-8777-777777777777",
      "ahabird-asset:88888888-8888-4888-8888-888888888888"
    ];
    const intent = createV2SeedanceGenerationIntentFromPayload({ catalog: generationCatalog,
      routeKey: aliases.standard, payload: { model: aliases.standard, prompt: "paper bird",
        duration: 6, resolution: "720p", aspect_ratio: "16:9",
        seedance_reference_mode: "frames", image_urls: previews,
        reference_image_urls: [], reference_video_urls: [], reference_audio_urls: [] },
      resolveReference: (url) => durable[previews.indexOf(url)] ?? null });

    expect(intent.params).toMatchObject({ referenceMode: "first_last_frame",
      referenceImages: durable, referenceVideos: [], referenceAudios: [] });
  });

  it("replaces a selected V2 Asset preview URL with its durable Task reference", () => {
    const generationCatalog = readV2SeedanceGenerationCatalog(catalog);
    const previewUrl = "https://signed.example.test/reference.png?expires=900&signature=private";

    const intent = createV2SeedanceGenerationIntentFromPayload({
      catalog: generationCatalog,
      routeKey: aliases.standard,
      payload: {
        model: aliases.standard,
        routeKey: aliases.standard,
        prompt: "A paper bird crossing a jade sky",
        duration: 6,
        resolution: "720p",
        ratio: "16:9",
        reference_image_urls: [previewUrl]
      },
      resolveReference: (url, kind) =>
        url === previewUrl && kind === "image"
          ? "ahabird-asset:77777777-7777-4777-8777-777777777777"
          : null
    });

    expect(intent.params.referenceImages).toEqual([
      "ahabird-asset:77777777-7777-4777-8777-777777777777"
    ]);
    expect(JSON.stringify(intent)).not.toContain("signed.example.test");
  });

  it("fails closed when public profiles or configured default facts drift", () => {
    const unknownProfileCatalog = structuredClone(catalog);
    (unknownProfileCatalog.scenes["generation.video"].options[2] as { modelProfile: string }).modelProfile =
      "private_vendor_model";
    expect(() => readV2SeedanceGenerationCatalog(unknownProfileCatalog)).toThrowError(
      "Seedance Generation catalog is unavailable"
    );

    const duplicateRouteCatalog = structuredClone(catalog);
    duplicateRouteCatalog.scenes["generation.video"].options[2].bindingId = aliases.fast;
    duplicateRouteCatalog.scenes["generation.video"].options[2].routeKey = aliases.fast;
    duplicateRouteCatalog.scenes["generation.video"].options[2].model = aliases.fast;
    expect(() => readV2SeedanceGenerationCatalog(duplicateRouteCatalog)).toThrowError(
      "Seedance Generation catalog is unavailable"
    );

    const fastDefaultCatalog = structuredClone(catalog);
    fastDefaultCatalog.scenes["generation.video"].defaultBindingId = aliases.fast;
    fastDefaultCatalog.scenes["generation.video"].defaultRouteKey = aliases.fast;
    expect(() => readV2SeedanceGenerationCatalog(fastDefaultCatalog)).toThrowError(
      "Seedance Generation catalog is unavailable"
    );

    const privateConstraintCatalog = structuredClone(catalog);
    (privateConstraintCatalog.scenes["generation.video"].options[0].modelCapability.schema
      .constraints[0] as Record<string, unknown>).privateRule = "must-not-cross-runtime";
    expect(() => readV2SeedanceGenerationCatalog(privateConstraintCatalog)).toThrowError(
      "Invalid video capability constraints"
    );
  });

  it("rejects model-specific unsupported parameters before quote or admission", () => {
    const generationCatalog = readV2SeedanceGenerationCatalog(catalog);

    expect(() => createV2SeedanceGenerationIntentFromPayload({
      catalog: generationCatalog,
      routeKey: aliases.fast,
      payload: {
        prompt: "A paper bird crossing a jade sky",
        duration: 5,
        resolution: "1080p",
        ratio: "16:9",
        generateAudio: true,
        watermark: false
      }
    })).toThrowError("Seedance Generation intent is invalid");
  });
});
