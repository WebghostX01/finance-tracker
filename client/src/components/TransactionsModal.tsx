import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { api } from "../lib/api";
import { amountToNaira, getCurrency, toDisplay } from "../lib/format";
import { useToast } from "../context/useToast";
import AmountField from "./AmountField";
import DateField from "./DateField";
import Modal from "./Modal";
import Select from "./Select";
import TypeToggle from "./TypeToggle";
import type { Category, Frequency, Transaction, TransactionType } from "../types";

type Props = {
  open: boolean;
  defaultType: TransactionType;
  transaction?: Transaction | null; // pass one to edit it
  onClose: () => void;
  onSaved: () => void;
};

const NEW = "__new__";
const RATES_ERROR = "Couldn't load exchange rates. Try again, or switch the amount to NGN.";
const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";

const repeatOptions = [
  { value: "", label: "Doesn't repeat" },
  { value: "WEEKLY", label: "Every week" },
  { value: "MONTHLY", label: "Every month" },
  { value: "YEARLY", label: "Every year" },
];

export default function TransactionModal({ open, onClose, ...props }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={props.transaction ? "Edit transaction" : "Add transaction"}>
      <TransactionForm onClose={onClose} {...props} />
    </Modal>
  );
}

function TransactionForm({ defaultType, transaction, onClose, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<TransactionType>(transaction?.type ?? defaultType);
  // typed in the currency on screen; saved in naira
  const initialAmount = transaction ? String(toDisplay(Number(transaction.amount))) : "";
  const [amount, setAmount] = useState(initialAmount);
  // the amount can be typed in any currency; it starts as the one on screen
  const initialCurrency = getCurrency();
  const [amountCurrency, setAmountCurrency] = useState(initialCurrency);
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
    if (!categoryId) {
      setError("Choose a category");
      return;
    }
    // an untouched amount keeps its exact naira value, so converting back and forth can't nudge it
    const untouched = transaction && amount === initialAmount && amountCurrency === initialCurrency;
    const naira = untouched ? Number(transaction.amount) : amountToNaira(Number(amount), amountCurrency);
    if (naira === null) {
      setError(RATES_ERROR);
      return;
    }
    setError("");
    setSaving(true);
    try {
      let finalCategoryId = Number(categoryId);
      if (categoryId === NEW) {
        const { data } = await api.post<Category>("/categories", { name: newCategory });
        finalCategoryId = data.id;
      }

      const payload = {
        amount: naira,
        type,
        date,
        note: note.trim(),
        categoryId: finalCategoryId,
      };

      if (transaction) {
        await api.put(`/transactions/${transaction.id}`, payload);
        toast.success("Transaction updated");
      } else if (repeat) {
        // a repeating one becomes a recurring rule, which creates this first transaction itself
        await api.post("/recurring", { ...payload, frequency: repeat, startDate: date });
        toast.success("Recurring transaction set up");
      } else {
        await api.post("/transactions", payload);
        toast.success(type === "INCOME" ? "Income added" : "Expense added");
      }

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
    <form onSubmit={handleSubmit} className="space-y-4">
      <TypeToggle value={type} onChange={setType} />

      <div className="grid grid-cols-2 gap-3">
        <AmountField
          label="Amount"
          required
          value={amount}
          onChange={setAmount}
          currency={amountCurrency}
          onCurrencyChange={setAmountCurrency}
        />
        <DateField label="Date" value={date} onChange={setDate} />
      </div>

      <Select
        label="Category"
        value={categoryId}
        onChange={setCategoryId}
        placeholder="Select a category"
        options={[
          ...categories.map((c) => ({ value: String(c.id), label: c.name })),
          { value: NEW, label: "+ New category…" },
        ]}
      />

      {categoryId === NEW && (
        <input
          type="text"
          required
          maxLength={40}
          placeholder="Category name (e.g. Food)"
          aria-label="New category name"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          className={inputClass}
        />
      )}

      <label className="block min-w-0 text-sm text-slate-600">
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
        <div>
          <Select
            label="Repeat"
            value={repeat}
            onChange={(v) => setRepeat(v as Frequency | "")}
            options={repeatOptions}
          />
          {repeat && (
            <p className="mt-1 text-xs text-slate-500">
              Trackr will add it on each date from then on. Manage it under Recurring.
            </p>
          )}
        </div>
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
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  );
}
