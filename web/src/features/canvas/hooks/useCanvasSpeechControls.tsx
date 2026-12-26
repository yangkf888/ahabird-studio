import { useCallback, useLayoutEffect, useRef } from "react";
import { SystemSpeechControls, SpeechCloneReferenceShelf } from "../../generation-composer/components/GenerationComposeForms";
import { useVoiceClones } from "../../speech/use-voice-clones";
import type { V2PublicModelCapabilityContract } from "../../model-scenes/model-capability";
import type { CanvasPromptComposerParameters, CanvasPromptComposerReferenceSlot } from "../components/CanvasPromptComposer";
import { CANVAS_AUDIO_SPEAKER_SLOT_KEY } from "../canvasAudioModelOptions";
import { resolveCanvasSpeechValues } from "../v2-canvas-audio";
import { QWEN_SPEECH_MODEL_31, type QwenSpeechModel } from "../../speech/qwen-voice-catalog";

type Args = { enabled: boolean; token?: string | null; scopeKey: string; model?: QwenSpeechModel;
  capability?: V2PublicModelCapabilityContract; parameters: CanvasPromptComposerParameters;
  referenceSlots: CanvasPromptComposerReferenceSlot[]; onChange?: (patch: Partial<CanvasPromptComposerParameters>) => void;
  onSelectSample?: () => void; beforeCreate?: () => Promise<boolean> };
export function useCanvasSpeechControls({ enabled, token, scopeKey, model = QWEN_SPEECH_MODEL_31, capability, parameters,
  referenceSlots, onChange, onSelectSample, beforeCreate }: Args) {
  const live = useRef({ mounted: true, scopeKey });
  useLayoutEffect(() => { const current = { mounted: true, scopeKey }; live.current = current; return () => { current.mounted = false; }; }, [scopeKey, model]);
  const withAccessToken = useCallback(async <T,>(operation: (value: string) => Promise<T>): Promise<T> => {
    if (!token) throw new Error("请先打开本地工作空间");
    return operation(token);
  }, [token]);
  const allowClones = enabled && model === QWEN_SPEECH_MODEL_31 && capability?.schema.fields.find(field => field.path === "voice")?.allowCustomVoices === true;
  const voices = useVoiceClones({ enabled: allowClones && Boolean(token), scopeKey: `${scopeKey}:${model}`, withAccessToken });
  const values = resolveCanvasSpeechValues(capability, parameters);
  const fields = capability?.schema.fields;
  const sample = referenceSlots.find(slot => slot.key === CANVAS_AUDIO_SPEAKER_SLOT_KEY);
  const sampleAssetId = sample?.assetIds?.[0];
  const sampleUrl = sample?.urls?.[0];
  const sampleName = sampleAssetId && sampleUrl ? "已选择参考音色" : "";
  const selected = sampleUrl ? { id: sampleAssetId || sampleUrl, url: sampleUrl, title: "参考音色" } : null;
  const createClone = async () => {
    const currentScope = live.current;
    if (!allowClones || !sampleAssetId || !beforeCreate || !await beforeCreate() || !currentScope.mounted || live.current !== currentScope) return;
    const item = await voices.create({ assetId: sampleAssetId, name: String(parameters.voiceCloneName || "").trim() });
    if (item?.status === "ready" && currentScope.mounted && live.current === currentScope) onChange?.({ voice: item.voiceRef });
  };
  return {
    parameterContent: enabled ? <SystemSpeechControls model={model} voices={fields?.find(field => field.path === "voice")?.enum ?? []}
      rates={fields?.find(field => field.path === "rate")?.enum ?? []} voice={values.voice} rate={values.rate} instruction={values.instruction}
      onVoiceChange={voice => onChange?.({ voice })} onRateChange={rate => onChange?.({ rate })} onInstructionChange={instruction => onChange?.({ instruction })}
      allowClones={allowClones && Boolean(beforeCreate)} clones={voices.items}
      cloneName={String(parameters.voiceCloneName || "")} onCloneNameChange={voiceCloneName => onChange?.({ voiceCloneName })}
      sampleName={sampleName} onCreateClone={() => { void createClone(); }} creating={voices.creating} cloneError={voices.error}
      onRefreshClones={() => { void voices.refresh(); }} /> : null,
    referenceContent: allowClones ? <SpeechCloneReferenceShelf
      sample={selected} disabled={voices.creating || !onSelectSample} onSelect={() => onSelectSample?.()} onRemove={() => sample?.onRemove?.(sampleUrl)} /> : null
  };
}
