import { useState } from "react";
import { Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatMoney } from "../lib/format";
import { useApiGet } from "../hooks/useApiGet";
import RecurringModal from "../components/RecurringModal";
import ConfirmDialog from "../components/ConfirmDialog";
import { useToast } from "../context/useToast";
import type { RecurringRule, RecurringStatus } from "../types";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${suffix}`;
}

// e.g. "Monthly on the 1st", "Weekly on Fridays", "Yearly on 29 Feb, until 1 Jan 2028"
function describeSchedule(rule: RecurringRule) {
  const start = new Date(rule.startDate);
  const day = start.getUTCDate();
  let text: string;
  if (rule.frequency === "WEEKLY") {
    text = `Weekly on ${start.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}s`;
  } else if (rule.frequency === "MONTHLY") {
    text = `Monthly on the ${ordinal(day)}${day > 28 ? " (or the last day)" : ""}`;
  } else {
    text = `Yearly on ${start.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
  }
  return rule.endDate ? `${text}, until ${formatDate(rule.endDate)}` : text;
}

const statusStyles: Record<RecurringStatus, string> = {
  active: "bg-green-50 text-green-700",
  paused: "bg-amber-50 text-amber-700",
  ended: "bg-slate-100 text-slate-500",
};

type ModalState = { open: boolean; rule: RecurringRule | null };

export default function Recurring() {
  const [modal, setModal] = useState<ModalState>({ open: false, rule: null });
  const toast = useToast();
  const [toDelete, setToDelete] = useState<{ open: boolean; rule: RecurringRule | null }>({ open: false, rule: null });
  const [busyId, setBusyId] = useState<number | null>(null);
  const list = useApiGet<RecurringRule[]>("/recurring", {}, "Could not load your recurring transactions.");
  const rules = list.data ?? [];
  const error = list.error;
  const ruleName = (rule: RecurringRule) => rule.note || rule.category.name;

  async function togglePaused(rule: RecurringRule) {
    setBusyId(rule.id);
    try {
      await api.patch(`/recurring/${rule.id}`, { paused: !rule.paused });
      toast.success(rule.paused ? `${ruleName(rule)} resumed from today` : `${ruleName(rule)} paused`);
      list.refetch();
    } catch {
      toast.error(`Could not ${rule.paused ? "resume" : "pause"} the recurring transaction.`);
    } finally {
      setBusyId(null);
    }
  }

  async function deleteRule() {
    const rule = toDelete.rule;
    if (!rule) return;
    try {
      await api.delete(`/recurring/${rule.id}`);
      toast.success(`${ruleName(rule)} deleted`);
      list.refetch();
    } catch {
      toast.error("Could not delete the recurring transaction.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Recurring</h1>
          <p className="mt-1 text-sm text-slate-500">
            Rent, salary and subscriptions that Trackr adds to your transactions for you.
          </p>
        </div>
        <button
          onClick={() => setModal({ open: true, rule: null })}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800"
        >
          <Plus size={16} /> Add recurring
        </button>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="rounded-xl border border-slate-200 bg-surface">
        {list.loading && rules.length === 0 ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : rules.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Repeat size={24} className="mx-auto mb-2 text-slate-400" />
            No recurring transactions yet. Add your rent, salary or a subscription and Trackr will record it on
            each date.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rules.map((rule) => (
              <li key={rule.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{rule.note || rule.category.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">{rule.category.name}</span>
                    {describeSchedule(rule)}
                  </p>
                </div>

                <div className="text-right">
                  <p className={`text-sm font-semibold ${rule.type === "INCOME" ? "text-green-600" : "text-slate-900"}`}>
                    {rule.type === "INCOME" ? "+" : "−"}
                    {formatMoney(Number(rule.amount))}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {rule.status === "active" && rule.nextDate ? (
                      `Next: ${formatDate(rule.nextDate)}`
                    ) : (
                      <span className={`rounded px-1.5 py-0.5 capitalize ${statusStyles[rule.status]}`}>
                        {rule.status}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex gap-1">
                  <button
                    onClick={() => setModal({ open: true, rule })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                    aria-label="Edit"
                  >
                    <Pencil size={16} />
                  </button>
                  {rule.status !== "ended" && (
                    <button
                      onClick={() => togglePaused(rule)}
                      disabled={busyId === rule.id}
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                      aria-label={rule.paused ? "Resume" : "Pause"}
                      title={rule.paused ? "Resume from today" : "Pause"}
                    >
                      {rule.paused ? <Play size={16} /> : <Pause size={16} />}
                    </button>
                  )}
                  <button
                    onClick={() => setToDelete({ open: true, rule })}
                    className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={toDelete.open}
        title={toDelete.rule ? `Delete ${ruleName(toDelete.rule)}?` : "Delete recurring transaction?"}
        message="It stops repeating. Transactions it already added are kept."
        onConfirm={deleteRule}
        onClose={() => setToDelete((d) => ({ ...d, open: false }))}
      />

      <RecurringModal
        open={modal.open}
        rule={modal.rule}
        onClose={() => setModal((m) => ({ ...m, open: false }))}
        onSaved={list.refetch}
      />
    </div>
  );
}
