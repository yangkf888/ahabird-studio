import type { GenerationParameterField } from "./GenerationParameterFields";

export type GenerationSpeechParameterValues = {
  sampleRate: string | number;
  speed: number;
  gain: number;
  intervalSilence: number;
  emotionText: string;
  emotionReferenceSelected?: boolean;
};

export type GenerationSpeechParameterCallbacks = {
  onSampleRateChange: (value: string) => void;
  onSpeedChange: (value: number) => void;
  onGainChange: (value: number) => void;
  onIntervalSilenceChange: (value: number) => void;
  onEmotionTextChange: (value: string) => void;
};

export function buildGenerationSpeechParameterFields(
  values: GenerationSpeechParameterValues,
  callbacks: GenerationSpeechParameterCallbacks
): GenerationParameterField[] {
  return [
    {
      id: "sample-rate",
      label: "采样率",
      type: "choices",
      value: String(values.sampleRate),
      options: ["22050", "44100", "48000"].map((value) => ({
        value,
        label: `${value} Hz`
      })),
      onChange: callbacks.onSampleRateChange
    },
    {
      id: "speed",
      label: "语速",
      type: "range",
      value: values.speed,
      valueLabel: `${values.speed.toFixed(2)}x`,
      min: 0.25,
      max: 4,
      step: 0.05,
      onChange: callbacks.onSpeedChange
    },
    {
      id: "gain",
      label: "音量",
      type: "range",
      value: values.gain,
      valueLabel: `${values.gain.toFixed(1)}x`,
      min: 0.2,
      max: 2,
      step: 0.1,
      onChange: callbacks.onGainChange
    },
    {
      id: "silence",
      label: "分句停顿",
      type: "range",
      value: values.intervalSilence,
      valueLabel: `${values.intervalSilence} ms`,
      min: 0,
      max: 2000,
      step: 50,
      onChange: callbacks.onIntervalSilenceChange
    },
    {
      id: "emotion",
      label: "情绪描述",
      type: "textarea",
      value: values.emotionText,
      placeholder: values.emotionReferenceSelected
        ? "已使用情感参考音频"
        : "例如：开心、激动、沉稳",
      onChange: values.emotionReferenceSelected
        ? () => undefined
        : callbacks.onEmotionTextChange
    }
  ];
}

export type GenerationMusicParameterValues = {
  customMode: boolean;
  instrumental: boolean;
  style: string;
  title: string;
  negativeTags: string;
  vocalGender: string;
};

export type GenerationMusicParameterCallbacks = {
  onInstrumentalChange: (value: boolean) => void;
  onStyleChange: (value: string) => void;
  onTitleChange: (value: string) => void;
  onNegativeTagsChange: (value: string) => void;
  onVocalGenderChange: (value: string) => void;
};

export function buildGenerationMusicParameterFields(
  values: GenerationMusicParameterValues,
  callbacks: GenerationMusicParameterCallbacks
): GenerationParameterField[] {
  const fields: GenerationParameterField[] = [
    {
      id: "vocal-mode",
      label: "人声",
      type: "choices",
      value: values.instrumental ? "instrumental" : "vocal",
      options: [
        { value: "vocal", label: "含人声" },
        { value: "instrumental", label: "纯音乐" }
      ],
      onChange: (value) => callbacks.onInstrumentalChange(value === "instrumental")
    }
  ];

  if (!values.customMode) return fields;

  fields.push(
    {
      id: "style",
      label: "音乐风格",
      type: "textarea",
      value: values.style,
      placeholder: "流派、情绪、乐器、节奏",
      onChange: callbacks.onStyleChange
    },
    {
      id: "title",
      label: "标题",
      type: "text",
      value: values.title,
      placeholder: "例如：Spring Lights",
      onChange: callbacks.onTitleChange
    },
    {
      id: "negative",
      label: "排除风格",
      type: "text",
      value: values.negativeTags,
      placeholder: "例如：Heavy Metal",
      onChange: callbacks.onNegativeTagsChange
    }
  );
  if (!values.instrumental) {
    fields.push({
      id: "vocal-gender",
      label: "人声性别",
      type: "choices",
      value: values.vocalGender || "auto",
      options: [
        { value: "auto", label: "自动" },
        { value: "f", label: "女声" },
        { value: "m", label: "男声" }
      ],
      onChange: (value) => callbacks.onVocalGenderChange(value === "auto" ? "" : value)
    });
  }
  return fields;
}
