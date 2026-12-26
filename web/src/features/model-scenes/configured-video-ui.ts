import type { V2VideoCapabilityProfile } from "./model-capability";
import type { ToolMediaSlotSchema } from "./generation-schema";

export const configuredVideoModes = (profile: V2VideoCapabilityProfile) => [
  ...(profile.referenceModeOptions.includes("none") ? [{ value: "t2v", label: "文生视频" }] : []),
  ...(profile.referenceModeOptions.some(mode => ["first_frame", "first_last_frame"].includes(mode))
    ? [{ value: "frames", label: "首尾帧" }] : []),
  ...(profile.referenceModeOptions.some(mode => ["multimodal", "video_reference"].includes(mode)) ? [{ value: "multimodal", label: "全能参考" }] : [])
];
export const readConfiguredVideoMode = (payload: Readonly<Record<string, unknown>> | null, profile?: V2VideoCapabilityProfile) => {
  const value = payload?.referenceMode ?? payload?.generationMode ?? payload?.seedance_reference_mode ?? payload?.mode;
  // The old generic i2v button offered a single reference image. Keep that
  // input legal when the selected contract only has a two-frame operation.
  if (value === "i2v" && profile && !profile.referenceModeOptions.includes("first_frame") &&
    profile.referenceModeOptions.includes("multimodal")) return "multimodal";
  return ["frames", "first_frame", "first_last_frame", "i2v", "first-frame", "first-last-frame"].includes(String(value)) ? "frames"
    : ["multimodal", "video_reference", "reference"].includes(String(value)) ? "multimodal" : "t2v";
};

export function resolveConfiguredVideoBooleans(profile: V2VideoCapabilityProfile) {
  return {
    generateAudio: profile.fixedGenerateAudio ?? profile.defaultGenerateAudio,
    watermark: profile.fixedWatermark ?? profile.defaultWatermark
  };
}

export function resolveConfiguredVideoReferenceMode(profile: V2VideoCapabilityProfile, generationMode: string,
  images: number, videos: number, audios: number): "none" | "first_frame" | "first_last_frame" | "multimodal" | "video_reference" {
  const total = images + videos + audios;
  if (![images, videos, audios].every(value => Number.isSafeInteger(value) && value >= 0) ||
    images > profile.referenceImageLimit || videos > profile.referenceVideoLimit ||
    audios > profile.referenceAudioLimit || total > profile.referenceTotalLimit) throw new TypeError("参考素材超出当前模型支持范围");
  let mode: "none" | "first_frame" | "first_last_frame" | "multimodal" | "video_reference";
  if (readConfiguredVideoMode({ generationMode }, profile) === "frames") {
    if (videos || audios) throw new TypeError("首尾帧模式只支持图片");
    if (images === 1 && profile.referenceModeOptions.includes("first_frame")) mode = "first_frame";
    else if (images === 2 && profile.referenceModeOptions.includes("first_last_frame")) mode = "first_last_frame";
    else throw new TypeError(profile.referenceModeOptions.includes("first_frame") ? "当前模式需要一张首帧或两张首尾帧图片" : "首尾帧模式需要两张图片");
  } else if (!total) mode = "none";
  else if (videos && !images && !audios && profile.referenceModeOptions.includes("video_reference")) mode = "video_reference";
  else mode = "multimodal";
  if (!profile.referenceModeOptions.includes(mode)) throw new TypeError("当前模型不支持此参考模式");
  return mode;
}
export const changeConfiguredVideoMode = (payload: Readonly<Record<string, unknown>> | null, mode: string) => ({
  ...payload, mode: mode === "frames" ? "i2v" : "t2v", referenceMode: mode === "t2v" ? "none" : mode,
  seedance_reference_mode: mode === "t2v" ? "none" : mode,
  image_urls: [], reference_image_urls: [], reference_video_urls: [], reference_audio_urls: []
});

export function configuredVideoSlots(profile: V2VideoCapabilityProfile, mode: string): ToolMediaSlotSchema[] {
  const sharedLimit = Number.isSafeInteger(profile.referenceTotalLimit) ? profile.referenceTotalLimit : 64;
  if (mode === "t2v") return [];
  if (mode === "frames") return [{ key: "configured-frames", kind: "multi", binding: { key: "image_urls" },
    label: "首帧与尾帧", button: "添加首尾帧", accept: "image/png,image/jpeg", mode: "image", libraryType: "image",
    limit: Math.min(2, profile.referenceImageLimit, sharedLimit), helperText: "第一张为首帧，第二张为尾帧。所需帧数量按当前模型要求。" }].filter(slot => slot.limit > 0) as ToolMediaSlotSchema[];
  return ([{ type: "image", field: "reference_image_urls", limit: profile.referenceImageLimit, label: "参考图片", accept: "image/png,image/jpeg" },
    { type: "video", field: "reference_video_urls", limit: profile.referenceVideoLimit, label: "参考视频", accept: "video/*" },
    { type: "audio", field: "reference_audio_urls", limit: profile.referenceAudioLimit, label: "参考音频", accept: "audio/*" }] as const)
    .filter(item => item.limit > 0 && sharedLimit > 0).map(item => ({ key: `configured-${item.type}`, kind: "multi", binding: { key: item.field },
      label: item.label, button: `添加${item.label}`, accept: item.accept, mode: item.type === "image" ? "image" : "media", libraryType: item.type, limit: Math.min(item.limit, sharedLimit),
      helperText: `各类参考素材合计最多 ${sharedLimit} 个。` }));
}
