import presets31 from "./qwen-dialect-presets-3.1.json";
import { QWEN_SPEECH_MODEL_31, type QwenSpeechModel } from "./qwen-voice-catalog";

export type QwenDialectPreset = Readonly<{
  id: string;
  label: string;
  voiceId: string;
  instruction: string;
  previewUrl: string;
  previewSource: "official" | "generated";
  sampleText: string;
  available?: boolean;
}>;

export const qwenDialectPresets: readonly QwenDialectPreset[] = presets31 as readonly QwenDialectPreset[];
export const getQwenDialectPresets = (model: QwenSpeechModel = QWEN_SPEECH_MODEL_31): readonly QwenDialectPreset[] =>
  model === QWEN_SPEECH_MODEL_31 ? qwenDialectPresets : [];

export const getQwenDialectPresetsForVoices = (voices: readonly string[], candidates = qwenDialectPresets) =>
  candidates.filter(preset => preset.available !== false && voices.includes(preset.voiceId));

const hasPrefix = (instruction: string, preset: QwenDialectPreset) =>
  instruction === preset.instruction || instruction.startsWith(`${preset.instruction}\n`)
  || instruction.startsWith(`${preset.instruction}\r\n`);

/** Only our exact first-line directive is replaced; free-form instructions are retained. */
export function removeQwenDialectInstruction(instruction: string): string {
  const preset = qwenDialectPresets.find(preset => hasPrefix(instruction, preset));
  return preset ? instruction.slice(preset.instruction.length).replace(/^\r?\n/u, "") : instruction;
}

export const resolveQwenDialectPreset = (voice: string, instruction: string, model: QwenSpeechModel = QWEN_SPEECH_MODEL_31) =>
  getQwenDialectPresets(model).find(preset => preset.voiceId === voice && hasPrefix(instruction, preset));

export function withQwenDialectInstruction(instruction: string, preset?: QwenDialectPreset): string {
  const body = removeQwenDialectInstruction(instruction);
  const prefix = preset ? `${preset.instruction}${body ? "\n" : ""}` : "";
  const remaining = Math.max(0, 1000 - prefix.length);
  let tail = body.slice(0, remaining);
  // Do not leave half of an emoji at the UTF-16 boundary.
  if (/[\uD800-\uDBFF]$/u.test(tail)) tail = tail.slice(0, -1);
  return `${prefix}${tail}`;
}
