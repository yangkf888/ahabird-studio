import { describe, expect, it } from "vitest";

import {
  composeConfiguredVideoPayload as buildVideoPayloadWithPromptAndReferences,
  readConfiguredVideoReferencePolicy
} from "./configured-video-payload";

const getVideoReferenceImageLimit = (input: Parameters<typeof readConfiguredVideoReferencePolicy>[0]) =>
  readConfiguredVideoReferencePolicy(input).imageLimit;

describe("video payload reference handling", () => {
  it("uses a public Seedance parameter profile when applying references to aliased payloads", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/ref-${index + 1}.png`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "seedance_video",
        payload: {
          model: "msr_public_seedance",
          mode: "t2v",
          seedance_reference_mode: "multimodal"
        },
        modelProfile: "vp_ref_v2_std"
      })
    ).toBe(9);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_seedance",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_ref_v2_std",
      prompt: "use public profile references",
      referenceImages,
      referenceVideoUrls: ["https://example.com/ref.mp4"],
      referenceAudioUrls: ["https://example.com/ref.mp3"]
    });

    expect(payload.model).toBe("msr_public_seedance");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([]);
    expect(payload.reference_audio_urls).toEqual(["https://example.com/ref.mp3"]);
  });

  it("keeps nine images, three videos, and three audios for the public 720p profile", () => {
    const referenceImages = Array.from(
      { length: 6 },
      (_item, index) => `https://example.com/ref-${index + 1}.png`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_full_720_short",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_720_5_15_v1",
      prompt: "use all reference types",
      referenceImages,
      referenceVideoUrls: [
        "https://example.com/ref-1.mp4",
        "https://example.com/ref-2.mp4",
        "https://example.com/ref-3.mp4",
        "https://example.com/ref-4.mp4"
      ],
      referenceAudioUrls: [
        "https://example.com/ref-1.mp3",
        "https://example.com/ref-2.mp3",
        "https://example.com/ref-3.mp3"
      ]
    });

    expect(payload.model).toBe("msr_public_full_720_short");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([
      "https://example.com/ref-1.mp4",
      "https://example.com/ref-2.mp4",
      "https://example.com/ref-3.mp4"
    ]);
    expect(payload.reference_audio_urls).toEqual([
      "https://example.com/ref-1.mp3",
      "https://example.com/ref-2.mp3",
      "https://example.com/ref-3.mp3"
    ]);
  });

  it("keeps 9/3/3 references for the direct fixed-resolution model", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/fixed-${index + 1}.png`
    );
    const referenceVideoUrls = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/fixed-${index + 1}.mp4`
    );
    const referenceAudioUrls = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/fixed-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "vp_mm9_720_v1",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      prompt: "use fixed-resolution references",
      referenceImages,
      referenceVideoUrls,
      referenceAudioUrls
    });

    expect(payload.model).toBe("vp_mm9_720_v1");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual(referenceVideoUrls.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(referenceAudioUrls.slice(0, 3));
  });

  it("keeps 9/3/3 references for the public fixed-duration-range profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/fixed-duration-range-${index + 1}.png`
    );
    const referenceVideoUrls = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/fixed-duration-range-${index + 1}.mp4`
    );
    const referenceAudioUrls = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/fixed-duration-range-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_full_720",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_720_10_15_v1",
      prompt: "use mixed media references",
      referenceImages,
      referenceVideoUrls,
      referenceAudioUrls
    });

    expect(payload.model).toBe("msr_public_full_720");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual(referenceVideoUrls.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(referenceAudioUrls.slice(0, 3));
  });

  it("keeps nine images and clears unsupported media for the public image-only profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/image-${index + 1}.png`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_images_only",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        referenceVideos: ["https://example.com/stale-video.mp4"],
        referenceAudios: ["https://example.com/stale-audio.mp3"]
      },
      targetTool: "seedance_video",
      modelProfile: "vp_img9_720_5_15_v1",
      prompt: "use image references only",
      referenceImages,
      referenceVideoUrls: ["https://example.com/ref.mp4"],
      referenceAudioUrls: ["https://example.com/ref.mp3"]
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([]);
    expect(payload.reference_audio_urls).toEqual([]);
    expect("referenceVideos" in payload).toBe(false);
    expect("referenceAudios" in payload).toBe(false);
  });

  it("keeps nine images and clears unsupported media for the updated fast profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/fast-${index + 1}.png`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_images_fast",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        referenceVideos: ["https://example.com/stale-video.mp4"],
        referenceAudios: ["https://example.com/stale-audio.mp3"]
      },
      targetTool: "seedance_video",
      modelProfile: "vp_img9_720_5_15_v1",
      prompt: "use image references only",
      referenceImages,
      referenceVideoUrls: ["https://example.com/ref.mp4"],
      referenceAudioUrls: ["https://example.com/ref.mp3"]
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([]);
    expect(payload.reference_audio_urls).toEqual([]);
    expect("referenceVideos" in payload).toBe(false);
    expect("referenceAudios" in payload).toBe(false);
  });

  it("keeps images and audios while clearing videos for the public image-and-audio profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/image-audio-${index + 1}.png`
    );
    const referenceAudios = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/image-audio-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_images_audio",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        referenceVideos: ["https://example.com/stale-video.mp4"]
      },
      targetTool: "seedance_video",
      modelProfile: "vp_ia9_multires_v1",
      prompt: "use image and audio references",
      referenceImages,
      referenceVideoUrls: ["https://example.com/ref.mp4"],
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([]);
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 3));
    expect("referenceVideos" in payload).toBe(false);
  });

  it("keeps all supported references for the multi-resolution profile", () => {
    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_reference_standard",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_ia9_multires_5ratio_v1",
      prompt: "use SD2 library references",
      referenceImages: ["https://example.com/ref.png"],
      referenceVideoUrls: ["https://example.com/reference.mp4"],
      referenceAudioUrls: ["https://example.com/ref.mp3"]
    });

    expect(payload.reference_image_urls).toEqual(["https://example.com/ref.png"]);
    expect(payload.reference_video_urls).toEqual(["https://example.com/reference.mp4"]);
    expect(payload.reference_audio_urls).toEqual(["https://example.com/ref.mp3"]);
  });

  it("keeps full media references for the public multi-resolution profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/multi-resolution-${index + 1}.png`
    );
    const referenceVideos = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/multi-resolution-${index + 1}.mp4`
    );
    const referenceAudios = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/multi-resolution-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_full_multi",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_multires_wide_v1",
      prompt: "use every supported reference",
      referenceImages,
      referenceVideoUrls: referenceVideos,
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual(referenceVideos.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 3));
  });

  it("keeps full media references for the public dual-resolution profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/dual-resolution-${index + 1}.png`
    );
    const referenceVideos = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/dual-resolution-${index + 1}.mp4`
    );
    const referenceAudios = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/dual-resolution-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_full_dual",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_dualres_wide_v1",
      prompt: "use every supported reference",
      referenceImages,
      referenceVideoUrls: referenceVideos,
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual(referenceVideos.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 3));
  });

  it("keeps 30 images and 10 audios while clearing videos for the public SD2.5 profile", () => {
    const referenceImages = Array.from(
      { length: 31 },
      (_item, index) => `https://example.com/thirty-${index + 1}.png`
    );
    const referenceAudios = Array.from(
      { length: 11 },
      (_item, index) => `https://example.com/thirty-${index + 1}.mp3`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "seedance_video",
        payload: {
          model: "msr_public_thirty_audio",
          mode: "t2v",
          seedance_reference_mode: "multimodal"
        },
        modelProfile: "vp_ia30_dualres_4_30_wide_v1"
      })
    ).toBe(30);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_thirty_audio",
        mode: "t2v",
        seedance_reference_mode: "multimodal",
        referenceVideos: ["https://example.com/stale.mp4"]
      },
      targetTool: "seedance_video",
      modelProfile: "vp_ia30_dualres_4_30_wide_v1",
      prompt: "use every supported reference",
      referenceImages,
      referenceVideoUrls: ["https://example.com/reference.mp4"],
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 30));
    expect(payload.reference_video_urls).toEqual([]);
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 10));
    expect("referenceVideos" in payload).toBe(false);
  });

  it("keeps 30 images, 10 videos, and 10 audios for the public 30-image full-media profile", () => {
    const referenceImages = Array.from(
      { length: 31 },
      (_item, index) => `https://example.com/full-media-${index + 1}.png`
    );
    const referenceVideos = Array.from(
      { length: 11 },
      (_item, index) => `https://example.com/full-media-${index + 1}.mp4`
    );
    const referenceAudios = Array.from(
      { length: 11 },
      (_item, index) => `https://example.com/full-media-${index + 1}.mp3`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "seedance_video",
        payload: {
          model: "msr_public_thirty_full",
          mode: "t2v",
          seedance_reference_mode: "multimodal"
        },
        modelProfile: "vp_i30_v10_a10_trires_4_29_wide_v1"
      })
    ).toBe(30);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_thirty_full",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_i30_v10_a10_trires_4_29_wide_v1",
      prompt: "use every supported reference",
      referenceImages,
      referenceVideoUrls: referenceVideos,
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 30));
    expect(payload.reference_video_urls).toEqual(referenceVideos.slice(0, 10));
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 10));
  });

  it("keeps 9/3/3 references for the independent public Hailuo H3 2K profile", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/hailuo-h3-${index + 1}.png`
    );
    const referenceVideos = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/hailuo-h3-${index + 1}.mp4`
    );
    const referenceAudios = Array.from(
      { length: 4 },
      (_item, index) => `https://example.com/hailuo-h3-${index + 1}.mp3`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_fixed_2k",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_fixed2k_4_15_wide_v1",
      prompt: "use the new Hailuo H3 references",
      referenceImages,
      referenceVideoUrls: referenceVideos,
      referenceAudioUrls: referenceAudios
    });

    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual(referenceVideos.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(referenceAudios.slice(0, 3));
  });

  it("uses a public H3 full-reference fixed-2k profile when applying references", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/ref-${index + 1}.png`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "seedance_video",
        payload: {
          model: "msr_public_full_2k",
          mode: "t2v",
          seedance_reference_mode: "multimodal"
        },
        modelProfile: "vp_mm9_fixed2k_4_15_wide_v1"
      })
    ).toBe(9);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_full_2k",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_fixed2k_4_15_wide_v1",
      prompt: "use public H3 references",
      referenceImages,
      referenceVideoUrls: [
        "https://example.com/ref-1.mp4",
        "https://example.com/ref-2.mp4",
        "https://example.com/ref-3.mp4",
        "https://example.com/ref-4.mp4"
      ],
      referenceAudioUrls: [
        "https://example.com/ref-1.mp3",
        "https://example.com/ref-2.mp3",
        "https://example.com/ref-3.mp3",
        "https://example.com/ref-4.mp3"
      ]
    });

    expect(payload.model).toBe("msr_public_full_2k");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([
      "https://example.com/ref-1.mp4",
      "https://example.com/ref-2.mp4",
      "https://example.com/ref-3.mp4"
    ]);
    expect(payload.reference_audio_urls).toEqual([
      "https://example.com/ref-1.mp3",
      "https://example.com/ref-2.mp3",
      "https://example.com/ref-3.mp3"
    ]);
  });

  it("uses a public Mini full-reference profile when applying references", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/ref-${index + 1}.png`
    );

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_compact_video",
        mode: "t2v",
        seedance_reference_mode: "multimodal"
      },
      targetTool: "seedance_video",
      modelProfile: "vp_mm9_dualres_5ratio_v1",
      prompt: "use public Mini references",
      referenceImages,
      referenceVideoUrls: [
        "https://example.com/ref-1.mp4",
        "https://example.com/ref-2.mp4",
        "https://example.com/ref-3.mp4",
        "https://example.com/ref-4.mp4"
      ],
      referenceAudioUrls: [
        "https://example.com/ref-1.mp3",
        "https://example.com/ref-2.mp3",
        "https://example.com/ref-3.mp3",
        "https://example.com/ref-4.mp3"
      ]
    });

    expect(payload.model).toBe("msr_public_compact_video");
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
    expect(payload.reference_video_urls).toEqual([
      "https://example.com/ref-1.mp4",
      "https://example.com/ref-2.mp4",
      "https://example.com/ref-3.mp4"
    ]);
    expect(payload.reference_audio_urls).toEqual([
      "https://example.com/ref-1.mp3",
      "https://example.com/ref-2.mp3",
      "https://example.com/ref-3.mp3"
    ]);
  });

  it("uses a public HappyHorse reference profile when applying references to aliased payloads", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/product-${index + 1}.png`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "happyhorse_video",
        payload: {
          model: "msr_public_happyhorse_reference",
          mode: "t2v",
          reference_image_urls: []
        },
        modelProfile: "vp_refpack_v1"
      })
    ).toBe(9);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_happyhorse_reference",
        mode: "t2v",
        image_urls: ["https://example.com/old-frame.png"]
      },
      targetTool: "happyhorse_video",
      modelProfile: "vp_refpack_v1",
      prompt: "use all product references",
      referenceImages
    });

    expect(payload.model).toBe("msr_public_happyhorse_reference");
    expect(payload.mode).toBe("t2v");
    expect(payload.image_urls).toEqual([]);
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
  });

  it("keeps HappyHorse 1.1 reference mode and its first nine SD2 image inputs", () => {
    const referenceImages = Array.from(
      { length: 10 },
      (_item, index) => `https://example.com/happyhorse-1-1-${index + 1}.png`
    );

    expect(
      getVideoReferenceImageLimit({
        targetTool: "happyhorse_video",
        payload: {
          model: "msr_public_unified_video",
          mode: "reference",
          reference_image_urls: []
        },
        modelProfile: "vp_hh_all_wide_v1"
      })
    ).toBe(9);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_unified_video",
        mode: "reference",
        image_urls: ["https://example.com/stale-first-frame.png"]
      },
      targetTool: "happyhorse_video",
      modelProfile: "vp_hh_all_wide_v1",
      prompt: "use product references",
      referenceImages
    });

    expect(payload.model).toBe("msr_public_unified_video");
    expect(payload.mode).toBe("reference");
    expect(payload.image_urls).toEqual([]);
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(0, 9));
  });

  it("keeps HappyHorse 1.1 first-last-frame mode and its first two ordered images", () => {
    const referenceImages = [
      "https://example.com/first.png",
      "https://example.com/last.png",
      "https://example.com/extra.png"
    ];

    expect(
      getVideoReferenceImageLimit({
        targetTool: "happyhorse_video",
        payload: {
          model: "msr_public_unified_video",
          mode: "first-last-frame",
          image_urls: []
        },
        modelProfile: "vp_hh_all_wide_v1"
      })
    ).toBe(2);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_unified_video",
        mode: "first-last-frame",
        reference_image_urls: ["https://example.com/stale-reference.png"]
      },
      targetTool: "happyhorse_video",
      modelProfile: "vp_hh_all_wide_v1",
      prompt: "animate between the opening and closing frames",
      referenceImages
    });

    expect(payload.mode).toBe("first-last-frame");
    expect(payload.image_urls).toEqual(referenceImages.slice(0, 2));
    expect(payload.reference_image_urls).toEqual([]);
  });

  it("uses a public Wan 2.7 reference profile when applying references to aliased payloads", () => {
    const referenceImages = Array.from(
      { length: 8 },
      (_item, index) => `https://example.com/wan-ref-${index + 1}.png`
    );
    const referenceVideoUrls = [
      "https://example.com/ref-1.mp4",
      "https://example.com/ref-2.mp4",
      "https://example.com/ref-3.mp4",
      "https://example.com/ref-4.mp4"
    ];

    expect(
      getVideoReferenceImageLimit({
        targetTool: "wan27_video",
        payload: {
          model: "msr_public_wan27_reference",
          mode: "t2v",
          reference_image_urls: []
        },
        modelProfile: "vp_refmedia_v1"
      })
    ).toBe(8);

    const payload = buildVideoPayloadWithPromptAndReferences({
      submitBody: {
        model: "msr_public_wan27_reference",
        mode: "t2v",
        image_urls: ["https://example.com/stale-frame.png"],
        video_url: "https://example.com/stale.mp4"
      },
      targetTool: "wan27_video",
      modelProfile: "vp_refmedia_v1",
      prompt: "use all references",
      referenceImages,
      referenceVideoUrls,
      referenceAudioUrls: ["https://example.com/ref.mp3"]
    });

    expect(payload.model).toBe("msr_public_wan27_reference");
    expect(payload.mode).toBe("t2v");
    expect(payload.image_url).toBe(referenceImages[0]);
    expect(payload.reference_image_urls).toEqual(referenceImages.slice(1));
    expect(payload.reference_video_urls).toEqual(referenceVideoUrls.slice(0, 3));
    expect(payload.reference_audio_urls).toEqual(["https://example.com/ref.mp3"]);
    expect(payload.image_urls).toEqual([]);
  });

});
