import { expect, it } from "vitest";
import { getQwenVoiceCatalog, resolveQwenSpeechModel } from "./qwen-voice-catalog";
import { getQwenDialectPresets } from "./qwen-dialect-presets";

it("resolves public speech compatibility profiles without publishing vendor routes", () => {
  const active = resolveQwenSpeechModel("ap_speech_31_v1");
  const retired = resolveQwenSpeechModel("ap_speech_30_v1");
  expect(getQwenVoiceCatalog(active).voices).toHaveLength(68);
  expect(getQwenDialectPresets(active)).toHaveLength(32);
  expect(getQwenVoiceCatalog(retired).voices).toEqual([]);
  expect(getQwenDialectPresets(retired)).toEqual([]);
  const publicCatalog = JSON.stringify({ active, retired, voices: getQwenVoiceCatalog(active), presets: getQwenDialectPresets(active) });
  expect(publicCatalog).not.toMatch(/qwen-audio|https?:\/\/|::|provider|credential|endpoint|routeKey/iu);
  expect([active, retired]).toEqual(["speech-31-v1", "speech-30-v1"]);
  for (const { previewUrl } of [...getQwenVoiceCatalog(active).voices, ...getQwenDialectPresets(active)]) {
    if (previewUrl) expect(previewUrl).toMatch(/^\/audio\/[\w./-]+\.mp3$/u);
  }
  expect(getQwenVoiceCatalog(active).voices[0].previewUrl).toBe("/audio/voices/speech-31-v1/longanhuan_v3.1.mp3");
});
