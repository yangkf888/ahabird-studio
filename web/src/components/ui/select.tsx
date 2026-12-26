import React, { createContext, useContext, useState, useRef, useEffect, useLayoutEffect, useCallback, useId } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, Search } from "lucide-react";
import { cn } from "../../lib/cn";

type SelectSide = "auto" | "top" | "bottom";
type SelectFocusTarget = "default" | "selected" | "first" | "last";

type SelectPanel = {
    width: number;
    centerWithin?: string;
    heading: React.ReactNode;
    filters?: React.ReactNode;
    footer: React.ReactNode;
};

type SelectSearch = {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    ariaLabel: string;
};

const enabledOptions = (container: HTMLElement | null) =>
    Array.from(container?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') || []);

const focusOption = (option: HTMLElement | undefined) => {
    option?.focus({ preventScroll: true });
    option?.scrollIntoView?.({ block: "nearest" });
};

type SelectContextType = {
    value?: string;
    onValueChange: (value: string) => void;
    open: boolean;
    setOpen: (open: boolean, focusTarget?: SelectFocusTarget) => void;
    close: (restoreFocus?: boolean) => void;
    containerRef: React.RefObject<HTMLDivElement | null>;
    triggerRef: React.RefObject<HTMLButtonElement | null>;
    contentRef: React.RefObject<HTMLDivElement | null>;
    focusTargetRef: React.RefObject<SelectFocusTarget>;
    listboxId: string;
};

const SelectContext = createContext<SelectContextType | null>(null);

export function Select({
    children,
    value,
    onValueChange,
    className,
    onOpenChange
}: {
    children: React.ReactNode;
    value?: string;
    onValueChange: (value: string) => void;
    className?: string;
    onOpenChange?: (open: boolean) => void;
}) {
    const [open, setOpenState] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const focusTargetRef = useRef<SelectFocusTarget>("default");
    const listboxId = useId();
    const setOpen = useCallback((nextOpen: boolean, focusTarget: SelectFocusTarget = "default") => {
        focusTargetRef.current = focusTarget;
        setOpenState(nextOpen);
        onOpenChange?.(nextOpen);
    }, [onOpenChange]);
    const close = useCallback((restoreFocus = false) => {
        setOpen(false);
        if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    }, [setOpen]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)
                && !contentRef.current?.contains(event.target as Node)) {
                close();
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [close]);

    return (
        <SelectContext.Provider value={{ value, onValueChange, open, setOpen, close,
            containerRef, triggerRef, contentRef, focusTargetRef, listboxId }}>
            <div className={cn("relative", className)} ref={containerRef}
                onBlur={(event) => {
                    const nextTarget = event.relatedTarget as Node | null;
                    if (open && !containerRef.current?.contains(nextTarget)
                        && !contentRef.current?.contains(nextTarget)) close();
                }}>
                {children}
            </div>
        </SelectContext.Provider>
    );
}

