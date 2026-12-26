import { GENERATION_COPY } from "../generation-copy";
import { requiresSeedanceReferenceDurationCheck } from "../../model-scenes/generation-model-selection";
import { isSeedance2Model } from "../../model-scenes/generation-schema";

export const DURATION_COMPARISON_EPSILON = 0.01;
export const SEEDANCE_REFERENCE_AUDIO_MAX_COUNT = 3;
export const SEEDANCE_REFERENCE_AUDIO_MIN_SECONDS = 1.8;
export const SEEDANCE_REFERENCE_AUDIO_TOTAL_MAX_SECONDS = 15;
export const SEEDANCE_REFERENCE_VIDEO_MAX_COUNT = 3;
export const SEEDANCE_REFERENCE_VIDEO_MIN_SECONDS = 2;
export const SEEDANCE_REFERENCE_VIDEO_MAX_SECONDS = 15;
export const SEEDANCE_REFERENCE_VIDEO_TOTAL_MAX_SECONDS = 15;

export type MediaKind = "video" | "audio";
export type DurationProbeResult = { url: string; seconds: number };
export type MediaDurationLoader = (url: string, kind: MediaKind) => Promise<number>;

export function getDurationProbeSeconds(
  probe: DurationProbeResult | null | undefined,
  mediaUrl: string
): number | undefined {
  if (!probe || probe.url !== mediaUrl) {
    return undefined;
  }
  const seconds = Number(probe.seconds);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

function formatDurationSeconds(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 10) / 10).replace(/\.0$/, "");
}

function normalizePayloadStringList(value: unknown): string[] {
  return (Array.isArray(value) ? value : value ? [value] : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean);
}

export function readSeedanceReferenceAudioUrls(
  payload: Record<string, unknown>
): string[] {
  return Array.from(
    new Set(
      [
        "reference_audio_urls",
        "referenceAudioUrls",
        "referenceAudios",
        "audio_urls",
        "audioUrls",
        "audios"
      ].flatMap((key) => normalizePayloadStringList(payload[key]))
    )
  );
}

export function readSeedanceReferenceVideoUrls(
  payload: Record<string, unknown>
): string[] {
  return Array.from(
    new Set(
      [
        "reference_video_urls",
        "referenceVideoUrls",
        "referenceVideos",
        "video_urls",
        "videoUrls",
        "videos"
      ].flatMap((key) => normalizePayloadStringList(payload[key]))
    )
  );
}

export async function validateSeedanceReferenceVideoDurations({
  payload,
  targetTool,
  modelOrProfile,
  loadDuration = loadMediaDurationSeconds
}: {
  payload: Record<string, unknown>;
  targetTool: string;
  modelOrProfile: unknown;
  loadDuration?: MediaDurationLoader;
}): Promise<string> {
  if (
    String(targetTool || "").trim() !== "seedance_video" ||
    !requiresSeedanceReferenceDurationCheck(modelOrProfile)
  ) {
    return "";
  }

  const urls = readSeedanceReferenceVideoUrls(payload);
  if (urls.length === 0) return "";
  if (urls.length > SEEDANCE_REFERENCE_VIDEO_MAX_COUNT) {
    return `Seedance 2.0 最多支持 ${SEEDANCE_REFERENCE_VIDEO_MAX_COUNT} 段参考视频。`;
  }

  const durations = await Promise.all(
    urls.map(async (url) => {
      try {
        return Number(await loadDuration(url, "video"));
      } catch {
        return Number.NaN;
      }
    })
  );

  const unreadableIndex = durations.findIndex(
    (seconds) => !Number.isFinite(seconds) || seconds <= 0
  );
  if (unreadableIndex >= 0) {
    return `无法读取第 ${unreadableIndex + 1} 段参考视频的时长，请重新选择或上传视频。`;
  }

  const tooShortIndex = durations.findIndex(
    (seconds) => seconds < SEEDANCE_REFERENCE_VIDEO_MIN_SECONDS
  );
  if (tooShortIndex >= 0) {
    return `第 ${tooShortIndex + 1} 段参考视频时长为 ${formatDurationSeconds(
      durations[tooShortIndex]!
    )} 秒，Seedance 2.0 参考视频至少需要 ${SEEDANCE_REFERENCE_VIDEO_MIN_SECONDS} 秒。`;
  }

  const tooLongIndex = durations.findIndex(
    (seconds) => seconds > SEEDANCE_REFERENCE_VIDEO_MAX_SECONDS
  );
  if (tooLongIndex >= 0) {
    return `第 ${tooLongIndex + 1} 段参考视频时长为 ${formatDurationSeconds(
      durations[tooLongIndex]!
    )} 秒，不能超过 ${SEEDANCE_REFERENCE_VIDEO_MAX_SECONDS} 秒。`;
  }

  const totalSeconds = durations.reduce((sum, seconds) => sum + seconds, 0);
  if (totalSeconds >= SEEDANCE_REFERENCE_VIDEO_TOTAL_MAX_SECONDS) {
    return `参考视频总时长为 ${formatDurationSeconds(
      totalSeconds
    )} 秒，总时长必须小于 ${SEEDANCE_REFERENCE_VIDEO_TOTAL_MAX_SECONDS} 秒，请删减或裁剪视频后重试。`;
  }

  return "";
}

