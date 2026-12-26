import { describe, expect, it, vi } from "vitest";
import type { ProviderModelOption } from "../providers/catalog";
import {
  buildGenerationVideoModelProfiles,
  findGenerationVideoModelProfile
} from "./modelProfiles";
import { buildGenerationVideoParameterFields } from "./visualParameterFields";

const callbacks = {
  onAspectRatioChange: vi.fn(),
  onResolutionChange: vi.fn(),
  onDurationChange: vi.fn(),
  onAdvancedChange: vi.fn()
};

describe("visualParameterFields", () => {
  it("keeps HappyHorse text/image visibility identical for every playground consumer", () => {
    const source: ProviderModelOption[] = [
      {
        value: "msr_111111111111111111111111",
        modelProfile: "vp_flex_v1",
        label: "HappyHorse",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_111111111111111111111111",
        generationTool: "happyhorse_video"
      },
      {
        value: "msr_222222222222222222222222",
        modelProfile: "vp_img1_v1",
        label: "HappyHorse",
        description: "",
        providerId: "example-gamma",
        credentialLabel: "default",
        routeKey: "msr_222222222222222222222222",
        generationTool: "happyhorse_video"
      }
    ];
    const profile = findGenerationVideoModelProfile(
      buildGenerationVideoModelProfiles(source),
      "msr_111111111111111111111111"
    );

    const textFields = buildGenerationVideoParameterFields({
      modelProfile: profile,
      values: { generationMode: "t2v" },
      callbacks
    });
    const imageFields = buildGenerationVideoParameterFields({
      modelProfile: profile,
      values: { generationMode: "i2v" },
      callbacks
    });

    expect(textFields.map((field) => field.id)).toContain("aspect-ratio");
    expect(imageFields.map((field) => field.id)).not.toContain("aspect-ratio");
  });
});