export function SelectTrigger({
    children,
    role,
    className,
    disabled,
    title,
    onClick,
    "aria-pressed": ariaPressed,
    "aria-label": ariaLabel,
    "data-canvas-tooltip": canvasTooltip,
    "data-canvas-tooltip-placement": canvasTooltipPlacement
}: {
    children: React.ReactNode;
    className?: string;
    disabled?: boolean;
    title?: string;
    role?: "combobox";
    onClick?: React.MouseEventHandler<HTMLButtonElement>;
    "aria-pressed"?: boolean | "true" | "false";
    "aria-label"?: string;
    "data-canvas-tooltip"?: string;
    "data-canvas-tooltip-placement"?: string;
}) {
    const ctx = useContext(SelectContext);
    if (!ctx) return null;
    const { triggerRef, open, listboxId, setOpen, close, contentRef } = ctx;

    return (
        <button
            ref={triggerRef}
            type="button"
            role={role}
            disabled={disabled}
            data-open={open ? "true" : "false"}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-controls={open ? listboxId : undefined}
            aria-pressed={ariaPressed}
            aria-label={ariaLabel}
            title={title}
            data-canvas-tooltip={canvasTooltip}
            data-canvas-tooltip-placement={canvasTooltipPlacement}
            onClick={(event) => {
                if (!disabled) {
                    onClick?.(event);
                    if (!event.defaultPrevented) {
                        setOpen(!open);
                    }
                }
            }}
            onKeyDown={(event) => {
                if (disabled || event.nativeEvent.isComposing) return;
                if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(event.key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    const target = event.key === "Home" ? "first" : event.key === "End" ? "last"
                        : event.key.startsWith("Arrow") ? "selected" : "default";
                    if (!open) setOpen(true, target);
                    else {
                        const options = enabledOptions(contentRef.current);
                        focusOption(target === "last" ? options.at(-1) : target === "first" ? options[0] :
                            options.find((option) => option.getAttribute("aria-selected") === "true") || options[0]);
                    }
                } else if (event.key === "Escape" && open) {
                    event.preventDefault();
                    event.stopPropagation();
                    close(true);
                }
            }}
            className={cn(
                "ui-select-trigger ui-raised-select flex h-10 w-full items-center justify-between gap-3 px-3 py-2 text-sm text-[color:var(--text-body)] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-brand,var(--primary))] transition-[border-color,background-color,box-shadow,color,transform] disabled:cursor-not-allowed disabled:opacity-50",
                className
            )}
        >
            {children}
            <ChevronDown
                className={cn(
                    "ml-3 h-4 w-4 shrink-0 text-[color:var(--text-control-soft)] transition-transform duration-150",
                    open && "rotate-180"
                )}
            />
        </button>
    );
}

export function SelectValue({ placeholder, children }: { placeholder?: string; children?: React.ReactNode }) {
    const ctx = useContext(SelectContext);
    if (!ctx) return null;

    return (
        <span className={cn(!ctx.value && "ui-placeholder", "truncate")}>
            {children || ctx.value || placeholder}
        </span>
    );
}

