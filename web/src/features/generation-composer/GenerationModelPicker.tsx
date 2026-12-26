import { modelDisplayTags } from "@ahabird/frontend-core/model-display-tags";
import { CanvasChannelModelMenu } from "./CanvasChannelModelMenu";
import { useState } from "react";
import { ModelChoiceLabel, ModelChoiceOptionContent } from "../../components/ui/model-choice-display";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { cn } from "../../lib/cn";
import type { GenerationComposerControl, GenerationComposerOption } from "./GenerationComposer";
import "./generation-model-picker.css";

type ModelPickerOption = GenerationComposerOption & { disabledReason?: string | null };

const normalizedText = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase();

export function GenerationModelPicker({
  control
}: {
  control: GenerationComposerControl;
}) {
  const [query, setQuery] = useState("");
  const [openBoard, setOpenBoard] = useState(false);
  const selected = control.options.find((option) => option.value === control.value)
    || control.options[0] || null;
  const terms = normalizedText(query).split(/\s+/).filter(Boolean);
  const filtered: readonly ModelPickerOption[] = control.options.filter((option) => {
    const text = normalizedText([option.label, option.model, option.providerLabel, option.providerId,
      option.description, ...modelDisplayTags(option)].filter(Boolean).join(" "));
    return terms.every((term) => text.includes(term));
  });
  // Public catalogs can intentionally omit provider metadata; never infer a provider from a model name.
  const groupByProvider = control.options.length >= 6
    && control.options.every((option) => option.providerId?.trim() && option.providerLabel?.trim())
    && new Set(control.options.map((option) => option.providerId)).size > 1;
  const groups = new Map<string, { label: string; options: ModelPickerOption[] }>();
  filtered.forEach((option) => {
    const key = groupByProvider ? option.providerId! : "all";
    if (!groups.has(key)) groups.set(key, { label: groupByProvider ? option.providerLabel! : "", options: [] });
    groups.get(key)!.options.push(option);
  });

  const renderOption = (option: ModelPickerOption) => (
    <SelectItem key={option.value} value={option.value} textValue={[option.label, ...modelDisplayTags(option)].filter(Boolean).join(" ")}
      disabled={option.disabled} title={option.disabledReason || option.description || undefined}
      className="generation-model-picker__option">
      <div className="generation-model-picker__option-content">
        <ModelChoiceOptionContent item={option} />
        {option.disabled && option.disabledReason ? (
          <span className="generation-model-picker__disabled-reason">{option.disabledReason}</span>
        ) : null}
      </div>
    </SelectItem>
  );

  return (
    <Select value={selected?.value || ""} onValueChange={control.onChange}
      onOpenChange={(open) => { if (control.channelBoard) setOpenBoard(open); if (!open) setQuery(""); }}
      className={cn("generation-composer__control generation-composer__control--model",
        control.channelBoard && "generation-composer__control--canvas-model", control.className)}>
      <SelectTrigger aria-label={!selected ? control.emptyLabel || control.ariaLabel : control.ariaLabel} title={control.tooltip || (!selected ? control.emptyLabel : undefined)} aria-description={!selected ? control.emptyLabel : undefined}
        data-canvas-tooltip={control.tooltip} disabled={!selected}
        className={cn("generation-composer__control-trigger", "ui-composer-tool", control.triggerClassName)}>
        <SelectValue>
          {selected ? <ModelChoiceLabel item={selected} label={selected.label} showChannelLabel={!control.channelBoard}
            iconSize={15} fallbackKind={control.channelBoard} className="generation-composer__model-label" />
            : <span role="status" aria-live="polite">{control.emptyLabel || control.ariaLabel}</span>}
        </SelectValue>
      </SelectTrigger>
      {control.channelBoard ? (openBoard && <CanvasChannelModelMenu control={control} selected={selected} />) : <SelectContent portal maxHeight={400} ariaLabel={control.ariaLabel}
        className={cn("generation-model-picker__menu", "ui-composer-menu", control.menuClassName)}
        search={{ value: query, onChange: setQuery,
          ariaLabel: "搜索模型",
          placeholder: "搜索模型、标签或厂商" }}>
        {filtered.length ? Array.from(groups, ([key, group]) => groupByProvider ? (
          <div key={key} role="group" aria-label={group.label}>
            <div className="generation-model-picker__group-label" aria-hidden="true">{group.label}</div>
            {group.options.map(renderOption)}
          </div>
        ) : group.options.map(renderOption)) : (
          <div className="generation-model-picker__empty" role="status">
            {"没有匹配的模型"}
          </div>
        )}
      </SelectContent>}
    </Select>
  );
}
