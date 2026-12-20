import { useState } from "react";
import { ChevronDown, ChevronUp, Minus, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatMoney } from "../lib/format";
import { useApiGet } from "../hooks/useApiGet";
import { useToast } from "../context/useToast";
import ConfirmDialog from "../components/ConfirmDialog";
import GoalModal from "../components/GoalModal";
import GoalEntryModal, { type EntryMode } from "../components/GoalEntryModal";
import { GoalProgress } from "../components/SavingsGoalsCard";
import type { Goal, GoalEntry } from "../types";

const secondaryButton =
  "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function Goals() {
  const toast = useToast();
  const list = useApiGet<Goal[]>("/goals", {}, "Could not load your goals.");
  const goals = list.data ?? [];

  const [editing, setEditing] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null });
  const [entry, setEntry] = useState<{ open: boolean; goal: Goal | null; mode: EntryMode }>({
    open: false,
    goal: null,
    mode: "add",
  });
  const [toDelete, setToDelete] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null });
  const [historyKey, setHistoryKey] = useState(0); // bumped after any change, so open histories reload

  function reload() {
    list.refetch();
    setHistoryKey((k) => k + 1);
  }

  async function deleteGoal() {
    const goal = toDelete.goal;
    if (!goal) return;
    try {
      await api.delete(`/goals/${goal.id}`);
      toast.success(`${goal.name} deleted`);
      reload();
    } catch {
      toast.error("Could not delete the goal.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Goals</h1>
          <p className="mt-1 text-sm text-slate-500">
            Save towards something and see when you'll get there at your current pace.
          </p>
        </div>
        <button
          onClick={() => setEditing({ open: true, goal: null })}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800"
        >
          <Plus size={16} /> New goal
        </button>
      </div>

      {list.error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{list.error}</p>}

      {list.loading && goals.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : goals.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-surface p-8 text-center text-sm text-slate-500">
          <PiggyBank size={24} className="mx-auto mb-2 text-slate-400" />
          No savings goals yet. Add one, like a new laptop or an emergency fund, and Trackr will tell you when you'll
          reach it.
        </div>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {goals.map((goal) => (
            <article
              key={goal.id}
              aria-label={goal.name}
              className="rounded-xl border border-slate-200 bg-surface p-4"
            >
              <GoalProgress goal={goal} />
              {goal.targetDate && (
                <p className="mt-1.5 text-xs text-slate-400">Target date: {formatDate(goal.targetDate)}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button className={secondaryButton} onClick={() => setEntry({ open: true, goal, mode: "add" })}>
                  <Plus size={14} /> Add money
                </button>
                <button
                  className={secondaryButton}
                  disabled={Number(goal.saved) <= 0}
                  onClick={() => setEntry({ open: true, goal, mode: "withdraw" })}
                >
                  <Minus size={14} /> Withdraw
                </button>
                <span className="flex-1" />
                <button
                  onClick={() => setEditing({ open: true, goal })}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  aria-label={`Edit ${goal.name}`}
                >
                  <Pencil size={16} />
                </button>
                <button
                  onClick={() => setToDelete({ open: true, goal })}
                  className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Delete ${goal.name}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <History goal={goal} reloadKey={historyKey} onChanged={reload} />
            </article>
          ))}
        </div>
      )}

      <GoalModal
        open={editing.open}
        goal={editing.goal}
        onClose={() => setEditing((m) => ({ ...m, open: false }))}
        onSaved={reload}
      />
      <GoalEntryModal
        open={entry.open}
        goal={entry.goal}
        mode={entry.mode}
        onClose={() => setEntry((m) => ({ ...m, open: false }))}
        onSaved={reload}
      />
      <ConfirmDialog
        open={toDelete.open}
        title={toDelete.goal ? `Delete ${toDelete.goal.name}?` : "Delete goal?"}
        message="The goal and its history are removed for good. Your transactions aren't affected."
        onConfirm={deleteGoal}
        onClose={() => setToDelete((d) => ({ ...d, open: false }))}
      />
    </div>
  );
}

// a goal's money in and out, loaded when opened; each entry can be removed to fix a mistake
function History({ goal, reloadKey, onChanged }: { goal: Goal; reloadKey: number; onChanged: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-3 border-t border-slate-100 pt-2">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700"
      >
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} History
      </button>
      {open && <HistoryList key={reloadKey} goal={goal} onChanged={onChanged} />}
    </div>
  );
}

function HistoryList({ goal, onChanged }: { goal: Goal; onChanged: () => void }) {
  const toast = useToast();
  const entries = useApiGet<GoalEntry[]>(`/goals/${goal.id}/entries`, {}, "Could not load the history.");
  const [busyId, setBusyId] = useState<number | null>(null);

  async function remove(e: GoalEntry) {
    setBusyId(e.id);
    try {
      await api.delete(`/goals/${goal.id}/entries/${e.id}`);
      toast.success("Entry removed");
      onChanged();
    } catch (err) {
      const message = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
      toast.error(message ?? "Could not remove the entry.");
    } finally {
      setBusyId(null);
    }
  }

  if (entries.error) return <p className="mt-2 text-xs text-red-600">{entries.error}</p>;
  if (!entries.data) return <div className="mt-2 h-8 animate-pulse rounded bg-slate-100" />;
  if (entries.data.length === 0) return <p className="mt-2 text-xs text-slate-500">Nothing added yet.</p>;

  return (
    <ul className="mt-2 divide-y divide-slate-100">
      {entries.data.map((e) => {
        const amount = Number(e.amount);
        return (
          <li key={e.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="w-24 shrink-0 text-xs text-slate-500">{formatDate(e.date)}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{e.note}</span>
            <span className={`font-medium ${amount >= 0 ? "text-green-600" : "text-slate-900"}`}>
              {amount >= 0 ? "+" : "−"}
              {formatMoney(Math.abs(amount))}
            </span>
            <button
              onClick={() => remove(e)}
              disabled={busyId === e.id}
              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              aria-label="Remove entry"
            >
              <Trash2 size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
