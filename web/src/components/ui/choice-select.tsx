import { useCallback, useState } from "react"
import type { LucideIcon } from "lucide-react"
import { cn } from "../../lib/cn"
import { Select, SelectContent, SelectItem, SelectTrigger } from "./select"
import "./choice-select.css"

type Option = {
  value: string | number
  label: string
  icon?: LucideIcon
  disabled?: boolean
}

type ChoiceProps = {
  label: string
  value: string | number
  options: readonly (Option | string)[]
  onChange: (value: string) => void
  className?: string
  triggerClassName?: string
  placeholder?: string
  disabled?: boolean
  menuWidth?: number
  searchable?: boolean
  showIcon?: boolean
}

/** Controlled single-choice fields share keyboard navigation with the canvas pickers. */
export function ChoiceSelect({
  label,
  value,
  options,
  onChange,
  className,
  triggerClassName,
  placeholder = "请选择",
  disabled,
  menuWidth = 150,
  searchable = options.length >= 12,
  showIcon = false,
}: ChoiceProps) {
  const [query, setQuery] = useState("")
  const reset = useCallback((open: boolean) => {
    if (!open) setQuery("")
  }, [])
  const items: Option[] = options.map((item) => (typeof item === "string" ? { value: item, label: item } : item))
  const selected = items.find((item) => String(item.value) === String(value))
  const Icon = showIcon && selected?.icon
  const searchLabel = "搜索" + label.replace(/^(选择|使用)/, "")
  const term = searchable && query.trim().toLocaleLowerCase()
  const visible = term ? items.filter((item) => item.label.toLocaleLowerCase().includes(term)) : items
  return (
    <Select
      value={String(value)}
      className={cn("choice-select", className)}
      onOpenChange={reset}
      onValueChange={(next) => {
        if (next !== String(value)) onChange(next)
      }}
    >
      <SelectTrigger
        role="combobox"
        aria-label={label}
        className={cn("choice-trigger", triggerClassName)}
        title={selected?.label || label}
        disabled={disabled || !items.length}
      >
        {Icon && <Icon size={16} aria-hidden="true" />}
        <span className="choice-value">{selected?.label ?? placeholder}</span>
      </SelectTrigger>
      <SelectContent
        portal="nearest"
        minWidth={menuWidth}
        maxHeight={280}
        className="choice-menu"
        ariaLabel={label}
        search={
          searchable
            ? { value: query, onChange: setQuery, placeholder: searchLabel, ariaLabel: searchLabel }
            : undefined
        }
      >
        {visible.map((item) => {
          const ItemIcon = item.icon
          return (
            <SelectItem
              key={item.value}
              value={String(item.value)}
              textValue={item.label}
              ariaLabel={item.label}
              className="choice-option"
              disabled={item.disabled}
            >
              {ItemIcon && <ItemIcon size={16} aria-hidden="true" />}
              <span className="choice-label">{item.label}</span>
            </SelectItem>
          )
        })}
        {!visible.length && (
          <div className="choice-empty" role="status">
            没有匹配的选项
          </div>
        )}
      </SelectContent>
    </Select>
  )
}
