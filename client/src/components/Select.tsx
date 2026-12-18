import { Field, Label, Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { Check, ChevronsUpDown } from "lucide-react";

export type SelectOption = { value: string; label: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string; // shown above; leave out and pass ariaLabel for a dropdown without a visible label
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
};

// A styled dropdown with keyboard support (arrows, Enter, Esc, type to jump) and screen reader labels,
// built on Headless UI's Listbox. Used in place of <select> in forms and filters.
export default function Select({
  value,
  onChange,
  options,
  label,
  ariaLabel,
  placeholder = "Select…",
  className = "",
}: Props) {
  const selected = options.find((o) => o.value === value);

  return (
    <Field className={className}>
      {label && <Label className="block text-sm text-slate-600">{label}</Label>}
      <Listbox value={value} onChange={onChange}>
        <ListboxButton
          aria-label={ariaLabel}
          className={`flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-surface px-3 py-2 text-left text-sm outline-none transition-colors data-focus:border-blue-500 data-open:border-blue-500 ${
            label ? "mt-1" : ""
          }`}
        >
          <span className={`truncate ${selected ? "text-slate-900" : "text-slate-400"}`}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronsUpDown size={16} className="shrink-0 text-slate-400" />
        </ListboxButton>
        <ListboxOptions
          anchor="bottom start"
          transition
          className="z-[70] w-(--button-width) overflow-auto rounded-lg border border-slate-200 bg-surface p-1 text-sm shadow-lg outline-none transition duration-150 ease-out [--anchor-gap:4px] [--anchor-max-height:16rem] data-closed:-translate-y-1 data-closed:opacity-0"
        >
          {options.map((o) => (
            <ListboxOption
              key={o.value}
              value={o.value}
              className="group flex items-center gap-2 rounded-md px-3 py-2 text-slate-700 data-focus:bg-slate-100 data-selected:font-medium data-selected:text-slate-900"
            >
              <Check size={14} className="invisible shrink-0 text-blue-600 group-data-selected:visible" />
              <span className="truncate">{o.label}</span>
            </ListboxOption>
          ))}
        </ListboxOptions>
      </Listbox>
    </Field>
  );
}
