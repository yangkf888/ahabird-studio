import { useId, useImperativeHandle, useRef, type KeyboardEventHandler, type ReactNode, type Ref } from "react";
import { AtSign } from "lucide-react";
import { ComposerSendButton, ComposerSurface, type ComposerDensity } from "../../components/ui/composer-surface";

import { PromptField, type PromptFieldHandle } from "../../components/ui/prompt-field";
import type { PromptMentionSelectHandler, PromptMentionSuggestion } from "../../lib/prompt-mentions";

import "./agent-composer.css";

type AgentComposerProps = {
  className?: string;
  density: ComposerDensity;
  inputRef?: Ref<HTMLTextAreaElement>;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  onSubmit: () => void;
  mentionSuggestions?: PromptMentionSuggestion[];
  getMentionSuggestions?: () => PromptMentionSuggestion[];
  onMentionSelect?: PromptMentionSelectHandler;
  mentionScopeKey?: string;
  mentionDisabled?: boolean;
  showMentionButton?: boolean;
  leadingContent?: ReactNode;
  controls?: ReactNode;
  sendDisabled: boolean;
  sending: boolean;
};

/** One input layout for Agent home, narrative entry, and project conversations. */
export function AgentComposer({
  className,
  density,
  inputRef,
  value,
  placeholder,
  onChange,
  onFocus,
  onKeyDown,
  onSubmit,
  mentionSuggestions,
  getMentionSuggestions,
  onMentionSelect,
  mentionScopeKey,
  mentionDisabled = false,
  showMentionButton = true,
  leadingContent,
  controls,
  sendDisabled,
  sending
}: AgentComposerProps) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const promptField = useRef<PromptFieldHandle>(null);
  const mentionsEnabled = Boolean(getMentionSuggestions || mentionSuggestions);
  const inputId = useId();
  useImperativeHandle(inputRef, () => textarea.current!, []);
  return <ComposerSurface as="form" density={density} className={`creative-composer agent-composer${className ? ` ${className}` : ""}`}
    onSubmit={event => { event.preventDefault(); onSubmit(); }}>
    {leadingContent}
    <PromptField ref={promptField} inputRef={textarea} id={inputId} label={null} aria-label="告诉 Agent 你想创作什么"
      wrapperClassName="agent-composer-input" placeholder={placeholder} value={value} expandable={false} showCharacterCount={false}
      mentionSuggestions={mentionDisabled ? undefined : mentionSuggestions} getMentionSuggestions={mentionDisabled ? undefined : getMentionSuggestions} onMentionSelect={onMentionSelect}
      mentionScopeKey={mentionScopeKey} mentionSourceMenu={mentionsEnabled && !mentionDisabled}
      onFocus={onFocus} onValueChange={onChange} onKeyDown={event => {
        if (!event.nativeEvent.isComposing && event.keyCode !== 229) onKeyDown?.(event);
      }} />
    <div className="creative-composer-controls ui-composer-toolbar">
      {mentionsEnabled && showMentionButton && <button type="button" className="ui-composer-tool" aria-label="引用素材" title="引用素材（@）"
        disabled={mentionDisabled} onMouseDown={event => event.preventDefault()} onClick={() => promptField.current?.insertMentionTrigger()}>
        <AtSign size={15} aria-hidden="true" />
      </button>}
      {controls}
      <ComposerSendButton type="submit" className="creative-send" aria-label="开始创作"
        disabled={sendDisabled} loading={sending} spinnerClassName="agent-chat-spin" />
    </div>
  </ComposerSurface>;
}
