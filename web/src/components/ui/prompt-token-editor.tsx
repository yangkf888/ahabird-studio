import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
import type { PromptMentionSuggestion } from "../../lib/prompt-mentions";
import "./prompt-token-mentions.css";

const PROMPT_TOKEN_PATTERN =
  /(【(?:表情|运镜|风格)：[^】\r\n]+】|\[(?:Expression|Camera|Style):[^\]\r\n]+\])/g;

type PromptTokenRange = {
  start: number;
  end: number;
  mention?: PromptMentionSuggestion;
};
const EMPTY_MENTIONS: PromptMentionSuggestion[] = [];

type RawSelection = {
  start: number;
  end: number;
};

type DomPoint = {
  node: Node;
  offset: number;
};

export type PromptTokenEditorHandle = {
  focus: () => void;
  insertMentionTrigger: () => void;
  insertTextAtSelection: (text: string) => void;
  replaceValue: (value: string, caretOffset: number, emit?: boolean) => void;
  /** Viewport rect of the query's @ character. Reads layout without moving focus or Selection. */
  getMentionAnchorRect: (range: { start: number; end: number }) => DOMRect | null;
};

type PromptTokenEditorProps = {
  id: string;
  ariaLabel: string;
  value: string;
  className?: string;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  spellCheck?: boolean;
  mentionSuggestions?: PromptMentionSuggestion[];
  onValueChange: (value: string, selection: RawSelection) => void;
  onSelectionChange?: (value: string, selection: RawSelection) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onBlur?: (event: React.FocusEvent<HTMLDivElement>) => void;
  onFocus?: (event: React.FocusEvent<HTMLDivElement>) => void;
};

function resolvePromptTokenKind(token: string) {
  if (token.startsWith("【风格：") || token.startsWith("[Style:")) return "style";
  return token.startsWith("【表情：") || token.startsWith("[Expression:")
    ? "expression"
    : "camera";
}

function resolvePromptTokenRanges(value: string, mentions: PromptMentionSuggestion[] = EMPTY_MENTIONS): PromptTokenRange[] {
  const ranges: PromptTokenRange[] = Array.from(value.matchAll(PROMPT_TOKEN_PATTERN), (match) => ({
    start: match.index,
    end: match.index + match[0].length
  }));
  const registered = mentions.flatMap(mention => [mention, ...(mention.aliases || []).map(value => ({ ...mention, value }))]);
  for (const mention of registered.sort((a, b) => b.value.length - a.value.length)) {
    if (!mention.value.startsWith("@") || mention.value.length < 2 || /\s/u.test(mention.value)) continue;
    for (let start = value.indexOf(mention.value); start >= 0; start = value.indexOf(mention.value, start + mention.value.length)) {
      const end = start + mention.value.length;
      // A registered @name must not turn an email or the prefix of @图片10 into a tag.
      if (/[A-Za-z0-9_.%+@-]/u.test(value.charAt(start - 1)) || /[A-Za-z0-9_]/u.test(value.charAt(end)) ||
        /^\.[A-Za-z0-9]/u.test(value.slice(end)) || ranges.some(range => start < range.end && end > range.start)) continue;
      ranges.push({ start, end, mention });
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
}

const mentionSignature = (mention: PromptMentionSuggestion) => JSON.stringify([mention.id, mention.value,
  mention.label, mention.previewUrl, mention.mediaType, mention.aliases]);
const mentionIdentities = (mentions: PromptMentionSuggestion[]) => new Map(mentions
  .filter(mention => mention.value.startsWith("@") && mention.value.length > 1 && !/\s/u.test(mention.value))
  .map(mention => [mention.id, mention.value]));

function mentionInsertionSpacing(value: string, selection: RawSelection, text: string, mentions: PromptMentionSuggestion[]) {
  const ranges = resolvePromptTokenRanges(value, mentions).filter(range => range.mention);
  const startsMention = resolvePromptTokenRanges(text, mentions).some(range => range.mention && range.start === 0);
  return {
    leading: ranges.some(range => range.end === selection.start && (/^[A-Za-z0-9_]/u.test(text) || /^\.[A-Za-z0-9]/u.test(text) || startsMention) ||
      range.end + 1 === selection.start && value.charAt(range.end) === "." && /^[A-Za-z0-9]/u.test(text)),
    trailing: ranges.some(range => range.start === selection.end && /[A-Za-z0-9_.%+@-]$/u.test(text))
  };
}
function safePreviewUrl(value: string | undefined) {
  if (!value) return undefined;
  try { return ["https:", "http:", "blob:", "data:"].includes(new URL(value, "https://preview.invalid").protocol) ? value : undefined; }
  catch { return undefined; }
}

function updateMentionToken(token: HTMLElement, mention: PromptMentionSuggestion) {
  const signature = mentionSignature(mention);
  if (token.dataset.promptMentionSignature === signature) return;
  token.dataset.promptMentionSignature = signature;
  token.dataset.promptMentionId = mention.id;
  token.dataset.mediaType = mention.mediaType || "image";
  token.setAttribute("aria-label", `${mention.label}，参考素材`);
  token.setAttribute("aria-haspopup", "dialog");
  token.tabIndex = 0;
  const thumbnail = token.ownerDocument.createElement("span");
  thumbnail.className = "prompt-field-token__thumbnail";
  thumbnail.setAttribute("aria-hidden", "true");
  const url = safePreviewUrl(mention.previewUrl);
  if (url && (!mention.mediaType || mention.mediaType === "image")) {
    const image = token.ownerDocument.createElement("img");
    image.src = url; image.alt = ""; image.draggable = false;
    thumbnail.append(image);
  } else {
    const svg = token.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
    const path = token.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", mention.mediaType === "audio" ? "M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"
      : mention.mediaType === "video" ? "M16 9l5-3v12l-5-3M3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"
        : "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 16l5-5 4 4 3-3 6 6M8 7h.01");
    svg.append(path); thumbnail.append(svg);
  }
  const label = token.ownerDocument.createElement("span");
  label.className = "prompt-field-token__label"; label.textContent = mention.value;
  token.replaceChildren(thumbnail, label);
}

function resolveTokenElementRange(
  editor: HTMLElement,
  target: HTMLElement
): PromptTokenRange | null {
  let start = 0;
  for (const child of Array.from(editor.childNodes)) {
    const rawValue = serializePromptNode(child);
    if (child === target) {
      return { start, end: start + rawValue.length };
    }
    start += rawValue.length;
  }
  return null;
}

function serializePromptNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || "";
  }
  if (!(node instanceof HTMLElement)) {
    return Array.from(node.childNodes, serializePromptNode).join("");
  }
  const tokenValue = node.dataset.promptTokenValue;
  if (tokenValue !== undefined) {
    return tokenValue;
  }
  if (node.tagName === "BR") {
    return "\n";
  }
  const value = Array.from(node.childNodes, serializePromptNode).join("");
  return node === node.parentElement?.lastChild ? value : `${value}\n`;
}

