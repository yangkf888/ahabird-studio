import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CompositionEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes
} from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2 } from "lucide-react";
import { cn } from "../../lib/cn";
import {
  applyPromptMentionSuggestion,
  resolvePromptMentionQuery,
  type PromptMentionQuery,
  type PromptMentionSuggestion,
  type PromptMentionSelection,
  type PromptMentionSelectHandler
} from "../../lib/prompt-mentions";
import {
  PromptTokenEditor,
  type PromptTokenEditorHandle
} from "./prompt-token-editor";
import { Textarea } from "./textarea";
import { PromptMentionMenu, type PromptMentionMenuHandle } from "./prompt-mention-menu";

export type PromptFieldHandle = {
  insertMentionTrigger: () => void;
  insertTextAtSelection: (text: string) => void;
};

export type PromptFieldCopy = {
  defaultLabel: string;
  noMentionMatches: string;
  collapseEditor: string;
  collapse: string;
  expandedEditorPrefix: string;
  collapsePrompt: string;
  expandPrompt: string;
  enlargePrompt: string;
  expand: string;
  enlarge: string;
  characterUnit: string;
};

export const DEFAULT_PROMPT_FIELD_COPY: PromptFieldCopy = {
  defaultLabel: "提示词",
  noMentionMatches: "没有可用的参考图匹配项",
  collapseEditor: "收起编辑器",
  collapse: "收起",
  expandedEditorPrefix: "大编辑器：",
  collapsePrompt: "收起提示词框",
  expandPrompt: "展开提示词框",
  enlargePrompt: "放大编辑提示词",
  expand: "展开",
  enlarge: "放大编辑",
  characterUnit: "字"
};

type PromptFieldProps = {
  /** DOM access for plain-text integrations that retain their own focus/expansion controls. */
  inputRef?: Ref<HTMLTextAreaElement>;
  label?: ReactNode;
  helperText?: ReactNode;
  inputAccessory?: ReactNode;
  wrapperClassName?: string;
  mentionSuggestions?: PromptMentionSuggestion[];
  getMentionSuggestions?: () => PromptMentionSuggestion[];
  onMentionSelect?: PromptMentionSelectHandler;
  mentionScopeKey?: string;
  mentionSourceMenu?: boolean;
  onValueChange?: (value: string) => void;
  expandable?: boolean;
  expansionMode?: "dialog" | "inline";
  expandedTitle?: string;
  showCharacterCount?: boolean;
  characterCountClassName?: string;
  visualizePromptTokens?: boolean;
  expandButtonPortalTarget?: HTMLElement | null;
  copy?: PromptFieldCopy;
} & TextareaHTMLAttributes<HTMLTextAreaElement>;

