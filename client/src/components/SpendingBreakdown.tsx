import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatMoney } from "../lib/format";
import type { Summary } from "../types";

// theme colours: CSS variables, so the tooltip follows light and dark mode
const tooltipStyle = {
  contentStyle: {
    backgroundColor: "var(--color-surface)",
    border: "1px solid var(--color-slate-200)",
    borderRadius: "0.5rem",
    boxShadow: "0 4px 12px rgb(0 0 0 / 0.12)",
    fontSize: "0.8125rem",
  },
  labelStyle: { color: "var(--color-slate-900)", fontWeight: 600, marginBottom: "0.25rem" },
};

const COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#ec4899", "#8b5cf6", "#94a3b8"];

export default function SpendingBreakdown({ data }: { data: Summary["byCategory"] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-slate-500">
        No expenses this month yet.
      </div>
    );
  }

  // top 5 categories, everything else grouped as "Other"
  const top = data.slice(0, 5);
  const otherTotal = data.slice(5).reduce((sum, c) => sum + c.total, 0);
  const slices = otherTotal > 0 ? [...top, { categoryId: -1, name: "Other", total: otherTotal }] : top;
  const total = slices.reduce((sum, c) => sum + c.total, 0);

  return (
    <div>
      <div className="relative h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="total"
              nameKey="name"
              innerRadius="65%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="none"
            >
              {slices.map((s, i) => (
                <Cell key={s.categoryId} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => formatMoney(Number(value))}
              {...tooltipStyle}
              itemStyle={{ color: "var(--color-slate-700)" }}
            />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-slate-500">Total spent</span>
          <span className="text-base font-semibold text-slate-900">{formatMoney(total)}</span>
        </div>
      </div>

      <ul className="mt-4 space-y-2">
        {slices.map((s, i) => (
          <li key={s.categoryId} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
            <span className="flex-1 truncate text-slate-700">{s.name}</span>
            <span className="text-slate-500">{((s.total / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}