import { useState, type FormEvent } from "react";
import axios from "axios";
import { api } from "../lib/api";
import { getCurrency, isConverted, toDisplay, toNaira } from "../lib/format";
import { useToast } from "../context/useToast";
import Modal from "./Modal";
import type { Goal } from "../types";

type Props = {
  open: boolean;
  goal?: Goal | null; // pass one to edit it
  onClose: () => void;
  onSaved: () => void;
};

const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm outline-none focus:border-blue-500";

export default function GoalModal({ open, onClose, ...props }: Props) {
  return (
    <Modal open={open} onClose={onClose} title={props.goal ? "Edit goal" : "New savings goal"}>
      <GoalForm onClose={onClose} {...props} />
    </Modal>
  );
}

function GoalForm({ goal, onClose, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [name, setName] = useState(goal?.name ?? "");
  // typed in the currency on screen; saved in naira
  const initialTarget = goal ? String(toDisplay(Number(goal.targetAmount))) : "";
  const [target, setTarget] = useState(initialTarget);
  const [targetDate, setTargetDate] = useState(goal?.targetDate?.slice(0, 10) ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        // an untouched target keeps its exact naira value, so converting back and forth can't nudge it
        targetAmount: goal && target === initialTarget ? Number(goal.targetAmount) : toNaira(Number(target)),
        targetDate: targetDate || null,
      };
      if (goal) {
        await api.patch(`/goals/${goal.id}`, payload);
        toast.success("Goal updated");
      } else {
        await api.post("/goals", payload);
        toast.success(`Goal added: ${payload.name}`);
      }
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
      <label className="block min-w-0 text-sm text-slate-600">
        What are you saving for?
        <input
          type="text"
          required
          maxLength={60}
          placeholder="e.g. New laptop"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={`${inputClass} mt-1`}
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0 text-sm text-slate-600">
          Target{isConverted() && ` (${getCurrency()})`}
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="block min-w-0 text-sm text-slate-600">
          By (optional)
          <input
            type="date"
            min={today}
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>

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
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
    </form>
  );
}
