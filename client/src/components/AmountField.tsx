import { useEffect, useId, useState } from "react";
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { Check, ChevronDown } from "lucide-react";
import { amountToNaira, BASE_CURRENCY, CURRENCIES, ensureRates, formatNaira, hasRate } from "../lib/format";

type Props = {
  label: string;
  hideLabel?: boolean; // keep the label for screen readers only (the Budgets rows)
  value: string;
  currency: string;
  onChange: (value: string) => void;
  onCurrencyChange: (code: string) => void;
  min?: string;
  required?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
};

// A number field with a currency picker attached. The amount can be typed in any of the 8 currencies,
// whatever is shown on screen; it's saved in naira at today's rate, and a hint shows that naira value.
export default function AmountField({
  label,
  hideLabel,
  value,
  currency,
  onChange,
  onCurrencyChange,
  min = "0.01",
  required,
  autoFocus,
  placeholder,
  className = "",
}: Props) {
  const id = useId();
  const [ratesFailed, setRatesFailed] = useState(false);
  const [, setLoaded] = useState(0); // re-render once the rates arrive

  useEffect(() => {
    if (hasRate(currency)) return;
    let cancelled = false;
    ensureRates().then((ok) => {
      if (cancelled) return;
      setRatesFailed(!ok);
      setLoaded((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [currency]);

  const amount = Number(value);
  const naira = value && amount > 0 ? amountToNaira(amount, currency) : null;

  return (
    <div className={`min-w-0 text-sm text-slate-600 ${className}`}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block"}>
        {label}
      </label>
      <div className={`flex ${hideLabel ? "" : "mt-1"}`}>
        <input
          id={id}
          type="number"
          step="0.01"
          min={min}
          required={required}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="block w-full min-w-0 rounded-l-lg border border-slate-300 bg-surface px-3 py-2 text-sm leading-5 text-slate-900 outline-none focus:z-10 focus:border-blue-500"
        />
        <Listbox value={currency} onChange={onCurrencyChange}>
          <ListboxButton
            aria-label={`Currency for ${label}`}
            className="-ml-px flex shrink-0 items-center gap-1 rounded-r-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-100 data-focus:z-10 data-focus:border-blue-500 data-open:border-blue-500"
          >
            {currency}
            <ChevronDown size={14} className="text-slate-400" />
          </ListboxButton>
          <ListboxOptions
            anchor="bottom end"
            transition
            className="z-[70] w-56 overflow-auto rounded-lg border border-slate-200 bg-surface p-1 text-sm shadow-lg outline-none transition duration-150 ease-out [--anchor-gap:4px] [--anchor-max-height:16rem] data-closed:-translate-y-1 data-closed:opacity-0"
          >
            {CURRENCIES.map((c) => (
              <ListboxOption
                key={c.code}
                value={c.code}
                className="group flex items-center gap-2 rounded-md px-3 py-2 text-slate-700 data-focus:bg-slate-100 data-selected:font-medium data-selected:text-slate-900"
              >
                <Check size={14} className="invisible shrink-0 text-blue-600 group-data-selected:visible" />
                <span className="w-9 shrink-0 font-medium">{c.code}</span>
                <span className="truncate text-slate-500">{c.label.replace(/ \(.*\)$/, "")}</span>
              </ListboxOption>
            ))}
          </ListboxOptions>
        </Listbox>
      </div>
      {currency !== BASE_CURRENCY && (
        <p className="mt-1 text-xs text-slate-500" aria-live="polite">
          {ratesFailed
            ? "Couldn't load exchange rates. Try again or switch to NGN."
            : naira !== null
              ? `≈ ${formatNaira(naira)} at today's rate`
              : value && amount > 0
                ? "Loading today's rate…"
                : "Saved in naira at today's rate"}
        </p>
      )}
    </div>
  );
}