export function SelectContent({
    children,
    className,
    maxHeight = 240,
    side = "auto",
    portal = false,
    minWidth = 0,
    search,
    panel,
    ariaLabel
}: {
    children: React.ReactNode;
    className?: string;
    maxHeight?: number;
    side?: SelectSide;
    portal?: boolean | "nearest";
    minWidth?: number;
    search?: SelectSearch;
    panel?: SelectPanel;
    ariaLabel?: string;
}) {
    const ctx = useContext(SelectContext);
    const containerRef = ctx?.containerRef;
    const isOpen = Boolean(ctx?.open);
    const fallbackContentRef = useRef<HTMLDivElement>(null);
    const contentRef = ctx?.contentRef || fallbackContentRef;
    const focusTargetRef = ctx?.focusTargetRef;
    const searchRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const headRef = useRef<HTMLDivElement>(null);
    const footerRef = useRef<HTMLDivElement>(null);
    const initialSearchHeightRef = useRef<number | null>(null);
    const typeaheadRef = useRef({ value: "", time: 0 });
    const searchEnabled = Boolean(search);
    const hasPanel = Boolean(panel);
    const filteringPanel = hasPanel && Boolean(search?.value.trim());
    const [resolvedSide, setResolvedSide] = useState<Exclude<SelectSide, "auto">>(
        side === "top" ? "top" : "bottom"
    );
    const maxHeightLimit = Math.max(120, Number.isFinite(maxHeight) ? maxHeight : 240);
    const [contentMaxHeight, setContentMaxHeight] = useState(maxHeightLimit);
    const [searchHeight, setSearchHeight] = useState(0);
    const [portalStyle, setPortalStyle] = useState<React.CSSProperties>({
        position: "fixed",
        zIndex: 520
    });

    useLayoutEffect(() => {
        if (!isOpen) return;
        const target = focusTargetRef?.current || "default";
        if (searchEnabled && target === "default") {
            // A tap should open the board without the mobile keyboard covering the model choices.
            const focusMenu = hasPanel && window.matchMedia?.("(pointer: coarse)").matches;
            (focusMenu ? contentRef.current : searchRef.current)?.focus({ preventScroll: true });
            return;
        }
        const options = enabledOptions(contentRef.current);
        focusOption(target === "last" ? options.at(-1) : target === "first" ? options[0] :
            options.find((option) => option.getAttribute("aria-selected") === "true") || options[0]);
    }, [isOpen, searchEnabled, hasPanel, contentRef, focusTargetRef]);

    useLayoutEffect(() => {
        if (!isOpen || !searchEnabled) initialSearchHeightRef.current = null;
        if (!containerRef || !isOpen) {
            return;
        }

        const visual = panel || portal === "nearest" ? window.visualViewport : null;
        const centerAnchor = panel?.centerWithin ? containerRef.current?.closest(panel.centerWithin) : null;
        const updatePlacement = () => {
            const container = containerRef.current;
            const content = contentRef.current;
            if (!container || !content) {
                return;
            }

            const rect = container.getBoundingClientRect();
            const viewportHeight = visual?.height || window.innerHeight || document.documentElement.clientHeight || 0;
            const viewportWidth = visual?.width || window.innerWidth || document.documentElement.clientWidth || 0;
            const viewportTop = visual?.offsetTop || 0;
            const viewportLeft = visual?.offsetLeft || 0;
            const viewportGutter = 12;
            const menuGap = 8;
            // Native dialog scrollbars intercept pointer events even over a fixed child.
            // Clamp to the actual scrollport, including a possible left-hand scrollbar.
            const dialog = portal === "nearest" ? container.closest("dialog[open]") : null;
            const dialogLeft = dialog?.clientWidth ? dialog.getBoundingClientRect().left + dialog.clientLeft : null;
            const minLeft = Math.max(viewportLeft, dialogLeft ?? viewportLeft) + viewportGutter;
            const maxRight = Math.min(viewportLeft + viewportWidth, dialog && dialogLeft !== null
                ? dialogLeft + dialog.clientWidth : Infinity) - viewportGutter;
            const desiredWidth = panel || minWidth
                ? Math.min(panel?.width ?? Math.max(rect.width, minWidth), Math.max(0, maxRight - minLeft))
                : rect.width;
            const width = desiredWidth + "px";
            if (portal && content.style.width !== width) content.style.width = width;
            const menuWidth = content.offsetWidth || content.getBoundingClientRect().width || desiredWidth;
            const menuStyles = window.getComputedStyle(content);
            const pixels = (value: string) => Number.parseFloat(value) || 0;
            const searchHeader = headRef.current || searchRef.current?.parentElement;
            const searchHeaderStyles = searchHeader ? window.getComputedStyle(searchHeader) : null;
            const verticalInsets = pixels(menuStyles.paddingTop) + pixels(menuStyles.paddingBottom)
                + pixels(menuStyles.borderTopWidth) + pixels(menuStyles.borderBottomWidth)
                + (searchHeader?.offsetHeight || 0) + (footerRef.current?.offsetHeight || 0)
                + pixels(searchHeaderStyles?.marginTop || "") + pixels(searchHeaderStyles?.marginBottom || "");
            const spaceAbove = Math.max(0, rect.top - viewportTop - viewportGutter);
            const spaceBelow = Math.max(0, viewportTop + viewportHeight - rect.bottom - viewportGutter);
            // Measure a fresh list each time the menu opens, without a previous opening's fixed height.
            // Hold that initial displayed height while searching so a top-aligned menu cannot jump.
            let initialListHeight = initialSearchHeightRef.current || 0;
            if (searchEnabled && (panel || initialSearchHeightRef.current === null) && listRef.current) {
                const previousHeight = listRef.current.style.height;
                listRef.current.style.height = "auto";
                initialListHeight = listRef.current.scrollHeight || listRef.current.offsetHeight;
                listRef.current.style.height = previousHeight;
                if (panel) {
                    if (filteringPanel) initialListHeight = Math.max(initialListHeight, initialSearchHeightRef.current || 0);
                    else initialSearchHeightRef.current = initialListHeight;
                }
            }
            const measuredHeight = searchEnabled ? Math.min(initialListHeight, maxHeightLimit) + verticalInsets : Math.min(
                content.offsetHeight || content.scrollHeight || 0,
                maxHeightLimit + verticalInsets
            );

            const nextSide =
                side === "top"
                    ? "top"
                    : side === "bottom"
                        ? "bottom"
                        : spaceBelow < measuredHeight && spaceAbove > spaceBelow
                            ? "top"
                            : "bottom";

            // A wide picker can overlap its trigger when neither adjacent edge fits the whole board.
            const floatInViewport = Boolean(panel && Math.max(spaceAbove, spaceBelow) < measuredHeight + menuGap);
            const availableHeight = floatInViewport ? viewportHeight - 2 * viewportGutter + menuGap
                : nextSide === "top" ? spaceAbove : spaceBelow;
            const nextMaxHeight = Math.max(
                0,
                Math.min(maxHeightLimit, Math.floor(availableHeight - menuGap - verticalInsets))
            );
            const nextSearchHeight = Math.min(initialListHeight, nextMaxHeight);
            if (searchEnabled && initialSearchHeightRef.current === null) {
                initialSearchHeightRef.current = nextSearchHeight;
            }
            const menuHeight = searchEnabled ? nextSearchHeight + verticalInsets : Math.min(measuredHeight || nextMaxHeight + verticalInsets,
                nextMaxHeight + verticalInsets);
            const minTop = viewportTop + viewportGutter;
            const maxTop = Math.max(minTop, viewportTop + viewportHeight - viewportGutter - menuHeight);
            const horizontalAnchor = centerAnchor?.getBoundingClientRect() ?? rect;
            const anchorLeft = panel?.centerWithin ? horizontalAnchor.left + (horizontalAnchor.width - menuWidth) / 2 : rect.left;
            const nextLeft = Math.max(minLeft, Math.min(anchorLeft, maxRight - menuWidth));
            const anchorTop = nextSide === "top" && !floatInViewport ? rect.top - menuHeight - menuGap : rect.bottom + menuGap;
            const nextTop = !panel && nextSide === "top" ? Math.max(minTop, anchorTop)
                : Math.min(maxTop, Math.max(minTop, anchorTop));

            setResolvedSide((current) => (current === nextSide ? current : nextSide));
            setContentMaxHeight((current) => (current === nextMaxHeight ? current : nextMaxHeight));
            setSearchHeight((current) => (current === nextSearchHeight ? current : nextSearchHeight));
            if (portal) {
                setPortalStyle((current) => {
                    const nextStyle: React.CSSProperties = {
                        position: "fixed",
                        zIndex: 520,
                        top: nextTop,
                        left: nextLeft,
                        width: desiredWidth
                    };

                    return current.top === nextStyle.top &&
                        current.left === nextStyle.left &&
                        current.width === nextStyle.width
                        ? current
                        : nextStyle;
                });
            }
        };

        updatePlacement();
        const anchor = centerAnchor || (portal === "nearest" ? containerRef.current : null);
        const resizeObserver = anchor && typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePlacement) : null;
        if (anchor) resizeObserver?.observe(anchor);
        visual?.addEventListener("resize", updatePlacement);
        visual?.addEventListener("scroll", updatePlacement);
        window.addEventListener("resize", updatePlacement);
        // Scrolling the portaled options cannot move the trigger. Only its
        // scrolling ancestors and the viewport can change menu placement.
        const onScroll = (event: Event) => {
            if (event.target instanceof Element && !event.target.contains(containerRef.current)) return;
            updatePlacement();
        };
        window.addEventListener("scroll", onScroll, true);
        return () => {
            resizeObserver?.disconnect();
            visual?.removeEventListener("resize", updatePlacement);
            visual?.removeEventListener("scroll", updatePlacement);
            window.removeEventListener("resize", updatePlacement);
            window.removeEventListener("scroll", onScroll, true);
        };
    }, [containerRef, contentRef, isOpen, side, children, maxHeightLimit, portal, minWidth, searchEnabled, panel, filteringPanel]);

    if (!ctx || !isOpen) return null;

    const searchField = search ? (
        <div className="ui-select-search flex items-center gap-2 border-b border-[var(--border)] px-2 pb-2 mb-1">
            <Search className="h-4 w-4 shrink-0 text-[var(--subtext)]" aria-hidden="true" />
            <input ref={searchRef} type="search" value={search.value}
                aria-label={search.ariaLabel} aria-controls={ctx.listboxId}
                placeholder={search.placeholder} autoComplete="off" spellCheck={false}
                className="min-w-0 w-full bg-transparent py-2 text-sm text-[var(--text)] outline-none"
                onChange={(event) => search.onChange(event.target.value)} />
        </div>
    ) : null;

    const content = (
        <div
            ref={contentRef}
            tabIndex={panel ? -1 : undefined}
            role={search ? undefined : "listbox"}
            id={search ? undefined : ctx.listboxId}
            aria-label={search ? undefined : ariaLabel}
            onMouseDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
                // Menu focus owns keyboard input, including shortcuts that the canvas handles globally.
                // Keep native input, clipboard, IME and Tab behavior unless a menu action handles the key.
                event.stopPropagation();
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                const editingSearch = event.target === searchRef.current;
                const options = enabledOptions(contentRef.current);
                const activeIndex = options.indexOf(document.activeElement as HTMLElement);
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    ctx.close(true);
                } else if (panel && (event.target as HTMLElement).closest("[data-select-filters]") &&
                    !["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(event.key)) {
                    return;
                } else if (panel && activeIndex >= 0 && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(event.key)) {
                    const origin = options[activeIndex].getBoundingClientRect();
                    const horizontal = event.key === "ArrowRight" || event.key === "ArrowLeft";
                    const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
                    const nearby = options.map(option => {
                        const box = option.getBoundingClientRect();
                        const dx = box.left + box.width / 2 - origin.left - origin.width / 2;
                        const dy = box.top + box.height / 2 - origin.top - origin.height / 2;
                        return { option, distance: direction * (horizontal ? dx : dy), offset: Math.abs(horizontal ? dy : dx) };
                    }).filter(item => item.distance > 2 && item.offset < (horizontal ? origin.height : origin.width) / 2)
                      .sort((a, b) => a.distance - b.distance || a.offset - b.offset);
                    event.preventDefault();
                    if (nearby[0]) focusOption(nearby[0].option);
                    else if (event.key === "ArrowUp") searchRef.current?.focus({ preventScroll: true });
                } else if (event.key === "Tab") {
                    if (panel && headRef.current) {
                        const controls = Array.from(headRef.current.querySelectorAll<HTMLElement>("input, button:not(:disabled)"));
                        const index = controls.indexOf(document.activeElement as HTMLElement);
                        const next = controls[index + (event.shiftKey ? -1 : 1)];
                        if (next && (index >= 0 || (document.activeElement === contentRef.current && !event.shiftKey))) {
                            event.preventDefault();
                            next.focus({ preventScroll: true });
                            return;
                        }
                    }
                    // Return to the control before native Tab moves to the adjacent field.
                    ctx.close(true);
                } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === "ArrowUp" && activeIndex === 0 && search) {
                        searchRef.current?.focus({ preventScroll: true });
                    } else {
                        const nextIndex = activeIndex < 0 ? event.key === "ArrowUp" ? options.length - 1 : 0
                            : Math.max(0, Math.min(options.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1)));
                        focusOption(options[nextIndex]);
                    }
                } else if (!editingSearch && (event.key === "Home" || event.key === "End")) {
                    event.preventDefault();
                    event.stopPropagation();
                    focusOption(event.key === "End" ? options.at(-1) : options[0]);
                } else if (event.key === "Enter" || (!editingSearch && event.key === " ")) {
                    event.preventDefault();
                    event.stopPropagation();
                    (activeIndex >= 0 ? options[activeIndex] : options[0])?.click();
                } else if (!editingSearch && event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
                    event.preventDefault();
                    event.stopPropagation();
                    const now = Date.now();
                    const query = (now - typeaheadRef.current.time < 600 ? typeaheadRef.current.value : "") + event.key;
                    typeaheadRef.current = { value: query, time: now };
                    const orderedOptions = [...options.slice(activeIndex + 1), ...options.slice(0, activeIndex + 1)];
                    focusOption(orderedOptions.find((option) =>
                        (option.dataset.textValue || option.textContent || "").trim().toLocaleLowerCase().startsWith(query.toLocaleLowerCase())));
                }
            }}
            style={portal ? portalStyle : undefined}
            className={cn(
                "ui-select-content ui-raised-select-content min-w-[8rem] overflow-hidden p-1.5 text-[color:var(--text-body)] animate-in fade-in-0 zoom-in-95",
                portal
                    ? resolvedSide === "top"
                        ? "origin-bottom"
                        : "origin-top"
                    : cn(
                        "absolute z-50 w-full",
                        resolvedSide === "top"
                            ? "bottom-full mb-2 origin-bottom"
                            : "top-full mt-2 origin-top"
                    ),
                className
            )}
        >
            {panel ? <div ref={headRef} className="ui-select-panel-header">
                <div className="ui-select-panel-title">{panel.heading}{searchField}</div>
                {panel.filters}
            </div> : searchField}
            <div ref={listRef} role={search ? "listbox" : undefined} id={search ? ctx.listboxId : undefined}
                aria-label={search ? ariaLabel : undefined}
                className="overflow-y-auto custom-scrollbar"
                style={{ maxHeight: contentMaxHeight, height: searchEnabled ? searchHeight : undefined }}>
                {children}
            </div>
            {panel && <div ref={footerRef} className="ui-select-panel-footer">{panel.footer}</div>}
        </div>
    );

    if (portal && typeof document !== "undefined") {
        // A modal dialog makes the rest of the document inert. Keep the floating
        // list in the same top layer, outside its field's scrolling ancestors.
        const target = portal === "nearest" ? containerRef?.current?.closest("dialog[open]") : null;
        return createPortal(content, target || document.body);
    }

    return content;
}

