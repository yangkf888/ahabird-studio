import { modelDisplayTags } from "@ahabird/frontend-core/model-display-tags";
import "./model-choice-display.css";
import { cn } from "../../lib/cn";
import { ModelFamilyIcon, type ModelFamilyIconItem } from "./model-family-icon";

export type ModelChoiceDisplayItem = ModelFamilyIconItem & {
  label?: string | null;
  channelLabel?: string | null;
  badgeText?: string | null;
  capabilityTags?: readonly string[];
  description?: string | null;
};

const normalizeModelChoiceText = (value: string | null | undefined) => String(value || "").trim();
function ModelChoicePriceBadge({ text }: { text: string }) {
  return (
    <span className="model-choice-option__badge inline-flex shrink-0 items-center antialiased">
      {text}
    </span>
  );
}

export function ModelChoiceLabel({
  item,
  label,
  className,
  iconSize = 18,
  showChannelLabel = true,
  fallbackKind
}: {
  className?: string;
  iconSize?: number;
  showChannelLabel?: boolean;
  fallbackKind?: "image" | "video";
  item: ModelChoiceDisplayItem | null | undefined;
  label?: string | null;
}) {
  const resolvedLabel = normalizeModelChoiceText(label ?? item?.label) || "未命名模型";
  const channelLabel = normalizeModelChoiceText(item?.channelLabel);

  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <ModelFamilyIcon item={item} size={iconSize} fallbackKind={fallbackKind} />
      <span className="model-choice-label__name truncate font-medium text-[var(--text)]" title={resolvedLabel}>{resolvedLabel}</span>
      {showChannelLabel && channelLabel ? <span className="model-choice-label__channel" title={channelLabel}>{channelLabel}</span> : null}
    </span>
  );
}

export function ModelChoiceOptionContent({
  item,
  className
}: {
  item: ModelChoiceDisplayItem;
  className?: string;
}) {
  const label = normalizeModelChoiceText(item.label) || "未命名模型";
  const badgeText = normalizeModelChoiceText(item.badgeText);
  const tags = modelDisplayTags(item);
  const description = normalizeModelChoiceText(item.description);

  return (
    <div className={cn("model-choice-option flex min-w-0 flex-col", className)}>
      <div className="model-choice-option__title-row flex min-w-0 items-center gap-2">
        <ModelChoiceLabel item={item} label={label} showChannelLabel={false} className="model-choice-option__label flex-1" />
        {badgeText ? <ModelChoicePriceBadge text={badgeText} /> : null}
      </div>
      {tags.length > 0 ? (
        <div className="model-choice-option__tags flex flex-wrap" aria-label="模型展示标签">
          {tags.map((tag) => (
            <span key={tag} className="model-choice-option__tag">
              {tag}
            </span>
          ))}
        </div>
      ) : null}
      {description ? (
        <div className="model-choice-option__description ui-helper-text whitespace-normal break-words">
          {description}
        </div>
      ) : null}
    </div>
  );
}
