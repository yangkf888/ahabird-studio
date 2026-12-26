import { useId, useState } from "react";
import { ChevronDown, CircleHelp, RefreshCw } from "lucide-react";
import { SpeechVoicePicker } from "../../speech/SpeechVoicePicker";
import { QWEN_SPEECH_MODEL_31, type QwenSpeechModel } from "../../speech/qwen-voice-catalog";
import "../speech-parameter-panel.css";
import { GenerationParameterFields } from "../GenerationParameterFields";
import type { VoiceClone } from "../../speech/voice-clone-client";
import type { GenerationReferenceSlotsCopy } from "../GenerationReferenceSlots";
import { ReferenceAttachments } from "../ReferenceAttachments";

export type GenerationUnavailablePanelProps = {
  title: string;
  description: string;
};

export function GenerationUnavailablePanel({
  title,
  description
}: GenerationUnavailablePanelProps) {
  return (
    <div className="generation-empty-panel flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-[20px] border border-dashed border-[var(--border)] bg-[var(--panel-soft)] p-6 text-center">
      <div className="text-lg font-semibold text-[var(--text)]">{title}</div>
      <div className="ui-empty-copy max-w-[320px]">{description}</div>
    </div>
  );
}

export type AudioReferenceShelfProps = {
  speakerReferenceSelected: boolean;
  speakerReferenceLabel: string;
  emotionReferenceSelected: boolean;
  emotionReferenceLabel: string;
  onClearSpeakerReference: () => void;
  onClearEmotionReference: () => void;
  onOpenReferenceSelector: (role: "speaker" | "emotion") => void;
  copy?: AudioReferenceShelfCopy;
};

export type AudioReferenceShelfCopy = GenerationReferenceSlotsCopy & {
  audioAriaLabel: string;
  image: string;
  video: string;
  audio: string;
  speaker: string;
  emotion: string;
};

const DEFAULT_AUDIO_REFERENCE_COPY: AudioReferenceShelfCopy = {
  audioAriaLabel: "参考音频",
  image: "图片",
  video: "视频",
  audio: "音频",
  speaker: "说话人参考",
  emotion: "情感参考",
  addPrefix: "添加",
  unsupportedPrefix: "当前模型不支持",
  replacePrefix: "替换",
  removePrefix: "删除",
  appendPrefix: "继续添加",
  countSuffix: "个",
  limitSuffix: "已达到上限"
};

export function AudioReferenceShelf({
  speakerReferenceSelected,
  speakerReferenceLabel,
  emotionReferenceSelected,
  emotionReferenceLabel,
  onClearSpeakerReference,
  onClearEmotionReference,
  onOpenReferenceSelector,
  copy = DEFAULT_AUDIO_REFERENCE_COPY
}: AudioReferenceShelfProps) {
  return (
    <ReferenceAttachments
      ariaLabel={copy.audioAriaLabel}
      copy={copy}
      disabled={speakerReferenceSelected && emotionReferenceSelected}
      onAdd={() => onOpenReferenceSelector(speakerReferenceSelected ? "emotion" : "speaker")}
      slots={[
        {
          kind: "audio",
          label: copy.audio,
          supported: true,
          limit: 2,
          assets: [
            ...(speakerReferenceSelected
              ? [{
                  id: "speaker-reference",
                  label: speakerReferenceLabel || copy.speaker,
                  onRemove: onClearSpeakerReference,
                  onReplace: () => onOpenReferenceSelector("speaker")
                }]
              : []),
            ...(emotionReferenceSelected
              ? [{
                  id: "emotion-reference",
                  label: emotionReferenceLabel || copy.emotion,
                  onRemove: onClearEmotionReference,
                  onReplace: () => onOpenReferenceSelector("emotion")
                }]
              : [])
          ],
          onAdd: () =>
            onOpenReferenceSelector(speakerReferenceSelected ? "emotion" : "speaker")
        }
      ]}
    />
  );
}

