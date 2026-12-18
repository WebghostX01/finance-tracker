import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney, toDisplay } from "../lib/format";
import type { MonthlyPoint } from "../types";

const compact = new Intl.NumberFormat("en", { notation: "compact" });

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

function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
}

export default function IncomeExpenseChart({ data }: { data: MonthlyPoint[] }) {
  const isEmpty = data.every((d) => d.income === 0 && d.expenses === 0);

  if (isEmpty) {
    return (
      <div className="flex h-full min-h-64 items-center justify-center text-sm text-slate-500">
        No transactions in the last few months yet.
      </div>
    );
  }

  const chartData = data.map((d) => ({ ...d, label: monthLabel(d.month) }));

  return (
    <div className="h-full min-h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={48}
            tickFormatter={(v) => compact.format(toDisplay(Number(v)))}
          />
          <Tooltip formatter={(value) => formatMoney(Number(value))} {...tooltipStyle} />
          <Legend iconType="circle" />
          <Bar dataKey="income" name="Income" fill="#22c55e" radius={[4, 4, 0, 0]} />
          <Bar dataKey="expenses" name="Expenses" fill="#f87171" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}