import { describe, expect, it, vi } from "vitest";
import {
  buildGenerationMusicParameterFields,
  buildGenerationSpeechParameterFields
} from "./audioParameterFields";

describe("shared audio parameter fields", () => {
  it("builds the same speech controls for every playground host", () => {
    const fields = buildGenerationSpeechParameterFields(
      { sampleRate: 22050, speed: 1, gain: 1, intervalSilence: 200, emotionText: "" },
      {
        onSampleRateChange: vi.fn(),
        onSpeedChange: vi.fn(),
        onGainChange: vi.fn(),
        onIntervalSilenceChange: vi.fn(),
        onEmotionTextChange: vi.fn()
      }
    );
    expect(fields.map((field) => field.id)).toEqual([
      "sample-rate",
      "speed",
      "gain",
      "silence",
      "emotion"
    ]);
  });

  it("only exposes custom music metadata in custom mode", () => {
    const callbacks = {
      onInstrumentalChange: vi.fn(),
      onStyleChange: vi.fn(),
      onTitleChange: vi.fn(),
      onNegativeTagsChange: vi.fn(),
      onVocalGenderChange: vi.fn()
    };
    const base = {
      instrumental: false,
      style: "",
      title: "",
      negativeTags: "",
      vocalGender: ""
    };
    expect(buildGenerationMusicParameterFields({ ...base, customMode: false }, callbacks))
      .toHaveLength(1);
    expect(buildGenerationMusicParameterFields({ ...base, customMode: true }, callbacks)
      .map((field) => field.id))
      .toContain("vocal-gender");
  });
});
