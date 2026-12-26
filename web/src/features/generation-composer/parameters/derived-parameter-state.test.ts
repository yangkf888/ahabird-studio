import { describe, expect, it } from "vitest";
import { GLOBAL_UPLOAD_SIZE_LIMIT_BYTES } from "../../../lib/uploadLimits";
import { buildGenerationDerivedState } from "./derived-parameter-state";
import { getImageToolSchema, getVideoToolSchema } from "../../model-scenes/generation-schema";

describe("generation derived state", () => {
  it("lets an active prompt draft control the prompt field before payload JSON syncs", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "sora_series",
      activeImageTool: "image_nano",
      payloadObj: {
        prompt: "payload prompt"
      },
      quickPrompt: "",
      useQuickPrompt: true,
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.promptValue).toBe("");
  });

  it("uses payload prompt when no active prompt draft exists", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "sora_series",
      activeImageTool: "image_nano",
      payloadObj: {
        prompt: "payload prompt"
      },
      quickPrompt: "ignored draft",
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.promptValue).toBe("payload prompt");
  });

  it("keeps grok resolution options unchanged", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_t2v_v1",
        mode: "t2v",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.resolutionOptions).toEqual(["480p", "720p"]);
  });

  it("derives Grok duration options from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_imgref7_v1",
      payloadObj: {
        model: "msr_public_flex_duration",
        mode: "t2v",
        duration: 30,
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions[0]).toBe("6");
    expect(state.durationOptions.at(-1)).toBe("30");
    expect(state.durationOptions).toHaveLength(25);
  });

  it("derives Grok 7-ref controls from its public parameter profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_imgref7_default_v1",
      payloadObj: {
        model: "msr_public_seven_images",
        mode: "t2v",
        duration: 10,
        aspect_ratio: "16:9",
        resolution: "default",
        image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.durationOptions).toEqual(["6", "10"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16"]);
    expect(state.resolutionOptions).toEqual(["default"]);
    expect(state.fieldVisibility.grokMode).toBe(false);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "image_urls",
      kind: "multi",
      limit: 7
    });
  });

  it("exposes the fixed grok duration options", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_t2v_v1",
        mode: "t2v",
        duration: 18
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual([
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
      "13",
      "14",
      "15",
      "16",
      "17",
      "18",
      "19",
      "20",
      "21",
      "22",
      "23",
      "24",
      "25",
      "26",
      "27",
      "28",
      "29",
      "30"
    ]);
  });

  it("expands Seedance 2 duration options to the full 4-15 second range", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_ref_v2_std",
        mode: "t2v",
        duration: 15
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
  });

  it("expands Seedance 2 aspect ratio options to the documented set", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_ref_v2_std",
        mode: "t2v",
        aspect_ratio: "21:9"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.aspectRatioOptions).toEqual(["1:1", "4:3", "3:4", "16:9", "9:16", "21:9", "adaptive"]);
  });

  it("hides Seedance 2 reference videos by default", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_ref_v2_std",
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-audios"
    ]);
    expect(state.showModeToggle).toBe(false);
  });

  it("hides Seedance 2 reference videos when the reference mode is multimodal", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_ref_v2_std",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-audios"
    ]);
  });

  it("derives Seedance 2 controls from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_ref_v2_std",
      payloadObj: {
        model: "msr_public_seedance",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "21:9"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "4:3", "3:4", "16:9", "9:16", "21:9", "adaptive"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
  });

  it("derives Seedance 2.0 Fast controls from its public profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_ia9_dualres_5ratio_v1",
      payloadObj: {
        model: "msr_public_reference_fast",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
  });

  it("derives Seedance 2.0 Mini controls from its public profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_mm9_dualres_5ratio_v1",
      payloadObj: {
        model: "msr_public_reference_mini",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it("derives SD2 controls from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_mm9_full_v1",
      payloadObj: {
        model: "msr_public_nine_images",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "21:9",
        resolution: "4k"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["21:9", "16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_mm9_multires_v1", ["720p", "1080p", "4k"]],
    ["vp_mm9_720_v1", ["720p"]],
    ["vp_mm9_720_v1", ["720p"]]
  ])("derives new nine-reference controls for %s", (modelProfile, resolutions) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: modelProfile,
      payloadObj: {
        model: "msr_public_full_media",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 4,
        aspect_ratio: "1:1",
        resolution: resolutions[0]
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(resolutions);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it("derives image-only controls for the public 9-image profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_img9_720_5_15_v1",
      payloadObj: {
        model: "msr_public_images_only",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 5,
        aspect_ratio: "1:1",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual(["seedance-reference-images"]);
    expect(state.toolMediaSlotSchemas[0]?.limit).toBe(9);
  });

  it("derives nine-image full-media controls for the public 720p profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_mm9_720_5_15_v1",
      payloadObj: {
        model: "msr_public_full_720_short",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 12,
        aspect_ratio: "9:16",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_mm4_720_v1", ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]],
    ["vp_mm4_720_10_15_v1", ["10", "15"]]
  ])("derives 4/3/1 controls for four-image model %s", (model, durationOptions) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-beta",
      selectedVideoModelValue: model,
      payloadObj: {
        model,
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: durationOptions[0],
        aspect_ratio: "1:1",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(durationOptions);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(4);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(1);
  });

  it("derives 4/3/1 controls from the public four-image profile", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_mm4_720_v1",
      payloadObj: {
        model: "msr_public_four_images",
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 4,
        aspect_ratio: "16:9",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(4);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(1);
  });

  it("derives 9/3/3 controls for the 720p model", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-beta",
      selectedVideoModelValue: "vp_mm9_720_v1",
      payloadObj: {
        model: "vp_mm9_720_v1",
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 4,
        aspect_ratio: "16:9",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_mm9_720_10_15_v1", "example-beta"],
    ["vp_mm9_720_10_15_v1", ""]
  ])("derives 10-15-second 9/3/3 controls for the fixed-duration-range parameter model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_full_720" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 12,
        aspect_ratio: "16:9",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_ia9_multires_v1", "example-beta"],
    ["vp_ia9_multires_v1", ""]
  ])("derives image-and-audio controls for the image-and-audio parameter model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_images_audio" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "adaptive",
        resolution: "4k"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9", "21:9", "adaptive"]);
    expect(state.resolutionOptions).toEqual(["720p", "1080p", "4k"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it("derives full-media controls with video references", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_ia9_multires_5ratio_v1",
      payloadObj: {
        model: "msr_public_reference_standard",
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: ["https://example.com/stale.mp4"],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
  });

  it("lets a typed video.v1 capability drive options and reference limits for a new model", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_i10_v5_a5_multires_2_30_v1",
      videoCapabilityProfile: {
        aspectRatioOptions: ["adaptive", "16:9", "9:16"],
        defaultAspectRatio: "adaptive",
        resolutionOptions: ["480p", "720p", "1080p"],
        defaultResolution: "1080p",
        durationMinimum: 2,
        durationMaximum: 30,
        durationStep: 1,
        defaultDurationSeconds: 5,
        referenceModeOptions: ["none", "first_frame", "first_last_frame", "multimodal",
          "video_reference"],
        defaultReferenceMode: "none",
        defaultGenerateAudio: true,
        defaultWatermark: false,
        referenceImageLimit: 10,
        referenceVideoLimit: 5,
        referenceAudioLimit: 5,
        referenceTotalLimit: 20,
        promptMaxLength: 20000
      },
      payloadObj: { model: "msr_public_wan30", mode: "t2v",
        seedance_reference_mode: "multimodal", reference_image_urls: [],
        reference_video_urls: [], reference_audio_urls: [], duration: 30,
        aspect_ratio: "adaptive", resolution: "1080p" },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(Array.from({ length: 29 }, (_, index) => String(index + 2)));
    expect(state.aspectRatioOptions).toEqual(["adaptive", "16:9", "9:16"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit)
      .toBe(10);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit)
      .toBe(5);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit)
      .toBe(5);
  });

  it("keeps typed Happy Horse first-last and reference slots exact without profile predicates", () => {
    const capability = { aspectRatioOptions: ["16:9", "9:16"], defaultAspectRatio: "16:9",
      resolutionOptions: ["480p", "720p", "1080p"], defaultResolution: "720p",
      durationMinimum: 3, durationMaximum: 15, durationStep: 1, defaultDurationSeconds: 5,
      referenceModeOptions: ["none", "first_last_frame", "multimodal"],
      defaultReferenceMode: "none", defaultGenerateAudio: false, defaultWatermark: false,
      referenceImageLimit: 9, referenceVideoLimit: 0, referenceAudioLimit: 0,
      referenceTotalLimit: 9, promptMaxLength: 20000 } as const;
    const build = (mode: string) => buildGenerationDerivedState({ activePrimary: "video",
      activeVideoTool: "happyhorse_video", activeImageTool: "image_nano",
      selectedVideoModelValue: "vp_i9_multires_9ratio_3_15_v1",
      videoCapabilityProfile: capability, payloadObj: { model: "msr_happy", mode,
        image_urls: [], reference_image_urls: [], duration: 5, resolution: "720p",
        aspect_ratio: "16:9" }, quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("happyhorse_video"),
      activeImageSchema: getImageToolSchema("image_nano") });

    const frames = build("first-last-frame");
    expect(frames.toolMediaSlotSchemas.map(({ key, limit }) => ({ key, limit }))).toEqual([
      { key: "happyhorse-image-input", limit: 2 }
    ]);
    const reference = build("reference");
    expect(reference.toolMediaSlotSchemas.map(({ key, limit }) => ({ key, limit }))).toEqual([
      { key: "happyhorse-reference-images", limit: 9 }
    ]);
  });

  it.each([
    ["vp_mm9_multires_wide_v1", "example-beta"],
    ["vp_mm9_multires_wide_v1", ""]
  ])("derives full-media controls for the multi-resolution parameter model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_full_multi" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9", "21:9"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_mm9_dualres_wide_v1", "example-beta"],
    ["vp_mm9_dualres_wide_v1", ""]
  ])("derives full-media controls for the dual-resolution model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_full_dual" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 12,
        aspect_ratio: "4:3",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["1:1", "3:4", "4:3", "9:16", "16:9", "21:9"]);
    expect(state.resolutionOptions).toEqual(["720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each([
    ["vp_ia30_dualres_4_30_wide_v1", "example-beta"],
    ["vp_ia30_dualres_4_30_wide_v1", ""]
  ])("derives 30-image plus audio controls for the SD2.5 model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_thirty_audio" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: ["https://example.com/stale.mp4"],
        reference_audio_urls: [],
        duration: 30,
        aspect_ratio: "21:9",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(
      Array.from({ length: 27 }, (_item, index) => String(index + 4))
    );
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "21:9", "1:1", "4:3"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(30);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(10);
  });

  it.each([
    ["vp_i30_v10_a10_trires_4_29_wide_v1", "example-beta"],
    ["vp_i30_v10_a10_trires_4_29_wide_v1", ""]
  ])("derives 30/10/10 controls for the full-media model %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_thirty_full" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 29,
        aspect_ratio: "3:4",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(
      Array.from({ length: 26 }, (_item, index) => String(index + 4))
    );
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]);
    expect(state.resolutionOptions).toEqual(["480p", "720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(30);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(10);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(10);
  });

  it.each([
    ["vp_mm9_fixed2k_4_15_wide_v1", "example-beta"],
    ["vp_mm9_fixed2k_4_15_wide_v1", ""]
  ])("derives the independent Hailuo H3 2K controls for %s", (model, providerId) => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: providerId,
      selectedVideoModelValue: model,
      payloadObj: {
        model: model.startsWith("vp_") ? "msr_public_fixed_2k" : model,
        mode: "t2v",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 15,
        aspect_ratio: "21:9",
        resolution: "2k"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(
      Array.from({ length: 12 }, (_item, index) => String(index + 4))
    );
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]);
    expect(state.resolutionOptions).toEqual(["2k"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it("derives 5-15-second image-only controls for the updated fast model", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_img9_720_5_15_v1",
      payloadObj: {
        model: "msr_public_images_fast",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 10,
        aspect_ratio: "1:1",
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual(["5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["720p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual(["seedance-reference-images"]);
    expect(state.toolMediaSlotSchemas[0]?.limit).toBe(9);
  });

  it("uses the selected public reference profile instead of stale payload routing", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_mm9_720_v1",
      payloadObj: {
        model: "msr_333333333333333333333333",
        mode: "t2v",
        duration: 12,
        aspect_ratio: "9:16",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.resolutionOptions).toEqual(["720p"]);
  });

  it("derives public full-reference controls when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_ia9_multires_5ratio_v1",
      payloadObj: {
        model: "msr_public_reference_standard",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        resolution: "720p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.resolutionOptions).toEqual(["480p", "720p", "1080p"]);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-reference-images",
      "seedance-reference-videos",
      "seedance-reference-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images")?.limit).toBe(9);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-videos")?.limit).toBe(3);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-audios")?.limit).toBe(3);
  });

  it.each(["vp_ref_v2_std", "vp_ref_v2_std", "vp_ref_v2_std"])(
    "shows %s multimodal reference images with the documented 9-image limit and hides reference videos",
    (model) => {
      const state = buildGenerationDerivedState({
        activePrimary: "video",
        activeVideoTool: "seedance_video",
        activeImageTool: "image_nano",
        activeVideoProviderId: "example-gamma",
        payloadObj: {
          model,
          mode: "t2v",
          seedance_reference_mode: "multimodal",
          reference_image_urls: []
        },
        quickPrompt: "",
        activeVideoSchema: getVideoToolSchema("seedance_video"),
        activeImageSchema: getImageToolSchema("image_nano")
      });

      const imageSlot = state.toolMediaSlotSchemas.find((item) => item.key === "seedance-reference-images");
      expect(imageSlot).toMatchObject({
        key: "seedance-reference-images",
        kind: "multi",
        limit: 9
      });
      expect(imageSlot?.helperText).toContain("9");
      expect(state.toolMediaSlotSchemas.map((item) => item.key)).not.toContain("seedance-reference-videos");
    }
  );

  it("hides Seedance 1.5 reference images in text-to-video mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_legacy_frames_v1",
        mode: "t2v",
        image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas).toEqual([]);
  });

  it("shows Seedance 1.5 reference images in image-to-video mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "seedance_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_legacy_frames_v1",
        mode: "i2v",
        image_urls: ["https://example.com/reference.png"]
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("seedance_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "seedance-legacy-images"
    ]);
  });

  it("hides Grok mode for grok models", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_t2v_v1",
        mode: "t2v",
        grok_mode: "normal",
        resolution: "480p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.fieldVisibility.grokMode).toBe(false);
  });

  it("hides Grok reference upload in text-to-video mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_t2v_v1",
        mode: "t2v",
        image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas).toHaveLength(0);
  });

  it("shows Grok reference upload as a 7-image slot in image-to-video mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_i2v_v1",
        mode: "i2v",
        image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "image_urls",
      kind: "multi",
      limit: 7,
      helperText: "最多上传 7 张参考图，可在提示词中用 @图片1 到 @图片7 指定引用。"
    });
  });
  it("shows Kling 3.0 single-shot frame references without a text/image mode toggle", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "kling_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "kling-3.0/video",
        mode: "i2v",
        image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        kling_mode: "pro",
        sound: false
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("kling_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.isImageToVideo).toBe(true);
    expect(state.durationOptions).toEqual([
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
      "13",
      "14",
      "15"
    ]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1"]);
    expect(state.resolutionOptions).toEqual(["std", "pro", "4K"]);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "scene-single-shot-frames",
      kind: "multi",
      limit: 2
    });
  });

  it("keeps Kling 3.0 duration visible even if a stale payload lost duration", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "kling_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "kling-3.0/video",
        mode: "t2v",
        image_urls: [],
        aspect_ratio: "16:9",
        kling_mode: "std",
        multi_shots: false
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("kling_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.durationOptions).toEqual([
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "11",
      "12",
      "13",
      "14",
      "15"
    ]);
    expect(state.fieldVisibility.duration).toBe(true);
  });

  it("switches Kling 3.0 multi-shot mode to the storyboard editor surface", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "kling_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "kling-3.0/video",
        mode: "t2v",
        image_urls: [],
        duration: 6,
        aspect_ratio: "9:16",
        kling_mode: "pro",
        multi_shots: true,
        multi_prompt: [
          { prompt: "opening shot", duration: 3 },
          { prompt: "closing shot", duration: 3 }
        ]
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("kling_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.isStoryboardTool).toBe(true);
    expect(state.showPrompt).toBe(false);
    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(false);
    expect(state.fieldVisibility.aspectRatio).toBe(false);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas).toEqual([]);
  });

  it("keeps grok aspect ratio visible in image-to-video mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "grok_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_imgref7_i2v_v1",
        mode: "i2v",
        image_urls: [],
        aspect_ratio: "16:9"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("grok_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.aspectRatioOptions).toEqual(["2:3", "3:2", "1:1", "9:16", "16:9"]);
  });

  it("shows HappyHorse image-to-video input without aspect ratio", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "happyhorse_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_img1_v1",
        mode: "i2v",
        image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("happyhorse_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(true);
    expect(state.isImageToVideo).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(false);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1", "4:3", "3:4"]);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "happyhorse-image-input",
      kind: "multi",
      limit: 1
    });
    expect(state.toolMediaSlotSchemas[0]?.helperText).toBeUndefined();
  });

  it("shows HappyHorse reference-to-video reference images with the documented limit", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "happyhorse_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_refpack_v1",
        mode: "t2v",
        reference_image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("happyhorse_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16", "1:1", "4:3", "3:4"]);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "happyhorse-reference-images",
      kind: "multi",
      limit: 9
    });
    expect(state.toolMediaSlotSchemas[0]?.helperText).toBeUndefined();
  });

  it.each([
    ["t2v", false, true, [], null],
    ["i2v", true, false, ["happyhorse-image-input"], 1],
    ["first-last-frame", true, false, ["happyhorse-image-input"], 2],
    ["reference", false, true, ["happyhorse-reference-images"], 9]
  ] as const)(
    "derives HappyHorse 1.1 %s controls from its unified public profile",
    (mode, isImageToVideo, aspectRatioVisible, slotKeys, slotLimit) => {
      const state = buildGenerationDerivedState({
        activePrimary: "video",
        activeVideoTool: "happyhorse_video",
        activeImageTool: "image_nano",
        activeVideoProviderId: "",
        selectedVideoModelValue: "vp_hh_all_wide_v1",
        payloadObj: {
          model: "msr_public_unified_video",
          mode,
          image_urls: [],
          reference_image_urls: [],
          duration: 15,
          aspect_ratio: "21:9",
          resolution: "1080p"
        },
        quickPrompt: "",
        activeVideoSchema: getVideoToolSchema("happyhorse_video"),
        activeImageSchema: getImageToolSchema("image_nano")
      });

      expect(state.showModeToggle).toBe(true);
      expect(state.isImageToVideo).toBe(isImageToVideo);
      expect(state.durationOptions).toEqual(["3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"]);
      expect(state.aspectRatioOptions).toEqual([
        "16:9",
        "9:16",
        "1:1",
        "4:3",
        "3:4",
        "4:5",
        "5:4",
        "9:21",
        "21:9"
      ]);
      expect(state.resolutionOptions).toEqual(["720p", "1080p"]);
      expect(state.fieldVisibility.aspectRatio).toBe(aspectRatioVisible);
      expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual(slotKeys);
      expect(state.toolMediaSlotSchemas[0]?.limit || null).toBe(slotLimit);
      if (mode === "first-last-frame") {
        expect(state.toolMediaSlotSchemas[0]?.label).toBe("首帧 / 尾帧");
        expect(state.toolMediaSlotSchemas[0]?.helperText).toContain("第 2 张为尾帧");
      }
    }
  );

  it("derives HappyHorse reference controls from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "happyhorse_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_refpack_v1",
      payloadObj: {
        model: "msr_public_happyhorse_reference",
        mode: "t2v",
        reference_image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("happyhorse_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "happyhorse-reference-images",
      kind: "multi",
      limit: 9
    });
  });

  it("shows HappyHorse video-edit video and reference image inputs", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "happyhorse_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_editref_v1",
        mode: "t2v",
        video_url: "",
        reference_image_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p",
        audio_setting: "auto"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("happyhorse_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(false);
    expect(state.fieldVisibility.aspectRatio).toBe(false);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "happyhorse-edit-reference-images",
      "video_url-single"
    ]);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      kind: "multi",
      limit: 5
    });
    expect(state.toolMediaSlotSchemas[0]?.helperText).toBeUndefined();
  });

  it("keeps Kling 3.0 single-shot image inputs when the public model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "kling_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      payloadObj: {
        model: "msr_public_kling",
        mode: "t2v",
        image_urls: [],
        multi_shots: false,
        duration: 5,
        aspect_ratio: "16:9",
        kling_mode: "pro"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("kling_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "scene-single-shot-frames"
    ]);
  });

  it("shows Wan 2.7 image-to-video frame and continuation inputs as an independent tool", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "wan27_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_frame2_v1",
        mode: "i2v",
        image_urls: [],
        video_url: "",
        duration: 5,
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("wan27_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.isImageToVideo).toBe(true);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "wan27-i2v-frames",
      "wan27-i2v-continuation"
    ]);
  });

  it("shows Wan 2.7 reference-to-video multimodal inputs independently of the default Wan UI", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "wan27_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_refmedia_v1",
        mode: "t2v",
        image_url: "",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("wan27_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "wan27-r2v-first-frame",
      "wan27-r2v-images",
      "wan27-r2v-videos",
      "wan27-r2v-audios"
    ]);
  });

  it("derives Wan 2.7 reference controls from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "wan27_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_refmedia_v1",
      payloadObj: {
        model: "msr_public_wan27_reference",
        mode: "t2v",
        image_url: "",
        reference_image_urls: [],
        reference_video_urls: [],
        reference_audio_urls: [],
        duration: 5,
        aspect_ratio: "16:9",
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("wan27_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "wan27-r2v-first-frame",
      "wan27-r2v-images",
      "wan27-r2v-videos",
      "wan27-r2v-audios"
    ]);
    expect(state.toolMediaSlotSchemas.find((item) => item.key === "wan27-r2v-images")?.limit).toBe(7);
  });

  it("derives Wan 2.7 image-to-video controls from a public parameter profile when the model is aliased", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "wan27_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "",
      selectedVideoModelValue: "vp_frame2_v1",
      payloadObj: {
        model: "msr_public_wan27_image",
        mode: "i2v",
        image_urls: [],
        video_url: "",
        duration: 5,
        resolution: "1080p"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("wan27_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.fieldVisibility.aspectRatio).toBe(false);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "wan27-i2v-frames",
      "wan27-i2v-continuation"
    ]);
  });

  it("shows Wan 2.7 video-edit duration and edit-specific media slots", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "wan27_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_srcedit_v1",
        mode: "t2v",
        video_url: "",
        reference_image_urls: [],
        duration: 6,
        aspect_ratio: "16:9",
        resolution: "1080p",
        audio_setting: "auto"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("wan27_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.fieldVisibility.duration).toBe(true);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual([
      "wan27-videoedit-reference-image",
      "video_url-single"
    ]);
  });

  it("keeps Seedream references available for automatic image routing while text mode is active", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "image",
      activeVideoTool: "sora_series",
      activeImageTool: "image_seedream_lite",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "seedream/5-lite-text-to-image",
        mode: "t2i",
        image_urls: []
      },
      activeImageModeModels: {
        t2i: "seedream/5-lite-text-to-image",
        i2i: "seedream/5-lite-image-to-image"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_seedream_lite")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.isImageToVideo).toBe(false);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual(["seedream-lite-images"]);
  });

  it("shows Seedream reference images in image-to-image mode", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "image",
      activeVideoTool: "sora_series",
      activeImageTool: "image_seedream_lite",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "seedream/5-lite-image-to-image",
        mode: "i2i",
        image_urls: []
      },
      activeImageModeModels: {
        t2i: "seedream/5-lite-text-to-image",
        i2i: "seedream/5-lite-image-to-image"
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_seedream_lite")
    });

    expect(state.showModeToggle).toBe(false);
    expect(state.isImageToVideo).toBe(false);
    expect(state.toolMediaSlotSchemas.map((item) => item.key)).toEqual(["seedream-lite-images"]);
  });

  it("shows Nano Banana Pro resolution options including 4K", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "image",
      activeVideoTool: "sora_series",
      activeImageTool: "image_nano_pro",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "nano-banana-pro",
        prompt: "make it cinematic",
        aspect_ratio: "16:9",
        resolution: "4K",
        output_format: "png",
        image_input: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_nano_pro")
    });

    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.resolutionOptions).toEqual(["1K", "2K", "4K"]);
  });

  it("keeps GPT Image 2 on aspect ratios without a manual mode toggle", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "image",
      activeVideoTool: "sora_series",
      activeImageTool: "image_gpt_image_2",
      activeVideoProviderId: "example-gamma",
      activeImageModeModels: {
        t2i: "gpt-image-2-text-to-image",
        i2i: "gpt-image-2-image-to-image"
      },
      payloadObj: {
        model: "gpt-image-2-text-to-image",
        prompt: "make it cinematic",
        aspect_ratio: "auto",
        resolution: "1K",
        image_urls: []
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("sora_series"),
      activeImageSchema: getImageToolSchema("image_gpt_image_2")
    });

    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.fieldVisibility.quality).toBe(false);
    expect(state.showModeToggle).toBe(false);
    expect(state.aspectRatioOptions).toEqual([
      "auto",
      "1:1",
      "3:2",
      "2:3",
      "4:3",
      "3:4",
      "5:4",
      "4:5",
      "16:9",
      "9:16",
      "2:1",
      "1:2",
      "3:1",
      "1:3",
      "21:9",
      "9:21"
    ]);
    expect(state.resolutionOptions).toEqual(["1K", "2K", "4K"]);
    expect(state.qualityOptions).toEqual([]);
    expect(state.toolMediaSlotSchemas).toHaveLength(1);
    expect(state.toolMediaSlotSchemas[0]).toMatchObject({
      key: "gpt-image-2-images",
      kind: "multi",
      limit: 16,
      binding: { key: "image_urls" },
      maxFileSizeBytes: GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.image
    });
  });

  it("keeps Gemini Omni on product 10s defaults and hides duration choices", () => {
    const state = buildGenerationDerivedState({
      activePrimary: "video",
      activeVideoTool: "gemini_omni_video",
      activeImageTool: "image_nano",
      activeVideoProviderId: "example-gamma",
      payloadObj: {
        model: "vp_fixed10_v1",
        prompt: "",
        duration: 10,
        aspect_ratio: "9:16",
        resolution: "4k",
        image_urls: [],
        video_url: ""
      },
      quickPrompt: "",
      activeVideoSchema: getVideoToolSchema("gemini_omni_video"),
      activeImageSchema: getImageToolSchema("image_nano")
    });

    expect(state.fieldVisibility.duration).toBe(false);
    expect(state.fieldVisibility.aspectRatio).toBe(true);
    expect(state.fieldVisibility.resolution).toBe(true);
    expect(state.durationOptions).toEqual(["10"]);
    expect(state.aspectRatioOptions).toEqual(["16:9", "9:16"]);
    expect(state.resolutionOptions).toEqual(["720p", "1080p", "4k"]);
  });
});
