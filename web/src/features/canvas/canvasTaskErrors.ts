import type { CanvasNodeData } from "./types";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";

type CanvasTaskErrorKind = "image" | "video" | "audio" | "text";

function getCanvasTaskErrorKind(taskType: unknown, fallback: CanvasNodeData): CanvasTaskErrorKind {
  const kind = String(fallback.kind || "").trim().toLowerCase();
  if (kind === "image" || kind === "video" || kind === "audio" || kind === "text") {
    return kind;
  }

  const type = String(taskType || "").trim().toLowerCase();
  if (type === "audio") {
    return "audio";
  }
  if (type === "video" || type === "motion" || type === "animate-replace" || type === "avatar" || type === "character") {
    return "video";
  }
  if (type === "text") {
    return "text";
  }
  return "image";
}

export function normalizeCanvasTaskErrorMessage(
  taskType: unknown,
  rawMessage: unknown,
  fallback: CanvasNodeData,
  catalog: CanvasCatalog = defaultCanvasCatalog
): string {
  const message = String(rawMessage || "").trim();
  return message || catalog.taskErrors.failed[getCanvasTaskErrorKind(taskType, fallback)];
}
