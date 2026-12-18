import { Link } from "react-router-dom";
import { formatMoney } from "../lib/format";
import type { RecurringRule } from "../types";

const DAY = 24 * 60 * 60 * 1000;
const SHOWN = 5;

// "Tomorrow", "In 3 days", or a date further out
function when(iso: string) {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((new Date(iso).getTime() - today) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return `In ${days} days`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

// The next few recurring payments and income, soonest first.
export default function UpcomingRecurring({ rules }: { rules: RecurringRule[] }) {
  const upcoming = rules
    .filter((r): r is RecurringRule & { nextDate: string } => r.status === "active" && r.nextDate !== null)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
    .slice(0, SHOWN);

  if (upcoming.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        Nothing scheduled.{" "}
        <Link to="/recurring" className="font-medium text-blue-600 hover:underline">
          Add rent, salary or a subscription
        </Link>{" "}
        and Trackr will record it on each date.
      </p>
    );
  }

  return (
    <>
      <ul className="space-y-3">
        {upcoming.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900">{r.note || r.category.name}</p>
              <p className="text-xs text-slate-500">{when(r.nextDate)}</p>
            </div>
            <p className={`shrink-0 font-semibold ${r.type === "INCOME" ? "text-green-600" : "text-slate-900"}`}>
              {r.type === "INCOME" ? "+" : "−"}
              {formatMoney(Number(r.amount))}
            </p>
          </li>
        ))}
      </ul>
      <Link to="/recurring" className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline">
        Manage recurring
      </Link>
    </>
  );
}
