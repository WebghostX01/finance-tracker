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
import type { Category, Frequency, RecurringRule, TransactionType } from "../types";

type Props = {
  open: boolean;
  rule?: RecurringRule | null; // pass one to edit it
  onClose: () => void;
  onSaved: () => void;
};

const NEW = "__new__";
const RATES_ERROR = "Couldn't load exchange rates. Try again, or switch the amount to NGN.";
const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";

const frequencies = [
  { value: "WEEKLY", label: "Every week" },
  { value: "MONTHLY", label: "Every month" },
  { value: "YEARLY", label: "Every year" },
];

export default function RecurringModal({ open, onClose, ...props }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={props.rule ? "Edit recurring transaction" : "Add recurring transaction"}
    >
      <RecurringForm onClose={onClose} {...props} />
    </Modal>
  );
}

function RecurringForm({ rule, onClose, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState<TransactionType>(rule?.type ?? "EXPENSE");
  // typed in the currency on screen; saved in naira
  const initialAmount = rule ? String(toDisplay(Number(rule.amount))) : "";
  const [amount, setAmount] = useState(initialAmount);
  // the amount can be typed in any currency; it starts as the one on screen
  const initialCurrency = getCurrency();
  const [amountCurrency, setAmountCurrency] = useState(initialCurrency);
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
    if (!categoryId) {
      setError("Choose a category");
      return;
    }
    // an untouched amount keeps its exact naira value, so converting back and forth can't nudge it
    const untouched = rule && amount === initialAmount && amountCurrency === initialCurrency;
    const naira = untouched ? Number(rule.amount) : amountToNaira(Number(amount), amountCurrency);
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
        frequency,
        startDate,
        endDate: endDate || null,
        note: note.trim(),
        categoryId: finalCategoryId,
      };

      if (rule) {
        await api.put(`/recurring/${rule.id}`, payload);
        toast.success("Recurring transaction updated");
      } else {
        await api.post("/recurring", payload);
        toast.success("Recurring transaction set up");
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
        <Select
          label="Repeats"
          value={frequency}
          onChange={(v) => setFrequency(v as Frequency)}
          options={frequencies}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <DateField label="First date" value={startDate} onChange={setStartDate} />
        <DateField
          label="End date (optional)"
          optional
          placeholder="No end date"
          min={startDate}
          value={endDate}
          onChange={setEndDate}
        />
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
          placeholder="Category name (e.g. Rent)"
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
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  );
}
