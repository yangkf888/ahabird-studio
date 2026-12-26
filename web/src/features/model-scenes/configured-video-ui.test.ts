import { expect, it } from "vitest";
import { configuredVideoModes, configuredVideoSlots, resolveConfiguredVideoBooleans } from "./configured-video-ui";
import type { V2VideoCapabilityProfile } from "./model-capability";

const profile = (image: number, video: number, audio: number) => ({ referenceImageLimit: image,
  referenceVideoLimit: video, referenceAudioLimit: audio, referenceModeOptions: ["multimodal"] }) as unknown as V2VideoCapabilityProfile;

it("derives generation reference counts from each selected model capability", () => {
  expect(configuredVideoSlots(profile(30, 10, 10), "multimodal").map(slot => [slot.libraryType, slot.limit]))
    .toEqual([["image", 30], ["video", 10], ["audio", 10]]);
  expect(configuredVideoSlots(profile(9, 3, 3), "multimodal").map(slot => [slot.libraryType, slot.limit]))
    .toEqual([["image", 9], ["video", 3], ["audio", 3]]);
});

it("shows only supported modes with a combined first and last frame entry", () => {
  expect(configuredVideoModes({ ...profile(2, 0, 0), referenceModeOptions: ["first_frame", "first_last_frame"] }))
    .toEqual([{ value: "frames", label: "首尾帧" }]);
  expect(configuredVideoModes({ ...profile(9, 3, 3), referenceModeOptions: ["multimodal"] }))
    .toEqual([{ value: "multimodal", label: "全能参考" }]);
});

it("hides disabled reference types and limits an individual selector to the shared maximum", () => {
  expect(configuredVideoSlots({ ...profile(9, 0, 3), referenceTotalLimit: 5 }, "multimodal")
    .map(slot => [slot.libraryType, slot.limit])).toEqual([["image", 5], ["audio", 3]]);
});

it("uses model defaults and fixed capability constraints without exposing an editable flag state", () => {
  const capability = { ...profile(9, 3, 3), defaultGenerateAudio: true, defaultWatermark: false };
  expect(resolveConfiguredVideoBooleans(capability)).toEqual({ generateAudio: true, watermark: false });
  expect(resolveConfiguredVideoBooleans({ ...capability, defaultGenerateAudio: false, defaultWatermark: true }))
    .toEqual({ generateAudio: false, watermark: true });
  expect(resolveConfiguredVideoBooleans({ ...capability, fixedGenerateAudio: false, fixedWatermark: false }))
    .toEqual({ generateAudio: false, watermark: false });
});