export function SelectLabel({ children }: { children: React.ReactNode }) {
    return (
        <div className="ui-label px-2 py-1.5">
            {children}
        </div>
    );
}

export function SelectItem({
    value,
    children,
    className,
    disabled,
    textValue,
    ariaLabel,
    ariaDescribedBy,
    title
}: {
    value: string;
    children: React.ReactNode;
    className?: string;
    disabled?: boolean;
    textValue?: string;
    ariaLabel?: string;
    ariaDescribedBy?: string;
    title?: string;
}) {
    const ctx = useContext(SelectContext);
    const [highlighted, setHighlighted] = useState(false);
    if (!ctx) return null;

    const isSelected = ctx.value === value;
    const select = () => {
        if (disabled) return;
        ctx.onValueChange(value);
        ctx.close(true);
    };

    return (
        <div
            role="option"
            aria-describedby={ariaDescribedBy}
            aria-label={ariaLabel}
            aria-selected={isSelected}
            aria-disabled={disabled || undefined}
            tabIndex={-1}
            title={title}
            data-text-value={textValue}
            data-highlighted={highlighted ? "" : undefined}
            onFocus={() => setHighlighted(true)}
            onBlur={() => setHighlighted(false)}
            onMouseDown={(event) => {
                event.preventDefault();
                if (event.button === 0) select();
            }}
            onClick={select}
            data-disabled={disabled}
            data-selected={isSelected ? "true" : "false"}
            className={cn(
                "ui-select-item relative my-0.5 flex w-full cursor-default select-none items-center py-2.5 pl-8 pr-3 text-sm outline-none focus-visible:outline-solid focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-[var(--studio-brand,var(--primary))] transition-[background-color,color,box-shadow,border-color] data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
                isSelected && "font-medium",
                className
            )}
        >
            <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                {isSelected && <Check className="h-4 w-4" />}
            </span>
            {children}
        </div>
    );
}
