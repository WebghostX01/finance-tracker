import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { X } from "lucide-react";
import { api } from "../lib/api";
import type { Category, Frequency, RecurringRule, TransactionType } from "../types";

type Props = {
  open: boolean;
  rule?: RecurringRule | null; // pass one to edit it
  onClose: () => void;
  onSaved: () => void;
};

const NEW = "__new__";
const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500";

const frequencies: { value: Frequency; label: string }[] = [
  { value: "WEEKLY", label: "Every week" },
  { value: "MONTHLY", label: "Every month" },
  { value: "YEARLY", label: "Every year" },
];

// The form only exists while the modal is open, so it starts from fresh state every time it opens.
export default function RecurringModal({ open, ...props }: Props) {
  if (!open) return null;
  return <RecurringForm key={props.rule?.id ?? "new"} {...props} />;
}

function RecurringForm({ rule, onClose, onSaved }: Omit<Props, "open">) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<TransactionType>(rule?.type ?? "EXPENSE");
  const [amount, setAmount] = useState(rule ? String(Number(rule.amount)) : "");
  const [frequency, setFrequency] = useState<Frequency>(rule?.frequency ?? "MONTHLY");
  const [startDate, setStartDate] = useState(
    rule ? rule.startDate.slice(0, 10) : new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(rule?.endDate?.slice(0, 10) ?? "");
  const [note, setNote] = useState(rule?.note ?? "");
  const [categoryId, setCategoryId] = useState(rule ? String(rule.categoryId) : "");
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get<Category[]>("/categories").then((res) => {
      if (cancelled) return;
      setCategories(res.data);
      setCategoryId((prev) => prev || (res.data.length === 0 ? NEW : ""));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      let finalCategoryId = Number(categoryId);
      if (categoryId === NEW) {
        const { data } = await api.post<Category>("/categories", { name: newCategory });
        finalCategoryId = data.id;
      }

      const payload = {
        amount: Number(amount),
        type,
        frequency,
        startDate,
        endDate: endDate || null,
        note: note.trim(),
        categoryId: finalCategoryId,
      };

      if (rule) await api.put(`/recurring/${rule.id}`, payload);
      else await api.post("/recurring", payload);

      onSaved();
      onClose();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.error ?? "Could not reach the server"
          : "Something went wrong"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />

      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {rule ? "Edit recurring transaction" : "Add recurring transaction"}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          {(["EXPENSE", "INCOME"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`rounded-md py-1.5 text-sm font-medium ${
                type === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              {t === "EXPENSE" ? "Expense" : "Income"}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm text-slate-600">
            Amount
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="block text-sm text-slate-600">
            Repeats
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as Frequency)}
              className={`${inputClass} mt-1 bg-white`}
            >
              {frequencies.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm text-slate-600">
            First date
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="block text-sm text-slate-600">
            End date (optional)
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={`${inputClass} mt-1`}
            />
          </label>
        </div>

        <label className="block text-sm text-slate-600">
          Category
          <select
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={`${inputClass} mt-1 bg-white`}
          >
            <option value="" disabled>
              Select a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={NEW}>+ New category…</option>
          </select>
        </label>

        {categoryId === NEW && (
          <input
            type="text"
            required
            maxLength={40}
            placeholder="Category name (e.g. Rent)"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className={inputClass}
          />
        )}

        <label className="block text-sm text-slate-600">
          Note (optional)
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Netflix"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>

        <p className="text-xs text-slate-500">
          {rule
            ? "Changes apply from tomorrow. Transactions already added stay as they are."
            : "Trackr adds it to your transactions on each date. Past dates since the first date are added straight away."}
        </p>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
