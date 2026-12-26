export function resolveTaskPreviewMessage(
  message: string | null | undefined
): string {
  return String(message || "").trim();
}
