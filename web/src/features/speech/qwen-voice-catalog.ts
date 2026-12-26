import catalog31 from "./qwen-voice-catalog-3.1.json";

export const QWEN_SPEECH_MODEL_30 = "speech-30-v1";
export const QWEN_SPEECH_MODEL_31 = "speech-31-v1";
export type QwenSpeechModel = typeof QWEN_SPEECH_MODEL_30 | typeof QWEN_SPEECH_MODEL_31;
export type QwenVoice = Readonly<{ id: string; name: string; kind: string; gender: string; age?: string;
  description: string; scene: string; language: string; category: string; previewUrl?: string; previewSource?: "official" | "generated"; previewLanguage?: string }>;
type QwenVoiceCatalog = Readonly<{ categories: readonly { id: string; label: string }[]; voices: readonly QwenVoice[] }>;
const catalogs: Record<QwenSpeechModel, QwenVoiceCatalog> = {
  [QWEN_SPEECH_MODEL_30]: { categories: [], voices: [] }, [QWEN_SPEECH_MODEL_31]: catalog31 as QwenVoiceCatalog
};
export const resolveQwenSpeechModel = (modelProfile?: string): QwenSpeechModel =>
  modelProfile === "ap_speech_30_v1" || modelProfile === QWEN_SPEECH_MODEL_30 ? QWEN_SPEECH_MODEL_30 : QWEN_SPEECH_MODEL_31;
export const getQwenVoiceCatalog = (model: QwenSpeechModel = QWEN_SPEECH_MODEL_31) => catalogs[model];

export const qwenVoiceCategories = catalog31.categories;
export const qwenVoiceCatalog = catalog31.voices;
const byModel = new Map(Object.entries(catalogs).map(([model, value]) => [model, new Map(value.voices.map(voice => [voice.id, voice]))]));
export const getQwenVoice = (id: string, model: QwenSpeechModel = QWEN_SPEECH_MODEL_31) => byModel.get(model)?.get(id);
export const qwenVoiceLabel = (id: string, model: QwenSpeechModel = QWEN_SPEECH_MODEL_31) => {
  const voice = getQwenVoice(id, model);
  return voice ? [voice.name, voice.description].filter(Boolean).join(" · ") : id;
};
