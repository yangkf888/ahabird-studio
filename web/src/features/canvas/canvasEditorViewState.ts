import type { Viewport } from "@xyflow/react";

const key = (scope: string, documentId: string) => `ahabird.canvas.view.v1.${JSON.stringify([scope, documentId])}`;
const valid = (value: unknown): value is Viewport => {
  const item = value as Partial<Viewport> | null;
  return Boolean(item && Number.isFinite(item.x) && Number.isFinite(item.y) && Number.isFinite(item.zoom) &&
    Number(item.zoom) >= 0.01 && Number(item.zoom) <= 8 && Math.abs(Number(item.x)) <= 1_000_000 && Math.abs(Number(item.y)) <= 1_000_000);
};
/** Camera preferences are per user/workspace/document, outside content revisions and undo. */
export function readCanvasEditorViewport(scope: string, documentId: string): Viewport | null {
  try { const value: unknown = JSON.parse(localStorage.getItem(key(scope, documentId)) || "null"); return valid(value) ? value : null; }
  catch { return null; }
}
export function writeCanvasEditorViewport(scope: string, documentId: string, viewport: Viewport) {
  if (!valid(viewport)) return;
  try { localStorage.setItem(key(scope, documentId), JSON.stringify({ x: viewport.x, y: viewport.y, zoom: viewport.zoom })); }
  catch { /* A view preference failure must never invalidate durable content. */ }
}
