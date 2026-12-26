import { describe, expect, it } from "vitest";

import { IMAGE_STYLE_PRESET_ATLASES, IMAGE_STYLE_PRESETS, normalizeImageStylePresetId } from "./image-style-presets";

describe("imageStylePresets", () => {
  it("provides a broad categorized style library with atlas previews", () => {
    expect(IMAGE_STYLE_PRESETS).toHaveLength(43);
    expect(new Set(IMAGE_STYLE_PRESETS.map((preset) => preset.id)).size).toBe(43);
    expect(new Set(IMAGE_STYLE_PRESETS.map((preset) => preset.category))).toEqual(
      new Set(["photography", "illustration", "render", "trending", "oriental", "narrative"])
    );
    expect(IMAGE_STYLE_PRESETS.every((preset) => preset.atlasIndex >= 0)).toBe(true);
  });

  it("keeps every preview atlas on an approximately square, evenly divisible cell grid", () => {
    for (const [atlasId, atlas] of Object.entries(IMAGE_STYLE_PRESET_ATLASES)) {
      const cellWidth = atlas.width / atlas.columns;
      const cellHeight = atlas.height / atlas.rows;
      expect(Math.abs(cellWidth - cellHeight), atlasId).toBeLessThanOrEqual(1);

      const presetIndexes = IMAGE_STYLE_PRESETS.filter((preset) => preset.atlas === atlasId).map(
        (preset) => preset.atlasIndex
      );
      expect(Math.max(...presetIndexes), atlasId).toBeLessThan(atlas.columns * atlas.rows);
    }
  });

  it("normalizes current preset identifiers", () => {
    expect(normalizeImageStylePresetId("gongbi")).toBe("gongbi");
    expect(normalizeImageStylePresetId("unknown")).toBeNull();
  });
});
