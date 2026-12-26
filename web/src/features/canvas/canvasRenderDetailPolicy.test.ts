import { describe, expect, it } from "vitest";
import { isCanvasTextDetailActive, resolveCanvasTextOverviewAtZoom } from "./canvasRenderDetailPolicy";

describe("text readability detail policy", () => {
  it("initializes unreadable text in overview and fails open for an unknown zoom", () => {
    expect(resolveCanvasTextOverviewAtZoom(.3)).toBe(true);
    expect(resolveCanvasTextOverviewAtZoom(1)).toBe(false);
    for (const zoom of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(resolveCanvasTextOverviewAtZoom(zoom, true)).toBe(false);
    }
  });

  it.each(["selected", "editing", "focused", "resizing", "connecting", "expanded", "hasTextSelection"] as const)(
    "protects %s nodes independently of the global overview request", active => {
      expect(isCanvasTextDetailActive({ [active]: true })).toBe(true);
      expect(isCanvasTextDetailActive({ [active]: false })).toBe(false);
    }
  );

  it.each([
    [6.99, false, true], [7, false, false], [7.99, false, false],
    [7, true, true], [7.99, true, true], [8, true, false], [23.4, true, false]
  ] as const)("at %s CSS px transitions overview %s to %s", (fontSize, previous, expected) => {
    expect(resolveCanvasTextOverviewAtZoom(fontSize / 13, previous)).toBe(expected);
  });

  it("retains its level while panning, idling or jittering inside the readability band", () => {
    let previous = false;
    const details = [6.9, 7.1, 6.99, 7.9, 8, 7.9, 7, 6.9].map(fontSize => {
      previous = resolveCanvasTextOverviewAtZoom(fontSize / 13, previous);
      return previous;
    });
    expect(details).toEqual([true, true, true, true, false, false, false, true]);
    for (let index = 0; index < 20; index++) expect(resolveCanvasTextOverviewAtZoom(.3, true)).toBe(true);
  });
});
