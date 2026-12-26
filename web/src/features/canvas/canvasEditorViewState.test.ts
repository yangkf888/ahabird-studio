// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { readCanvasEditorViewport, writeCanvasEditorViewport } from "./canvasEditorViewState";
afterEach(() => localStorage.clear());
it("keeps the camera outside content and scoped to account/workspace/document", () => {
  const viewport = { x: 240, y: -90, zoom: 0.65 };
  writeCanvasEditorViewport("user:team-a", "document", viewport);
  expect(readCanvasEditorViewport("user:team-a", "document")).toEqual(viewport);
  expect(readCanvasEditorViewport("user:team-b", "document")).toBeNull();
  expect(readCanvasEditorViewport("other:team-a", "document")).toBeNull();
  expect(readCanvasEditorViewport("user:team-a", "other")).toBeNull();
  writeCanvasEditorViewport("user:team-a", "document", { x: NaN, y: 0, zoom: 1 });
  expect(readCanvasEditorViewport("user:team-a", "document")).toEqual(viewport);
});
