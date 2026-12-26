import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Clapperboard,
  Grid2X2,
  Image as ImageIcon,
  Orbit,
  Palette,
  X,
  type LucideIcon
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "../../components/ui/select";
import { cn } from "../../lib/cn";
import {
  IMAGE_STYLE_PRESET_ATLASES,
  IMAGE_STYLE_PRESETS,
  type ImageStylePresetCategory,
  type ImageStylePresetId
} from "../prompt-shortcuts/image-style-presets";
import {
  IMAGE_PROMPT_SHORTCUTS,
  IMAGE_STORYBOARD_STYLE_OPTIONS,
  type ImagePromptShortcutId,
  type ImageStoryboardStyleId
} from "../prompt-shortcuts/image-prompt-shortcuts";

const IMAGE_PROMPT_SHORTCUT_ICONS: Record<ImagePromptShortcutId, LucideIcon> = {
  "multi-view-subject": ImageIcon,
  "storyboard-sheet": Clapperboard,
  "product-white-grid": Grid2X2,
  "panorama-720": Orbit
};

export type ImagePromptShortcutControlsCopy = {
  ariaLabel: string;
  shortcutPrefix: string;
  currentStylePrefix: string;
  activePrefix: string;
  cancelTitle: string;
  cancelSuffix: string;
  shortcuts: {
    multiViewSubject: { label: string; fullLabel: string; title: string };
    storyboardSheet: { label: string; fullLabel: string; title: string };
    productWhiteGrid: { label: string; fullLabel: string; title: string };
    panorama720: { label: string; fullLabel: string; title: string };
  };
  styles: Record<ImageStoryboardStyleId, string>;
  stylePresetPicker?: {
    locale?: "zh-CN";
    triggerLabel: string;
    triggerTitle: string;
    dialogTitle: string;
    dialogDescription: string;
    closeLabel: string;
    clearLabel: string;
    activePrefix: string;
    cancelSuffix: string;
    categories: Record<ImageStylePresetCategory, string>;
    presets: Partial<Record<ImageStylePresetId, { label: string; description: string }>>;
  };
};

const DEFAULT_STYLE_PRESET_PICKER_COPY: NonNullable<
  ImagePromptShortcutControlsCopy["stylePresetPicker"]
> = {
  triggerLabel: "风格",
  locale: "zh-CN",
  triggerTitle: "选择图片生成风格",
  dialogTitle: "选择画面风格",
  dialogDescription: "选择喜欢的画面效果，让作品的整体风格更统一。",
  closeLabel: "关闭风格选择",
  clearLabel: "不使用预设风格",
  activePrefix: "当前风格：",
  cancelSuffix: "，点击取消",
  categories: {
    photography: "摄影写实",
    illustration: "插画绘画",
    render: "设计与渲染",
    trending: "潮流风格",
    oriental: "东方叙事",
    narrative: "影视与主体"
  },
  presets: {}
};

const DEFAULT_SHORTCUT_COPY: ImagePromptShortcutControlsCopy = {
  ariaLabel: "图片快捷指令",
  shortcutPrefix: "快捷：",
  currentStylePrefix: "当前风格：",
  activePrefix: "当前快捷：",
  cancelTitle: "点击取消快捷指令",
  cancelSuffix: "，点击取消",
  shortcuts: {
    multiViewSubject: IMAGE_PROMPT_SHORTCUTS[0],
    storyboardSheet: IMAGE_PROMPT_SHORTCUTS[1],
    productWhiteGrid: IMAGE_PROMPT_SHORTCUTS[2],
    panorama720: { label: "全景图", fullLabel: "720° 全景图", title: "生成全景图" }
  },
  styles: {
    auto: IMAGE_STORYBOARD_STYLE_OPTIONS[0].label,
    ugc: IMAGE_STORYBOARD_STYLE_OPTIONS[1].label,
    commercial: IMAGE_STORYBOARD_STYLE_OPTIONS[2].label,
    comic: IMAGE_STORYBOARD_STYLE_OPTIONS[3].label,
    general: IMAGE_STORYBOARD_STYLE_OPTIONS[4].label
  }
};

