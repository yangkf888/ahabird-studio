import { resolveRuntimeUrl } from "./runtime";

const VIDEO_EXT_RE = /\.(mp4|webm|ogg|mov|mkv|avi|m4v)(?:$|[?#])/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)(?:$|[?#])/i;

// Studio serves a poster by asset ID. Never construct a request on a remote
// media host or forward the original URL's query string to the poster route.
function localPath(value: string): string {
  const raw = value.trim();
  if (typeof location !== "undefined" && raw.startsWith(location.origin + "/")) {
    return raw.slice(location.origin.length);
  }
  return raw;
}

export function isVideoPreviewUrl(value: string): boolean {
  const raw = value.trim();
  return raw.startsWith("blob:") || VIDEO_EXT_RE.test(raw);
}

export function isImagePreviewUrl(value: string): boolean {
  const raw = value.trim();
  return /^data:image\//i.test(raw) || IMAGE_EXT_RE.test(raw) ||
    /^\/api\/posters\/[\w-]+(?:[?#]|$)/.test(localPath(raw));
}

export function buildUploadedVideoThumbnailUrl(value: string): string {
  const asset = /^\/api\/media\/([\w-]+)(?:[?#]|$)/.exec(localPath(value));
  return asset ? "/api/posters/" + asset[1] : "";
}

export function resolveVideoPosterUrl(url: string, posterUrl?: string | null): string {
  const poster = posterUrl?.trim();
  if (poster && poster !== url && isImagePreviewUrl(poster)) {
    return resolveRuntimeUrl(poster);
  }
  return buildUploadedVideoThumbnailUrl(url);
}