function textareaMentionAnchor(textarea: HTMLTextAreaElement, start: number): DOMRect {
  const rect = textarea.getBoundingClientRect();
  if (!rect.width || !rect.height) return rect;
  const style = getComputedStyle(textarea), mirror = document.createElement("div"), marker = document.createElement("span");
  Object.assign(mirror.style, { position: "fixed", left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`,
    boxSizing: style.boxSizing, padding: style.padding, border: style.border, whiteSpace: "pre-wrap", overflowWrap: "break-word",
    font: style.font, fontSize: style.fontSize, fontFamily: style.fontFamily, fontWeight: style.fontWeight,
    letterSpacing: style.letterSpacing, lineHeight: style.lineHeight, textIndent: style.textIndent,
    visibility: "hidden", pointerEvents: "none" });
  mirror.textContent = textarea.value.slice(0, start); marker.textContent = "@"; mirror.append(marker);
  document.body.append(mirror);
  try {
    const at = marker.getBoundingClientRect();
    return new DOMRect(at.left - textarea.scrollLeft, at.top - textarea.scrollTop, at.width,
      at.height || Number.parseFloat(style.lineHeight) || 20);
  } finally { mirror.remove(); }
}

export const PromptField = forwardRef<PromptFieldHandle, PromptFieldProps>(function PromptField({
  inputRef,
  label = "提示词",
  helperText,
  inputAccessory,
  className,
  wrapperClassName,
  mentionSuggestions = [],
  getMentionSuggestions,
  onMentionSelect,
  mentionScopeKey,
  mentionSourceMenu = false,
  onValueChange,
  expandable = true,
  expansionMode = "dialog",
  expandedTitle,
  showCharacterCount = true,
  characterCountClassName,
  visualizePromptTokens = false,
  expandButtonPortalTarget,
  copy = DEFAULT_PROMPT_FIELD_COPY,
  onChange,
  onBeforeInput,
  onClick,
  onKeyDown,
  onKeyUp,
  onSelect,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  onScroll,
  value,
  maxLength,
  id,
  ...props
}: PromptFieldProps, forwardedRef) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  useImperativeHandle(inputRef, () => textareaRef.current!, []);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mentionMenuRef = useRef<PromptMentionMenuHandle | null>(null);
  const tokenEditorRef = useRef<PromptTokenEditorHandle | null>(null);
  const expandedTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const generatedId = useId();
  const pendingSelectionRef = useRef<{
    value: string;
    selectionStart: number | null;
    selectionEnd: number | null;
  } | null>(null);
  const lastSelectionRef = useRef<{ selectionStart: number; selectionEnd: number } | null>(null);
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const composingRef = useRef(false);
  const compositionCommitRef = useRef<{
    value: string;
    data: string;
    selectionStart: number | null;
    selectionEnd: number | null;
  } | null>(null);
  const [activeMentionQuery, setActiveMentionQuery] = useState<PromptMentionQuery | null>(null);
  const mentionMenuOpen = activeMentionQuery !== null;
  // Token metadata stays available during ordinary typing. The full source
  // catalog is needed only when the user is actually choosing a reference.
  const menuMentionSuggestions = useMemo(() => mentionMenuOpen && getMentionSuggestions
    ? getMentionSuggestions() : mentionSuggestions, [mentionMenuOpen, getMentionSuggestions, mentionSuggestions]);
  const [mentionSearch, setMentionSearch] = useState<string | null>(null);
  const dismissedMentionRef = useRef<{ value: string; query: PromptMentionQuery; revision: number } | null>(null);
  const [mentionPending, setMentionPending] = useState(false);
  const [mentionError, setMentionError] = useState("");
  const [selectedMentions, setSelectedMentions] = useState<Array<{
    suggestion: PromptMentionSuggestion; scope: string | undefined; catalogKey: string;
  }>>([]);
  const mentionRequestRef = useRef(0);
  const mentionEditRef = useRef(0);
  const mentionMountedRef = useRef(true);
  const mentionScopeRef = useRef(mentionScopeKey);
  const currentScopeRef = useRef(mentionScopeKey);
  currentScopeRef.current = mentionScopeKey;
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [expandedDraftValue, setExpandedDraftValue] = useState("");
  const isControlled = value !== undefined;
  const renderedValue = isControlled && draftValue !== null ? draftValue : value;
  const textareaId = id ?? generatedId;
  const renderedTextValue = Array.isArray(renderedValue)
    ? renderedValue.join("")
    : String(renderedValue ?? "");
  const renderedTextRef = useRef(renderedTextValue);
  renderedTextRef.current = renderedTextValue;
  const characterCountValue = renderedTextValue;
  const characterCount = characterCountValue.length;
  const characterCountText =
    typeof maxLength === "number" && maxLength > 0
      ? `${characterCount} / ${maxLength}`
      : `${characterCount} ${copy.characterUnit}`;
  const hasInputAccessory = Boolean(inputAccessory);
  const expandedTitleId = `${textareaId}-expanded-title`;
  const resolvedExpandedTitle =
    expandedTitle || (typeof label === "string" && label.trim() ? label : copy.defaultLabel);

  const mentionCatalogKey = JSON.stringify(mentionSuggestions.map(item => [item.id, item.value, item.previewUrl, item.mediaType, item.aliases]));
  const mentionCatalogRef = useRef(mentionCatalogKey);
  mentionCatalogRef.current = mentionCatalogKey;
  const tokenMentionSuggestions = useMemo(() => {
    const pending = selectedMentions.filter(item => item.scope === mentionScopeKey && item.catalogKey === mentionCatalogKey &&
      !mentionSuggestions.some(current => current.value && (current.id === item.suggestion.id || current.value === item.suggestion.value)));
    return [...mentionSuggestions, ...pending.map(item => item.suggestion)];
  }, [mentionCatalogKey, mentionScopeKey, mentionSuggestions, selectedMentions]);
  useLayoutEffect(() => {
    setSelectedMentions(current => {
      const pending = current.filter(item => item.scope === mentionScopeKey && item.catalogKey === mentionCatalogKey &&
        !mentionSuggestions.some(option => option.value && (option.id === item.suggestion.id || option.value === item.suggestion.value)));
      return pending.length === current.length ? current : pending;
    });
  }, [mentionCatalogKey, mentionScopeKey, mentionSuggestions]);
  useEffect(() => {
    mentionMountedRef.current = true;
    return () => { mentionMountedRef.current = false; };
  }, []);
  useLayoutEffect(() => {
    if (mentionScopeRef.current === mentionScopeKey) return;
    mentionScopeRef.current = mentionScopeKey;
    mentionRequestRef.current++;
    pendingSelectionRef.current = null;
    lastSelectionRef.current = null;
    setDraftValue(null);
    setSelectedMentions([]);
    setActiveMentionQuery(null);
    setMentionSearch(null);
    dismissedMentionRef.current = null;
    setMentionPending(false);
    setMentionError("");
  }, [mentionScopeKey]);

  const syncMentionQuery = useCallback(
    (value: string, selectionStart: number | null | undefined) => {
      if (!mentionSourceMenu && !getMentionSuggestions && mentionSuggestions.length === 0) {
        setActiveMentionQuery(null);
        return;
      }
      const query = resolvePromptMentionQuery(value, selectionStart);
      const dismissed = dismissedMentionRef.current;
      if (dismissed && dismissed.revision === mentionEditRef.current && dismissed.value === value && query?.rangeStart === dismissed.query.rangeStart &&
        query.rangeEnd === dismissed.query.rangeEnd && query.query === dismissed.query.query) {
        setActiveMentionQuery(null); return;
      }
      dismissedMentionRef.current = null;
      // Selection reports at the end of a completed atomic tag are navigation,
      // not a fresh @ search. Plain and dialog textareas keep their query behavior.
      const completedAtom = visualizePromptTokens && !(expandedOpen && expansionMode === "dialog") && query &&
        tokenMentionSuggestions.some(item => item.value.length > 1 &&
          [item.value, ...(item.aliases || [])].includes(value.slice(query.rangeStart, query.rangeEnd)));
      const nextMentionQuery = completedAtom ? null : query;
      const queryChanged =
        nextMentionQuery?.query !== activeMentionQuery?.query ||
        nextMentionQuery?.rangeStart !== activeMentionQuery?.rangeStart;
      if (queryChanged) {
        setMentionSearch(null);
          }
      setActiveMentionQuery(nextMentionQuery);
    },
    [activeMentionQuery?.query, activeMentionQuery?.rangeStart, expandedOpen, expansionMode,
      mentionSourceMenu, getMentionSuggestions, mentionSuggestions, tokenMentionSuggestions, visualizePromptTokens]
  );

  const rememberSelection = useCallback((textarea: HTMLTextAreaElement, nextValue = textarea.value) => {
    lastSelectionRef.current = {
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd
    };
    pendingSelectionRef.current = {
      value: nextValue,
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd
    };
  }, []);

  useLayoutEffect(() => {
    if (
      !isControlled ||
      draftValue === null ||
      composingRef.current ||
      String(value ?? "") !== draftValue
    ) {
      return;
    }

    setDraftValue(null);
  }, [draftValue, isControlled, value]);

  useLayoutEffect(() => {
    const pendingSelection = pendingSelectionRef.current;
    const textarea = textareaRef.current;

    if (
      !pendingSelection ||
      !textarea ||
      value === undefined ||
      document.activeElement !== textarea ||
      textarea.value !== pendingSelection.value
    ) {
      return;
    }

    const valueLength = textarea.value.length;
    const selectionStart = Math.min(pendingSelection.selectionStart ?? valueLength, valueLength);
    const selectionEnd = Math.min(pendingSelection.selectionEnd ?? selectionStart, valueLength);
    textarea.setSelectionRange(selectionStart, selectionEnd);
    pendingSelectionRef.current = null;
  }, [renderedValue, value]);

  const getDuplicatedCompositionValue = useCallback(
    (commit: NonNullable<typeof compositionCommitRef.current>) => {
      if (!commit.data) {
        return "";
      }
      const insertionIndex = Math.min(
        commit.selectionStart ?? commit.value.length,
        commit.value.length
      );

      return `${commit.value.slice(0, insertionIndex)}${commit.data}${commit.value.slice(insertionIndex)}`;
    },
    []
  );

  const commitCompositionValue = useCallback(
    (event: CompositionEvent<HTMLTextAreaElement>) => {
      mentionEditRef.current++;
      const textarea = event.currentTarget;
      const nextValue = textarea.value;

      composingRef.current = false;
      compositionCommitRef.current = {
        value: nextValue,
        data: event.data || "",
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd
      };
      if (isControlled) {
        setDraftValue(nextValue);
      }
      rememberSelection(textarea, nextValue);
      onValueChange?.(nextValue);
      syncMentionQuery(nextValue, textarea.selectionStart);
      onCompositionEnd?.(event);
    },
    [isControlled, onCompositionEnd, onValueChange, rememberSelection, syncMentionQuery]
  );

  const applyExternalTextValue = useCallback(
    (nextValue: string) => {
      mentionEditRef.current++;
      if (isControlled) {
        setDraftValue(nextValue);
        onValueChange?.(nextValue);
        return;
      }

      setExpandedDraftValue(nextValue);
      const textarea = textareaRef.current;
      if (!textarea) {
        onValueChange?.(nextValue);
        return;
      }

      const valueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value"
      )?.set;
      valueSetter?.call(textarea, nextValue);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    },
    [isControlled, onValueChange]
  );

  const insertMentionTrigger = useCallback(() => {
    dismissedMentionRef.current = null;
    if (visualizePromptTokens) {
      tokenEditorRef.current?.insertMentionTrigger();
      return;
    }
    const textarea = textareaRef.current;
    if (!textarea) {
      return;
    }

    const currentValue = textarea.value;
    const selectionStart = lastSelectionRef.current?.selectionStart ?? currentValue.length;
    const selectionEnd = lastSelectionRef.current?.selectionEnd ?? currentValue.length;
    const needsLeadingSpace =
      selectionStart > 0 && !/\s/.test(currentValue.charAt(selectionStart - 1));
    const insertion = `${needsLeadingSpace ? " " : ""}@`;
    const nextValue = `${currentValue.slice(0, selectionStart)}${insertion}${currentValue.slice(selectionEnd)}`;

    if (typeof maxLength === "number" && maxLength > 0 && nextValue.length > maxLength) {
      textarea.focus();
      return;
    }

    const nextSelectionStart = selectionStart + insertion.length;
    pendingSelectionRef.current = {
      value: nextValue,
      selectionStart: nextSelectionStart,
      selectionEnd: nextSelectionStart
    };
    lastSelectionRef.current = {
      selectionStart: nextSelectionStart,
      selectionEnd: nextSelectionStart
    };
    applyExternalTextValue(nextValue);
    requestAnimationFrame(() => {
      const activeTextarea = textareaRef.current;
      if (!activeTextarea) {
        return;
      }
      activeTextarea.focus();
      activeTextarea.setSelectionRange(nextSelectionStart, nextSelectionStart);
      syncMentionQuery(nextValue, nextSelectionStart);
    });
  }, [applyExternalTextValue, maxLength, syncMentionQuery, visualizePromptTokens]);

  const insertTextAtSelection = useCallback((text: string) => {
    if (visualizePromptTokens) {
      tokenEditorRef.current?.insertTextAtSelection(text);
      return;
    }
    const textarea = textareaRef.current;
    const normalizedText = String(text || "").trim();
    if (!textarea || !normalizedText) {
      return;
    }

    const currentValue = textarea.value;
    const selectionStart = lastSelectionRef.current?.selectionStart ?? currentValue.length;
    const selectionEnd = lastSelectionRef.current?.selectionEnd ?? currentValue.length;
    const leadingSpace =
      selectionStart > 0 && !/\s/.test(currentValue.charAt(selectionStart - 1)) ? " " : "";
    const trailingSpace =
      selectionEnd < currentValue.length && !/\s/.test(currentValue.charAt(selectionEnd)) ? " " : "";
    const insertion = `${leadingSpace}${normalizedText}${trailingSpace}`;
    const nextValue =
      `${currentValue.slice(0, selectionStart)}${insertion}${currentValue.slice(selectionEnd)}`;

    if (typeof maxLength === "number" && maxLength > 0 && nextValue.length > maxLength) {
      textarea.focus();
      return;
    }

    const nextSelectionStart = selectionStart + insertion.length;
    pendingSelectionRef.current = {
      value: nextValue,
      selectionStart: nextSelectionStart,
      selectionEnd: nextSelectionStart
    };
    lastSelectionRef.current = {
      selectionStart: nextSelectionStart,
      selectionEnd: nextSelectionStart
    };
    applyExternalTextValue(nextValue);
    requestAnimationFrame(() => {
      const activeTextarea = textareaRef.current;
      if (!activeTextarea) {
        return;
      }
      activeTextarea.focus();
      activeTextarea.setSelectionRange(nextSelectionStart, nextSelectionStart);
      syncMentionQuery(nextValue, nextSelectionStart);
    });
  }, [applyExternalTextValue, maxLength, syncMentionQuery, visualizePromptTokens]);

  useImperativeHandle(
    forwardedRef,
    () => ({ insertMentionTrigger, insertTextAtSelection }),
    [insertMentionTrigger, insertTextAtSelection]
  );

  const readMentionText = useCallback((dialog: boolean) => dialog
    ? expandedTextareaRef.current?.value ?? renderedTextRef.current
    : visualizePromptTokens
      ? wrapperRef.current?.querySelector<HTMLElement>("[data-prompt-value]")?.dataset.promptValue ?? renderedTextRef.current
      : textareaRef.current?.value ?? renderedTextRef.current, [visualizePromptTokens]);
  const isMentionMenuTarget = useCallback((target: EventTarget | null) => target instanceof Element &&
    target.closest("[data-prompt-mention-menu]")?.getAttribute("data-prompt-mention-menu") === textareaId, [textareaId]);
  const closeMentionOnBlur = useCallback(() => {
    const scope = currentScopeRef.current, request = mentionRequestRef.current;
    window.setTimeout(() => {
      const focused = document.activeElement;
      const isEditor = focused === textareaRef.current || focused === expandedTextareaRef.current ||
        focused === wrapperRef.current?.querySelector("[data-prompt-value]");
      if (mentionMountedRef.current && currentScopeRef.current === scope && mentionRequestRef.current === request &&
        !isEditor && !isMentionMenuTarget(focused)) setActiveMentionQuery(null);
    }, 80);
  }, [isMentionMenuTarget]);

  const commitSuggestion = useCallback((suggestion: PromptMentionSuggestion) => {
    if (!activeMentionQuery || suggestion.disabled || props.disabled || props.readOnly || !suggestion.value && !onMentionSelect) return;
    const dialog = expandedOpen && expansionMode === "dialog";
    const text = readMentionText(dialog);
    const query = { ...activeMentionQuery };
    const scope = currentScopeRef.current;
    const editRevision = mentionEditRef.current;
    const request = ++mentionRequestRef.current;
    const isCurrent = () => mentionMountedRef.current && mentionRequestRef.current === request &&
      currentScopeRef.current === scope && mentionEditRef.current === editRevision && readMentionText(dialog) === text;
    setActiveMentionQuery(null);
    setMentionSearch(null);
    dismissedMentionRef.current = { value: text, query, revision: editRevision };
    setMentionError("");
    const apply = (selection: PromptMentionSelection | null) => {
      if (!isCurrent()) {
        if (mentionMountedRef.current && mentionRequestRef.current === request) setMentionPending(false);
        return;
      }
      setMentionPending(false);
      const transaction = selection && "commit" in selection ? selection : null;
      const committed = transaction?.commit({ value: text, query, maxLength });
      if (transaction && !committed) return;
      if (committed && "error" in committed) { setMentionError(committed.error); return; }
      const resolved = committed?.suggestion ?? selection as PromptMentionSuggestion | null;
      if (!resolved?.value || !resolved.value.startsWith("@") || resolved.disabled) return;
      const { nextValue, nextSelectionStart } = committed ?? applyPromptMentionSuggestion(text, query, resolved);
      if (typeof maxLength === "number" && maxLength > 0 && nextValue.length > maxLength) {
        setMentionError("添加引用后超过提示词长度上限。"); return;
      }
      setSelectedMentions(current => [...current.filter(item => item.suggestion.value !== resolved.value && item.suggestion.id !== resolved.id),
        { suggestion: resolved, scope, catalogKey: mentionCatalogRef.current }]);
      if (transaction) {
        // The owner already committed this text. Only synchronize the editor and caret;
        // emitting onValueChange here would create a second Canvas history/save update.
        mentionEditRef.current++;
        if (isControlled) setDraftValue(nextValue);
        else setExpandedDraftValue(nextValue);
        lastSelectionRef.current = { selectionStart: nextSelectionStart, selectionEnd: nextSelectionStart };
        pendingSelectionRef.current = { value: nextValue, ...lastSelectionRef.current };
      }
      if (visualizePromptTokens && !dialog && tokenEditorRef.current) {
        tokenEditorRef.current.replaceValue(nextValue, nextSelectionStart, !transaction);
        return;
      }
      if (!transaction) applyExternalTextValue(nextValue);
      else if (dialog) setExpandedDraftValue(nextValue);
      const committedRevision = mentionEditRef.current;
      requestAnimationFrame(() => {
        if (!mentionMountedRef.current || mentionRequestRef.current !== request || currentScopeRef.current !== scope ||
          mentionEditRef.current !== committedRevision || readMentionText(dialog) !== nextValue) return;
        const textarea = dialog ? expandedTextareaRef.current : textareaRef.current;
        if (!textarea?.isConnected) return;
        textarea.focus(); textarea.setSelectionRange(nextSelectionStart, nextSelectionStart);
        lastSelectionRef.current = { selectionStart: nextSelectionStart, selectionEnd: nextSelectionStart };
      });
    };
    const fail = () => {
      if (!isCurrent()) {
        if (mentionMountedRef.current && mentionRequestRef.current === request) setMentionPending(false);
        return;
      }
      setMentionPending(false); setMentionError("引用素材失败，请重试。");
    };
    if (!onMentionSelect) { apply(suggestion); return; }
    try {
      const result = onMentionSelect(suggestion);
      if (result && typeof (result as Promise<PromptMentionSelection | null>).then === "function") {
        setMentionPending(true);
        void Promise.resolve(result).then(apply).catch(fail);
      } else apply(result as PromptMentionSelection | null);
    } catch { fail(); }
  }, [activeMentionQuery, applyExternalTextValue, expandedOpen, expansionMode, maxLength,
    isControlled, onMentionSelect, props.disabled, props.readOnly, readMentionText, visualizePromptTokens]);

  const openExpandedEditor = useCallback(() => {
    setExpandedDraftValue(renderedTextValue);
    setExpandedOpen(true);
  }, [renderedTextValue]);

  const closeExpandedEditor = useCallback(() => {
    setExpandedOpen(false);
    requestAnimationFrame(() => {
      if (visualizePromptTokens) {
        tokenEditorRef.current?.focus();
      } else {
        textareaRef.current?.focus();
      }
    });
  }, [visualizePromptTokens]);

  useEffect(() => {
    if (!expandedOpen) {
      return;
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        closeExpandedEditor();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    requestAnimationFrame(() => {
      const textarea = expansionMode === "inline"
        ? textareaRef.current
        : expandedTextareaRef.current;
      if (expansionMode === "inline" && visualizePromptTokens) {
        tokenEditorRef.current?.focus();
        return;
      }
      if (!textarea) {
        return;
      }
      textarea.focus();
      if (expansionMode === "dialog") {
        const end = textarea.value.length;
        textarea.setSelectionRange(end, end);
      }
    });

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [closeExpandedEditor, expandedOpen, expansionMode, visualizePromptTokens]);

  const dismissMentionMenu = useCallback(() => {
    if (activeMentionQuery) dismissedMentionRef.current = {
      value: readMentionText(expandedOpen && expansionMode === "dialog"), query: { ...activeMentionQuery }, revision: mentionEditRef.current
    };
    mentionRequestRef.current++;
    setMentionPending(false); setActiveMentionQuery(null); setMentionSearch(null);
  }, [activeMentionQuery, expandedOpen, expansionMode, readMentionText]);
  const handleKeyboardNavigate = useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (mentionMenuRef.current?.handleKeyDown(event)) return true;
    if (event.key === "Escape" && mentionPending) {
      event.preventDefault(); event.stopPropagation(); dismissMentionMenu(); return true;
    }
    return false;
  }, [dismissMentionMenu, mentionPending]);
  const getMentionAnchorRect = useCallback(() => {
    if (!activeMentionQuery) return null;
    if (visualizePromptTokens && !(expandedOpen && expansionMode === "dialog")) {
      return tokenEditorRef.current?.getMentionAnchorRect({ start: activeMentionQuery.rangeStart, end: activeMentionQuery.rangeEnd }) ||
        wrapperRef.current?.querySelector<HTMLElement>("[data-prompt-value]")?.getBoundingClientRect() || null;
    }
    const textarea = expandedOpen && expansionMode === "dialog" ? expandedTextareaRef.current : textareaRef.current;
    return textarea ? textareaMentionAnchor(textarea, activeMentionQuery.rangeStart) : null;
  }, [activeMentionQuery, expandedOpen, expansionMode, visualizePromptTokens]);
  const getMentionAvoidRects = useCallback(() => {
    const owner = wrapperRef.current?.closest(".generation-composer__editor") || wrapperRef.current;
    const expand = owner?.querySelector<HTMLElement>(".prompt-field-expand-button");
    return expand ? [expand.getBoundingClientRect()] : [];
  }, []);

  const expandedEditorValue = isControlled ? renderedTextValue : expandedDraftValue;
  const renderMentionMenu = () => activeMentionQuery && (mentionSourceMenu || menuMentionSuggestions.length > 0) ? (
    <PromptMentionMenu ref={mentionMenuRef} ownerId={textareaId} ownerElement={wrapperRef.current}
      suggestions={menuMentionSuggestions} sourceMenu={mentionSourceMenu} canResolve={Boolean(onMentionSelect)}
      query={mentionSearch ?? activeMentionQuery.query} onQueryChange={setMentionSearch}
      onSelect={commitSuggestion} onDismiss={dismissMentionMenu} emptyLabel={copy.noMentionMatches}
      getAnchorRect={getMentionAnchorRect} getAvoidRects={getMentionAvoidRects} />
  ) : null;
  const expandedEditor = expandedOpen && expansionMode === "dialog" ? (
    <div className="prompt-field-expanded-backdrop" role="presentation">
      <div
        className="prompt-field-expanded-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={expandedTitleId}
      >
        <div className="prompt-field-expanded-header">
          <h2 id={expandedTitleId}>{resolvedExpandedTitle}</h2>
          <button
            type="button"
            className="prompt-field-expanded-close"
            aria-label={copy.collapseEditor}
            title={copy.collapse}
            onClick={closeExpandedEditor}
          >
            <Minimize2 size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="prompt-field-expanded-body">
          <textarea
          ref={expandedTextareaRef}
          className="ui-textarea prompt-field-expanded-textarea"
          aria-label={`${copy.expandedEditorPrefix}${resolvedExpandedTitle}`}
          value={expandedEditorValue}
          maxLength={maxLength}
          placeholder={props.placeholder}
            onChange={(event) => {
              const nextValue = event.currentTarget.value;
              applyExternalTextValue(nextValue);
              syncMentionQuery(nextValue, event.currentTarget.selectionStart);
            }}
            onClick={(event) => syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart)}
            onSelect={(event) => syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart)}
            onKeyUp={(event) => syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart)}
            onKeyDown={(event) => {
              handleKeyboardNavigate(event);
            }}
            onBlur={closeMentionOnBlur}
          />
          {renderMentionMenu()}
        </div>
        <div className="prompt-field-expanded-footer">
          <span>
            {expandedEditorValue.length}
            {typeof maxLength === "number" && maxLength > 0 ? ` / ${maxLength}` : ` ${copy.characterUnit}`}
          </span>
        </div>
      </div>
    </div>
  ) : null;
  const expandButton = expandable ? (
    <button
      type="button"
      className="prompt-field-expand-button"
      aria-label={
        expansionMode === "inline"
          ? expandedOpen ? copy.collapsePrompt : copy.expandPrompt
          : copy.enlargePrompt
      }
      aria-expanded={expandedOpen}
      title={
        expansionMode === "inline"
          ? expandedOpen ? copy.collapse : copy.expand
          : copy.enlarge
      }
      onClick={expandedOpen && expansionMode === "inline" ? closeExpandedEditor : openExpandedEditor}
    >
      {expandedOpen && expansionMode === "inline" ? (
        <Minimize2 size={15} aria-hidden="true" />
      ) : (
        <Maximize2 size={15} aria-hidden="true" />
      )}
    </button>
  ) : null;

  return (
    <div
      ref={wrapperRef}
      className={cn(
        "relative grid gap-1 text-sm",
        wrapperClassName,
        expandedOpen && expansionMode === "inline" && "prompt-field--inline-expanded"
      )}
    >
      {label !== null && label !== "" ? (
        <label className="ui-label" htmlFor={textareaId}>{label}</label>
      ) : null}
      <span className="relative block">
        {inputAccessory ? (
          <span className="prompt-field-input-accessory">{inputAccessory}</span>
        ) : null}
        {visualizePromptTokens ? (
          <PromptTokenEditor
            id={textareaId}
            ref={tokenEditorRef}
            ariaLabel={String(props["aria-label"] || resolvedExpandedTitle)}
            value={renderedTextValue}
            className={cn(
              className,
              hasInputAccessory && "prompt-field-textarea--with-accessory",
              expandable && "prompt-field-textarea--expandable",
              "pb-8"
            )}
            placeholder={props.placeholder}
            maxLength={maxLength}
            mentionSuggestions={tokenMentionSuggestions}
            disabled={props.disabled}
            readOnly={props.readOnly}
            autoFocus={props.autoFocus}
            spellCheck={props.spellCheck !== false}
            onValueChange={(nextValue, selection) => {
              mentionEditRef.current++;
              lastSelectionRef.current = {
                selectionStart: selection.start,
                selectionEnd: selection.end
              };
              pendingSelectionRef.current = {
                value: nextValue,
                selectionStart: selection.start,
                selectionEnd: selection.end
              };
              if (isControlled) {
                setDraftValue(nextValue);
              } else {
                setExpandedDraftValue(nextValue);
              }
              onValueChange?.(nextValue);
              syncMentionQuery(nextValue, selection.start);
            }}
            onSelectionChange={(nextValue, selection) => {
              lastSelectionRef.current = {
                selectionStart: selection.start,
                selectionEnd: selection.end
              };
              syncMentionQuery(nextValue, selection.start);
            }}
            onKeyDown={(event) => {
              if (handleKeyboardNavigate(event)) {
                return;
              }
              onKeyDown?.(event as unknown as KeyboardEvent<HTMLTextAreaElement>);
            }}
            onBlur={(event) => {
              const nextValue = event.currentTarget.dataset.promptValue || "";
              composingRef.current = false;
              compositionCommitRef.current = null;
              if (!isControlled || String(value ?? "") === nextValue) {
                setDraftValue(null);
              } else {
                setDraftValue(nextValue);
                onValueChange?.(nextValue);
              }
              pendingSelectionRef.current = null;
              closeMentionOnBlur();
            }}
          />
        ) : (
          <Textarea
            id={textareaId}
            ref={textareaRef}
            className={cn(
              className,
              hasInputAccessory && "prompt-field-textarea--with-accessory",
              expandable && "prompt-field-textarea--expandable",
              "pb-8"
            )}
            maxLength={maxLength}
            onBeforeInput={onBeforeInput}
            onChange={(event) => {
              mentionEditRef.current++;
              const nextValue = event.target.value;
              const compositionCommit = compositionCommitRef.current;

              if (compositionCommit) {
                const duplicatedCompositionValue = getDuplicatedCompositionValue(compositionCommit);
                if (
                  nextValue === compositionCommit.value ||
                  (duplicatedCompositionValue && nextValue === duplicatedCompositionValue)
                ) {
                  event.currentTarget.value = compositionCommit.value;
                  if (isControlled) {
                    setDraftValue(compositionCommit.value);
                  }
                  pendingSelectionRef.current = {
                    value: compositionCommit.value,
                    selectionStart: compositionCommit.selectionStart,
                    selectionEnd: compositionCommit.selectionEnd
                  };
                  syncMentionQuery(compositionCommit.value, compositionCommit.selectionStart);
                  compositionCommitRef.current = null;
                  return;
                }
                compositionCommitRef.current = null;
              }

              rememberSelection(event.target, nextValue);
              if (composingRef.current || Boolean((event.nativeEvent as InputEvent).isComposing)) {
                if (isControlled) {
                  setDraftValue(nextValue);
                }
                syncMentionQuery(nextValue, event.target.selectionStart);
                return;
              }

              if (isControlled) {
                setDraftValue(nextValue);
              }
              onValueChange?.(event.target.value);
              onChange?.(event);
              syncMentionQuery(event.target.value, event.target.selectionStart);
            }}
            onClick={(event) => {
              onClick?.(event);
              rememberSelection(event.currentTarget);
              syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart);
            }}
            onSelect={(event) => {
              onSelect?.(event);
              rememberSelection(event.currentTarget);
              syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart);
            }}
            onKeyUp={(event) => {
              onKeyUp?.(event);
              rememberSelection(event.currentTarget);
              syncMentionQuery(event.currentTarget.value, event.currentTarget.selectionStart);
            }}
            onKeyDown={(event) => {
              if (handleKeyboardNavigate(event)) {
                return;
              }
              onKeyDown?.(event);
            }}
            onCompositionStart={(event) => {
              composingRef.current = true;
              compositionCommitRef.current = null;
              onCompositionStart?.(event);
            }}
            onCompositionEnd={commitCompositionValue}
            onScroll={onScroll}
            onBlur={(event) => {
              const nextValue = event.currentTarget.value;
              onBlur?.(event);
              lastSelectionRef.current = {
                selectionStart: event.currentTarget.selectionStart,
                selectionEnd: event.currentTarget.selectionEnd
              };
              composingRef.current = false;
              compositionCommitRef.current = null;
              if (!isControlled || String(value ?? "") === nextValue) {
                setDraftValue(null);
              } else {
                setDraftValue(nextValue);
                onValueChange?.(nextValue);
              }
              pendingSelectionRef.current = null;
              closeMentionOnBlur();
            }}
            value={renderedValue}
            {...props}
          />
        )}
        {expandButtonPortalTarget ? null : expandButton}
        {showCharacterCount ? (
          <span
            className={cn(
              "prompt-field-character-count pointer-events-none absolute bottom-2 right-3 rounded-md border border-[var(--border)] bg-[var(--panel)] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[var(--text-muted)]",
              characterCountClassName
            )}
            aria-live="polite"
          >
            {characterCountText}
          </span>
        ) : null}
      </span>
      {helperText ? <span className="ui-helper-text">{helperText}</span> : null}
      {(!expandedOpen || expansionMode === "inline") ? renderMentionMenu() : null}
      {mentionPending ? <span className="ui-helper-text" role="status">正在添加引用…</span> : null}
      {mentionError ? <span className="ui-helper-text" role="alert">{mentionError}</span> : null}
      {expandedEditor && typeof document !== "undefined"
        ? createPortal(expandedEditor, document.body)
        : null}
      {expandButton && expandButtonPortalTarget && typeof document !== "undefined"
        ? createPortal(expandButton, expandButtonPortalTarget)
        : null}
    </div>
  );
});