function serializePromptEditor(editor: HTMLElement) {
  return Array.from(editor.childNodes, serializePromptNode).join("");
}

function renderPromptEditorValue(editor: HTMLElement, value: string, mentions: PromptMentionSuggestion[] = EMPTY_MENTIONS) {
  if (serializePromptEditor(editor) === value && !containsUnnormalizedEditorNodes(editor, mentions)) {
    editor.dataset.promptValue = value;
    return;
  }
  const desired: Node[] = [];
  const reusable = new Map<string, HTMLElement[]>();
  for (const node of Array.from(editor.children)) {
    if (!(node instanceof HTMLElement) || !node.dataset.promptTokenValue) continue;
    const key = `${node.dataset.promptToken}:${node.dataset.promptTokenValue}`;
    reusable.set(key, [...(reusable.get(key) || []), node]);
  }
  let cursor = 0;
  for (const range of resolvePromptTokenRanges(value, mentions)) {
    if (range.start > cursor) desired.push(editor.ownerDocument.createTextNode(value.slice(cursor, range.start)));
    const part = value.slice(range.start, range.end);
    const kind = range.mention ? "mention" : resolvePromptTokenKind(part);
    const token = reusable.get(`${kind}:${part}`)?.shift() || editor.ownerDocument.createElement("span");
    token.className = cn("prompt-field-token", `prompt-field-token--${kind}`);
    token.setAttribute("contenteditable", "false");
    token.dataset.promptToken = kind;
    token.dataset.promptTokenValue = part;
    if (range.mention) updateMentionToken(token, range.mention);
    else if (token.textContent !== part) token.textContent = part;
    desired.push(token);
    cursor = range.end;
  }
  if (cursor < value.length) desired.push(editor.ownerDocument.createTextNode(value.slice(cursor)));

  // Keep reused tokens connected until the browser commits the complete update.
  editor.replaceChildren(...desired);
  editor.dataset.promptValue = value;
}

function serializeRangePrefix(editor: HTMLElement, node: Node, offset: number) {
  const range = editor.ownerDocument.createRange();
  range.selectNodeContents(editor);
  try {
    range.setEnd(node, offset);
  } catch {
    return serializePromptEditor(editor).length;
  }
  return serializePromptNode(range.cloneContents()).length;
}

