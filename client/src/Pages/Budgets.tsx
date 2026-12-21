import { useState, type FormEvent } from "react";
import axios from "axios";
import { api } from "../lib/api";
import { amountToNaira, getCurrency, toDisplay } from "../lib/format";
import { useApiGet } from "../hooks/useApiGet";
import AmountField from "../components/AmountField";
import BudgetProgress from "../components/BudgetProgress";
import { useToast } from "../context/useToast";
import type { Budget, BudgetsResponse, Category } from "../types";

function errorMessage(err: unknown) {
  return axios.isAxiosError(err) ? err.response?.data?.error ?? "Could not reach the server" : "Something went wrong";
}

function BudgetRow({ category, budget, onSaved }: { category: Category; budget?: Budget; onSaved: () => void }) {
  // shown and typed in the currency on screen; saved in naira
  const current = category.monthlyBudget === null ? "" : String(toDisplay(Number(category.monthlyBudget)));
  const [value, setValue] = useState(current);
  // the limit can be typed in any currency; it starts as the one on screen
  const initialCurrency = getCurrency();
  const [currency, setCurrency] = useState(initialCurrency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  async function save(monthlyBudget: number | null) {
    setSaving(true);
    setError("");
    try {
      await api.patch(`/categories/${category.id}`, { monthlyBudget });
      toast.success(monthlyBudget === null ? `Budget removed from ${category.name}` : `Budget saved for ${category.name}`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const naira = amountToNaira(Number(value), currency);
    if (naira === null) {
      setError("Couldn't load exchange rates. Try again, or switch the amount to NGN.");
      return;
    }
    save(naira);
  }

  return (
    <li className="px-4 py-4">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
        <span className="min-w-32 flex-1 font-medium text-slate-900">{category.name}</span>
        <AmountField
          label={`Monthly budget for ${category.name}`}
          hideLabel
          min="1"
          required
          placeholder="No budget"
          value={value}
          onChange={setValue}
          currency={currency}
          onCurrencyChange={setCurrency}
          className="w-48"
        />
        <button
          type="submit"
          disabled={saving || (value === current && currency === initialCurrency)}
          className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-40"
        >
          {saving ? "Saving..." : "Save"}
        </button>
        {category.monthlyBudget !== null && (
          <button
            type="button"
            disabled={saving}
            onClick={() => save(null)}
            className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            Remove
          </button>
        )}
      </form>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {budget && (
        <div className="mt-3">
          <BudgetProgress budget={budget} showName={false} />
        </div>
      )}
    </li>
  );
}

export default function Budgets() {
  const categories = useApiGet<Category[]>("/categories", {}, "Could not load your categories.");
  const budgets = useApiGet<BudgetsResponse>("/budgets", {}, "Could not load your budgets.");
  const byCategory = new Map((budgets.data?.budgets ?? []).map((b) => [b.categoryId, b]));

  // categories with a budget first, then the rest alphabetically
  const sorted = [...(categories.data ?? [])].sort(
    (a, b) => Number(b.monthlyBudget !== null) - Number(a.monthlyBudget !== null) || a.name.localeCompare(b.name)
  );

  function reload() {
    categories.refetch();
    budgets.refetch();
  }

  const error = categories.error || budgets.error;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Budgets</h1>
        <p className="mt-1 text-sm text-slate-500">
          Set a monthly spending limit for any category. Limits apply every month, and only expenses count.
        </p>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="rounded-xl border border-slate-200 bg-surface">
        {!categories.data ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            You don't have any categories yet. Add a transaction first, then come back to set budgets.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sorted.map((c) => (
              // the key changes when the saved budget does, so the input resets to the new value
              <BudgetRow key={`${c.id}-${c.monthlyBudget}`} category={c} budget={byCategory.get(c.id)} onSaved={reload} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
