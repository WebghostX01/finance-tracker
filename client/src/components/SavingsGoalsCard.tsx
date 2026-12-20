import { Link } from "react-router-dom";
import { formatMoney } from "../lib/format";
import type { Goal, GoalStatus } from "../types";

const statusStyle: Record<GoalStatus, { label: string; chip: string; bar: string }> = {
  reached: { label: "Reached 🎉", chip: "bg-green-50 text-green-700", bar: "bg-green-500" },
  on_track: { label: "On track", chip: "bg-green-50 text-green-700", bar: "bg-blue-600" },
  behind: { label: "Behind", chip: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
  overdue: { label: "Overdue", chip: "bg-red-50 text-red-700", bar: "bg-red-500" },
  open: { label: "No deadline", chip: "bg-slate-100 text-slate-600", bar: "bg-blue-600" },
};

const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const fullDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// what to tell the user about getting there, most useful first
function advice(goal: Goal): string[] {
  if (goal.status === "reached") return ["You've saved the full amount."];
  if (goal.status === "overdue")
    return [`The target date (${fullDate(goal.targetDate!)}) has passed. Edit the goal to set a new one.`];

  const lines: string[] = [];
  if (goal.projectedDate) {
    lines.push(`At ${formatMoney(Number(goal.monthlyPace))} a month, you'll get there around ${monthYear(goal.projectedDate)}.`);
  } else {
    lines.push("Add money to see when you'll get there.");
  }
  if (goal.requiredPerMonth && goal.targetDate && goal.status !== "on_track") {
    lines.push(`Save ${formatMoney(Number(goal.requiredPerMonth))} a month to reach it by ${monthYear(goal.targetDate)}.`);
  }
  return lines;
}

// one goal: name, status, how much is saved, a progress bar, and advice on getting there
export function GoalProgress({ goal, compact = false }: { goal: Goal; compact?: boolean }) {
  const style = statusStyle[goal.status];
  const lines = advice(goal);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={`truncate font-medium text-slate-900 ${compact ? "text-sm" : ""}`}>{goal.name}</span>
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs ${style.chip}`}>{style.label}</span>
      </div>
      <p className="mb-1.5 text-sm text-slate-600">
        {formatMoney(Number(goal.saved))} <span className="text-slate-400">of {formatMoney(Number(goal.targetAmount))}</span>
        <span className="ml-1 text-slate-400">· {goal.percent}%</span>
      </p>
      <div
        className="h-2 rounded-full bg-slate-100"
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuenow={goal.percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`h-2 rounded-full ${style.bar}`} style={{ width: `${goal.percent}%` }} />
      </div>
      {(compact ? lines.slice(0, 1) : lines).map((line) => (
        <p key={line} className="mt-1.5 text-xs text-slate-500">
          {line}
        </p>
      ))}
    </div>
  );
}

// dashboard card: the first three goals still in progress (reached ones last)
export default function SavingsGoalsCard({ goals }: { goals: Goal[] }) {
  if (goals.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        No savings goals yet.{" "}
        <Link to="/goals" className="font-medium text-blue-600 hover:underline">
          Set one up
        </Link>{" "}
        and see when you'll reach it.
      </p>
    );
  }
  const shown = [...goals].sort((a, b) => Number(a.status === "reached") - Number(b.status === "reached")).slice(0, 3);
  return (
    <>
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
        {shown.map((g) => (
          <GoalProgress key={g.id} goal={g} compact />
        ))}
      </div>
      <Link to="/goals" className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline">
        {goals.length > 3 ? `See all ${goals.length} goals` : "Manage goals"}
      </Link>
    </>
  );
}
