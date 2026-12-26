import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import "./segmented-control-unified.css";

export type SegmentedControlItem<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
};

type SegmentedControlProps<T extends string> = {
  items: Array<SegmentedControlItem<T>>;
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
  compact?: boolean;
};

export function SegmentedControl<T extends string>({
  items,
  value,
  onValueChange,
  className,
  compact = false
}: SegmentedControlProps<T>) {
  return (
    <div className={cn("segmented-control", compact && "segmented-control-compact", className)} role="tablist">
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-active={active ? "true" : "false"}
            disabled={item.disabled}
            className="segmented-control__item"
            onClick={() => {
              if (!item.disabled) {
                onValueChange(item.value);
              }
            }}
          >
            {item.icon ? <span className="segmented-control__icon">{item.icon}</span> : null}
            <span className="segmented-control__label">{item.label}</span>
            {item.badge ? <span className="segmented-control__badge">{item.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
