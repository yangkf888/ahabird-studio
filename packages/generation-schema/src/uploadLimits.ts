export type UploadAssetKind = "image" | "video" | "audio";

const megabytes = (value: number) => value * 1024 * 1024;

export const GLOBAL_UPLOAD_SIZE_LIMIT_MB = {
  image: 50,
  video: 300,
  audio: 100
} as const satisfies Record<UploadAssetKind, number>;

export const GLOBAL_UPLOAD_SIZE_LIMIT_BYTES = {
  image: megabytes(GLOBAL_UPLOAD_SIZE_LIMIT_MB.image),
  video: megabytes(GLOBAL_UPLOAD_SIZE_LIMIT_MB.video),
  audio: megabytes(GLOBAL_UPLOAD_SIZE_LIMIT_MB.audio)
} as const satisfies Record<UploadAssetKind, number>;

export function formatUploadSizeLimit(bytes: number): string {
  const normalizedBytes = Math.max(0, Number(bytes) || 0);
  if (normalizedBytes >= 1024 * 1024) {
    const mb = normalizedBytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb.toFixed(0) : mb.toFixed(1)}MB`;
  }
  if (normalizedBytes >= 1024) {
    const kb = normalizedBytes / 1024;
    return `${Number.isInteger(kb) ? kb.toFixed(0) : kb.toFixed(1)}KB`;
  }
  return `${normalizedBytes}B`;
}

export function getGlobalUploadSizeLimitLabel(kind: UploadAssetKind): string {
  return formatUploadSizeLimit(GLOBAL_UPLOAD_SIZE_LIMIT_BYTES[kind]);
}

export function resolveFileUploadKind(file: File, fallback?: string | null): UploadAssetKind {
  const normalizedFallback = String(fallback || "").toLowerCase();
  if (normalizedFallback === "image" || normalizedFallback === "video" || normalizedFallback === "audio") {
    return normalizedFallback;
  }
  const mime = String(file.type || "").toLowerCase();
  if (mime.startsWith("video/")) {
    return "video";
  }
  if (mime.startsWith("audio/")) {
    return "audio";
  }
  return "image";
}
