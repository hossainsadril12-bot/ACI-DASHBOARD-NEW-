"use client"

import * as React from "react"
import { cn } from "cn"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "./select"

export type FormSelectOption = { value: string; label: React.ReactNode; disabled?: boolean }
export type FormSelectGroup = { label: string; options: FormSelectOption[] }
export type FormSelectProps = {
  name?: string
  /** Flat list. Give exactly one of `options` / `groups`. */
  options?: FormSelectOption[]
  groups?: FormSelectGroup[]
  defaultValue?: string
  value?: string
  onValueChange?: (value: string) => void
  /** Submits the owning form (requestSubmit) after the value changes. */
  submitOnChange?: boolean
  placeholder?: string
  size?: "default" | "sm"
  id?: string
  "aria-label"?: string
  disabled?: boolean
  required?: boolean
  form?: string
  /** Applied to the trigger (width etc.). */
  className?: string
}

/**
 * Submits the form that owns `trigger` (the one around it, else the one with id `formId`). It waits one task so the
 * hidden input already holds the new value when the form is read.
 */
export function submitOwningForm(trigger: HTMLElement | null, formId: string | undefined) {
  setTimeout(() => {
    const form = trigger?.closest("form") ?? (formId ? document.getElementById(formId) : null)
    ;(form as HTMLFormElement | null)?.requestSubmit?.()
  }, 0)
}

export function FormSelect({
  name,
  options,
  groups,
  defaultValue,
  value,
  onValueChange,
  submitOnChange,
  placeholder,
  size = "default",
  id,
  "aria-label": ariaLabel,
  disabled,
  required,
  form,
  className,
}: FormSelectProps) {
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const all = React.useMemo(
    () => groups?.flatMap((g) => g.options) ?? options ?? [],
    [groups, options]
  )
  // Lets SelectValue show the label (not the raw value), on the server too.
  const items = React.useMemo(() => all.map((o) => ({ value: o.value, label: o.label })), [all])

  const renderItem = (o: FormSelectOption) => (
    <SelectItem key={o.value} value={o.value} disabled={o.disabled} data-option-value={o.value}>
      {o.label}
    </SelectItem>
  )

  // Base UI treats "" as no value and marks the trigger as a placeholder. A real option with value "" ("All brands")
  // is a choice, so it reads in the normal colour.
  const [picked, setPicked] = React.useState(defaultValue)
  const current = value ?? picked
  const emptyOption = current === "" ? all.find((o) => o.value === "") : undefined
  const emptyChoice = emptyOption !== undefined

  return (
    <Select
      name={name}
      items={items}
      defaultValue={defaultValue}
      value={value}
      disabled={disabled}
      required={required}
      form={form}
      onValueChange={(v) => {
        setPicked(v as string)
        onValueChange?.(v as string)
        if (submitOnChange) submitOwningForm(triggerRef.current, form)
      }}
    >
      <SelectTrigger
        ref={triggerRef}
        id={id}
        aria-label={ariaLabel}
        size={size}
        className={cn(size === "sm" ? "h-8" : "h-10", "max-sm:h-11", emptyChoice && "data-placeholder:text-foreground", className)}
      >
        <SelectValue placeholder={placeholder}>{emptyOption?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {groups
          ? groups.map((g) => (
              <SelectGroup key={g.label}>
                <SelectLabel>{g.label}</SelectLabel>
                {g.options.map(renderItem)}
              </SelectGroup>
            ))
          : (options ?? []).map(renderItem)}
      </SelectContent>
    </Select>
  )
}
