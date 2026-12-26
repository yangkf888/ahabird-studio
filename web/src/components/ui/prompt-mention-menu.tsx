import { ChevronRight, Image as ImageIcon, LibraryBig, Music2, Search, Video } from "lucide-react";
import { createPortal } from "react-dom";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent } from "react";
import { filterPromptMentionSuggestions, type PromptMentionSuggestion } from "../../lib/prompt-mentions";
import { cn } from "../../lib/cn";
import { placePromptMentionMenu, placePromptMentionSubmenu, type MentionPanelPosition } from "./prompt-mention-position";
import { ReferenceHoverLayer } from "./reference-hover-preview";
import "./prompt-mention-menu.css";

const KINDS = ["image", "video", "audio"] as const;
type MediaKind = typeof KINDS[number];
const LABELS = { image: "图片", video: "视频", audio: "音频" };
const ICONS = { image: ImageIcon, video: Video, audio: Music2 };
type MenuEntry = { kind: "source"; mediaType: MediaKind } | { kind: "item"; item: PromptMentionSuggestion };
export type PromptMentionMenuHandle = { handleKeyDown: (event: KeyboardEvent<HTMLElement>) => boolean };
type Props = {
  ownerId: string;
  ownerElement: HTMLElement | null;
  suggestions: PromptMentionSuggestion[];
  sourceMenu: boolean;
  canResolve: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onSelect: (item: PromptMentionSuggestion) => void;
  onDismiss: () => void;
  getAnchorRect: () => DOMRect | null;
  getAvoidRects: () => DOMRect[];
  emptyLabel: string;
};

function Thumbnail({ item }: { item: PromptMentionSuggestion }) {
  const Icon = item.action ? LibraryBig : ICONS[item.mediaType || "image"];
  return <span className={item.previewUrl && item.mediaType !== "audio" ? "prompt-mention-menu__thumb" : "prompt-mention-menu__kind"} aria-hidden="true">
    {item.previewUrl && (!item.mediaType || item.mediaType === "image")
      ? <img src={item.previewUrl} alt="" draggable={false} loading="lazy" />
      : item.previewUrl && item.mediaType === "video" ? <video src={item.previewUrl} muted playsInline preload="metadata" draggable={false} />
      : <Icon size={18} />}
  </span>;
}

