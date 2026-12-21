import { useEffect, useId, useRef } from "react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { CalendarDays } from "lucide-react";
import { DayPicker, type DayButtonProps, type Matcher } from "react-day-picker";
import "react-day-picker/style.css";

type Props = {
  label: string;
  value: string; // YYYY-MM-DD, or "" for no date
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  optional?: boolean; // shows a Clear button
  placeholder?: string;
};

// "2026-12-21" <-> a local Date at midnight, so the calendar never shifts a day across time zones
const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayString = () => new Date().toISOString().slice(0, 10); // the same "today" the forms default to

// The calendar's day button, moving keyboard focus without scrolling. The calendar focuses the
// selected day as it opens, a moment before it's positioned under the field; a normal focus() would
// scroll the page towards where the calendar briefly was.
function DayButton({ day, modifiers, ...props }: DayButtonProps) {
  void day; // the calendar's own data, not a button attribute
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus({ preventScroll: true });
  }, [modifiers.focused]);
  return <button ref={ref} {...props} />;
}

const shown = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

// A date picker that looks the same in every browser, in place of <input type="date">: a button showing
// the date, opening a calendar with month and year dropdowns. Dates outside min/max can't be picked.
export default function DateField({ label, value, onChange, min, max, optional, placeholder = "Pick a date" }: Props) {
  const id = useId();
  const selected = value ? parseDay(value) : undefined;
  const today = todayString();
  const todayAllowed = (!min || today >= min) && (!max || today <= max);

  const disabled: Matcher[] = [];
  if (min) disabled.push({ before: parseDay(min) });
  if (max) disabled.push({ after: parseDay(max) });

  // the year dropdown runs from 2000 to 10 years ahead, narrowed by min/max
  const year = new Date().getFullYear();
  const startMonth = min ? parseDay(min) : new Date(2000, 0, 1);
  const endMonth = max ? parseDay(max) : new Date(year + 10, 11, 31);

  return (
    <div className="min-w-0 text-sm text-slate-600">
      <label htmlFor={id} className="block">
        {label}
      </label>
      <Popover className="relative mt-1">
        <PopoverButton
          id={id}
          aria-describedby={`${id}-value`}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-surface px-3 py-2 text-left text-sm outline-none transition-colors data-focus:border-blue-500 data-open:border-blue-500"
        >
          <span id={`${id}-value`} className={`truncate ${selected ? "text-slate-900" : "text-slate-400"}`}>
            {selected ? shown.format(selected) : placeholder}
          </span>
          <CalendarDays size={16} className="shrink-0 text-slate-400" />
        </PopoverButton>
        <PopoverPanel
          anchor="bottom start"
          transition
          className="trackr-calendar z-[70] rounded-xl border border-slate-200 bg-surface p-3 text-slate-700 shadow-lg outline-none transition duration-150 ease-out [--anchor-gap:4px] data-closed:-translate-y-1 data-closed:opacity-0"
        >
          {({ close }) => (
            <>
              <DayPicker
                mode="single"
                required={!optional}
                selected={selected}
                defaultMonth={selected ?? (todayAllowed ? undefined : min ? parseDay(min) : undefined)}
                onSelect={(d: Date | undefined) => {
                  if (!d) return;
                  onChange(toDay(d));
                  close();
                }}
                disabled={disabled}
                captionLayout="dropdown"
                components={{ DayButton }}
                startMonth={startMonth}
                endMonth={endMonth}
                weekStartsOn={1}
                autoFocus
              />
              <div className="mt-2 flex justify-between gap-2 border-t border-slate-100 pt-2">
                {todayAllowed ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(today);
                      close();
                    }}
                    className="rounded-md px-2 py-1 text-sm font-medium text-blue-600 hover:bg-blue-50"
                  >
                    Today
                  </button>
                ) : (
                  <span />
                )}
                {optional && value && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      close();
                    }}
                    className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          )}
        </PopoverPanel>
      </Popover>
    </div>
  );
}
