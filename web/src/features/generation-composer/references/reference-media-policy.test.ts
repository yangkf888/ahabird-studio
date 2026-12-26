import { describe, expect, it, vi } from "vitest";

import {
  readSeedanceReferenceAudioUrls,
  readSeedanceReferenceVideoUrls,
  validateHappyHorseFirstLastFrames,
  validateSeedanceReferenceAudioDurations,
  validateSeedanceReferenceVideoDurations
} from "./reference-media-policy";

describe("HappyHorse first-last-frame validation", () => {
  it("requires exactly two ordered frame images", () => {
    expect(
      validateHappyHorseFirstLastFrames(
        {
          mode: "first-last-frame",
          image_urls: ["https://example.com/first.png"]
        },
        "happyhorse_video"
      )
    ).toContain("首帧和尾帧两张图片");
    expect(
      validateHappyHorseFirstLastFrames(
        {
          mode: "first-last-frame",
          image_urls: [
            "https://example.com/first.png",
            "https://example.com/last.png"
          ]
        },
        "happyhorse_video"
      )
    ).toBe("");
  });
});

describe("Seedance reference audio duration validation", () => {
  it("collects and deduplicates supported reference audio fields", () => {
    expect(
      readSeedanceReferenceAudioUrls({
        reference_audio_urls: ["https://example.com/one.mp3"],
        referenceAudioUrls: [
          "https://example.com/one.mp3",
          "https://example.com/two.mp3"
        ],
        audio_url: "https://example.com/ignored.mp3"
      })
    ).toEqual([
      "https://example.com/one.mp3",
      "https://example.com/two.mp3"
    ]);
  });

  it("accepts up to fifteen seconds of Seedance reference audio", async () => {
    const loadDuration = vi
      .fn()
      .mockResolvedValueOnce(4.5)
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(5.5);

    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: [
            "https://example.com/one.mp3",
            "https://example.com/two.mp3",
            "https://example.com/three.mp3"
          ]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration
      })
    ).resolves.toBe("");
    expect(loadDuration).toHaveBeenCalledTimes(3);
  });

  it("rejects more than three Seedance reference audios before probing", async () => {
    const loadDuration = vi.fn();
    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: [
            "https://example.com/one.mp3",
            "https://example.com/two.mp3",
            "https://example.com/three.mp3",
            "https://example.com/four.mp3"
          ]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration
      })
    ).resolves.toContain("最多支持 3 段参考音频");
    expect(loadDuration).not.toHaveBeenCalled();
  });

  it("rejects Seedance reference audio shorter than 1.8 seconds", async () => {
    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: ["https://example.com/short.mp3"]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration: vi.fn().mockResolvedValue(1.7)
      })
    ).resolves.toContain("至少需要 1.8 秒");
  });

  it("rejects Seedance reference audio whose total exceeds fifteen seconds", async () => {
    const loadDuration = vi
      .fn()
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(7.1);

    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: [
            "https://example.com/one.mp3",
            "https://example.com/two.mp3"
          ]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration
      })
    ).resolves.toContain("总时长为 15.1 秒，不能超过 15 秒");
  });

  it("blocks submission when an audio duration cannot be read", async () => {
    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: ["https://example.com/unreadable.mp3"]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration: vi.fn().mockRejectedValue(new Error("load failed"))
      })
    ).resolves.toContain("无法读取第 1 段参考音频的时长");
  });

  it("does not probe audio for non-Seedance models", async () => {
    const loadDuration = vi.fn();
    await expect(
      validateSeedanceReferenceAudioDurations({
        payload: {
          reference_audio_urls: ["https://example.com/other.mp3"]
        },
        targetTool: "happyhorse_video",
        modelOrProfile: "happyhorse-1.1",
        loadDuration
      })
    ).resolves.toBe("");
    expect(loadDuration).not.toHaveBeenCalled();
  });
});

describe("Seedance reference video duration validation", () => {
  it("collects at most three videos and accepts a total strictly below fifteen seconds", async () => {
    expect(
      readSeedanceReferenceVideoUrls({
        reference_video_urls: [
          "https://example.com/one.mp4",
          "https://example.com/two.mp4"
        ],
        referenceVideoUrls: [
          "https://example.com/two.mp4",
          "https://example.com/three.mp4"
        ]
      })
    ).toEqual([
      "https://example.com/one.mp4",
      "https://example.com/two.mp4",
      "https://example.com/three.mp4"
    ]);

    await expect(
      validateSeedanceReferenceVideoDurations({
        payload: {
          reference_video_urls: [
            "https://example.com/one.mp4",
            "https://example.com/two.mp4",
            "https://example.com/three.mp4"
          ]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_multires_5ratio_v1",
        loadDuration: vi.fn()
          .mockResolvedValueOnce(4)
          .mockResolvedValueOnce(5)
          .mockResolvedValueOnce(5.9)
      })
    ).resolves.toBe("");
  });

  it("requires each video to be 2-15 seconds and the combined duration below 15 seconds", async () => {
    await expect(
      validateSeedanceReferenceVideoDurations({
        payload: {
          reference_video_urls: ["https://example.com/short.mp4"]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_dualres_5ratio_v1",
        loadDuration: vi.fn().mockResolvedValue(1.9)
      })
    ).resolves.toContain("至少需要 2 秒");

    await expect(
      validateSeedanceReferenceVideoDurations({
        payload: {
          reference_video_urls: [
            "https://example.com/one.mp4",
            "https://example.com/two.mp4"
          ]
        },
        targetTool: "seedance_video",
        modelOrProfile: "vp_ia9_dualres_5ratio_v1",
        loadDuration: vi.fn()
          .mockResolvedValueOnce(8)
          .mockResolvedValueOnce(7)
      })
    ).resolves.toContain("总时长必须小于 15 秒");
  });
});