function readRawSelection(editor: HTMLElement): RawSelection {
  const selection = editor.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) {
    const end = serializePromptEditor(editor).length;
    return { start: end, end };
  }
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== editor) {
    const end = serializePromptEditor(editor).length;
    return { start: end, end };
  }
  const tokenAt = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-prompt-token-value]");
  const startToken = tokenAt(range.startContainer), endToken = tokenAt(range.endContainer);
  const startRange = startToken && editor.contains(startToken) ? resolveTokenElementRange(editor, startToken) : null;
  const endRange = endToken && editor.contains(endToken) ? resolveTokenElementRange(editor, endToken) : null;
  return { start: startRange ? range.collapsed ? startRange.end : startRange.start : serializeRangePrefix(editor, range.startContainer, range.startOffset),
    end: endRange ? endRange.end : serializeRangePrefix(editor, range.endContainer, range.endOffset) };
}

function resolveDomPoint(editor: HTMLElement, rawOffset: number): DomPoint {
  const targetOffset = Math.max(0, rawOffset);
  let consumed = 0;
  const children = Array.from(editor.childNodes);

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    const rawValue = serializePromptNode(child);
    const nextConsumed = consumed + rawValue.length;

    if (child.nodeType === Node.TEXT_NODE && targetOffset <= nextConsumed) {
      return {
        node: child,
        offset: Math.max(0, Math.min(targetOffset - consumed, rawValue.length))
      };
    }

    if (child instanceof HTMLElement && child.dataset.promptTokenValue !== undefined) {
      if (targetOffset <= consumed) {
        return { node: editor, offset: index };
      }
      if (targetOffset < nextConsumed) {
        return {
          node: editor,
          offset: targetOffset - consumed < nextConsumed - targetOffset ? index : index + 1
        };
      }
      if (targetOffset === nextConsumed) {
        return { node: editor, offset: index + 1 };
      }
    }

    consumed = nextConsumed;
  }

  return { node: editor, offset: children.length };
}

function getMentionAnchorRect(editor: HTMLElement, query: RawSelection): DOMRect | null {
  if (!editor.isConnected) return null;
  const value = serializePromptEditor(editor);
  const offset = Math.max(0, Math.min(value.length, Number.isFinite(query.start) ? query.start : 0));
  const selection = editor.ownerDocument.getSelection();
  const current = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const base = current && (current.commonAncestorContainer === editor || editor.contains(current.commonAncestorContainer))
    ? current.cloneRange() : editor.ownerDocument.createRange();
  const measure = (start: number, end: number, last = false): DOMRect | null => {
    const range = base.cloneRange();
    const from = resolveDomPoint(editor, start), to = resolveDomPoint(editor, end);
    range.setStart(from.node, from.offset); range.setEnd(to.node, to.offset);
    const rects = Array.from(range.getClientRects?.() || []).filter(rect => rect.height > 0);
    const rect = (last ? rects[rects.length - 1] : rects[0]) || range.getBoundingClientRect?.();
    return rect && rect.height > 0 ? new DOMRect(rect.left, rect.top, rect.width, rect.height) : null;
  };
  // Keep the anchor on @, even when the rest of the query grows or wraps onto another line.
  const trigger = measure(offset, Math.min(value.length, offset + 1)) || measure(offset, offset);
  if (trigger) return trigger;

  const bounds = editor.getBoundingClientRect();
  const style = editor.ownerDocument.defaultView?.getComputedStyle(editor);
  const scaleX = editor.offsetWidth > 0 ? bounds.width / editor.offsetWidth : 1;
  const scaleY = editor.offsetHeight > 0 ? bounds.height / editor.offsetHeight : scaleX;
  const pixel = (value: string | undefined) => Number.parseFloat(value || "") || 0;
  const lineHeight = (pixel(style?.lineHeight) || (pixel(style?.fontSize) || 16) * 1.4) * scaleY;
  const left = bounds.left + (editor.clientLeft + pixel(style?.paddingLeft) - editor.scrollLeft) * scaleX;
  const top = bounds.top + (editor.clientTop + pixel(style?.paddingTop) - editor.scrollTop) * scaleY;
  const previous = offset > 0 ? measure(offset - 1, offset, true) : null;
  if (previous) return value.charAt(offset - 1) === "\n"
    ? new DOMRect(left, previous.top + lineHeight, 0, lineHeight)
    : new DOMRect(previous.right, previous.top, 0, previous.height);
  return new DOMRect(left, top + (value.slice(0, offset).split("\n").length - 1) * lineHeight, 0, lineHeight);
}

function restoreRawSelection(editor: HTMLElement, selection: RawSelection) {
  const domSelection = editor.ownerDocument.getSelection();
  if (!domSelection) {
    return;
  }
  const start = resolveDomPoint(editor, selection.start);
  const end = resolveDomPoint(editor, selection.end);
  const current = domSelection.rangeCount === 1 ? domSelection.getRangeAt(0) : null;
  if (current && current.startContainer === start.node && current.startOffset === start.offset &&
    current.endContainer === end.node && current.endOffset === end.offset) return;
  const range = editor.ownerDocument.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  domSelection.removeAllRanges();
  domSelection.addRange(range);
}

