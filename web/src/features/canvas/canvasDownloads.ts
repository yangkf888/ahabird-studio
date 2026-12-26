import { buildAuthenticatedRequestHeaders, normalizeRequestErrorMessage } from "../../lib/api";
import { buildRuntimeFetchUrl } from "../../lib/runtime";
import type { CanvasMediaType } from "./types";

const defaultMediaExtensions: Record<CanvasMediaType, string> = {
  image: "png",
  video: "mp4",
  audio: "mp3"
};

function normalizeString(value: unknown) {
  return String(value || "").trim();
}

function sanitizeDownloadBaseName(value: string, fallback: string) {
  return (
    value
      .trim()
      .replace(/[\\/:*?"<>|]+/g, " - ")
      .replace(/\s+/g, " ")
      .replace(/\s+-\s+/g, " - ")
      .replace(/^\.+|\.+$/g, "")
      .trim() || fallback
  );
}

function getUrlExtension(url: string, fallback: string) {
  try {
    const parsed = new URL(url, "https://canvas-download.local");
    const match = parsed.pathname.match(/\.([a-z0-9]{1,8})$/i);
    return (match?.[1] || fallback).toLowerCase();
  } catch {
    return fallback;
  }
}

function getContentTypeExtension(contentType: string, fallback: string) {
  const lowered = String(contentType || "").split(";")[0]?.trim().toLowerCase() || "";
  if (lowered === "image/jpeg") return "jpg";
  if (lowered === "image/png") return "png";
  if (lowered === "image/webp") return "webp";
  if (lowered === "image/gif") return "gif";
  if (lowered === "video/webm") return "webm";
  if (lowered === "video/quicktime") return "mov";
  if (lowered === "video/mp4") return "mp4";
  if (lowered === "audio/mpeg") return "mp3";
  if (lowered === "audio/wav" || lowered === "audio/x-wav") return "wav";
  if (lowered === "audio/aac") return "aac";
  if (lowered === "audio/mp4") return "m4a";
  if (lowered === "audio/ogg") return "ogg";
  return fallback;
}

function addExtension(baseName: string, extension: string) {
  return new RegExp(`\\.${extension}$`, "i").test(baseName) ? baseName : `${baseName}.${extension}`;
}

function sanitizeZipDownloadName(value: string): string {
  return String(value || "").trim().replace(/[\\/:*?"<>|]+/g, "_");
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    return;
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (typeof URL.revokeObjectURL === "function") {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
  }
}

function parseContentDispositionFileName(contentDisposition: string | null): string {
  const raw = String(contentDisposition || "").trim();
  if (!raw) {
    return "";
  }

  const utf8Match = raw.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]).trim();
    } catch {
      return utf8Match[1].trim();
    }
  }

  const plainMatch = raw.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i);
  return String(plainMatch?.[1] || plainMatch?.[2] || "").trim();
}

function buildDownloadAuthHeaders(url: string, token?: string | null): HeadersInit {
  const normalizedToken = normalizeString(token);
  if (!normalizedToken) {
    return {};
  }

  const browserOrigin =
    typeof window !== "undefined" && window.location?.origin ? window.location.origin : "http://localhost";
  try {
    const parsed = new URL(url, browserOrigin);
    if (parsed.pathname.startsWith("/api/")) {
      return buildAuthenticatedRequestHeaders(normalizedToken);
    }
  } catch {
    // Non-URL values such as data URLs can still be fetched without auth headers.
  }

  return {};
}

export async function downloadCanvasMediaFile({
  url,
  title,
  mediaType,
  token
}: {
  url: string;
  title?: string | null;
  mediaType: CanvasMediaType;
  token?: string | null;
}): Promise<void> {
  const rawUrl = normalizeString(url);
  if (!rawUrl) {
    throw new Error("当前节点没有可下载地址");
  }

  const fetchUrl = buildRuntimeFetchUrl(rawUrl, { download: true });
  let response: Response;
  try {
    response = await fetch(fetchUrl, {
      method: "GET",
      headers: buildDownloadAuthHeaders(fetchUrl, token)
    });
  } catch (error) {
    throw new Error(normalizeRequestErrorMessage(error, "下载画布素材失败，请稍后重试"));
  }

  if (!response.ok) {
    throw new Error(`下载失败 (${response.status})`);
  }

  const blob = await response.blob();
  const contentType = response.headers.get("content-type") || blob.type || "";
  const extension = getContentTypeExtension(contentType, getUrlExtension(rawUrl, defaultMediaExtensions[mediaType]));
  const dispositionName = sanitizeZipDownloadName(parseContentDispositionFileName(response.headers.get("content-disposition")));
  const fallbackName = addExtension(
    sanitizeDownloadBaseName(normalizeString(title), mediaType),
    extension
  );
  triggerBlobDownload(blob, dispositionName || fallbackName);
}
