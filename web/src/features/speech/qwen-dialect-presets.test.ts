import { expect, it } from "vitest";
import { getQwenDialectPresets, getQwenDialectPresetsForVoices, qwenDialectPresets, removeQwenDialectInstruction, resolveQwenDialectPreset, withQwenDialectInstruction } from "./qwen-dialect-presets";
import { getQwenVoiceCatalog, QWEN_SPEECH_MODEL_30, QWEN_SPEECH_MODEL_31 } from "./qwen-voice-catalog";

it("uses only the 3.1 catalog and restores all 32 voice and dialect combinations", () => {
  expect(getQwenVoiceCatalog().voices).toHaveLength(68);
  expect(getQwenVoiceCatalog(QWEN_SPEECH_MODEL_30).voices).toEqual([]);
  expect(getQwenDialectPresets(QWEN_SPEECH_MODEL_30)).toEqual([]);
  expect(qwenDialectPresets).toHaveLength(32);
  expect(new Set(qwenDialectPresets.map(item => item.label)).size).toBe(8);
  for (const preset of qwenDialectPresets) {
    const stored = `${preset.instruction}\n用户的语气要求`;
    expect(resolveQwenDialectPreset(preset.voiceId, stored)?.id).toBe(preset.id);
    expect(resolveQwenDialectPreset(preset.voiceId, stored, QWEN_SPEECH_MODEL_30)).toBeUndefined();
    expect(removeQwenDialectInstruction(stored)).toBe("用户的语气要求");
  }
});

it("excludes unavailable presets and voices outside the selected model capability", () => {
  const [first, second] = qwenDialectPresets;
  expect(getQwenDialectPresetsForVoices([first.voiceId], [first, second])).toEqual([first]);
  expect(getQwenDialectPresetsForVoices([first.voiceId], [{ ...first, available: false }])).toEqual([]);
  expect(getQwenDialectPresetsForVoices([], [first, second])).toEqual([]);
  expect(getQwenDialectPresetsForVoices(["unknown-voice"], [first, second])).toEqual([]);
});

it("replaces only an exact 3.1 managed first-line directive and preserves free-form instructions", () => {
  const first = qwenDialectPresets[0], second = qwenDialectPresets.find(item => item.instruction !== first.instruction)!;
  const current = `${first.instruction}\n语气自然。\n保留段落。`;
  expect(withQwenDialectInstruction(current, second)).toBe(`${second.instruction}\n语气自然。\n保留段落。`);
  expect(removeQwenDialectInstruction(`${first.instruction}\r\n轻快`)).toBe("轻快");
  expect(removeQwenDialectInstruction(`自由要求：${first.instruction}`)).toBe(`自由要求：${first.instruction}`);
  expect(removeQwenDialectInstruction(`${first.instruction}这是用户写在同一行的说明`)).toContain(first.instruction);
  expect(resolveQwenDialectPreset("unknown", current, QWEN_SPEECH_MODEL_31)).toBeUndefined();
  const unknown = "请用未配置的方言表达。\n保留用户输入。";
  expect(removeQwenDialectInstruction(unknown)).toBe(unknown);
});

it("keeps the entire dialect directive within the existing 1000 UTF-16 unit limit", () => {
  const preset = qwenDialectPresets[0];
  const result = withQwenDialectInstruction("😀".repeat(700), preset);
  expect(result.startsWith(`${preset.instruction}\n`)).toBe(true);
  expect(result.length).toBeLessThanOrEqual(1000);
  expect(result).not.toMatch(/[\uD800-\uDBFF]$/u);
  expect(withQwenDialectInstruction("", preset)).toBe(preset.instruction);
  expect(withQwenDialectInstruction(`${preset.instruction}\n自然表达`)).toBe("自然表达");
});
