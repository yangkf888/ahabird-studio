import { describe, expect, it } from "vitest";
import {
  getModelSceneProviderModelOptions,
  getRuntimeModelScene,
  type RuntimeModelSceneCatalogResponse
} from "./catalog";
import { buildAudioGenerationModelChoices, buildImageGenerationModelChoices, buildVideoGenerationModelChoices } from "./provider-model-choices";
import { buildCanvasAudioModelOptions } from "../canvas/canvasAudioModelOptions";
import { buildCanvasImageModelOptions } from "../canvas/canvasImageModelOptions";
import { buildCanvasVideoModelOptions } from "../canvas/canvasVideoModelOptions";

const createSceneCatalog = (): RuntimeModelSceneCatalogResponse => ({
  scenes: {
    "generation.video": {
      sceneKey: "generation.video",
      sceneName: "Generation video models",
      sceneGroup: "Generation",
      sceneType: "selectable",
      capability: "video",
      visibleToUser: true,
      allowUserSelection: true,
      defaultBindingId: "video::example-delta::default::veo3.1",
      defaultRouteKey: "video::example-delta::default::veo3.1",
      defaultOption: {
        bindingId: "video::example-delta::default::veo3.1",
        routeKey: "video::example-delta::default::veo3.1",
        model: "veo3.1",
        label: "Studio video",
        badgeText: "Recommended",
        description: "Default generation video route",
        providerId: "example-delta",
        providerLabel: "Example Delta",
        credentialLabel: "default",
        isDefault: true,
        generationTool: "veo_video",
        generationLabel: "Studio video",
        modelProfile: "vp_ref_v2_std"
      },
      options: [
        {
          bindingId: "video::example-delta::default::veo3.1",
          routeKey: "video::example-delta::default::veo3.1",
          model: "veo3.1",
          label: "Studio video",
          badgeText: "Recommended",
          description: "Default generation video route",
          providerId: "example-delta",
          providerLabel: "Example Delta",
          credentialLabel: "default",
          isDefault: true,
          generationTool: "veo_video",
          generationLabel: "Studio video",
          modelProfile: "vp_ref_v2_std"
        }
      ]
    }
  }
});

describe("model scene catalog helpers", () => {
  it.each([
    { capability: "image" as const, generationTool: "wbt_19", modelProfile: "ip_t2i_v1",
      generation: buildImageGenerationModelChoices, canvas: buildCanvasImageModelOptions },
    { capability: "video" as const, generationTool: "wbt_04", modelProfile: "vp_ref_v2_std",
      generation: buildVideoGenerationModelChoices, canvas: buildCanvasVideoModelOptions },
    { capability: "audio" as const, generationTool: "wbt_22", modelProfile: "ap_speech_31_v1",
      generation: buildAudioGenerationModelChoices, canvas: buildCanvasAudioModelOptions }
  ])("preserves the display channel through $capability generation and Canvas", ({ capability, generationTool, modelProfile, generation, canvas }) => {
    const sourceScene = createSceneCatalog().scenes["generation.video"];
    const sceneKey = `generation.${capability}`;
    const option = { ...sourceScene.options[0], generationTool, modelProfile, channelLabel: "新特惠A" };
    const catalog: RuntimeModelSceneCatalogResponse = { scenes: {
      [sceneKey]: { ...sourceScene, sceneKey, capability, defaultOption: option, options: [option] }
    } };
    const options = getModelSceneProviderModelOptions(catalog, sceneKey);
    expect(options[0].channelLabel).toBe("新特惠A");
    expect(generation(options)[0].channelLabel).toBe("新特惠A");
    expect(canvas(options)[0].channelLabel).toBe("新特惠A");
    expect(canvas(options)[0].label).toBe(option.label);
  });
  it.each([null, undefined, "", "   "])("keeps an unset model description empty through generation and Canvas (%s)", (description) => {
    const catalog = createSceneCatalog();
    catalog.scenes["generation.video"].options[0].description = description;
    const options = getModelSceneProviderModelOptions(catalog, "generation.video");

    expect(options[0].description).toBe("");
    expect(buildVideoGenerationModelChoices(options)[0].description).toBe("");
    expect(buildCanvasVideoModelOptions(options)[0].description).toBeNull();
  });
  it.each([
    { capability: "image" as const, generationTool: "wbt_19", modelProfile: "ip_t2i_v1",
      generation: buildImageGenerationModelChoices, canvas: buildCanvasImageModelOptions },
    { capability: "video" as const, generationTool: "wbt_04", modelProfile: "vp_ref_v2_std",
      generation: buildVideoGenerationModelChoices, canvas: buildCanvasVideoModelOptions },
    { capability: "audio" as const, generationTool: "wbt_22", modelProfile: "ap_speech_31_v1",
      generation: buildAudioGenerationModelChoices, canvas: buildCanvasAudioModelOptions }
  ])("preserves only configured $capability descriptions across generation and Canvas", ({ capability, generationTool, modelProfile, generation, canvas }) => {
    const sourceScene = createSceneCatalog().scenes["generation.video"];
    const sceneKey = `generation.${capability}`;
    for (const description of [null, "  用户填写的说明  "]) {
      const option = { ...sourceScene.options[0], generationTool, modelProfile, description };
      const catalog: RuntimeModelSceneCatalogResponse = { scenes: {
        [sceneKey]: { ...sourceScene, sceneKey, capability, defaultOption: option, options: [option] }
      } };
      const options = getModelSceneProviderModelOptions(catalog, sceneKey);
      expect(generation(options)[0].description).toBe(description?.trim() || "");
      expect(canvas(options)[0].description).toBe(description?.trim() || null);
    }
  });
  it("shows the server pricing text instead of a stale manually entered badge", () => {
    const catalog = createSceneCatalog();
    catalog.scenes["generation.video"].options[0].priceText = "50灵光/秒";
    const [option] = getModelSceneProviderModelOptions(catalog, "generation.video");
    expect(option.badgeText).toBe("50灵光/秒");
  });
  it("returns the requested scene", () => {
    const catalog = createSceneCatalog();

    expect(getRuntimeModelScene(catalog, "generation.video")).toMatchObject({
      sceneName: "Generation video models"
    });
    expect(getRuntimeModelScene(catalog, "generation.image")).toBeNull();
  });

  it("maps runtime scene options into provider model options without exposing vendor labels", () => {
    const [option] = getModelSceneProviderModelOptions(createSceneCatalog(), "generation.video");

    expect(option).toMatchObject({
      value: "veo3.1",
      label: "Studio video",
      badgeText: "Recommended",
      routeKey: "video::example-delta::default::veo3.1",
      providerId: "example-delta",
      credentialLabel: "default",
      isDefault: true,
      isDefaultModel: true,
      hideProviderLabel: true,
      respectOptionLabel: true,
      generationTool: "veo_video",
      generationLabel: "Studio video",
      modelProfile: "vp_ref_v2_std"
    });
    expect(option?.description).toBe("Default generation video route");
  });

  it("resolves public generation tool aliases for internal generation routing", () => {
    const catalog = createSceneCatalog();
    const scene = catalog.scenes["generation.video"]!;
    scene.defaultOption!.generationTool = "wbt_09";
    scene.options[0]!.generationTool = "wbt_09";

    const [option] = getModelSceneProviderModelOptions(catalog, "generation.video");

    expect(option?.generationTool).toBe("veo_video");
  });
});
