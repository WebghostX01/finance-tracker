import { formatMoney } from "../lib/format";
import type { Budget, BudgetStatus } from "../types";

const barColor: Record<BudgetStatus, string> = {
  ok: "bg-blue-600",
  warning: "bg-amber-500",
  over: "bg-red-500",
};

const textColor: Record<BudgetStatus, string> = {
  ok: "text-slate-500",
  warning: "text-amber-700",
  over: "text-red-600",
};

// one budget: name, amount spent of the limit, and a bar coloured by how close it is
export default function BudgetProgress({ budget, showName = true }: { budget: Budget; showName?: boolean }) {
  const { name, spent, remaining, percent, status } = budget;

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        {showName && <span className="truncate font-medium text-slate-800">{name}</span>}
        <span className="shrink-0 text-slate-500">
          {formatMoney(spent)} <span className="text-slate-400">of {formatMoney(budget.budget)}</span>
        </span>
      </div>
      <div
        className="h-2 rounded-full bg-slate-100"
        role="progressbar"
        aria-label={`${name} budget`}
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={`h-2 rounded-full ${barColor[status]}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <p className={`mt-1 text-xs ${textColor[status]}`}>
        {status === "over"
          ? `${formatMoney(-remaining)} over budget`
          : `${formatMoney(remaining)} left · ${percent.toFixed(0)}% used`}
      </p>
    </div>
  );
}
