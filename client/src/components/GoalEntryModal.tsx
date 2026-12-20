import { useState, type FormEvent } from "react";
import axios from "axios";
import { api } from "../lib/api";
import { formatMoney, getCurrency, isConverted, toNaira } from "../lib/format";
import { useToast } from "../context/useToast";
import Modal from "./Modal";
import type { Goal } from "../types";

export type EntryMode = "add" | "withdraw";

type Props = {
  open: boolean;
  goal: Goal | null;
  mode: EntryMode;
  onClose: () => void;
  onSaved: () => void;
};

const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";

export default function GoalEntryModal({ open, onClose, ...props }: Props) {
  const title = props.goal ? `${props.mode === "add" ? "Add money to" : "Withdraw from"} ${props.goal.name}` : "";
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {props.goal && <EntryForm onClose={onClose} {...props} goal={props.goal} />}
    </Modal>
  );
}

function EntryForm({ goal, mode, onClose, onSaved }: Omit<Props, "open"> & { goal: Goal }) {
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const naira = toNaira(Number(amount));
      const { data } = await api.post<{ goal: Goal; reachedNow: boolean }>(`/goals/${goal.id}/entries`, {
        amount: mode === "add" ? naira : -naira,
        date,
        note: note.trim() || undefined,
      });
      if (data.reachedNow) toast.success(`🎉 You reached your goal: ${goal.name}!`);
      else toast.success(mode === "add" ? `Added ${formatMoney(naira)} to ${goal.name}` : `Withdrew ${formatMoney(naira)} from ${goal.name}`);
      onSaved();
      onClose();
    } catch (err) {
      setError(axios.isAxiosError(err) ? (err.response?.data?.error ?? "Could not reach the server") : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-500">
        Saved so far: <span className="font-medium text-slate-800">{formatMoney(Number(goal.saved))}</span> of{" "}
        {formatMoney(Number(goal.targetAmount))}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0 text-sm text-slate-600">
          Amount{isConverted() && ` (${getCurrency()})`}
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block min-w-0 text-sm text-slate-600">
          Date
          <input
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>

      <label className="block min-w-0 text-sm text-slate-600">
        Note (optional)
        <input
          type="text"
          maxLength={200}
          placeholder={mode === "add" ? "e.g. From salary" : "e.g. Car repair"}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={`${inputClass} mt-1`}
        />
      </label>

      <p className="text-xs text-slate-400">
        This records money you've set aside. It isn't counted as spending.
      </p>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? "Saving..." : mode === "add" ? "Add money" : "Withdraw"}
        </button>
      </div>
    </form>
  );
}
