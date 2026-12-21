import { useState } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  value: string; // YYYY-MM, or "" for all months
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

// A month picker in place of <input type="month">: a button showing "December 2026", opening a year
// with its 12 months. Used for the Transactions filter.
export default function MonthField({ value, onChange, ariaLabel = "Month", className = "" }: Props) {
  const thisMonth = new Date().toISOString().slice(0, 7);
  const [year, setYear] = useState(Number((value || thisMonth).slice(0, 4)));
  const label = value ? LONG.format(new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, 1)) : "All months";

  return (
    <Popover className={`relative ${className}`}>
      <PopoverButton
        aria-label={`${ariaLabel}: ${label}`}
        onClick={() => setYear(Number((value || thisMonth).slice(0, 4)))}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-surface px-3 py-2 text-left text-sm text-slate-900 outline-none transition-colors data-focus:border-blue-500 data-open:border-blue-500"
      >
        <span className="truncate">{label}</span>
        <CalendarDays size={16} className="shrink-0 text-slate-400" />
      </PopoverButton>
      <PopoverPanel
        anchor="bottom start"
        transition
        className="z-[70] w-64 rounded-xl border border-slate-200 bg-surface p-3 text-sm text-slate-700 shadow-lg outline-none transition duration-150 ease-out [--anchor-gap:4px] data-closed:-translate-y-1 data-closed:opacity-0"
      >
        {({ close }) => (
          <>
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => setYear((y) => y - 1)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="font-semibold text-slate-900" aria-live="polite">
                {year}
              </span>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => setYear((y) => y + 1)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {MONTHS.map((m, i) => {
                const key = `${year}-${String(i + 1).padStart(2, "0")}`;
                const active = key === value;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    aria-label={LONG.format(new Date(year, i, 1))}
                    onClick={() => {
                      onChange(key);
                      close();
                    }}
                    className={`rounded-md py-2 font-medium transition-colors ${
                      active
                        ? "bg-blue-600 text-white"
                        : key === thisMonth
                          ? "text-blue-600 ring-1 ring-blue-200 ring-inset hover:bg-blue-50"
                          : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => {
                  onChange(thisMonth);
                  close();
                }}
                className="rounded-md px-2 py-1 font-medium text-blue-600 hover:bg-blue-50"
              >
                This month
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  close();
                }}
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                All months
              </button>
            </div>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}
