"use client";

import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useId, type ReactNode } from "react";

type Option = { value: string; label: string };
type OptionGroup = { label: string; options: readonly Option[] };

interface FormSelectProps {
  label: ReactNode;
  options: readonly (Option | OptionGroup)[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

function renderOption({ value, label }: Option) {
  return (
    <Select.Item key={value} value={value} className="form-select-item">
      <Select.ItemText>{label}</Select.ItemText>
      <Select.ItemIndicator className="form-select-indicator">
        <Check size={15} aria-hidden="true" />
      </Select.ItemIndicator>
    </Select.Item>
  );
}

export function FormSelect({
  label, options, value, onValueChange, disabled, placeholder, className,
}: FormSelectProps) {
  const id = useId();

  return (
    <div className={className}>
      <label className="form-select-label" htmlFor={id}>{label}</label>
      <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
        <Select.Trigger id={id} className="form-select-trigger">
          <span className="form-select-value"><Select.Value placeholder={placeholder} /></span>
          <Select.Icon asChild>
            <ChevronDown className="form-select-chevron" size={16} aria-hidden="true" />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className="form-select-menu" position="popper" align="start" sideOffset={6} collisionPadding={12}>
            <Select.ScrollUpButton className="form-select-scroll">
              <ChevronUp size={15} aria-hidden="true" />
            </Select.ScrollUpButton>
            <Select.Viewport className="form-select-viewport">
              {options.map((option) => "options" in option ? (
                <Select.Group key={option.label} className="form-select-group">
                  <Select.Label className="form-select-group-label">{option.label}</Select.Label>
                  {option.options.map(renderOption)}
                </Select.Group>
              ) : renderOption(option))}
            </Select.Viewport>
            <Select.ScrollDownButton className="form-select-scroll">
              <ChevronDown size={15} aria-hidden="true" />
            </Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
