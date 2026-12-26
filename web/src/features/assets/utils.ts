import type { AssetItem } from "./types";

export const ASSET_PAGE_SIZE = 24;

export function formatBytes(value: number | null | undefined): string {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 MB";
  }
  const units = ["KB", "MB", "GB"];
  let amount = bytes / 1024;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return `${amount.toFixed(amount >= 100 ? 0 : 1)} ${units[unitIndex]}`;
}

export function resolveAssetPreviewKind(item: AssetItem): "image" | "video" | "audio" {
  if (item.type === "video") return "video";
  if (item.type === "audio") return "audio";
  return "image";
}

export function formatDateTime(value: string | null | undefined, locale = "zh-CN"): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleString(locale, { hour12: false });
}