function containsUnnormalizedEditorNodes(editor: HTMLElement, mentions: PromptMentionSuggestion[] = EMPTY_MENTIONS) {
  const ranges = resolvePromptTokenRanges(serializePromptEditor(editor), mentions);
  let offset = 0, tokenIndex = 0;
  for (const node of Array.from(editor.childNodes)) {
    const length = serializePromptNode(node).length;
    const expected = ranges[tokenIndex];
    if (node instanceof HTMLElement && node.dataset.promptTokenValue !== undefined) {
      if (!expected || expected.start !== offset || expected.end !== offset + length ||
        (expected.mention ? node.dataset.promptToken !== "mention" || node.dataset.promptMentionSignature !== mentionSignature(expected.mention)
          : node.dataset.promptToken === "mention")) return true;
      tokenIndex += 1;
    } else if ((node.nodeType !== Node.TEXT_NODE && !(node instanceof HTMLElement && node.tagName === "BR")) ||
      expected && expected.start < offset + length) return true;
    offset += length;
  }
  return tokenIndex !== ranges.length;
}

function resolveTokenDeletion(
  value: string,
  token: PromptTokenRange
): { start: number; end: number } {
  let start = token.start;
  let end = token.end;
  const before = value.charAt(start - 1);
  const after = value.charAt(end);

  if (/[ \t]/.test(before) && /[ \t]/.test(after)) {
    end += 1;
  } else if (start === 0 && /[ \t]/.test(after)) {
    end += 1;
  } else if (end === value.length && /[ \t]/.test(before)) {
    start -= 1;
  }
  return { start, end };
}

function MentionPreview({ token, mention, onClose, onEnter, onLeave }: {
  token: HTMLElement; mention: PromptMentionSuggestion; onClose: () => void; onEnter: () => void; onLeave: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let frame = 0;
    let lastPlacement = "";
    const update = () => {
      const panel = panelRef.current;
      if (!token.isConnected) { onClose(); return; }
      if (panel) {
        const anchor = token.getBoundingClientRect();
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
        const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
        const bounds = panel.getBoundingClientRect();
        const x = Math.max(left + 10, Math.min(anchor.left, left + width - bounds.width - 10));
        const y = Math.max(top + 10, Math.min(anchor.bottom + 8, top + height - bounds.height - 10));
        const placement = `${x}:${y}`;
        if (placement !== lastPlacement) { panel.style.left = `${x}px`; panel.style.top = `${y}px`; lastPlacement = placement; }
      }
      frame = window.requestAnimationFrame(update);
    };
    update();
    return () => window.cancelAnimationFrame(frame);
  }, [token, onClose]);
  useEffect(() => {
    const media = panelRef.current?.querySelector<HTMLMediaElement>("video, audio");
    return () => { if (media && !media.paused) media.pause(); };
  }, [mention.previewUrl, mention.mediaType]);
  useEffect(() => {
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
    };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [onClose]);
  const url = safePreviewUrl(mention.previewUrl);
  return createPortal(<div ref={panelRef} className="prompt-mention-preview" role="dialog" aria-label={`${mention.label}预览`}
    onMouseEnter={onEnter} onMouseLeave={onLeave} onFocus={onEnter}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onLeave(); }}
    onMouseDown={event => event.stopPropagation()}>
    <span className="prompt-mention-preview__label">{mention.label}</span>
    {url ? mention.mediaType === "audio" ? <audio src={url} controls preload="metadata" />
      : mention.mediaType === "video" ? <video src={url} controls muted playsInline preload="metadata" />
        : <img src={url} alt={mention.label} draggable={false} /> : <span>预览尚未就绪</span>}
  </div>, document.body);
}

export const PromptTokenEditor = forwardRef<
  PromptTokenEditorHandle,
  PromptTokenEditorProps