export const PromptMentionMenu = forwardRef<PromptMentionMenuHandle, Props>(function PromptMentionMenu({
  ownerId, ownerElement, suggestions, sourceMenu, canResolve, query, onQueryChange, onSelect, onDismiss,
  getAnchorRect, getAvoidRects, emptyLabel
}, ref) {
  const rootRef = useRef<HTMLDivElement>(null), childRef = useRef<HTMLDivElement>(null);
  const categoryRefs = useRef<Partial<Record<MediaKind, HTMLButtonElement | null>>>({});
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{ id: string; anchor: HTMLElement; child: boolean } | null>(null);
  const closePreview = useCallback(() => setHoverPreview(null), []);
  const [previewRatios, setPreviewRatios] = useState<Record<string, number>>({});
  const getPreviewAvoidRects = useCallback(() => [rootRef.current, childRef.current]
    .filter((element): element is HTMLDivElement => Boolean(element))
    .map(element => element.getBoundingClientRect()), []);
  const [category, setCategory] = useState<MediaKind | null>(null);
  const [highlight, setHighlight] = useState({ query, root: 0, child: 0 });
  const rootIndex = highlight.query === query ? highlight.root : 0;
  const childIndex = highlight.query === query ? highlight.child : 0;
  const setRootIndex = (index: number) => setHighlight(current => ({ query, root: index, child: current.query === query ? current.child : 0 }));
  const setChildIndex = (index: number) => setHighlight(current => ({ query, root: current.query === query ? current.root : 0, child: index }));
  const [keyboardChild, setKeyboardChild] = useState(false);
  const [positions, setPositions] = useState<{ root: MentionPanelPosition; child: MentionPanelPosition | null } | null>(null);
  const matches = useMemo(() => filterPromptMentionSuggestions(suggestions, query), [suggestions, query]);
  const connected = matches.filter(item => item.group === "connected");
  const subject = suggestions.find(item => item.action === "subject-library") || {
    id: "prompt-subject-library", value: "", label: "主体", group: "subjects", action: "subject-library" as const
  };
  const rootEntries: MenuEntry[] = sourceMenu
    ? [...connected.map(item => ({ kind: "item" as const, item })), ...KINDS.map(mediaType => ({ kind: "source" as const, mediaType })), { kind: "item", item: subject }]
    : matches.map(item => ({ kind: "item", item }));
  const childItems = useMemo(() => {
    const seen = new Set<string>();
    return matches.filter(item => !item.action && item.mediaType === category && !seen.has(item.id) && Boolean(seen.add(item.id)));
  }, [category, matches]);
  const previewItem = hoverPreview && (!hoverPreview.child || category)
    ? (hoverPreview.child ? childItems : matches).find(item => item.id === hoverPreview.id) : undefined;
  const isDisabled = (item: PromptMentionSuggestion) => Boolean(item.disabled || !item.value && !canResolve);
  const rootEnabled = rootEntries.flatMap((entry, index) => entry.kind === "source" || !isDisabled(entry.item) ? [index] : []);
  const childEnabled = childItems.flatMap((item, index) => isDisabled(item) ? [] : [index]);
  const currentRoot = rootEnabled.includes(rootIndex) ? rootIndex : rootEnabled[0] ?? -1;
  const currentChild = childEnabled.includes(childIndex) ? childIndex : childEnabled[0] ?? -1;
  const rootEntryCount = rootEntries.length, childItemCount = childItems.length;
  const cancelClose = () => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = null; };
  const openCategory = (kind: MediaKind, keyboard: boolean) => {
    closePreview(); cancelClose(); setCategory(kind); setKeyboardChild(keyboard); setChildIndex(0);
  };
  const closeCategorySoon = () => {
    cancelClose(); closeTimer.current = setTimeout(() => { setCategory(null); setKeyboardChild(false); }, 150);
  };
  const entryLabel = (item: PromptMentionSuggestion) => sourceMenu
    ? item.action ? "主体" : item.group === "connected" ? item.description || item.label : item.label
    : item.label;
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return false;
    if (event.key === "Escape") {
      closePreview();
      event.preventDefault(); event.stopPropagation();
      if (category) { setCategory(null); setKeyboardChild(false); }
      else onDismiss();
      return true;
    }
    if (event.key === "ArrowLeft" && category) {
      closePreview();
      event.preventDefault(); event.stopPropagation(); setCategory(null); setKeyboardChild(false); return true;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); event.stopPropagation();
      const indexes = keyboardChild ? childEnabled : rootEnabled;
      if (indexes.length) {
        const at = indexes.indexOf(keyboardChild ? currentChild : currentRoot), direction = event.key === "ArrowDown" ? 1 : -1;
        const next = indexes[(at + direction + indexes.length) % indexes.length];
        if (keyboardChild) setChildIndex(next); else setRootIndex(next);
      }
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab" || event.key === "ArrowRight") {
      const entry = rootEntries[currentRoot];
      if (event.key === "ArrowRight" && (keyboardChild || entry?.kind !== "source")) return false;
      event.preventDefault(); event.stopPropagation();
      if (keyboardChild) { if (childItems[currentChild]) onSelect(childItems[currentChild]); }
      else if (entry?.kind === "source") openCategory(entry.mediaType, true);
      else if (entry) onSelect(entry.item);
      return true;
    }
    return false;
  };
  useImperativeHandle(ref, () => ({ handleKeyDown }));

  const measure = useCallback(() => {
    const root = rootRef.current, anchor = getAnchorRect();
    if (!root || !anchor) return;
    const visual = window.visualViewport;
    const viewport = { left: visual?.offsetLeft ?? 0, top: visual?.offsetTop ?? 0,
      width: visual?.width ?? window.innerWidth, height: visual?.height ?? window.innerHeight };
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const panelHeight = (element: HTMLElement, fallback: number) => {
      const scroll = element.querySelector<HTMLElement>("[data-mention-scroll]");
      return Math.min(24 * rem, element.scrollHeight + Math.max(0, (scroll?.scrollHeight || 0) - (scroll?.clientHeight || 0)) || fallback);
    };
    const rootPosition = placePromptMentionMenu(anchor, panelHeight(root, rootEntryCount * 2.25 * rem + 70), viewport, getAvoidRects());
    const button = category ? categoryRefs.current[category] : null;
    const childPosition = category && childRef.current && button
      ? placePromptMentionSubmenu({ ...rootPosition, right: rootPosition.left + rootPosition.width,
        bottom: rootPosition.top + Math.min(rootPosition.maxHeight, root.getBoundingClientRect().height), height: root.getBoundingClientRect().height },
      button.getBoundingClientRect(), panelHeight(childRef.current, Math.max(1, childItemCount) * 2.25 * rem), viewport) : null;
    const next = { root: rootPosition, child: childPosition };
    setPositions(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }, [category, childItemCount, getAnchorRect, getAvoidRects, rootEntryCount]);
  useLayoutEffect(measure, [measure, query, positions?.root.left, positions?.root.top]);
  useEffect(() => {
    window.addEventListener("resize", measure); window.addEventListener("scroll", measure, true);
    window.visualViewport?.addEventListener("resize", measure); window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true);
      window.visualViewport?.removeEventListener("resize", measure); window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, [measure]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || rootRef.current?.contains(target) || childRef.current?.contains(target)) return;
      if (ownerElement?.contains(target) && !(target instanceof Element && target.closest(".prompt-field-expand-button"))) return;
      onDismiss();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [onDismiss, ownerElement]);
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
  useEffect(() => {
    const active = keyboardChild ? childRef.current : rootRef.current;
    active?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [currentRoot, currentChild, keyboardChild]);

  const renderItem = (item: PromptMentionSuggestion, index: number, child = false) => {
    const label = entryLabel(item), disabled = isDisabled(item);
    const hasPreview = Boolean(item.previewUrl && !item.action && item.mediaType !== "audio");
    const showPreview = (anchor: HTMLElement) => {
      if (hasPreview) setHoverPreview({ id: item.id, anchor, child });
    };
    return <div key={item.id} className="prompt-mention-menu__item" data-disabled={disabled || undefined}
      onMouseEnter={event => showPreview(event.currentTarget)}
      onMouseLeave={closePreview}
      onFocus={event => showPreview(event.currentTarget)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closePreview(); }}>
    <button type="button" disabled={disabled}
      title={item.disabledReason || (hasPreview ? undefined : label)} aria-label={label}
      aria-current={(child ? currentChild === index && keyboardChild : currentRoot === index && !keyboardChild) ? "true" : undefined}
      className={cn("prompt-mention-menu__row", (child ? currentChild === index && keyboardChild : currentRoot === index && !keyboardChild) && "is-highlighted")}
      onMouseEnter={() => { if (!disabled) { if (child) { cancelClose(); setChildIndex(index); setKeyboardChild(true); } else { setRootIndex(index); setKeyboardChild(false); closeCategorySoon(); } } }}
      onFocus={() => { if (child) { setChildIndex(index); setKeyboardChild(true); } else { setRootIndex(index); setKeyboardChild(false); } }}
      onMouseDown={event => { event.preventDefault(); if (!disabled) { closePreview(); onSelect(item); } }}>
      <Thumbnail item={item} /><span className="prompt-mention-menu__label">{label}</span>
    </button></div>;
  };
  return createPortal(<>
    <div ref={rootRef} data-prompt-mention-menu={ownerId} role="group" aria-label="引用素材菜单"
      className="prompt-field-mention-menu prompt-mention-panel" onKeyDown={handleKeyDown}
      style={{ position: "fixed", ...positions?.root, visibility: positions ? "visible" : "hidden" }}>
      <div className="prompt-mention-menu__search"><Search size={14} aria-hidden="true" />
        <input type="search" aria-label="搜索引用素材" placeholder="搜索" value={query}
          onChange={event => { closePreview(); onQueryChange(event.target.value); }} onFocus={closePreview} onKeyDown={handleKeyDown} />
      </div>
      <div className="prompt-mention-menu__scroll" data-mention-scroll onScroll={measure}>
        {sourceMenu ? <>
          {connected.length > 0 ? <><div className="prompt-mention-menu__section-title">已引用</div>
            {connected.map((item, index) => renderItem(item, index))}<div className="prompt-mention-menu__divider" /></> : null}
          <div className="prompt-mention-menu__section-title">素材引用</div>
          {KINDS.map((kind, index) => {
            const Icon = ICONS[kind], at = connected.length + index;
            return <button key={kind} ref={node => { categoryRefs.current[kind] = node; }} type="button" aria-label={LABELS[kind]}
              aria-expanded={category === kind} aria-haspopup="true" aria-current={!keyboardChild && currentRoot === at ? "true" : undefined}
              className={cn("prompt-mention-menu__row", (category === kind || !keyboardChild && currentRoot === at) && "is-highlighted")}
              onMouseDown={event => event.preventDefault()} onClick={() => openCategory(kind, true)}
              onMouseEnter={() => { setRootIndex(at); openCategory(kind, false); }} onMouseLeave={closeCategorySoon}
              onFocus={() => { setRootIndex(at); setKeyboardChild(false); }}>
              <span className="prompt-mention-menu__kind"><Icon size={18} aria-hidden="true" /></span>
              <span className="prompt-mention-menu__label">{LABELS[kind]}</span><ChevronRight size={14} aria-hidden="true" />
            </button>;
          })}
          {renderItem(subject, connected.length + KINDS.length)}
        </> : rootEntries.length ? rootEntries.map((entry, index) => <div key={entry.kind === "item" ? entry.item.id : index}>
          {entry.kind === "item" && entry.item.groupLabel && (index === 0 || rootEntries[index - 1]?.kind === "item" &&
            (rootEntries[index - 1] as { kind: "item"; item: PromptMentionSuggestion }).item.group !== entry.item.group)
            ? <div className="prompt-mention-menu__section-title">{entry.item.groupLabel}</div> : null}
          {entry.kind === "item" ? renderItem(entry.item, index) : null}
        </div>) : <div className="prompt-mention-menu__empty">{emptyLabel}</div>}
      </div>
    </div>
    {category ? <div ref={childRef} data-prompt-mention-menu={ownerId} role="group" aria-label={`${LABELS[category]}节点`}
      className="prompt-mention-panel prompt-mention-panel--submenu" onKeyDown={handleKeyDown}
      onMouseEnter={cancelClose} onMouseLeave={closeCategorySoon}
      style={{ position: "fixed", ...positions?.child, visibility: positions?.child ? "visible" : "hidden" }}>
      <div className="prompt-mention-menu__scroll" data-mention-scroll>
        {childItems.length ? childItems.map((item, index) => renderItem(item, index, true))
          : <div className="prompt-mention-menu__empty">暂无可引用的{LABELS[category]}节点</div>}
      </div>
    </div> : null}
    {hoverPreview && previewItem?.previewUrl && previewItem.mediaType !== "audio" ? <ReferenceHoverLayer
      key={`${hoverPreview.child ? "child" : "root"}:${previewItem.id}:${previewItem.previewUrl}`}
      anchor={hoverPreview.anchor} kind={previewItem.mediaType || "image"} label={entryLabel(previewItem)}
      url={previewItem.previewUrl} aspectRatio={previewRatios[previewItem.previewUrl]}
      placement="beside" getAvoidRects={getPreviewAvoidRects} zIndex={1802} onClose={closePreview}
      onAspectRatioChange={ratio => setPreviewRatios(current => current[previewItem.previewUrl!] === ratio
        ? current : { ...current, [previewItem.previewUrl!]: ratio })} /> : null}
  </>, document.body);
});
