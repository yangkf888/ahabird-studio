import { describe, expect, it } from "vitest";
import { buildGenerationFieldState } from "./field-state";
import { getImageToolSchema } from "../../model-scenes/generation-schema";

describe("Generation image capability matrix field state", () => {
  it("filters aspect-ratio options and repairs the ratio when resolution changes", () => {
    let payload: Record<string, unknown> = {
      prompt: "bird", resolution: "1K", aspect_ratio: "auto", output_format: "png"
    };
    const state = buildGenerationFieldState({ payloadObj: payload,
      fieldVisibility: { duration: false, aspectRatio: true, videoQuality: false,
        resolution: true, outputFormat: true, quality: false, googleSearch: false,
        grokMode: false, characterOrientation: false, nFrames: false },
      isImageToVideo: false, isMotionTool: false,
      durationOptions: [], aspectRatioOptions: ["auto", "1:1", "16:9"],
      aspectRatioOptionsByResolution: {
        "1K": ["auto", "1:1", "16:9"], "2K": ["1:1", "16:9"], "4K": ["16:9"]
      },
      defaultAspectRatio: "auto", resolutionOptions: ["1K", "2K", "4K"],
      qualityOptions: [], activeFieldConfig: getImageToolSchema("image_nano_2").fields!,
      updatePayload: (mutate) => { const next = { ...payload }; mutate(next); payload = next; } });

    expect(state.options.aspectRatio).toEqual(["auto", "1:1", "16:9"]);
    state.actions.resolution("4K");
    expect(payload).toMatchObject({ resolution: "4K", aspect_ratio: "16:9" });
  });
});
