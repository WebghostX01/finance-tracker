import { AlertTriangle, PieChart, PiggyBank, Receipt, TrendingDown, TrendingUp, Minus, type LucideIcon } from "lucide-react";
import { formatMoney } from "../lib/format";
import type { Insight, InsightsResponse } from "../types";

const monthName = (key: string) =>
  new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long" });
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// The server sends facts; the wording lives here, so amounts follow the currency setting.
function describe(i: Insight, r: InsightsResponse): { icon: LucideIcon; text: string } {
  const sofar = r.period === "month_to_date";
  const last = sofar ? "at this point last month" : `in ${monthName(r.comparedWith)}`;
  switch (i.kind) {
    case "budget_over":
      return { icon: AlertTriangle, text: `${i.category} is over budget: ${formatMoney(i.spent)} of ${formatMoney(i.budget)}.` };
    case "budget_pace":
      return {
        icon: AlertTriangle,
        text: `At this pace, ${i.category} goes over its ${formatMoney(i.budget)} budget around ${shortDate(i.overOn)}.`,
      };
    case "pace":
      return i.direction === "same"
        ? { icon: Minus, text: `You've spent about the same as ${last} (${formatMoney(i.current)}).` }
        : {
            icon: i.direction === "down" ? TrendingDown : TrendingUp,
            text: `You've spent ${i.percent}% ${i.direction === "down" ? "less" : "more"} than ${last}: ${formatMoney(i.current)} against ${formatMoney(i.previous)}.`,
          };
    case "category_change": {
      const up = i.current > i.previous;
      if (i.previous === 0) return { icon: TrendingUp, text: `New spending on ${i.category}: ${formatMoney(i.current)}, with nothing ${last}.` };
      if (i.current === 0)
        return {
          icon: TrendingDown,
          text: `No ${i.category} spending ${sofar ? "yet this month" : `in ${monthName(r.month)}`}, against ${formatMoney(i.previous)} ${last}.`,
        };
      return {
        icon: up ? TrendingUp : TrendingDown,
        text: `${i.category} is ${up ? "up" : "down"} ${i.percent}% (${formatMoney(Math.abs(i.current - i.previous))}) on ${sofar ? "last month" : monthName(r.comparedWith)}.`,
      };
    }
    case "savings_rate": {
      const was = i.previousRate === null ? "" : `, ${i.rate >= i.previousRate ? "up" : "down"} from ${i.previousRate}%`;
      return i.rate < 0
        ? { icon: AlertTriangle, text: `You've spent more than you earned${sofar ? " so far this month" : ""}.` }
        : { icon: PiggyBank, text: `You've kept ${i.rate}% of your income${sofar ? " so far" : ""}${was}.` };
    }
    case "top_share":
      return { icon: PieChart, text: `${i.category} is ${i.percent}% of your spending (${formatMoney(i.total)}).` };
    case "largest_expense":
      return {
        icon: Receipt,
        text: `Your biggest expense was ${formatMoney(i.amount)} on ${i.category}${i.note ? ` (${i.note})` : ""}, on ${shortDate(i.date)}.`,
      };
  }
}

const toneClass = {
  good: "bg-green-50 text-green-700",
  warning: "bg-amber-50 text-amber-700",
  neutral: "bg-blue-50 text-blue-600",
};

// skip: kinds shown elsewhere on the page (the dashboard already has an over-budget banner)
export default function InsightsCard({ data, skip = [] }: { data: InsightsResponse; skip?: Insight["kind"][] }) {
  const insights = data.insights.filter((i) => !skip.includes(i.kind));
  if (insights.length === 0) {
    return <p className="text-sm text-slate-500">Add a few transactions and insights will appear here.</p>;
  }
  return (
    <>
      {data.period === "full_month" && (
        <p className="mb-3 text-xs text-slate-500">
          It's early in the month, so here's how {monthName(data.month)} went.
        </p>
      )}
      <ul className="space-y-3">
        {insights.map((i) => {
          const { icon: Icon, text } = describe(i, data);
          return (
            <li key={i.kind} className="flex items-start gap-3 text-sm text-slate-700" data-tone={i.tone}>
              {/* the icon box is 26px tall and the text line 20px: 3px of padding centres the first line on the icon */}
              <span className={`shrink-0 rounded-md p-1.5 ${toneClass[i.tone]}`}>
                <Icon size={14} aria-hidden />
              </span>
              <span className="pt-[3px]">{text}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
