import { describe, expect, it, vi } from "vitest";
import type { GenerationImageModelProfile } from "../modelProfiles";
import type { GenerationFieldState } from "./field-state";
import { buildGenerationImageMediaSlotSchemas,
  buildGenerationImageParameterFields } from "./image-parameter-adapter";

const noop = vi.fn();
const fieldState = {
  values: { aspectRatio: "16:9", resolution: "2K", outputFormat: "jpg" },
  actions: { aspectRatio: noop, resolution: noop, outputFormat: noop }
} as unknown as GenerationFieldState;

describe("buildGenerationImageParameterFields", () => {
  it("uses the canvas image profile for resolution-dependent aspect ratios", () => {
    const modelOption = {
      value: "gpt-image-2",
      label: "GPT Image 2",
      model: "gpt-image-2",
      tool: "image_gpt_image_2",
      resolutionOptions: ["1K", "2K", "4K"],
      aspectRatioOptions: ["1:1"],
      aspectRatioOptionsByResolution: {
        "1K": ["1:1", "16:9"],
        "2K": ["1:1", "3:2", "2:3"],
        "4K": ["1:1"]
      },
      defaultResolution: "1K",
      defaultAspectRatio: "1:1",
      outputFormatOptions: ["png", "jpg"],
      defaultOutputFormat: "png"
    } satisfies GenerationImageModelProfile;

    const fields = buildGenerationImageParameterFields({ modelOption, fieldState });

    expect(fields[0]).toMatchObject({
      id: "aspect-ratio",
      value: "1:1",
      options: [
        { value: "1:1", label: "1:1" },
        { value: "3:2", label: "3:2" },
        { value: "2:3", label: "2:3" }
      ]
    });
    expect(fields[1]).toMatchObject({
      id: "resolution",
      value: "2K"
    });
    expect(fields[2]).toMatchObject({
      id: "output-format",
      value: "jpg",
      options: [
        { value: "png", label: "png" },
        { value: "jpg", label: "jpg" }
      ]
    });
  });

  it("applies the selected image capability reference limit without mutating the tool schema", () => {
    const slots = [{ key: "images", kind: "multi" as const, binding: { key: "image_input" },
      label: "参考图", button: "选择参考图", accept: "image/*", mode: "image" as const,
      libraryType: "image" as const, limit: 14 }];
    const result = buildGenerationImageMediaSlotSchemas({ slots, modelOption: {
      value: "image", referenceImageLimit: 7
    } });
    expect(result[0]?.limit).toBe(7);
    expect(slots[0]?.limit).toBe(14);
  });
});