export function SystemSpeechControls({ voices, rates, voice, rate, instruction, model = QWEN_SPEECH_MODEL_31,
  onVoiceChange, onRateChange, onInstructionChange, allowClones, clones, cloneName, onCloneNameChange,
  sampleName, onCreateClone, creating, cloneError, onRefreshClones }: {
  voices: readonly string[]; rates: readonly string[]; voice: string; rate: string; instruction: string;
  model?: QwenSpeechModel;
  onVoiceChange: (value: string) => void; onRateChange: (value: string) => void;
  onInstructionChange: (value: string) => void; allowClones: boolean; clones: readonly VoiceClone[];
  cloneName: string; onCloneNameChange: (value: string) => void; sampleName: string;
  onCreateClone: () => void; creating: boolean; cloneError: string;
  onRefreshClones: () => void;
}) {
  const [cloneExpanded, setCloneExpanded] = useState(creating);
  const [sampleHelpOpen, setSampleHelpOpen] = useState(false);
  const clonePanelId = useId();
  const clonesEnabled = allowClones && model === QWEN_SPEECH_MODEL_31;
  const readyClones = clonesEnabled ? clones.filter(item => item.status === "ready" && item.targetModel === model) : [];
  const pendingClones = clonesEnabled ? clones.filter(item => item.status !== "ready" && item.targetModel === model) : [];
  const selectedClone = readyClones.find(item => item.voiceRef === voice);
  const statuses = { creating: "创建中", ready: "已就绪", failed: "创建失败", uncertain: "等待核对" };
  return <div className="speech-parameter-panel">
    <div className="speech-parameter-panel__voice">
      <div className="speech-parameter-panel__label"><span>音色</span>
        <span className="speech-parameter-panel__kind">{selectedClone ? "我的音色" : "内置音色"}</span></div>
      <SpeechVoicePicker model={model} voices={voices} clones={readyClones} value={voice} onChange={onVoiceChange}
        instruction={instruction} onInstructionChange={onInstructionChange} />
    </div>
    <GenerationParameterFields groups={[{ id: "speech", fields: [
      { id: "speech-rate", label: "语速", type: "discrete-range", value: rate,
        options: rates.map(value => ({ value, label: `${value}×` })), onChange: onRateChange },
      { id: "speech-instruction", label: "表达指令", type: "textarea", value: instruction,
        placeholder: "例如：自然、轻快地讲述", onChange: value => onInstructionChange(value.slice(0, 1000)) }
    ] }]} />
    {clonesEnabled ? <section className="speech-clone-section">
      <div className="speech-clone-section__header">
        <button type="button" className="speech-clone-section__toggle" aria-expanded={cloneExpanded}
          aria-controls={clonePanelId} onClick={() => setCloneExpanded(value => !value)}>
          <span>创建克隆音色</span><ChevronDown size={14} aria-hidden="true" /></button>
        <button type="button" className="speech-clone-section__refresh" aria-label="刷新音色" title="刷新音色"
          onClick={onRefreshClones} disabled={creating}><RefreshCw size={13} aria-hidden="true" /></button>
      </div>
      {cloneExpanded ? <div id={clonePanelId} className="speech-clone-section__form">
        <label className="speech-clone-section__name"><span>音色名称</span>
          <input className="speech-clone-section__input" aria-label="克隆音色名称" value={cloneName} disabled={creating}
            maxLength={80} placeholder="例如：品牌旁白" onChange={event => onCloneNameChange(event.target.value)} /></label>
        <div className="speech-clone-section__sample" title={sampleName || undefined}>
          <span>{sampleName ? `参考音色：${sampleName}` : "先在输入框的 ＋ 中添加参考音色"}</span>
          <button type="button" className="speech-clone-section__help" aria-label="查看样本要求" aria-expanded={sampleHelpOpen}
            onClick={() => setSampleHelpOpen(value => !value)}><CircleHelp size={13} aria-hidden="true" /></button>
        </div>
        {sampleHelpOpen ? <p className="speech-clone-section__requirements">WAV（16 bit）/ MP3 / M4A，5–60 秒，≤10 MB，采样率≥16 kHz。建议 10–20 秒清晰人声。</p> : null}
        <button type="button" className="speech-clone-section__create" disabled={creating || !cloneName.trim() || !sampleName}
          onClick={onCreateClone}>{creating ? "正在创建…" : "创建音色"}</button>
      </div> : null}
      {cloneError ? <p role="alert" className="speech-clone-section__error">{cloneError}</p> : null}
      {pendingClones.length > 0 ? <div className="speech-clone-section__statuses" aria-label="克隆音色状态">
        {pendingClones.map(item => <div key={item.id} className="speech-clone-section__status">
          <span title={item.name}>{item.name}</span><span>{statuses[item.status]}</span></div>)}
      </div> : null}
    </section> : null}
  </div>;
}


export function SpeechCloneReferenceShelf({ sample, disabled, onSelect, onRemove }: {
  sample: { id: string; title?: string; url?: string } | null; disabled: boolean; onSelect: () => void; onRemove: () => void;
}) {
  return <ReferenceAttachments ariaLabel="参考音色" copy={DEFAULT_AUDIO_REFERENCE_COPY}
    disabled={disabled || Boolean(sample)} onAdd={onSelect} slots={[{
      kind: "audio", label: "参考音色", supported: true, limit: 1,
      assets: sample ? [{ id: sample.id, label: sample.title || "参考音色", previewUrl: sample.url, originalUrl: sample.url, onRemove, onReplace: onSelect }] : [],
      onAdd: onSelect
    }]} />;
}
