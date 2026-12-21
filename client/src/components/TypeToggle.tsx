import type { TransactionType } from "../types";

const types: { value: TransactionType; label: string }[] = [
  { value: "EXPENSE", label: "Expense" },
  { value: "INCOME", label: "Income" },
];

// Expense / Income switch. The highlight slides between the two, and turns brand blue for income.
export default function TypeToggle({
  value,
  onChange,
}: {
  value: TransactionType;
  onChange: (value: TransactionType) => void;
}) {
  const income = value === "INCOME";

  return (
    <div role="radiogroup" aria-label="Type" className="relative grid grid-cols-2 rounded-lg bg-slate-100 p-1">
      <span
        aria-hidden
        className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-md shadow-sm transition-[translate,background-color] duration-300 ease-out ${
          income ? "translate-x-full bg-blue-600" : "translate-x-0 bg-surface"
        }`}
      />
      {types.map((t) => {
        const active = value === t.value;
        return (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(t.value)}
            className={`relative rounded-md py-1.5 text-sm font-medium transition-colors duration-300 ${
              active ? (income ? "text-white" : "text-slate-900") : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