export async function validateSeedanceReferenceMediaDurations(args: {
  payload: Record<string, unknown>;
  targetTool: string;
  modelOrProfile: unknown;
  loadDuration?: MediaDurationLoader;
}): Promise<string> {
  const videoError = await validateSeedanceReferenceVideoDurations(args);
  return videoError || validateSeedanceReferenceAudioDurations(args);
}

export function validateHappyHorseFirstLastFrames(
  payload: Record<string, unknown>,
  targetTool: string
): string {
  if (
    String(targetTool || "").trim() !== "happyhorse_video" ||
    (typeof payload.mode === "string" ? payload.mode.trim().toLowerCase() : "") !== "first-last-frame"
  ) {
    return "";
  }
  const frameUrls = normalizePayloadStringList(payload.image_urls);
  return frameUrls.length === 2
    ? ""
    : "HappyHorse 1.1 首尾帧模式必须按顺序上传首帧和尾帧两张图片。";
}

export async function validateSeedanceReferenceAudioDurations({
  payload,
  targetTool,
  modelOrProfile,
  loadDuration = loadMediaDurationSeconds
}: {
  payload: Record<string, unknown>;
  targetTool: string;
  modelOrProfile: unknown;
  loadDuration?: MediaDurationLoader;
}): Promise<string> {
  if (
    String(targetTool || "").trim() !== "seedance_video" ||
    !isSeedance2Model(String(modelOrProfile || ""))
  ) {
    return "";
  }
  const urls = readSeedanceReferenceAudioUrls(payload);
  if (urls.length === 0) return "";
  if (urls.length > SEEDANCE_REFERENCE_AUDIO_MAX_COUNT) {
    return `Seedance 2.0 最多支持 ${SEEDANCE_REFERENCE_AUDIO_MAX_COUNT} 段参考音频。`;
  }

  const durations = await Promise.all(
    urls.map(async (url) => {
      try {
        return Number(await loadDuration(url, "audio"));
      } catch {
        return Number.NaN;
      }
    })
  );

  const unreadableIndex = durations.findIndex(
    (seconds) => !Number.isFinite(seconds) || seconds <= 0
  );
  if (unreadableIndex >= 0) {
    return `无法读取第 ${unreadableIndex + 1} 段参考音频的时长，请重新选择或上传音频。`;
  }

  const tooShortIndex = durations.findIndex(
    (seconds) => seconds < SEEDANCE_REFERENCE_AUDIO_MIN_SECONDS
  );
  if (tooShortIndex >= 0) {
    return `第 ${tooShortIndex + 1} 段参考音频时长为 ${formatDurationSeconds(
      durations[tooShortIndex]!
    )} 秒，Seedance 2.0 参考音频至少需要 ${SEEDANCE_REFERENCE_AUDIO_MIN_SECONDS} 秒。`;
  }

  const totalSeconds = durations.reduce((sum, seconds) => sum + seconds, 0);
  if (totalSeconds > SEEDANCE_REFERENCE_AUDIO_TOTAL_MAX_SECONDS) {
    return `参考音频总时长为 ${formatDurationSeconds(
      totalSeconds
    )} 秒，不能超过 ${SEEDANCE_REFERENCE_AUDIO_TOTAL_MAX_SECONDS} 秒，请删减或裁剪音频后重试。`;
  }

  return "";
}

function getMotionDriveModeLabel(orientationValue: string): string {
  return orientationValue === "image"
    ? GENERATION_COPY.labels.motionImageDrive
    : GENERATION_COPY.labels.motionVideoDrive;
}

export function buildMotionDurationUnreadableMessage(orientationValue: string, limitSeconds: number): string {
  return GENERATION_COPY.validation.motionDurationUnreadable(
    getMotionDriveModeLabel(orientationValue),
    limitSeconds
  );
}

export function buildMotionDurationExceededMessage(orientationValue: string, currentSeconds: number, limitSeconds: number): string {
  return GENERATION_COPY.validation.motionDurationExceeded(
    formatDurationSeconds(currentSeconds),
    limitSeconds,
    getMotionDriveModeLabel(orientationValue)
  );
}

export function buildAvatarDurationUnreadableMessage(limitSeconds: number): string {
  return GENERATION_COPY.validation.avatarDurationUnreadable(limitSeconds);
}

export function buildAvatarDurationExceededMessage(currentSeconds: number, limitSeconds: number): string {
  return GENERATION_COPY.validation.avatarDurationExceeded(
    formatDurationSeconds(currentSeconds),
    limitSeconds
  );
}

export function loadMediaDurationSeconds(url: string, kind: MediaKind): Promise<number> {
  return new Promise((resolve, reject) => {
    const source = String(url || "").trim();
    if (!source) {
      reject(new Error(GENERATION_COPY.media.emptyUrl));
      return;
    }

    const media = document.createElement(kind);
    let settled = false;
    const cleanup = () => {
      media.removeEventListener("loadedmetadata", onLoadedMetadata);
      media.removeEventListener("error", onError);
      media.src = "";
    };
    const finish = (runner: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      runner();
    };
    const onLoadedMetadata = () => {
      const seconds = Number(media.duration);
      if (!Number.isFinite(seconds) || seconds <= 0) {
        finish(() => reject(new Error(GENERATION_COPY.media.unreadableDuration)));
        return;
      }
      finish(() => resolve(seconds));
    };
    const onError = () => {
      finish(() => reject(new Error(GENERATION_COPY.media.loadFailed)));
    };

    media.preload = "metadata";
    media.addEventListener("loadedmetadata", onLoadedMetadata);
    media.addEventListener("error", onError);
    media.src = source;
  });
}
