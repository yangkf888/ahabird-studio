import type { ModelChannelSection } from "@ahabird/frontend-core/model-channel-groups";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode
} from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { ComposerSendButton, ComposerSurface, type ComposerDensity } from "../../components/ui/composer-surface";
import {
  DEFAULT_PROMPT_FIELD_COPY,
  PromptField,
  type PromptFieldCopy,
  type PromptFieldHandle
} from "../../components/ui/prompt-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "../../components/ui/select";
import type { PromptMentionSuggestion, PromptMentionSelectHandler } from "../../lib/prompt-mentions";
import { cn } from "../../lib/cn";
import { GenerationParameterPopoverPanel } from "./GenerationParameterPopoverPanel";
import { GenerationModelPicker } from "./GenerationModelPicker";
import "./generation-composer.css";

export type GenerationComposerOption = {
  channelGroup?: ModelChannelSection;
  resolutionOptions?: readonly string[];
  value: string;
  label: string;
  description?: string | null;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  model?: string | null;
  providerId?: string | null;
  providerLabel?: string | null;
  tool?: string | null;
  icon?: ReactNode;
  disabled?: boolean;
  disabledReason?: string | null;
};

export type GenerationComposerControl = {
  channelBoard?: "image" | "video";
  ariaLabel: string;
  value: string;
  options: readonly GenerationComposerOption[];
  onChange: (value: string) => void;
  icon?: ReactNode;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  tooltip?: string;
  emptyLabel?: string;
};

const GenerationPromptInsertionContext = createContext<(text: string) => void>(() => undefined);

export function useGenerationPromptInsertion() {
  return useContext(GenerationPromptInsertionContext);
}

type GenerationComposerSurfaceProps = HTMLAttributes<HTMLElement> & {
  ariaLabel: string;
  density?: ComposerDensity;
};

export function GenerationComposerSurface({
  ariaLabel,
  density,
  className,
  children,
  ...props
}: GenerationComposerSurfaceProps) {
  return <ComposerSurface as="section" density={density ?? "compact"} {...props}
    className={cn("generation-composer-surface", className)} aria-label={ariaLabel}>{children}</ComposerSurface>;
}

export type GenerationComposerProps = {
  ariaLabel: string;
  promptLabel: string;
  promptName?: string;
  value: string;
  placeholder: string;
  maxLength?: number;
  mentionSuggestions?: PromptMentionSuggestion[];
  getMentionSuggestions?: () => PromptMentionSuggestion[];
  onMentionSelect?: PromptMentionSelectHandler;
  mentionScopeKey?: string;
  mentionSourceMenu?: boolean;
  inputAccessory?: ReactNode;
  promptPrefix?: ReactNode;
  leadingContent?: ReactNode;
  presetControls?: ReactNode;
  headerStatus?: ReactNode;
  toolbarExtras?: ReactNode;
  onChange: (value: string) => void;
  mode?: GenerationComposerControl | null;
  model?: GenerationComposerControl | null;
  generationMode?: GenerationComposerControl | null;
  parameterSummary?: string;
  parameterContent?: ReactNode;
  parameterLabel?: string;
  notice?: ReactNode;
  error?: ReactNode;
  submitting?: boolean;
  submitDisabled?: boolean;
  submitLabel?: string;
  onSubmit: () => void;
  className?: string;
  density?: ComposerDensity;
  mentionReferenceLabel?: string;
  mentionPosition?: "start" | "end";
  promptFieldCopy?: PromptFieldCopy;
};

