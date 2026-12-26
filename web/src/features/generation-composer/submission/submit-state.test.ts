import { describe, expect, it } from "vitest";
import { GLOBAL_UPLOAD_SIZE_LIMIT_BYTES, getGlobalUploadSizeLimitLabel } from "../../../lib/uploadLimits";
import type { ProviderModelOption } from "../../providers/catalog";
import { buildAudioGenerationModelChoices, buildImageGenerationModelChoices, buildVideoGenerationModelChoices } from "../../model-scenes/provider-model-choices";
import { buildConfiguredDefaultPayload } from "../parameters/payload-state";
import {
  getMusicPromptLimit,
  getMusicSubmitBlocker,
  getAudioCloneSubmitBlocker,
  buildGenerationSubmitBody,
  validateGptImage2ReferenceImageSizes
} from "./submit-state";

describe("generation submit state", () => {
  it("requires a speaker reference for audio clone submissions", () => {
    expect(
      getAudioCloneSubmitBlocker({
        input: "hello",
        maxLength: 600,
        hasSpeakerReference: false,
        hasEmotionReference: false
      })
    ).toBe("请上传说话人参考音频。");

    expect(
      getAudioCloneSubmitBlocker({
        input: "hello",
        maxLength: 600,
        hasSpeakerReference: true,
        hasEmotionReference: true
      })
    ).toBe("");
  });

  it("validates music prompt and custom text limits", () => {
    expect(getMusicPromptLimit(false)).toBe(500);
    expect(getMusicPromptLimit(true)).toBe(5000);
    expect(
      getMusicSubmitBlocker({
        prompt: "x".repeat(501),
        customMode: false,
        style: "",
        title: ""
      })
    ).toBe("简单模式下的提示词不能超过 500 个字符。");
    expect(
      getMusicSubmitBlocker({
        prompt: "x".repeat(5001),
        customMode: true,
        style: "cinematic pop",
        title: "Spring"
      })
    ).toBe("自定义模式下的提示词不能超过 5000 个字符。");
    expect(
      getMusicSubmitBlocker({
        prompt: "lyrics",
        customMode: true,
        style: "x".repeat(1001),
        title: "Spring"
      })
    ).toBe("音乐风格不能超过 1000 个字符。");
    expect(
      getMusicSubmitBlocker({
        prompt: "lyrics",
        customMode: true,
        style: "cinematic pop",
        title: "x".repeat(81)
      })
    ).toBe("音乐标题不能超过 80 个字符。");
  });

  it("keeps Suno choices on the dedicated music tool", () => {
    const [selectedMusicConfig] = buildAudioGenerationModelChoices([
      {
        value: "V5_5",
        label: "Suno V5.5",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "audio::example-gamma::default::V5_5",
        isDefaultModel: true,
        generationTool: "music"
      }
    ] satisfies ProviderModelOption[]);

    expect(selectedMusicConfig?.tool).toBe("music");
    expect(selectedMusicConfig?.model).toBe("V5_5");
  });

  it.each([
    {
      name: "image",
      activePrimary: "image" as const,
      body: {
        model: "sora-2-text-to-video",
        prompt: "test prompt"
      },
      selectedImageConfig: {
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "image::example-gamma::default::gpt-image-2",
        model: "gpt-image-2",
        tool: "image" as const
      },
      expectedModel: "gpt-image-2",
      expectedRouteKey: "image::example-gamma::default::gpt-image-2"
    },
    {
      name: "video",
      activePrimary: "video" as const,
      body: {
        model: "vp_legacy_frames_v1",
        prompt: "test prompt"
      },
      selectedVideoConfig: {
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "video::example-gamma::default::vp_fixed10_v1",
        model: "vp_fixed10_v1",
        tool: "gemini_omni_video" as const
      },
      expectedModel: "vp_fixed10_v1",
      expectedRouteKey: "video::example-gamma::default::vp_fixed10_v1"
    }
  ])("uses selected $name model over stale payload model", ({
    activePrimary,
    body,
    selectedVideoConfig,
    selectedImageConfig,
    expectedModel,
    expectedRouteKey
  }) => {
    const submitBody = buildGenerationSubmitBody({
      body,
      activePrimary,
      selectedVideoConfig,
      selectedImageConfig
    });

    expect(submitBody).toMatchObject({
      model: expectedModel,
      routeKey: expectedRouteKey
    });
  });

  it("prefers the concrete image route key when one is available", () => {
    const [selectedImageConfig] = buildImageGenerationModelChoices([
      {
        value: "gemini-3.1-flash-image-preview",
        label: "Nano Banana 2",
        description: "",
        providerId: "example-alpha",
        providerLabel: "Example Alpha",
        credentialLabel: "default",
        routeKey: "image::example-alpha::default::gemini-3.1-flash-image-preview",
        generationTool: "image_nano_2"
      }
    ] satisfies ProviderModelOption[]);

    const payloadState = buildConfiguredDefaultPayload({
      primary: "image",
      videoTool: "sora_series",
      videoModel: "sora-2-text-to-video",
      imageTool: selectedImageConfig!.tool,
      imageModel: selectedImageConfig!.model,
      currentPayload: null
    });

    const submitBody = buildGenerationSubmitBody({
      body: payloadState.payload,
      activePrimary: "image",
      selectedImageConfig,
      selectedImageChoice: "aggregate::image::unused",
      defaultImageProviderId: "example-gamma",
      defaultImageCredentialLabel: "default",
      defaultUploadProviderId: "example-alpha",
      defaultUploadCredentialLabel: "upload-default"
    });

    expect(submitBody).toMatchObject({
      model: "gemini-3.1-flash-image-preview",
      uploadProviderId: "example-alpha",
      uploadCredentialLabel: "upload-default",
      routeKey: "image::example-alpha::default::gemini-3.1-flash-image-preview"
    });
    expect("provider" in submitBody).toBe(false);
    expect("credentialLabel" in submitBody).toBe(false);
  });

  it("uses the selected image model instead of stale video payload leftovers", () => {
    const [selectedImageConfig] = buildImageGenerationModelChoices([
      {
        value: "gpt-image-2-text-to-image",
        label: "GPT Image 2",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        generationTool: "image_gpt_image_2"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "sora-2-text-to-video",
        mode: "t2i",
        prompt: "make it cinematic",
        aspect_ratio: "2:3",
        resolution: "1K"
      },
      activePrimary: "image",
      selectedImageConfig,
      selectedImageChoice: selectedImageConfig!.value,
      defaultImageProviderId: "example-gamma",
      defaultImageCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "gpt-image-2-text-to-image",
      routeKey: "image::example-gamma::default::gpt-image-2-text-to-image"
    });
  });

  it("uses the selected Gemini Omni video model instead of stale Seedance payload leftovers", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_fixed10_v1",
        label: "Gemini Omni",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "video::example-gamma::default::vp_fixed10_v1",
        generationTool: "gemini_omni_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        mode: "t2v",
        prompt: "character shot",
        image_urls: ["https://example.com/character.png"],
        video_url: "https://example.com/reference.mp4",
        duration: 12,
        aspect_ratio: "16:9",
        resolution: "720p"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "vp_fixed10_v1",
      duration: 10,
      routeKey: "video::example-gamma::default::vp_fixed10_v1"
    });
  });

  it("keeps existing video mode model mapping when forcing the selected submit model", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "msr_111111111111111111111111",
        modelProfile: "vp_flex_v1",
        label: "Sora 2",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "msr_111111111111111111111111",
        generationTool: "sora_series"
      },
      {
        value: "msr_222222222222222222222222",
        modelProfile: "vp_img1_v1",
        label: "Sora 2",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "msr_222222222222222222222222",
        generationTool: "sora_series"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        mode: "i2v",
        prompt: "animate this frame",
        image_url: "https://example.com/frame.png"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "msr_222222222222222222222222",
      routeKey: "msr_222222222222222222222222"
    });
  });

  it("uses public aggregated Grok aliases for the selected submit mode", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "msr_9nVqK2bYpR4wTsL0AaXzQe",
        label: "Grok Imagine Video 1.5",
        description: "",
        providerId: "",
        providerLabel: "",
        credentialLabel: "",
        routeKey: "msr_9nVqK2bYpR4wTsL0AaXzQe",
        generationTool: "grok_video",
        modelProfile: "vp_imgref7_t2v_v1",
        hideProviderLabel: true,
        respectOptionLabel: true
      },
      {
        value: "msr_P8cN4uZxM1qWvB6LsT0Yha",
        label: "Grok Imagine Video 1.5",
        description: "",
        providerId: "",
        providerLabel: "",
        credentialLabel: "",
        routeKey: "msr_P8cN4uZxM1qWvB6LsT0Yha",
        generationTool: "grok_video",
        modelProfile: "vp_imgref7_i2v_v1",
        hideProviderLabel: true,
        respectOptionLabel: true
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_9nVqK2bYpR4wTsL0AaXzQe",
        mode: "i2v",
        prompt: "animate this frame",
        image_urls: ["https://example.com/frame.png"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value
    });

    expect(submitBody).toMatchObject({
      model: "msr_P8cN4uZxM1qWvB6LsT0Yha",
      routeKey: "msr_P8cN4uZxM1qWvB6LsT0Yha"
    });
  });

  it("submits the selected route from an aggregated video family", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "msr_111111111111111111111111",
        modelProfile: "vp_taudio_v1",
        label: "Wan 2.7",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_111111111111111111111111",
        generationTool: "wan27_video"
      },
      {
        value: "msr_222222222222222222222222",
        modelProfile: "vp_refmedia_v1",
        label: "Wan 2.7",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_222222222222222222222222",
        generationTool: "wan27_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_222222222222222222222222",
        mode: "reference",
        prompt: "follow the references",
        reference_image_urls: ["https://example.com/reference.png"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value
    });

    expect(submitBody).toMatchObject({
      model: "msr_222222222222222222222222",
      routeKey: "msr_222222222222222222222222"
    });
  });

  it("keeps neutral HappyHorse aliases distinct through their selected mode route", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "msr_111111111111111111111111",
        modelProfile: "vp_flex_v1",
        label: "HappyHorse",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_111111111111111111111111",
        generationTool: "happyhorse_video"
      },
      {
        value: "msr_222222222222222222222222",
        modelProfile: "vp_img1_v1",
        label: "HappyHorse",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_222222222222222222222222",
        generationTool: "happyhorse_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: { model: "msr_111111111111111111111111", mode: "i2v", prompt: "animate" },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value
    });

    expect(submitBody).toMatchObject({
      model: "msr_222222222222222222222222",
      routeKey: "msr_222222222222222222222222"
    });
  });

  it("normalizes stale Grok extend submissions back to regular video create payloads", () => {
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_111111111111111111111111",
        mode: "extend",
        prompt: "continue this clip",
        image_urls: ["https://example.com/frame.png"],
        task_id: "task-123",
        extend_at: 0,
        extend_times: 10
      },
      activePrimary: "video",
      selectedVideoConfig: {
        model: "msr_111111111111111111111111",
        tool: "grok_video" as const,
        modelProfile: "vp_imgref7_t2v_v1",
        videoModeModels: { t2v: "msr_111111111111111111111111", i2v: "msr_222222222222222222222222" },
        providerId: "example-gamma",
        credentialLabel: "default"
      },
      selectedVideoChoice: "msr_111111111111111111111111",
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "msr_222222222222222222222222",
      mode: "i2v",
      routeKey: "msr_222222222222222222222222"
    });
    expect("task_id" in submitBody).toBe(false);
    expect("extend_at" in submitBody).toBe(false);
    expect("extend_times" in submitBody).toBe(false);
  });

  it("submits GPT Image 2 reference-image payloads with the image-to-image model", () => {
    const [selectedImageConfig] = buildImageGenerationModelChoices([
      {
        value: "msr_111111111111111111111111",
        modelProfile: "ip_t2i_v1",
        label: "GPT Image 2",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "msr_111111111111111111111111",
        generationTool: "image_gpt_image_2"
      },
      {
        value: "msr_222222222222222222222222",
        modelProfile: "ip_i2i_v1",
        label: "GPT Image 2",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        routeKey: "msr_222222222222222222222222",
        generationTool: "image_gpt_image_2"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_111111111111111111111111",
        mode: "t2i",
        prompt: "make it cinematic",
        aspect_ratio: "16:9",
        resolution: "2K",
        image_urls: ["https://example.com/reference.png"]
      },
      activePrimary: "image",
      selectedImageConfig,
      selectedImageChoice: selectedImageConfig!.value,
      defaultImageProviderId: "example-gamma",
      defaultImageCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "msr_222222222222222222222222",
      routeKey: "msr_222222222222222222222222"
    });
  });

  it("submits public image route aliases with the image-to-image route when reference images exist", () => {
    const [selectedImageConfig] = buildImageGenerationModelChoices([
      {
        value: "msr_gpt_image_2_text",
        label: "EX-GPT Image 2（示例分组）",
        description: "",
        providerId: "",
        providerLabel: "",
        credentialLabel: "",
        routeKey: "msr_gpt_image_2_text",
        generationTool: "image_gpt_image_2",
        hideProviderLabel: true,
        respectOptionLabel: true
      },
      {
        value: "msr_gpt_image_2_image",
        label: "EX-GPT Image 2（示例分组）",
        description: "",
        providerId: "",
        providerLabel: "",
        credentialLabel: "",
        routeKey: "msr_gpt_image_2_image",
        generationTool: "image_gpt_image_2",
        hideProviderLabel: true,
        respectOptionLabel: true
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_gpt_image_2_text",
        mode: "t2i",
        prompt: "make it cinematic",
        image_urls: ["https://example.com/reference.png"]
      },
      activePrimary: "image",
      selectedImageConfig,
      selectedImageChoice: selectedImageConfig!.value
    });

    expect(submitBody).toMatchObject({
      model: "msr_gpt_image_2_image",
      routeKey: "msr_gpt_image_2_image"
    });
  });

  it("blocks GPT Image 2 reference images larger than the global image limit before submit", async () => {
    const checkedUrls: string[] = [];

    const error = await validateGptImage2ReferenceImageSizes({
      body: {
        model: "gpt-image-2",
        image_urls: ["https://example.com/ok.png", "https://example.com/too-large.png"]
      },
      maxFileSizeBytes: GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.image,
      resolveSize: async (url) => {
        checkedUrls.push(url);
        return url.includes("too-large") ? GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.image + 1 : 1024;
      }
    });

    expect(error).toContain("第 2 张参考图");
    expect(error).toContain(getGlobalUploadSizeLimitLabel("image"));
    expect(checkedUrls).toEqual(["https://example.com/ok.png", "https://example.com/too-large.png"]);
  });


  it("removes hidden batch fields from single-submit generation payloads", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_imgref7_t2v_v1",
        label: "Grok Imagine 1.5",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        isDefaultModel: true,
        generationTool: "grok_video"
      }
    ] satisfies ProviderModelOption[]);

    const payloadState = buildConfiguredDefaultPayload({
      primary: "video",
      videoTool: selectedVideoConfig!.tool,
      videoModel: selectedVideoConfig!.model,
      videoProviderId: selectedVideoConfig!.providerId,
      imageTool: "image_seedream_lite",
      imageModel: "seedream/5-lite-text-to-image",
      currentPayload: null
    });

    const submitBody = buildGenerationSubmitBody({
      body: {
        ...payloadState.payload,
        batchCount: 5,
        batch_count: 5
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect("batchCount" in submitBody).toBe(false);
    expect("batch_count" in submitBody).toBe(false);
    expect(submitBody.routeKey).toBe("video::example-gamma::default::vp_imgref7_t2v_v1");
  });

  it("normalizes grok submit bodies to Normal mode", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_imgref7_t2v_v1",
        label: "Grok Text to Video",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        isDefaultModel: true,
        generationTool: "grok_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_imgref7_t2v_v1",
        prompt: "city walk",
        mode: "t2v",
        grok_mode: "spicy",
        resolution: "480p"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody.routeKey).toBe("video::example-gamma::default::vp_imgref7_t2v_v1");
    expect(submitBody.grok_mode).toBe("normal");
    expect("grokMode" in submitBody).toBe(false);
  });

  it("normalizes Grok 7-ref submit bodies before the first submit", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_imgref7_default_v1",
        label: "Grok video 1.5-7\u56fe\u53c2\u8003",
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        generationTool: "grok_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_imgref7_default_v1",
        prompt: "@\u56fe\u72471 \u9b54\u754c\u5973\u5e1d",
        mode: "t2v",
        duration: 15,
        aspect_ratio: "2:3",
        resolution: "480p",
        grok_mode: "normal",
        image_urls: [
          "https://example.com/1.png",
          "https://example.com/2.png",
          "https://example.com/3.png",
          "https://example.com/4.png",
          "https://example.com/5.png",
          "https://example.com/6.png",
          "https://example.com/7.png",
          "https://example.com/8.png"
        ]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "vp_imgref7_default_v1",
      duration: 10,
      aspect_ratio: "16:9",
      resolution: "default",
      routeKey: "video::example-beta::default::vp_imgref7_default_v1"
    });
    expect("grok_mode" in submitBody).toBe(false);
    expect(submitBody.image_urls).toEqual([
      "https://example.com/1.png",
      "https://example.com/2.png",
      "https://example.com/3.png",
      "https://example.com/4.png",
      "https://example.com/5.png",
      "https://example.com/6.png",
      "https://example.com/7.png"
    ]);
  });

  it("infers Seedance 2 mode from whether first-last frame images are present", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_ref_v2_std",
        label: "Seedance 2.0",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        generationTool: "seedance_video"
      },
      {
        value: "vp_ref_v2_std",
        label: "Seedance 2.0 Fast",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const textModeSubmitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_ref_v2_std",
        prompt: "follow the supplied soundtrack",
        image_urls: [],
        reference_audio_urls: ["https://example.com/ref-audio.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    const imageModeSubmitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_ref_v2_std",
        seedance_reference_mode: "frames",
        prompt: "match the first frame and keep the motion tight",
        image_urls: ["https://example.com/first.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(textModeSubmitBody.mode).toBe("t2v");
    expect(textModeSubmitBody.routeKey).toBe("video::example-gamma::default::vp_ref_v2_std");
    expect(imageModeSubmitBody.mode).toBe("i2v");
    expect(imageModeSubmitBody.routeKey).toBe("video::example-gamma::default::vp_ref_v2_std");
  });

  it("respects the selected Seedance 2 reference mode when cleaning submit payloads", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_ref_v2_std",
        label: "Seedance 2.0",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const multimodalSubmitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_ref_v2_std",
        seedance_reference_mode: "multimodal",
        image_urls: ["https://example.com/first.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    const framesSubmitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_ref_v2_std",
        seedance_reference_mode: "frames",
        image_urls: ["https://example.com/first.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(multimodalSubmitBody.mode).toBe("t2v");
    expect(multimodalSubmitBody.image_urls).toEqual([]);
    expect(multimodalSubmitBody.reference_video_urls).toEqual([]);
    expect("seedance_reference_mode" in multimodalSubmitBody).toBe(false);

    expect(framesSubmitBody.mode).toBe("i2v");
    expect(framesSubmitBody.reference_video_urls).toEqual([]);
    expect("seedance_reference_mode" in framesSubmitBody).toBe(false);
  });

  it("hides reference videos for Seedance 2 Mini submit payloads", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_ref_v2_std",
        label: "Seedance 2.0 Mini",
        description: "",
        providerId: "example-gamma",
        providerLabel: "Example Gamma",
        credentialLabel: "default",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_ref_v2_std",
        seedance_reference_mode: "multimodal",
        reference_image_urls: ["https://example.com/ref-image.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"],
        reference_audio_urls: ["https://example.com/ref-audio.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-gamma",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "vp_ref_v2_std",
      mode: "t2v",
      reference_image_urls: ["https://example.com/ref-image.png"],
      reference_video_urls: [],
      reference_audio_urls: ["https://example.com/ref-audio.mp3"]
    });
    expect("seedance_reference_mode" in submitBody).toBe(false);
  });

  it("uses a public Seedance parameter profile when cleaning aliased submit payloads", () => {
    const selectedVideoConfig = {
      value: "msr_public_seedance",
      label: "Example Video",
      model: "msr_public_seedance",
      modelProfile: "vp_ref_v2_std",
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_seedance",
      tool: "seedance_video" as const
    };

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_seedance",
        seedance_reference_mode: "multimodal",
        image_urls: ["https://example.com/first.png"],
        reference_image_urls: ["https://example.com/ref-image.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"],
        reference_audio_urls: ["https://example.com/ref-audio.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.value
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_seedance",
      mode: "t2v",
      routeKey: "msr_public_seedance",
      image_urls: [],
      reference_image_urls: ["https://example.com/ref-image.png"],
      reference_audio_urls: ["https://example.com/ref-audio.mp3"]
    });
    expect(submitBody.reference_video_urls).toEqual([]);
    expect("seedance_reference_mode" in submitBody).toBe(false);
  });

  it("uses the public fixed-duration profile when cleaning an aliased submit payload", () => {
    const geminiSubmitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_gemini_omni",
        duration: 99
      },
      activePrimary: "video",
      selectedVideoConfig: {
        model: "msr_public_gemini_omni",
        modelProfile: "vp_fixed10_v1",
        providerId: "",
        credentialLabel: "",
        routeKey: "msr_public_gemini_omni",
        tool: "gemini_omni_video" as const
      },
      selectedVideoChoice: "msr_public_gemini_omni"
    });
    expect(geminiSubmitBody).toMatchObject({
      model: "msr_public_gemini_omni",
      duration: 10,
      routeKey: "msr_public_gemini_omni"
    });
  });

  it("keeps public full-reference profile references in submit payloads", () => {
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_reference_standard",
        seedance_reference_mode: "multimodal",
        reference_image_urls: ["https://example.com/ref-image.png"],
        reference_video_urls: ["https://example.com/ref-video.mp4"],
        reference_audio_urls: ["https://example.com/ref-audio.mp3"],
        resolution: "1080p"
      },
      activePrimary: "video",
      selectedVideoConfig: {
        model: "msr_public_reference_standard",
        modelProfile: "vp_ia9_multires_5ratio_v1",
        providerId: "",
        credentialLabel: "",
        routeKey: "msr_public_reference_standard",
        tool: "seedance_video" as const
      },
      selectedVideoChoice: "msr_public_reference_standard"
    });

    expect(submitBody.mode).toBe("t2v");
    expect(submitBody.reference_image_urls).toEqual(["https://example.com/ref-image.png"]);
    expect(submitBody.reference_video_urls).toEqual(["https://example.com/ref-video.mp4"]);
    expect(submitBody.reference_audio_urls).toEqual(["https://example.com/ref-audio.mp3"]);
    expect(submitBody.routeKey).toBe("msr_public_reference_standard");
    expect(submitBody.resolution).toBe("1080p");
    expect("seedance_reference_mode" in submitBody).toBe(false);
  });

  it("uses the selected Seedance 2 model instead of stale Seedance 1.5 payload leftovers", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "video-reference-demo",
        label: "video-reference-demo",
        description: "",
        providerId: "example-alpha",
        providerLabel: "Example Alpha",
        credentialLabel: "default",
        modelProfile: "vp_ia9_multires_5ratio_v1",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "@图片1 @图片2 两位女帝大战",
        reference_image_urls: [
          "https://example.com/queen-a.png",
          "https://example.com/queen-b.png"
        ],
        reference_video_urls: ["https://example.com/stale-video.mp4"],
        reference_audio_urls: [],
        resolution: "720p"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-alpha",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody.model).toBe("video-reference-demo");
    expect(submitBody.mode).toBe("t2v");
    expect(submitBody.reference_image_urls).toEqual([
      "https://example.com/queen-a.png",
      "https://example.com/queen-b.png"
    ]);
    expect(submitBody.reference_video_urls).toEqual(["https://example.com/stale-video.mp4"]);
    expect(submitBody.routeKey).toBe("video::example-alpha::default::video-reference-demo");
    expect(submitBody.resolution).toBe("720p");
  });

  it("uses the selected SD2 model instead of stale Seedance 1.5 payload leftovers", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_mm9_720_5_15_v1",
        label: "Video 9-Image 5-15s",
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        routeKey: "video::example-beta::default::vp_mm9_720_5_15_v1",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep prompt",
        duration: 12,
        aspect_ratio: "9:16",
        resolution: "480p",
        fixed_lens: "false",
        generate_audio: "false",
        return_last_frame: false,
        web_search: false,
        reference_audio_urls: [
          "https://example.com/ref-1.mp3",
          "https://example.com/ref-2.mp3"
        ]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "vp_mm9_720_5_15_v1",
      prompt: "keep prompt",
      duration: 12,
      aspect_ratio: "9:16",
      resolution: "720p",
      routeKey: "video::example-beta::default::vp_mm9_720_5_15_v1"
    });
    expect("fixed_lens" in submitBody).toBe(false);
    expect("generate_audio" in submitBody).toBe(false);
    expect("return_last_frame" in submitBody).toBe(false);
    expect("web_search" in submitBody).toBe(false);
    expect("seedance_reference_mode" in submitBody).toBe(false);
    expect(submitBody.reference_audio_urls).toEqual([
      "https://example.com/ref-1.mp3",
      "https://example.com/ref-2.mp3"
    ]);
  });

  it("normalizes fixed-resolution to its 720p full-media capability", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_mm9_720_v1",
        label: "Video 9-Image 720p",
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        routeKey: "video::example-beta::default::vp_mm9_720_v1",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "stale-model",
        mode: "t2v",
        prompt: "video prompt",
        duration: 4,
        aspect_ratio: "1:1",
        resolution: "1080p",
        reference_image_urls: Array.from({ length: 10 }, (_item, index) => `image-${index + 1}`),
        reference_video_urls: Array.from({ length: 4 }, (_item, index) => `video-${index + 1}`),
        reference_audio_urls: Array.from({ length: 4 }, (_item, index) => `audio-${index + 1}`)
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model: "vp_mm9_720_v1",
      prompt: "video prompt",
      duration: 4,
      aspect_ratio: "1:1",
      resolution: "720p",
      routeKey: "video::example-beta::default::vp_mm9_720_v1"
    });
    expect(submitBody.reference_image_urls).toHaveLength(9);
    expect(submitBody.reference_video_urls).toHaveLength(3);
    expect(submitBody.reference_audio_urls).toHaveLength(3);
  });

  it.each([
    ["vp_mm4_720_v1", "Video 4-Image", 4],
    ["vp_mm4_720_10_15_v1", "Video 4-Image 10-15s", 10]
  ])("submits four-image model %s with 4/3/1 reference limits", (model, label, duration) => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: model,
        label,
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        routeKey: `video::example-beta::default::${model}`,
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);
    const images = Array.from(
      { length: 5 },
      (_item, index) => `https://example.com/four-${index + 1}.png`
    );
    const videos = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/four-${index + 1}.mp4`
    );
    const audios = [
      "https://example.com/four-1.mp3",
      "https://example.com/four-2.mp3"
    ];

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep four image references",
        duration,
        aspect_ratio: "1:1",
        resolution: "1080p",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model,
      duration,
      aspect_ratio: "1:1",
      resolution: "720p",
      routeKey: `video::example-beta::default::${model}`
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 4));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 1));
    expect("seedance_reference_mode" in submitBody).toBe(false);
  });

  it("submits the 720p model with 9/3/3 references", () => {
    const model = "vp_mm9_720_v1";
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: model,
        label: "Video 9-Image 720p",
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        routeKey: `video::example-beta::default::${model}`,
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/nine-${index + 1}.png`);
    const videos = Array.from({ length: 4 }, (_item, index) => `https://example.com/nine-${index + 1}.mp4`);
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/nine-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "vp_legacy_frames_v1",
        prompt: "keep all supported references",
        duration: 4,
        aspect_ratio: "9:16",
        resolution: "1080p",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody).toMatchObject({
      model,
      duration: 4,
      aspect_ratio: "9:16",
      resolution: "720p",
      routeKey: `video::example-beta::default::${model}`
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("submits the public fixed-duration-range profile with 9/3/3 references and fixed 720p", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_full_720",
      model: "msr_public_full_720",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_720_10_15_v1"
    };
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/media-${index + 1}.png`);
    const videos = Array.from({ length: 4 }, (_item, index) => `https://example.com/media-${index + 1}.mp4`);
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/media-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_full_720",
        prompt: "mixed media references",
        duration: 12,
        aspect_ratio: "1:1",
        resolution: "1080p",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_full_720",
      duration: 12,
      aspect_ratio: "1:1",
      resolution: "720p",
      routeKey: "msr_public_full_720"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("removes unsupported 4k from the public 9-image full profile", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_nine_images",
      model: "msr_public_nine_images",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_full_v1"
    };

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_nine_images",
        prompt: "full references",
        duration: 15,
        aspect_ratio: "21:9",
        resolution: "4k"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_nine_images",
      duration: 15,
      aspect_ratio: "21:9",
      resolution: "720p",
      routeKey: "msr_public_nine_images"
    });
  });

  it("submits the public image-and-audio profile without video references", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_images_audio",
      model: "msr_public_images_audio",
      tool: "seedance_video" as const,
      modelProfile: "vp_ia9_multires_v1"
    };
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/image-audio-${index + 1}.png`);
    const videos = ["https://example.com/unsupported.mp4"];
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/image-audio-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_images_audio",
        prompt: "image and audio references",
        duration: 15,
        aspect_ratio: "adaptive",
        resolution: "4k",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_images_audio",
      duration: 15,
      aspect_ratio: "adaptive",
      resolution: "4k",
      routeKey: "msr_public_images_audio"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual([]);
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("submits the multi-resolution profile with wide multi-resolution fields and video references", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_reference_standard",
      model: "msr_public_reference_standard",
      tool: "seedance_video" as const,
      modelProfile: "vp_ia9_multires_5ratio_v1"
    };
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_reference_standard",
        prompt: "domestic Seedance",
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "480p",
        reference_image_urls: ["https://example.com/ref.png"],
        reference_video_urls: ["https://example.com/reference.mp4"],
        reference_audio_urls: ["https://example.com/ref.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_reference_standard",
      duration: 15,
      aspect_ratio: "3:4",
      resolution: "480p",
      routeKey: "msr_public_reference_standard"
    });
    expect(submitBody.reference_image_urls).toEqual(["https://example.com/ref.png"]);
    expect(submitBody.reference_video_urls).toEqual(["https://example.com/reference.mp4"]);
    expect(submitBody.reference_audio_urls).toEqual(["https://example.com/ref.mp3"]);
  });

  it("submits Seedance 2.0 Fast with only 480p or 720p", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_reference_fast",
      model: "msr_public_reference_fast",
      tool: "seedance_video" as const,
      modelProfile: "vp_ia9_dualres_5ratio_v1"
    };
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_reference_fast",
        prompt: "fast domestic Seedance",
        duration: 4,
        aspect_ratio: "16:9",
        resolution: "1080p",
        reference_image_urls: ["https://example.com/ref.png"],
        reference_video_urls: ["https://example.com/reference.mp4"],
        reference_audio_urls: ["https://example.com/ref.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_reference_fast",
      duration: 4,
      aspect_ratio: "16:9",
      resolution: "480p",
      routeKey: "msr_public_reference_fast"
    });
    expect(submitBody.reference_image_urls).toEqual(["https://example.com/ref.png"]);
    expect(submitBody.reference_video_urls).toEqual(["https://example.com/reference.mp4"]);
    expect(submitBody.reference_audio_urls).toEqual(["https://example.com/ref.mp3"]);
  });

  it("submits HappyHorse 1.1 reference mode with nine images", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_unified_video",
      model: "msr_public_unified_video",
      tool: "happyhorse_video" as const,
      modelProfile: "vp_hh_all_wide_v1"
    };
    const images = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/happyhorse-${index + 1}.png`
    );
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_unified_video",
        prompt: "reference product video",
        mode: "reference",
        duration: 15,
        aspect_ratio: "21:9",
        resolution: "1080p",
        image_urls: ["https://example.com/stale-first-frame.png"],
        reference_image_urls: images
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_unified_video",
      mode: "reference",
      duration: 15,
      aspect_ratio: "21:9",
      resolution: "1080p",
      routeKey: "msr_public_unified_video"
    });
    expect(submitBody.image_urls).toEqual([]);
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
  });

  it("submits HappyHorse 1.1 first-last-frame mode with two ordered images", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_unified_video",
      model: "msr_public_unified_video",
      tool: "happyhorse_video" as const,
      modelProfile: "vp_hh_all_wide_v1"
    };
    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_unified_video",
        prompt: "animate between two frames",
        mode: "first-last-frame",
        duration: 4,
        aspect_ratio: "16:9",
        resolution: "720p",
        image_urls: [
          "https://example.com/first.png",
          "https://example.com/last.png",
          "https://example.com/extra.png"
        ],
        reference_image_urls: ["https://example.com/stale-reference.png"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_unified_video",
      mode: "first-last-frame",
      duration: 4,
      resolution: "720p"
    });
    expect(submitBody.image_urls).toEqual([
      "https://example.com/first.png",
      "https://example.com/last.png"
    ]);
    expect(submitBody.reference_image_urls).toEqual([]);
    expect("aspect_ratio" in submitBody).toBe(false);
  });

  it("submits the public full-media profile with multiple resolutions", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_full_multi",
      model: "msr_public_full_multi",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_multires_wide_v1"
    };
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/multi-resolution-${index + 1}.png`);
    const videos = Array.from({ length: 4 }, (_item, index) => `https://example.com/multi-resolution-${index + 1}.mp4`);
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/multi-resolution-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_full_multi",
        prompt: "stylized character with full references",
        duration: 15,
        aspect_ratio: "3:4",
        resolution: "4k",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_full_multi",
      duration: 15,
      aspect_ratio: "3:4",
      resolution: "480p",
      routeKey: "msr_public_full_multi"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("submits the public full-media profile with dual resolutions", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_full_dual",
      model: "msr_public_full_dual",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_dualres_wide_v1"
    };
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/dual-resolution-${index + 1}.png`);
    const videos = Array.from({ length: 4 }, (_item, index) => `https://example.com/dual-resolution-${index + 1}.mp4`);
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/dual-resolution-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_full_dual",
        prompt: "stylized face with full references",
        duration: 12,
        aspect_ratio: "4:3",
        resolution: "4k",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_full_dual",
      duration: 12,
      aspect_ratio: "4:3",
      resolution: "720p",
      routeKey: "msr_public_full_dual"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("submits the public image-and-audio profile with 30 images and 10 audios", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_thirty_audio",
      model: "msr_public_thirty_audio",
      tool: "seedance_video" as const,
      modelProfile: "vp_ia30_dualres_4_30_wide_v1"
    };
    const images = Array.from({ length: 31 }, (_item, index) => `https://example.com/thirty-${index + 1}.png`);
    const videos = ["https://example.com/stale-1.mp4", "https://example.com/stale-2.mp4"];
    const audios = Array.from({ length: 11 }, (_item, index) => `https://example.com/thirty-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_thirty_audio",
        prompt: "image and audio transfer",
        duration: 30,
        aspect_ratio: "21:9",
        resolution: "1080p",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_thirty_audio",
      duration: 30,
      aspect_ratio: "21:9",
      resolution: "480p",
      routeKey: "msr_public_thirty_audio"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 30));
    expect(submitBody.reference_video_urls).toEqual([]);
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 10));
  });

  it("submits the public 30-image full-media profile with 30/10/10 references", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_thirty_full",
      model: "msr_public_thirty_full",
      tool: "seedance_video" as const,
      modelProfile: "vp_i30_v10_a10_trires_4_29_wide_v1"
    };
    const images = Array.from({ length: 31 }, (_item, index) => `https://example.com/full-media-${index + 1}.png`);
    const videos = Array.from({ length: 11 }, (_item, index) => `https://example.com/full-media-${index + 1}.mp4`);
    const audios = Array.from({ length: 11 }, (_item, index) => `https://example.com/full-media-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_thirty_full",
        prompt: "full-media transfer",
        duration: 29,
        aspect_ratio: "3:4",
        resolution: "4k",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_thirty_full",
      duration: 29,
      aspect_ratio: "3:4",
      resolution: "480p",
      routeKey: "msr_public_thirty_full"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 30));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 10));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 10));
  });

  it("submits the independent public Hailuo H3 2K profile with 9/3/3 references", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_fixed_2k",
      model: "msr_public_fixed_2k",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_fixed2k_4_15_wide_v1"
    };
    const images = Array.from({ length: 10 }, (_item, index) => `https://example.com/hailuo-h3-${index + 1}.png`);
    const videos = Array.from({ length: 4 }, (_item, index) => `https://example.com/hailuo-h3-${index + 1}.mp4`);
    const audios = Array.from({ length: 4 }, (_item, index) => `https://example.com/hailuo-h3-${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_fixed_2k",
        prompt: "new Hailuo H3 transfer",
        duration: 15,
        aspect_ratio: "21:9",
        resolution: "1080P",
        reference_image_urls: images,
        reference_video_urls: videos,
        reference_audio_urls: audios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model,
      defaultVideoProviderId: "",
      defaultVideoCredentialLabel: ""
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_fixed_2k",
      duration: 15,
      aspect_ratio: "21:9",
      resolution: "2k",
      routeKey: "msr_public_fixed_2k"
    });
    expect(submitBody.reference_image_urls).toEqual(images.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(videos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(audios.slice(0, 3));
  });

  it("uses a public SD2 profile without exposing the real model in submit rules", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_full_720_short",
      model: "msr_public_full_720_short",
      tool: "seedance_video" as const,
      modelProfile: "vp_mm9_720_5_15_v1"
    };

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_full_720_short",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep prompt",
        duration: 12,
        aspect_ratio: "9:16",
        resolution: "480p",
        fixed_lens: "false",
        generate_audio: "false",
        return_last_frame: false,
        web_search: false
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_full_720_short",
      prompt: "keep prompt",
      duration: 12,
      aspect_ratio: "9:16",
      resolution: "720p",
      routeKey: "msr_public_full_720_short"
    });
    expect("fixed_lens" in submitBody).toBe(false);
    expect("generate_audio" in submitBody).toBe(false);
    expect("return_last_frame" in submitBody).toBe(false);
    expect("web_search" in submitBody).toBe(false);
    expect("seedance_reference_mode" in submitBody).toBe(false);
  });

  it("submits the updated fast model as 5-15-second image-only video", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_images_fast",
      model: "msr_public_images_fast",
      tool: "seedance_video" as const,
      modelProfile: "vp_img9_720_5_15_v1"
    };
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/fast-${index + 1}.png`
    );

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_images_fast",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep prompt",
        duration: 5,
        aspect_ratio: "1:1",
        resolution: "1080p",
        reference_image_urls: referenceImages,
        reference_video_urls: ["https://example.com/ref.mp4"],
        reference_audio_urls: ["https://example.com/ref.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_images_fast",
      duration: 5,
      aspect_ratio: "1:1",
      resolution: "720p",
      routeKey: "msr_public_images_fast"
    });
    expect(submitBody.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual([]);
    expect(submitBody.reference_audio_urls).toEqual([]);
  });

  it.each([
    ["vp_mm9_multires_v1", "1080p", "1080p"],
    ["vp_mm9_720_v1", "1080p", "720p"]
  ])("submits new public profile %s with nine-image full media limits", (modelProfile, inputResolution, expectedResolution) => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_full_media",
      model: "msr_public_full_media",
      tool: "seedance_video" as const,
      modelProfile
    };
    const referenceImages = Array.from({ length: 10 }, (_item, index) => `https://example.com/${index + 1}.png`);
    const referenceVideos = Array.from({ length: 4 }, (_item, index) => `https://example.com/${index + 1}.mp4`);
    const referenceAudios = Array.from({ length: 4 }, (_item, index) => `https://example.com/${index + 1}.mp3`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_full_media",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep prompt",
        duration: 4,
        aspect_ratio: "1:1",
        resolution: inputResolution,
        reference_image_urls: referenceImages,
        reference_video_urls: referenceVideos,
        reference_audio_urls: referenceAudios
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_full_media",
      duration: 4,
      aspect_ratio: "1:1",
      resolution: expectedResolution,
      routeKey: "msr_public_full_media"
    });
    expect(submitBody.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual(referenceVideos.slice(0, 3));
    expect(submitBody.reference_audio_urls).toEqual(referenceAudios.slice(0, 3));
  });

  it("submits the public image-only profile without audio or video", () => {
    const selectedVideoConfig = {
      providerId: "",
      credentialLabel: "",
      routeKey: "msr_public_images_only",
      model: "msr_public_images_only",
      tool: "seedance_video" as const,
      modelProfile: "vp_img9_720_5_15_v1"
    };
    const referenceImages = Array.from({ length: 10 }, (_item, index) => `https://example.com/${index + 1}.png`);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "msr_public_images_only",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "keep prompt",
        duration: 5,
        aspect_ratio: "1:1",
        resolution: "1080p",
        reference_image_urls: referenceImages,
        reference_video_urls: ["https://example.com/ref.mp4"],
        referenceVideos: ["https://example.com/ref-alias.mp4"],
        reference_audio_urls: ["https://example.com/ref.mp3"],
        referenceAudios: ["https://example.com/ref-alias.mp3"]
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig.model
    });

    expect(submitBody).toMatchObject({
      model: "msr_public_images_only",
      duration: 5,
      aspect_ratio: "1:1",
      resolution: "720p",
      routeKey: "msr_public_images_only"
    });
    expect(submitBody.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(submitBody.reference_video_urls).toEqual([]);
    expect(submitBody.referenceVideos).toEqual([]);
    expect(submitBody.reference_audio_urls).toEqual([]);
    expect(submitBody.referenceAudios).toEqual([]);
  });

  it("uses the selected video model instead of stale values from another channel", () => {
    const [selectedVideoConfig] = buildVideoGenerationModelChoices([
      {
        value: "vp_ia9_multires_v1",
        label: "vp_ia9_multires_v1",
        description: "",
        providerId: "example-beta",
        providerLabel: "Example Beta",
        credentialLabel: "default",
        modelProfile: "vp_ia9_multires_v1",
        generationTool: "seedance_video"
      }
    ] satisfies ProviderModelOption[]);

    const submitBody = buildGenerationSubmitBody({
      body: {
        model: "video-reference-demo",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        prompt: "@图片1 @图片2 @图片3 @图片4 产品展示",
        reference_image_urls: [
          "https://example.com/1.png",
          "https://example.com/2.png",
          "https://example.com/3.png",
          "https://example.com/4.png"
        ],
        reference_video_urls: [],
        reference_audio_urls: [],
        resolution: "720p"
      },
      activePrimary: "video",
      selectedVideoConfig,
      selectedVideoChoice: selectedVideoConfig!.value,
      defaultVideoProviderId: "example-beta",
      defaultVideoCredentialLabel: "default"
    });

    expect(submitBody.model).toBe("vp_ia9_multires_v1");
    expect(submitBody.reference_image_urls).toEqual([
      "https://example.com/1.png",
      "https://example.com/2.png",
      "https://example.com/3.png",
      "https://example.com/4.png"
    ]);
    expect(submitBody.reference_video_urls).toEqual([]);
    expect(submitBody.routeKey).toBe("video::example-beta::default::vp_ia9_multires_v1");
    expect(submitBody.resolution).toBe("720p");
  });

});