>(function PromptTokenEditor(
  {
    id,
    ariaLabel,
    value,
    className,
    placeholder,
    maxLength,
    disabled = false,
    readOnly = false,
    autoFocus = false,
    spellCheck = true,
    mentionSuggestions = EMPTY_MENTIONS,
    onValueChange,
    onSelectionChange,
    onKeyDown,
    onBlur,
    onFocus
  },
  forwardedRef
) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);
  const compositionCommitRef = useRef<{
    value: string;
    data: string;
    selection: RawSelection;
  } | null>(null);
  const valueRef = useRef(value);
  const mentionsRef = useRef(mentionSuggestions);
  useLayoutEffect(() => { mentionsRef.current = mentionSuggestions; }, [mentionSuggestions]);
  const mentionMetadataKey = JSON.stringify(mentionSuggestions.map(mentionSignature));
  const historyRef = useRef<{ past: Array<{ value: string; selection: RawSelection }>; future: Array<{ value: string; selection: RawSelection }>;
    current: { value: string; selection: RawSelection } }>({ past: [], future: [], current: { value, selection: { start: value.length, end: value.length } } });
  const previousMentionIdentities = useRef(mentionIdentities(mentionSuggestions));
  useLayoutEffect(() => {
    const next = mentionIdentities(mentionsRef.current);
    if ([...previousMentionIdentities.current].some(([id, token]) => next.get(id) !== token)) {
      // Numeric aliases are positional. Old undo entries cannot survive a removed or renumbered source.
      const editor = editorRef.current;
      historyRef.current = { past: [], future: [], current: { value: valueRef.current,
        selection: editor ? readRawSelection(editor) : { start: valueRef.current.length, end: valueRef.current.length } } };
    }
    previousMentionIdentities.current = next;
  }, [mentionMetadataKey]);
  const [previewToken, setPreviewToken] = useState<HTMLElement | null>(null);
  const previewCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepPreviewOpen = useCallback(() => { if (previewCloseTimer.current) clearTimeout(previewCloseTimer.current); }, []);
  const closePreview = useCallback(() => { keepPreviewOpen(); setPreviewToken(null); }, [keepPreviewOpen]);
  const schedulePreviewClose = useCallback(() => {
    keepPreviewOpen(); previewCloseTimer.current = setTimeout(() => setPreviewToken(null), 140);
  }, [keepPreviewOpen]);
  useEffect(() => () => { if (previewCloseTimer.current) clearTimeout(previewCloseTimer.current); }, []);
  const openMentionPreview = (target: EventTarget | null) => {
    const token = target instanceof Element ? target.closest<HTMLElement>('[data-prompt-token="mention"]') : null;
    if (!token || !editorRef.current?.contains(token)) return;
    keepPreviewOpen(); setPreviewToken(current => current === token ? current : token);
  };
  const previewMention = previewToken ? mentionSuggestions.find(mention => mention.value === previewToken.dataset.promptTokenValue ||
    mention.aliases?.includes(previewToken.dataset.promptTokenValue || "")) : undefined;

  const recordHistory = useCallback((nextValue: string, selection: RawSelection) => {
    const history = historyRef.current;
    if (history.current.value !== nextValue) {
      history.past.push(history.current);
      if (history.past.length > 100) history.past.shift();
      history.future = [];
    }
    history.current = { value: nextValue, selection };
  }, []);

  const reportSelection = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || editor.ownerDocument.activeElement !== editor) {
      return;
    }
    const selection = readRawSelection(editor);
    historyRef.current.current.selection = selection;
    onSelectionChange?.(serializePromptEditor(editor), selection);
  }, [onSelectionChange]);

  const commitValue = useCallback(
    (nextValue: string, selection: RawSelection, emit = true, remember = true) => {
      const editor = editorRef.current;
      if (!editor) {
        return false;
      }
      if (typeof maxLength === "number" && maxLength > 0 && nextValue.length > maxLength) {
        renderPromptEditorValue(editor, valueRef.current, mentionsRef.current);
        restoreRawSelection(editor, {
          start: Math.min(selection.start, valueRef.current.length),
          end: Math.min(selection.end, valueRef.current.length)
        });
        return false;
      }
      if (remember) recordHistory(nextValue, selection);
      valueRef.current = nextValue;
      renderPromptEditorValue(editor, nextValue, mentionsRef.current);
      restoreRawSelection(editor, selection);
      if (emit) {
        onValueChange(nextValue, selection);
      }
      return true;
    },
    [maxLength, onValueChange, recordHistory]
  );

  const applyHistory = useCallback((redo: boolean) => {
    const history = historyRef.current;
    const target = (redo ? history.future : history.past).pop();
    if (!target) return;
    (redo ? history.past : history.future).push(history.current);
    history.current = target;
    commitValue(target.value, target.selection, true, false);
  }, [commitValue]);

  const replaceSelection = useCallback(
    (text: string, spacing: "both" | "leading" | "none") => {
      const editor = editorRef.current;
      if (!editor || disabled || readOnly) {
        return;
      }
      const currentValue = serializePromptEditor(editor);
      const selection = readRawSelection(editor);
      historyRef.current.current.selection = selection;
      const normalizedText = spacing === "none" ? String(text || "") : String(text || "").trim();
      if (!normalizedText) {
        editor.focus();
        return;
      }
      const boundarySpacing = mentionInsertionSpacing(currentValue, selection, normalizedText, mentionsRef.current);
      const leadingSpace =
        boundarySpacing.leading || spacing !== "none" &&
        selection.start > 0 &&
        !/\s/.test(currentValue.charAt(selection.start - 1))
          ? " "
          : "";
      const requestedTrailingSpace =
        spacing === "both" &&
        selection.end < currentValue.length &&
        !/\s/.test(currentValue.charAt(selection.end));
      const trailingSpace = boundarySpacing.trailing || requestedTrailingSpace
          ? " "
          : "";
      const insertion = `${leadingSpace}${normalizedText}${trailingSpace}`;
      const nextValue =
        currentValue.slice(0, selection.start) +
        insertion +
        currentValue.slice(selection.end);
      // Keep a new @ query active before the protective separator, and let subsequent typing extend the same text.
      const caret = selection.start + insertion.length - (boundarySpacing.trailing && !requestedTrailingSpace ? trailingSpace.length : 0);
      editor.focus();
      commitValue(nextValue, { start: caret, end: caret });
    },
    [commitValue, disabled, readOnly]
  );

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(editor, "value")) {
      Object.defineProperties(editor, {
        value: {
          configurable: true,
          get: () => serializePromptEditor(editor),
          set: (nextValue: unknown) => {
            const normalizedValue = String(nextValue ?? "");
            valueRef.current = normalizedValue;
            renderPromptEditorValue(editor, normalizedValue, mentionsRef.current);
          }
        },
        selectionStart: {
          configurable: true,
          get: () => readRawSelection(editor).start,
          set: (start: number) => {
            const current = readRawSelection(editor);
            restoreRawSelection(editor, {
              start,
              end: Math.max(start, current.end)
            });
          }
        },
        selectionEnd: {
          configurable: true,
          get: () => readRawSelection(editor).end,
          set: (end: number) => {
            const current = readRawSelection(editor);
            restoreRawSelection(editor, {
              start: Math.min(current.start, end),
              end
            });
          }
        },
        selectionDirection: {
          configurable: true,
          get: () => "none",
          set: () => undefined
        },
        setSelectionRange: {
          configurable: true,
          value: (start: number, end = start) => {
            editor.focus();
            restoreRawSelection(editor, { start, end });
          }
        }
      });
    }
    if (composingRef.current) return;
    if (value !== historyRef.current.current.value && value !== valueRef.current) {
      historyRef.current = { past: [], future: [], current: { value, selection: { start: value.length, end: value.length } } };
    }
    valueRef.current = value;
    if (serializePromptEditor(editor) === value && !containsUnnormalizedEditorNodes(editor, mentionsRef.current)) {
      editor.dataset.promptValue = value;
      return;
    }
    const wasFocused = editor.ownerDocument.activeElement === editor;
    const selection = wasFocused ? readRawSelection(editor) : null;
    renderPromptEditorValue(editor, value, mentionsRef.current);
    if (selection) {
      restoreRawSelection(editor, {
        start: Math.min(selection.start, value.length),
        end: Math.min(selection.end, value.length)
      });
    }
  }, [value, mentionMetadataKey]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const ownerDocument = editor.ownerDocument;
    ownerDocument.addEventListener("selectionchange", reportSelection);
    return () => ownerDocument.removeEventListener("selectionchange", reportSelection);
  }, [reportSelection]);

  useEffect(() => {
    if (autoFocus) {
      editorRef.current?.focus();
    }
  }, [autoFocus]);

  useImperativeHandle(
    forwardedRef,
    () => ({
      focus: () => editorRef.current?.focus(),
      getMentionAnchorRect: (range) => editorRef.current ? getMentionAnchorRect(editorRef.current, range) : null,
      insertMentionTrigger: () => replaceSelection("@", "leading"),
      insertTextAtSelection: (text: string) => replaceSelection(text, "both"),
      replaceValue: (nextValue: string, caretOffset: number, emit = true) => {
        const editor = editorRef.current;
        if (!editor) {
          return;
        }
        editor.focus();
        commitValue(nextValue, { start: caretOffset, end: caretOffset }, emit);
      }
    }),
    [commitValue, replaceSelection]
  );

  const handleInput = useCallback(
    (event: FormEvent<HTMLDivElement>) => {
      const editor = event.currentTarget;
      const nextValue = serializePromptEditor(editor);
      const selection = readRawSelection(editor);

      if (composingRef.current) {
        valueRef.current = nextValue;
        editor.dataset.promptValue = nextValue;
        return;
      }

      const compositionCommit = compositionCommitRef.current;
      if (compositionCommit) {
        const insertionOffset = Math.min(
          compositionCommit.selection.start,
          compositionCommit.value.length
        );
        const duplicatedValue = compositionCommit.data
          ? compositionCommit.value.slice(0, insertionOffset) +
            compositionCommit.data +
            compositionCommit.value.slice(insertionOffset)
          : "";
        if (
          nextValue === compositionCommit.value ||
          (duplicatedValue && nextValue === duplicatedValue)
        ) {
          compositionCommitRef.current = null;
          valueRef.current = compositionCommit.value;
          renderPromptEditorValue(editor, compositionCommit.value, mentionsRef.current);
          restoreRawSelection(editor, compositionCommit.selection);
          return;
        }
        compositionCommitRef.current = null;
      }

      if (
        typeof maxLength === "number" &&
        maxLength > 0 &&
        nextValue.length > maxLength
      ) {
        commitValue(valueRef.current, {
          start: Math.min(selection.start, valueRef.current.length),
          end: Math.min(selection.end, valueRef.current.length)
        }, false);
        return;
      }

      valueRef.current = nextValue;
      recordHistory(nextValue, selection);
      if (containsUnnormalizedEditorNodes(editor, mentionsRef.current)) {
        renderPromptEditorValue(editor, nextValue, mentionsRef.current);
        restoreRawSelection(editor, selection);
      } else {
        editor.dataset.promptValue = nextValue;
      }
      onValueChange(nextValue, selection);
    },
    [commitValue, maxLength, onValueChange, recordHistory]
  );

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const handleNativeChange = () => {
      handleInput({ currentTarget: editor } as FormEvent<HTMLDivElement>);
    };
    editor.addEventListener("change", handleNativeChange);
    return () => editor.removeEventListener("change", handleNativeChange);
  }, [handleInput]);

  const deleteAtomicSelection = useCallback((backward: boolean, focusedToken?: HTMLElement | null) => {
    const editor = editorRef.current;
    if (!editor || disabled || readOnly) return false;
    const currentValue = serializePromptEditor(editor);
    const selection = focusedToken ? resolveTokenElementRange(editor, focusedToken) || readRawSelection(editor) : readRawSelection(editor);
    historyRef.current.current.selection = selection;
    const ranges = resolvePromptTokenRanges(currentValue, mentionsRef.current);
    let deletion: RawSelection | null = null;
    if (selection.start !== selection.end && ranges.some(range => selection.start < range.end && selection.end > range.start)) {
      deletion = selection;
    } else if (selection.start === selection.end) {
      const adjacent = ranges.find(range => backward ? range.end === selection.start : range.start === selection.start);
      if (adjacent) deletion = resolveTokenDeletion(currentValue, adjacent);
    }
    if (!deletion) return false;
    commitValue(currentValue.slice(0, deletion.start) + currentValue.slice(deletion.end), { start: deletion.start, end: deletion.start });
    closePreview();
    return true;
  }, [commitValue, disabled, readOnly, closePreview]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const beforeInput = (event: InputEvent) => {
      if (disabled || readOnly || composingRef.current || event.isComposing) return;
      historyRef.current.current.selection = readRawSelection(editor);
      if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
        event.preventDefault(); applyHistory(event.inputType === "historyRedo"); return;
      }
      if ((event.inputType === "deleteContentBackward" || event.inputType === "deleteContentForward") &&
        deleteAtomicSelection(event.inputType === "deleteContentBackward")) event.preventDefault();
      else if (event.inputType === "insertText" && event.data) {
        const selection = readRawSelection(editor);
        const currentValue = serializePromptEditor(editor);
        const spacing = mentionInsertionSpacing(currentValue, selection, event.data, mentionsRef.current);
        if (spacing.leading || spacing.trailing || selection.start !== selection.end && resolvePromptTokenRanges(currentValue, mentionsRef.current)
          .some(range => selection.start < range.end && selection.end > range.start)) {
          event.preventDefault(); replaceSelection(event.data, "none");
        }
      }
    };
    editor.addEventListener("beforeinput", beforeInput);
    return () => editor.removeEventListener("beforeinput", beforeInput);
  }, [disabled, readOnly, deleteAtomicSelection, applyHistory, replaceSelection]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || disabled || readOnly || composingRef.current || event.nativeEvent.isComposing) {
      return;
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && ["z", "y"].includes(event.key.toLowerCase())) {
      event.preventDefault(); applyHistory(event.key.toLowerCase() === "y" || event.shiftKey); return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      const focusedToken = event.target instanceof HTMLElement && event.target !== event.currentTarget
        ? event.target.closest<HTMLElement>("[data-prompt-token-value]") : null;
      if (deleteAtomicSelection(event.key === "Backspace", focusedToken)) { event.preventDefault(); return; }
    }

    const editor = event.currentTarget;
    const currentValue = serializePromptEditor(editor);
    const selection = readRawSelection(editor);
    const tokenRanges = resolvePromptTokenRanges(currentValue, mentionsRef.current);

    if (!event.shiftKey && selection.start === selection.end) {
      const adjacentToken =
        event.key === "ArrowRight" || event.key === "Delete"
          ? tokenRanges.find((range) => range.start === selection.start)
          : event.key === "ArrowLeft" || event.key === "Backspace"
            ? tokenRanges.find((range) => range.end === selection.start)
            : undefined;

      if (adjacentToken && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
        event.preventDefault();
        const caret = event.key === "ArrowRight" ? adjacentToken.end : adjacentToken.start;
        restoreRawSelection(editor, { start: caret, end: caret });
        reportSelection();
        return;
      }

    }

    if (event.key === "Enter") {
      event.preventDefault();
      replaceSelection("\n", "none");
    }
  };

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-prompt-token-value]")
      : null;
    const editor = editorRef.current;
    if (!target || !editor || !editor.contains(target)) {
      return;
    }
    event.preventDefault();
    openMentionPreview(target);
    const tokenRange = resolveTokenElementRange(editor, target);
    if (!tokenRange) {
      return;
    }
    const rect = target.getBoundingClientRect();
    const caret = event.clientX < rect.left + rect.width / 2 ? tokenRange.start : tokenRange.end;
    editor.focus();
    restoreRawSelection(editor, { start: caret, end: caret });
    reportSelection();
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled || readOnly) {
      return;
    }
    event.preventDefault();
    replaceSelection(event.clipboardData.getData("text/plain"), "none");
  };
  const handleCopy = (event: ClipboardEvent<HTMLDivElement>, cut = false) => {
    const editor = editorRef.current;
    if (!editor) return;
    const selection = readRawSelection(editor);
    if (selection.start === selection.end) return;
    const currentValue = serializePromptEditor(editor);
    event.preventDefault();
    event.clipboardData.setData("text/plain", currentValue.slice(selection.start, selection.end));
    if (cut && !disabled && !readOnly) {
      historyRef.current.current.selection = selection;
      commitValue(currentValue.slice(0, selection.start) + currentValue.slice(selection.end), { start: selection.start, end: selection.start });
      closePreview();
    }
  };

  return (
    <>
      <div
        id={id}
        ref={editorRef}
        role="textbox"
        aria-label={ariaLabel}
        aria-multiline="true"
        aria-disabled={disabled || undefined}
        aria-readonly={readOnly || undefined}
        className={cn("prompt-field-token-editor", className)}
        contentEditable={!disabled && !readOnly}
        suppressContentEditableWarning
        data-placeholder={placeholder || ""}
        data-prompt-value={value}
        {...(placeholder ? { placeholder } : {})}
        spellCheck={spellCheck}
        onInput={handleInput}
        onSelect={reportSelection}
        onKeyDown={handleKeyDown}
        onMouseDown={handleMouseDown}
        onMouseOver={event => openMentionPreview(event.target)}
        onMouseOut={event => {
          const token = event.target instanceof Element ? event.target.closest('[data-prompt-token="mention"]') : null;
          if (token && !(event.relatedTarget instanceof Node && token.contains(event.relatedTarget))) schedulePreviewClose();
        }}
        onMouseUp={reportSelection}
        onKeyUp={reportSelection}
        onPaste={handlePaste}
        onCopy={event => handleCopy(event)}
        onCut={event => handleCopy(event, true)}
        onCompositionStart={() => {
          const editor = editorRef.current;
          if (editor) {
            const selection = readRawSelection(editor);
            historyRef.current.current.selection = selection;
            if (selection.start !== selection.end) restoreRawSelection(editor, selection);
          }
          composingRef.current = true;
          compositionCommitRef.current = null;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          const editor = event.currentTarget;
          const nextValue = serializePromptEditor(editor);
          const selection = readRawSelection(editor);
          compositionCommitRef.current = {
            value: nextValue,
            data: event.data || "",
            selection
          };
          commitValue(nextValue, selection);
        }}
        onFocus={(event) => {
          openMentionPreview(event.target);
          onFocus?.(event);
          reportSelection();
        }}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) schedulePreviewClose();
          onBlur?.(event);
        }}
      />
      <textarea
        className="prompt-field-token-editor__value-proxy"
        aria-hidden="true"
        tabIndex={-1}
        value={value}
        maxLength={maxLength}
        onChange={(event) => {
          const nextValue = event.currentTarget.value;
          const editor = editorRef.current;
          const selection = { start: nextValue.length, end: nextValue.length };
          valueRef.current = nextValue;
          if (editor) {
            recordHistory(nextValue, selection);
            renderPromptEditorValue(editor, nextValue, mentionsRef.current);
            restoreRawSelection(editor, selection);
          }
          onValueChange(nextValue, selection);
        }}
      />
      {previewToken && previewMention && <MentionPreview token={previewToken} mention={previewMention}
        onClose={closePreview} onEnter={keepPreviewOpen} onLeave={schedulePreviewClose} />}
    </>
  );
});