export function GenerationComposerSelect({
  control,
  kind
}: {
  control: GenerationComposerControl;
  kind: "mode" | "model" | "generation-mode";
}) {
  if (kind === "model") return <GenerationModelPicker control={control} />;
  const selected =
    control.options.find((option) => option.value === control.value) ||
    control.options[0] ||
    null;
  const value = selected?.value || "";

  return (
    <Select
      value={value}
      onValueChange={control.onChange}
      className={cn(
        "generation-composer__control",
        `generation-composer__control--${kind}`,
        control.className
      )}
    >
      <SelectTrigger
        className={cn("generation-composer__control-trigger", "ui-composer-tool", control.triggerClassName)}
        aria-label={control.ariaLabel}
        title={control.tooltip || undefined}
        data-canvas-tooltip={control.tooltip || undefined}
        disabled={!selected}
      >
        {selected?.icon || control.icon ? (
          <span className="generation-composer__control-icon" aria-hidden="true">
            {selected?.icon || control.icon}
          </span>
        ) : null}
        <SelectValue>
          <span className="generation-composer__control-label">
            {selected?.label || control.ariaLabel}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        portal
        className={cn(
          "generation-composer__control-menu",
          "ui-composer-menu",
          control.menuClassName
        )}
        maxHeight={260}
      >
        {control.options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            <span className="generation-composer__menu-option">
              {option.icon ? <span aria-hidden="true">{option.icon}</span> : null}
              <span>{option.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function GenerationComposer({
  ariaLabel,
  promptLabel,
  promptName,
  value,
  placeholder,
  maxLength,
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
  onChange,
  mode,
  model,
  generationMode,
  parameterSummary = "参数设置",
  parameterContent,
  parameterLabel = "生成参数",
  notice,
  error,
  submitting = false,
  submitDisabled = false,
  submitLabel = "开始生成",
  onSubmit,
  className,
  density = "compact",
  mentionReferenceLabel = "引用参考素材",
  mentionPosition = "start",
  promptFieldCopy = DEFAULT_PROMPT_FIELD_COPY
}: GenerationComposerProps) {
  const [parameterOpen, setParameterOpen] = useState(false);
  const [editorElement, setEditorElement] = useState<HTMLDivElement | null>(null);
  const parameterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const promptFieldRef = useRef<PromptFieldHandle | null>(null);
  const insertPromptText = useCallback((text: string) => {
    promptFieldRef.current?.insertTextAtSelection(text);
  }, []);
  const mentionTrigger = <button
    type="button"
    className={cn("generation-composer__mention-trigger", "ui-composer-tool")}
    aria-label={mentionReferenceLabel}
    title={mentionReferenceLabel}
    onClick={() => promptFieldRef.current?.insertMentionTrigger()}
  >@</button>;

  return (
    <GenerationPromptInsertionContext.Provider value={insertPromptText}>
      <GenerationComposerSurface
        ariaLabel={ariaLabel}
        density={density}
        className={cn("generation-composer", className)}
      >
      <div className="generation-composer__editor" ref={setEditorElement}>
        {presetControls || headerStatus ? (
          <div className={cn("generation-composer__preset-row", headerStatus && "generation-composer__preset-row--with-status")}>
            {presetControls ? <div className="generation-composer__preset-controls">{presetControls}</div> : null}
            {headerStatus ? <div className="generation-composer__header-status">{headerStatus}</div> : null}
          </div>
        ) : null}
        {leadingContent ? (
          <div className="generation-composer__leading">{leadingContent}</div>
        ) : null}
        {promptPrefix ? (
          <div className="generation-composer__prompt-prefix">{promptPrefix}</div>
        ) : null}

        <PromptField
          ref={promptFieldRef}
          label={null}
          name={promptName}
          wrapperClassName="generation-composer__prompt-field"
          className="generation-composer__textarea"
          aria-label={promptLabel}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          expansionMode="inline"
          onValueChange={onChange}
          mentionSuggestions={mentionSuggestions}
          getMentionSuggestions={getMentionSuggestions}
          onMentionSelect={onMentionSelect}
          mentionScopeKey={mentionScopeKey}
          mentionSourceMenu={mentionSourceMenu}
          inputAccessory={inputAccessory}
          visualizePromptTokens
          characterCountClassName="generation-composer__character-count"
          expandButtonPortalTarget={editorElement}
          copy={promptFieldCopy}
        />
      </div>

      {error || notice ? (
        <div className="generation-composer__status-row" aria-live="polite">
          <div className="generation-composer__message-stack">
            {error ? <div className="generation-composer__error">{error}</div> : null}
            {notice ? <div className="generation-composer__notice">{notice}</div> : null}
          </div>
        </div>
      ) : null}

      <div className={cn("generation-composer__toolbar", "ui-composer-toolbar")}>
        <div className="generation-composer__controls">
          {mentionPosition === "start" && mentionTrigger}
          {mode ? <GenerationComposerSelect control={mode} kind="mode" /> : null}
          {model ? <GenerationComposerSelect control={model} kind="model" /> : null}
          {generationMode ? (
            <GenerationComposerSelect control={generationMode} kind="generation-mode" />
          ) : null}
          {parameterContent ? (
            <div className="generation-composer__parameter-root">
              <button
                ref={parameterTriggerRef}
                type="button"
                className={cn("generation-composer__parameter-trigger", "ui-composer-tool")}
                aria-label={parameterLabel}
                aria-haspopup="dialog"
                aria-expanded={parameterOpen}
                onClick={() => setParameterOpen((current) => !current)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span>{parameterSummary}</span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "generation-composer__parameter-chevron",
                    parameterOpen && "is-open"
                  )}
                  aria-hidden="true"
                />
              </button>
              {parameterOpen ? (
                <GenerationParameterPopoverPanel
                  ariaLabel={parameterLabel}
                  className={cn("generation-composer__parameter-panel", "ui-composer-menu")}
                  anchorRef={parameterTriggerRef}
                  triggerRef={parameterTriggerRef}
                  onClose={() => setParameterOpen(false)}
                >
                  {parameterContent}
                </GenerationParameterPopoverPanel>
              ) : null}
            </div>
          ) : null}
          {toolbarExtras ? (
            <div className="generation-composer__toolbar-extras">{toolbarExtras}</div>
          ) : null}
          {mentionPosition === "end" && mentionTrigger}
        </div>

        <div className="generation-composer__actions">
          <ComposerSendButton
            type="button"
            className="generation-composer__send"

            aria-label={submitLabel}
            title={submitLabel}
            disabled={submitting || submitDisabled}
            onClick={onSubmit}
            loading={submitting}
            iconSize={21}
            spinnerClassName="generation-composer__spinner"
          />
        </div>
      </div>
      </GenerationComposerSurface>
    </GenerationPromptInsertionContext.Provider>
  );
}