function getShortcutCopy(copy: ImagePromptShortcutControlsCopy, id: ImagePromptShortcutId) {
  if (id === "multi-view-subject") return copy.shortcuts.multiViewSubject;
  if (id === "storyboard-sheet") return copy.shortcuts.storyboardSheet;
  if (id === "product-white-grid") return copy.shortcuts.productWhiteGrid;
  return copy.shortcuts.panorama720;
}

export type ImagePromptShortcutControlsProps = {
  shortcuts?: typeof IMAGE_PROMPT_SHORTCUTS;
  selectedId?: ImagePromptShortcutId | null;
  storyboardStyleId?: ImageStoryboardStyleId;
  onChange?: (shortcutId: ImagePromptShortcutId | null) => void;
  onStoryboardStyleChange?: (styleId: ImageStoryboardStyleId) => void;
  stylePresetId?: ImageStylePresetId | null;
  onStylePresetChange?: (presetId: ImageStylePresetId | null) => void;
  className?: string;
  ariaLabelStyle?: "full" | "short";
  buttonClassName?: string;
  selectClassName?: string;
  copy?: ImagePromptShortcutControlsCopy;
};

export function ImagePromptShortcutControls({
  shortcuts = IMAGE_PROMPT_SHORTCUTS,
  selectedId = null,
  storyboardStyleId = "auto",
  onChange,
  onStoryboardStyleChange,
  stylePresetId = null,
  onStylePresetChange,
  className,
  ariaLabelStyle = "full",
  buttonClassName,
  selectClassName,
  copy = DEFAULT_SHORTCUT_COPY
}: ImagePromptShortcutControlsProps) {
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const styleTriggerRef = useRef<HTMLButtonElement>(null);
  const selectedStoryboardStyle =
    IMAGE_STORYBOARD_STYLE_OPTIONS.find((style) => style.id === storyboardStyleId) ||
    IMAGE_STORYBOARD_STYLE_OPTIONS[0];
  const styleCopy = copy.stylePresetPicker || DEFAULT_STYLE_PRESET_PICKER_COPY;

  return (
    <div
      className={cn("generation-composer-shortcuts", className)}
      aria-label={copy.ariaLabel}
    >
      {shortcuts.map((shortcut) => {
        const displayShortcut = getShortcutCopy(copy, shortcut.id);
        const Icon = IMAGE_PROMPT_SHORTCUT_ICONS[shortcut.id];
        const selected = selectedId === shortcut.id;

        if (shortcut.id === "storyboard-sheet") {
          return (
            <Select
              key={shortcut.id}
              className={cn("generation-composer-shortcuts__select", selectClassName)}
              value={selectedStoryboardStyle.id}
              onValueChange={(value) => {
                onChange?.("storyboard-sheet");
                onStoryboardStyleChange?.(value as ImageStoryboardStyleId);
              }}
            >
              <SelectTrigger
                className={cn(
                  "generation-composer-shortcuts__button",
                  "generation-composer-shortcuts__button--select",
                  buttonClassName,
                  selected && "is-selected"
                )}
                title={displayShortcut.title}
                aria-label={`${displayShortcut.label}${copy.currentStylePrefix}${copy.styles[selectedStoryboardStyle.id]}`}
                aria-pressed={selected}
                onClick={() => onChange?.("storyboard-sheet")}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{displayShortcut.label}</span>
              </SelectTrigger>
              <SelectContent className="generation-composer-shortcuts__menu" maxHeight={260}>
                {IMAGE_STORYBOARD_STYLE_OPTIONS.map((style) => (
                  <SelectItem key={style.id} value={style.id}>
                    {copy.styles[style.id]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        }

        return (
          <button
            key={shortcut.id}
            type="button"
            className={cn(
              "generation-composer-shortcuts__button",
              buttonClassName,
              selected && "is-selected"
            )}
            title={displayShortcut.title}
            aria-label={`${copy.shortcutPrefix}${ariaLabelStyle === "short" ? displayShortcut.label : displayShortcut.fullLabel}`}
            aria-pressed={selected}
            onClick={() => onChange?.(selected ? null : shortcut.id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{displayShortcut.label}</span>
            {selected ? <Check size={13} aria-hidden="true" /> : null}
          </button>
        );
      })}
      {onStylePresetChange ? (
        <>
          <button
            ref={styleTriggerRef}
            type="button"
            className={cn(
              "generation-composer-shortcuts__button",
              buttonClassName,
              stylePresetId && "is-selected"
            )}
            title={styleCopy.triggerTitle}
            aria-label={styleCopy.triggerTitle}
            aria-haspopup="dialog"
            aria-expanded={stylePickerOpen}
            onClick={() => setStylePickerOpen(true)}
          >
            <Palette size={15} aria-hidden="true" />
            <span>{styleCopy.triggerLabel}</span>
            {stylePresetId ? <Check size={13} aria-hidden="true" /> : null}
          </button>
          <ImageStylePresetDialog
            open={stylePickerOpen}
            selectedId={stylePresetId}
            onClose={() => setStylePickerOpen(false)}
            onChange={(presetId) => {
              onStylePresetChange(presetId);
              setStylePickerOpen(false);
            }}
            returnFocusRef={styleTriggerRef}
            copy={styleCopy}
          />
        </>
      ) : null}
    </div>
  );
}

type ImageStylePresetDialogProps = {
  open: boolean;
  selectedId: ImageStylePresetId | null;
  onChange: (presetId: ImageStylePresetId | null) => void;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
  copy: NonNullable<ImagePromptShortcutControlsCopy["stylePresetPicker"]>;
};

function ImageStylePresetDialog({
  open,
  selectedId,
  onChange,
  onClose,
  returnFocusRef,
  copy
}: ImageStylePresetDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const groupedPresets = useMemo(
    () =>
      (["photography", "illustration", "render", "trending", "oriental", "narrative"] as const).map((category) => ({
        category,
        presets: IMAGE_STYLE_PRESETS.filter((preset) => preset.category === category)
      })),
    []
  );

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const previousOverflow = document.body.style.overflow;
    const returnFocusElement = returnFocusRef.current;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      const selectedButton = dialogRef.current?.querySelector<HTMLButtonElement>("[aria-pressed='true']");
      (selectedButton || dialogRef.current?.querySelector<HTMLButtonElement>("button"))?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Tab") {
        const focusable = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])"
          ) || []
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      returnFocusElement?.focus();
    };
  }, [onClose, open, returnFocusRef]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const dialog = (
    <div className="image-style-picker" role="presentation" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="image-style-picker__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-style-picker-title"
        aria-describedby="image-style-picker-description"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="image-style-picker__header">
          <div>
            <h2 id="image-style-picker-title">{copy.dialogTitle}</h2>
            <p id="image-style-picker-description">{copy.dialogDescription}</p>
          </div>
          <button
            type="button"
            className="image-style-picker__close"
            aria-label={copy.closeLabel}
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="image-style-picker__body">
          {groupedPresets.map(({ category, presets }) => (
            <section className="image-style-picker__section" key={category}>
              <h3>{copy.categories[category]}</h3>
              <div className="image-style-picker__grid">
                {presets.map((preset) => {
                  const localizedPreset = copy.presets[preset.id];
                  const label =
                    localizedPreset?.label ||
                    (preset.label);
                  const description =
                    localizedPreset?.description ||
                    (preset.description);
                  const atlas = IMAGE_STYLE_PRESET_ATLASES[preset.atlas];
                  const column = preset.atlasIndex % atlas.columns;
                  const row = Math.floor(preset.atlasIndex / atlas.columns);
                  const previewStyle = {
                    backgroundImage: `url(${atlas.url})`,
                    backgroundSize: `${atlas.columns * 100}% ${atlas.rows * 100}%`,
                    backgroundPosition: `${
                      column * (100 / (atlas.columns - 1))
                    }% ${
                      row * (100 / (atlas.rows - 1))
                    }%`
                  } as CSSProperties;
                  return (
                    <button
                      type="button"
                      className={cn(
                        "image-style-picker__card",
                        selectedId === preset.id && "is-selected"
                      )}
                      key={preset.id}
                      aria-pressed={selectedId === preset.id}
                      onClick={() => onChange(preset.id)}
                    >
                      <span
                        className="image-style-picker__preview"
                        style={previewStyle}
                        aria-hidden="true"
                      />
                      <span className="image-style-picker__card-copy">
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </span>
                      {selectedId === preset.id ? (
                        <span className="image-style-picker__selected" aria-hidden="true">
                          <Check size={14} />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <footer className="image-style-picker__footer">
          <button
            type="button"
            className="image-style-picker__clear"
            disabled={!selectedId}
            onClick={() => onChange(null)}
          >
            {copy.clearLabel}
          </button>
        </footer>
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}

export type ImagePromptShortcutAccessoryProps = {
  shortcutId: ImagePromptShortcutId;
  storyboardStyleId?: ImageStoryboardStyleId;
  onClear?: () => void;
  className?: string;
  copy?: ImagePromptShortcutControlsCopy;
};

export function ImagePromptShortcutAccessory({
  shortcutId,
  storyboardStyleId = "auto",
  onClear,
  className,
  copy = DEFAULT_SHORTCUT_COPY
}: ImagePromptShortcutAccessoryProps) {
  const shortcut = IMAGE_PROMPT_SHORTCUTS.find((item) => item.id === shortcutId);
  if (!shortcut) {
    return null;
  }

  const Icon = IMAGE_PROMPT_SHORTCUT_ICONS[shortcut.id];
  const displayShortcut = getShortcutCopy(copy, shortcut.id);
  const storyboardStyle =
    IMAGE_STORYBOARD_STYLE_OPTIONS.find((style) => style.id === storyboardStyleId) ||
    IMAGE_STORYBOARD_STYLE_OPTIONS[0];
  const label =
    shortcut.id === "storyboard-sheet"
      ? `${displayShortcut.label}-${copy.styles[storyboardStyle.id]}`
      : `${copy.shortcutPrefix}${displayShortcut.label}`;
  const accessibleLabel =
    shortcut.id === "storyboard-sheet"
      ? `${displayShortcut.fullLabel}-${copy.styles[storyboardStyle.id]}`
      : displayShortcut.fullLabel;
  return (
    <button
      type="button"
      className={cn("generation-composer-shortcuts__active", className)}
      title={copy.cancelTitle}
      aria-label={`${copy.activePrefix}${accessibleLabel}${copy.cancelSuffix}`}
      onClick={onClear}
    >
      <Icon size={14} aria-hidden="true" />
      <span>{label}</span>
      <X size={13} aria-hidden="true" />
    </button>
  );
}

export type ImageStylePresetAccessoryProps = {
  presetId: ImageStylePresetId;
  onClear?: () => void;
  className?: string;
  copy?: ImagePromptShortcutControlsCopy;
};

export function ImageStylePresetAccessory({
  presetId,
  onClear,
  className,
  copy = DEFAULT_SHORTCUT_COPY
}: ImageStylePresetAccessoryProps) {
  const preset = IMAGE_STYLE_PRESETS.find((item) => item.id === presetId);
  if (!preset) {
    return null;
  }
  const styleCopy = copy.stylePresetPicker || DEFAULT_STYLE_PRESET_PICKER_COPY;
  const label =
    styleCopy.presets[preset.id]?.label ||
    (preset.label);
  return (
    <button
      type="button"
      className={cn("generation-composer-shortcuts__active", className)}
      title={copy.cancelTitle}
      aria-label={`${styleCopy.activePrefix}${label}${styleCopy.cancelSuffix}`}
      onClick={onClear}
    >
      <Palette size={14} aria-hidden="true" />
      <span>{styleCopy.activePrefix}{label}</span>
      <X size={13} aria-hidden="true" />
    </button>
  );
}
