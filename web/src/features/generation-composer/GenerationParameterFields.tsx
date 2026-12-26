import { useId, type CSSProperties, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { cn } from "../../lib/cn";

export type GenerationParameterOption = {
  value: string;
  label: ReactNode;
  disabled?: boolean;
};

type BaseField = {
  id: string;
  label: ReactNode;
  helperText?: ReactNode;
};

export type GenerationParameterField =
  | (BaseField & { type: "toggle"; value: boolean; onChange: (value: boolean) => void })
  | (BaseField & {
      type: "choices" | "select";
      value: string;
      options: readonly GenerationParameterOption[];
      onChange: (value: string) => void;
    })
  | (BaseField & {
      type: "text" | "textarea";
      value: string;
      placeholder?: string;
      onChange: (value: string) => void;
    })
  | (BaseField & {
      type: "range";
      value: number;
      valueLabel: string;
      min: number;
      max: number;
      step: number;
      onChange: (value: number) => void;
    })
  | (BaseField & {
      type: "number";
      value: number;
      min: number;
      max: number;
      step: number;
      valueSuffix?: string;
      onChange: (value: number) => void;
    })
  | (BaseField & {
      type: "discrete-range";
      value: string;
      options: readonly GenerationParameterOption[];
      valueSuffix?: string;
      onChange: (value: string) => void;
    });

export type GenerationParameterGroup = {
  id: string;
  label?: ReactNode;
  fields: readonly GenerationParameterField[];
};

function ParameterField({ field }: { field: GenerationParameterField }) {
  const fieldId = useId();
  const labelId = `${fieldId}-label`;
  const helperId = field.helperText ? `${fieldId}-helper` : undefined;
  const discreteRangeIndex = field.type === "discrete-range"
    ? Math.max(0, field.options.findIndex((option) => option.value === field.value))
    : 0;
  const discreteRangeProgress = field.type === "discrete-range" && field.options.length > 1
    ? (discreteRangeIndex / (field.options.length - 1)) * 100
    : 0;
  const discreteRangeLabel = field.type === "discrete-range"
    ? field.options[discreteRangeIndex]?.label || field.value
    : "";

  return (
    <div className="generation-parameter-field">
      <div className="generation-parameter-field__label">
        <span id={labelId}>{field.label}</span>
        {field.type === "toggle" ? <input type="checkbox" role="switch" className="generation-parameter-field__switch"
          aria-labelledby={labelId} checked={field.value} onChange={event => field.onChange(event.target.checked)} />
          : field.type === "range" ? <strong>{field.valueLabel}</strong>
          : field.type === "number" ? <strong>{field.value}{field.valueSuffix || ""}</strong>
          : field.type === "discrete-range" && field.options.length > 1 ? (
            <strong className="generation-parameter-field__discrete-label-value" aria-hidden="true">{discreteRangeLabel}{field.valueSuffix || ""}</strong>
          ) : null}
      </div>
      {field.type === "choices" ? (
        <div className="generation-parameter-field__choices" data-parameter={field.id}
          role="group" aria-labelledby={labelId} aria-describedby={helperId}>
          {field.options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={cn(
                "generation-parameter-field__choice",
                option.value === field.value && "is-selected"
              )}
              disabled={option.disabled}
              aria-pressed={option.value === field.value}
              onClick={() => field.onChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : field.type === "select" ? (
        <Select value={field.value} onValueChange={field.onChange}>
          <SelectTrigger className="generation-parameter-field__select" aria-label={String(field.label)}>
            <SelectValue>
              {field.options.find((option) => option.value === field.value)?.label || field.value}
            </SelectValue>
          </SelectTrigger>
          <SelectContent maxHeight={260} portal>
            {field.options.map((option) => (
              <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : field.type === "range" ? (
        <input
          className="generation-parameter-field__range"
          type="range"
          aria-label={String(field.label)}
          aria-labelledby={labelId}
          aria-describedby={helperId}
          aria-valuetext={field.valueLabel}
          min={field.min}
          max={field.max}
          step={field.step}
          value={field.value}
          onChange={(event) => field.onChange(Number(event.target.value))}
        />
      ) : field.type === "number" ? (
        <input className="generation-parameter-field__input" type="number"
          aria-labelledby={labelId} aria-describedby={helperId} min={field.min} max={field.max} step={field.step}
          value={field.value}
          onChange={(event) => field.onChange(Number(event.target.value))} />
      ) : field.type === "discrete-range" ? (
        field.options.length > 1 ? (
          <div
            className="generation-parameter-field__discrete-range"
            style={{ "--generation-parameter-progress": `${discreteRangeProgress}%` } as CSSProperties}
          >
            <div className="generation-parameter-field__discrete-slider">
              <span className="generation-parameter-field__discrete-badge">
                {discreteRangeLabel}
              </span>
              <input
                type="range"
                min="0"
                max={field.options.length - 1}
                step="1"
                value={discreteRangeIndex}
                aria-label={String(field.label)}
                aria-labelledby={labelId}
                aria-describedby={helperId}
                aria-valuetext={`${discreteRangeLabel}${field.valueSuffix || ""}`}
                onChange={(event) => {
                  const option = field.options[Number(event.currentTarget.value)];
                  if (option && !option.disabled) field.onChange(option.value);
                }}
              />
            </div>
            <span className="generation-parameter-field__discrete-value">
              {discreteRangeLabel}{field.valueSuffix || ""}
            </span>
          </div>
        ) : (
          <div className="generation-parameter-field__discrete-fixed">
            {discreteRangeLabel}{field.valueSuffix || ""}
          </div>
        )
      ) : field.type === "textarea" ? (
        <textarea
          className="generation-parameter-field__input generation-parameter-field__input--textarea"
          aria-label={String(field.label)}
          aria-labelledby={labelId}
          aria-describedby={helperId}
          value={field.value}
          placeholder={field.placeholder}
          onChange={(event) => field.onChange(event.target.value)}
        />
      ) : field.type === "text" ? (
        <input
          className="generation-parameter-field__input"
          aria-label={String(field.label)}
          aria-labelledby={labelId}
          aria-describedby={helperId}
          value={field.value}
          placeholder={field.placeholder}
          onChange={(event) => field.onChange(event.target.value)}
        />
      ) : null}
      {field.helperText ? (
        <div id={helperId} className="generation-parameter-field__helper">{field.helperText}</div>
      ) : null}
    </div>
  );
}

export function GenerationParameterFields({
  groups,
  emptyLabel = "当前模型没有额外参数",
  children
}: {
  groups: readonly GenerationParameterGroup[];
  emptyLabel?: string;
  children?: ReactNode;
}) {
  const visibleGroups = groups.filter((group) => group.fields.length > 0);
  if (visibleGroups.length === 0 && !children) {
    return <div className="generation-parameter-fields__empty">{emptyLabel}</div>;
  }

  return (
    <div className="generation-parameter-fields">
      {visibleGroups.map((group) => (
        <section key={group.id} className="generation-parameter-group">
          {group.label ? <div className="generation-parameter-group__label">{group.label}</div> : null}
          <div className="generation-parameter-group__fields">
            {group.fields.map((field) => <ParameterField key={field.id} field={field} />)}
          </div>
        </section>
      ))}
      {children}
    </div>
  );
}
