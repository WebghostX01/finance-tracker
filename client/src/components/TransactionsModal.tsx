import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { X } from "lucide-react";
import { api } from "../lib/api";
import type { Category, Frequency, Transaction, TransactionType } from "../types";

type Props = {
  open: boolean;
  defaultType: TransactionType;
  transaction?: Transaction | null; // pass one to edit it
  onClose: () => void;
  onSaved: () => void;
};

const NEW = "__new__";
const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500";

// The form only exists while the modal is open, so it starts from fresh state every time it opens.
export default function TransactionModal({ open, ...props }: Props) {
  if (!open) return null;
  return <TransactionForm key={props.transaction?.id ?? "new"} {...props} />;
}

function TransactionForm({ defaultType, transaction, onClose, onSaved }: Omit<Props, "open">) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<TransactionType>(transaction?.type ?? defaultType);
  const [amount, setAmount] = useState(transaction ? String(Number(transaction.amount)) : "");
  const [date, setDate] = useState(
    transaction ? transaction.date.slice(0, 10) : new Date().toISOString().slice(0, 10)
  );
  const [note, setNote] = useState(transaction?.note ?? "");
  const [categoryId, setCategoryId] = useState(transaction ? String(transaction.categoryId) : "");
  const [newCategory, setNewCategory] = useState("");
  const [repeat, setRepeat] = useState<Frequency | "">(""); // new transactions only
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.get<Category[]>("/categories").then((res) => {
      if (cancelled) return;
      setCategories(res.data);
      // no categories yet: go straight to creating one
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
        date,
        note: note.trim(),
        categoryId: finalCategoryId,
      };

      if (transaction) await api.put(`/transactions/${transaction.id}`, payload);
      // a repeating one becomes a recurring rule, which creates this first transaction itself
      else if (repeat) await api.post("/recurring", { ...payload, frequency: repeat, startDate: date });
      else await api.post("/transactions", payload);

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
            {transaction ? "Edit transaction" : "Add transaction"}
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
            Date
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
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
            placeholder="Category name (e.g. Food)"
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
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>

        {!transaction && (
          <label className="block text-sm text-slate-600">
            Repeat
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as Frequency | "")}
              className={`${inputClass} mt-1 bg-white`}
            >
              <option value="">Doesn't repeat</option>
              <option value="WEEKLY">Every week</option>
              <option value="MONTHLY">Every month</option>
              <option value="YEARLY">Every year</option>
            </select>
            {repeat && (
              <span className="mt-1 block text-xs text-slate-500">
                Trackr will add it on each date from then on. Manage it under Recurring.
              </span>
            )}
          </label>
        )}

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