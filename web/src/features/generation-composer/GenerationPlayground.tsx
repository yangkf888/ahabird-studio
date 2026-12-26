import { useEffect, type ReactNode } from "react";
import type { ComposerDensity } from "../../components/ui/composer-surface";
import type { PromptFieldCopy } from "../../components/ui/prompt-field";
import {
  GenerationComposer,
  type GenerationComposerControl,
  type GenerationComposerOption
} from "./GenerationComposer";

export type GenerationPlaygroundProps = {
  ariaLabel: string;
  kindValue: string;
  kindOptions: readonly GenerationComposerOption[];
  onKindChange: (value: string) => void;
  modelValue?: string;
  modelOptions?: readonly GenerationComposerOption[];
  modelChannelBoard?: GenerationComposerControl["channelBoard"];
  onModelChange?: (value: string) => void;
  modelTooltip?: string;
  modelUnavailableLabel?: string;
  generationModeValue?: string;
  generationModeOptions?: readonly GenerationComposerOption[];
  showGenerationModeControl?: boolean;
  onGenerationModeChange?: (value: string) => void;
  promptLabel: string;
  promptName?: string;
  promptValue: string;
  promptPlaceholder: string;
  promptMaxLength?: number;
  mentionSuggestions?: Parameters<typeof GenerationComposer>[0]["mentionSuggestions"];
  getMentionSuggestions?: Parameters<typeof GenerationComposer>[0]["getMentionSuggestions"];
  onMentionSelect?: Parameters<typeof GenerationComposer>[0]["onMentionSelect"];
  mentionScopeKey?: string;
  mentionSourceMenu?: boolean;
  inputAccessory?: ReactNode;
  promptPrefix?: ReactNode;
  leadingContent?: ReactNode;
  presetControls?: ReactNode;
  headerStatus?: ReactNode;
  toolbarExtras?: ReactNode;
  parameterSummary?: string;
  parameterContent?: ReactNode;
  parameterLabel?: string;
  notice?: ReactNode;
  error?: ReactNode;
  submitting?: boolean;
  submitDisabled?: boolean;
  submitLabel?: string;
  onPromptChange: (value: string) => void;
  onSubmit: () => void;
  className?: string;
  density?: ComposerDensity;
  controlLabels?: {
    generationType: string;
    model: string;
    generationMode: string;
  };
  mentionReferenceLabel?: string;
  mentionPosition?: Parameters<typeof GenerationComposer>[0]["mentionPosition"];
  promptFieldCopy?: PromptFieldCopy;
};

export function GenerationPlayground({
  ariaLabel,
  kindValue,
  kindOptions,
  onKindChange,
  modelValue = "",
  modelOptions = [],
  modelChannelBoard,
  onModelChange,
  modelTooltip,
  modelUnavailableLabel,
  generationModeValue = "",
  generationModeOptions = [],
  showGenerationModeControl: keepGenerationModeControl = false,
  onGenerationModeChange,
  promptLabel,
  promptName,
  promptValue,
  promptPlaceholder,
  promptMaxLength,
  mentionSuggestions,
  getMentionSuggestions,
  onMentionSelect,
  mentionScopeKey,
  mentionSourceMenu,
  inputAccessory,
  promptPrefix,
  leadingContent,
  presetControls,
  headerStatus,
  toolbarExtras,
  parameterSummary,
  parameterContent,
  parameterLabel,
  notice,
  error,
  submitting,
  submitDisabled,
  submitLabel,
  onPromptChange,
  onSubmit,
  className,
  density,
  controlLabels = {
    generationType: "切换生成类型",
    model: "选择模型",
    generationMode: "生成模式"
  },
  mentionReferenceLabel,
  mentionPosition,
  promptFieldCopy
}: GenerationPlaygroundProps) {
  const availableGenerationModes = generationModeOptions.filter((option) => !option.disabled);
  const showGenerationModeControl = keepGenerationModeControl || availableGenerationModes.length > 1;
  const generationModeIsAvailable = availableGenerationModes.some(
    (option) => option.value === generationModeValue
  );
  const availableGenerationModeValue = availableGenerationModes[0]?.value || "";
  const generationModeOptionKey = generationModeOptions
    .map((option) => `${option.value}:${option.disabled ? "disabled" : "enabled"}`)
    .join("|");

  useEffect(() => {
    if (
      showGenerationModeControl &&
      !generationModeIsAvailable &&
      availableGenerationModeValue &&
      onGenerationModeChange
    ) {
      onGenerationModeChange(availableGenerationModeValue);
    }
  }, [
    availableGenerationModeValue,
    generationModeIsAvailable,
    generationModeOptionKey,
    onGenerationModeChange,
    showGenerationModeControl
  ]);

  const kindControl: GenerationComposerControl = {
    ariaLabel: controlLabels.generationType,
    value: kindValue,
    options: kindOptions,
    onChange: onKindChange
  };
  const modelControl: GenerationComposerControl | null =
    onModelChange
      ? {
          ariaLabel: controlLabels.model,
          value: modelValue,
          options: modelOptions,
          channelBoard: modelChannelBoard,
          onChange: onModelChange,
          tooltip: modelTooltip,
          emptyLabel: modelUnavailableLabel
        }
      : null;
  const generationModeControl: GenerationComposerControl | null =
    showGenerationModeControl && onGenerationModeChange
      ? {
          ariaLabel: controlLabels.generationMode,
          value: generationModeValue,
          options: generationModeOptions,
          onChange: onGenerationModeChange
        }
      : null;

  return (
    <GenerationComposer
      ariaLabel={ariaLabel}
      className={className}
      density={density}
      promptLabel={promptLabel}
      promptName={promptName}
      value={promptValue}
      placeholder={promptPlaceholder}
      maxLength={promptMaxLength}
      mentionSuggestions={mentionSuggestions}
      getMentionSuggestions={getMentionSuggestions}
      onMentionSelect={onMentionSelect}
      mentionScopeKey={mentionScopeKey}
      mentionSourceMenu={mentionSourceMenu}
      inputAccessory={inputAccessory}
      promptPrefix={promptPrefix}
      leadingContent={leadingContent}
      presetControls={presetControls}
      headerStatus={headerStatus}
      toolbarExtras={toolbarExtras}
      onChange={onPromptChange}
      mode={kindOptions.length ? kindControl : null}
      model={modelControl}
      generationMode={generationModeControl}
      parameterSummary={parameterSummary}
      parameterContent={parameterContent}
      parameterLabel={parameterLabel}
      notice={notice}
      error={error}
      submitting={submitting}
      submitDisabled={submitDisabled}
      submitLabel={submitLabel}
      onSubmit={onSubmit}
      mentionReferenceLabel={mentionReferenceLabel}
      mentionPosition={mentionPosition}
      promptFieldCopy={promptFieldCopy}
    />
  );
}
