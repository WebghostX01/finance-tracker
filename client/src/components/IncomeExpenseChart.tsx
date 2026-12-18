import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "../lib/format";
import type { MonthlyPoint } from "../types";

const compact = new Intl.NumberFormat("en", { notation: "compact" });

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
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis
            tickLine={false}
            axisLine={false}
            fontSize={12}
            width={48}
            tickFormatter={(v) => compact.format(Number(v))}
          />
          <Tooltip formatter={(value) => formatMoney(Number(value))} cursor={{ fill: "#f1f5f9" }} />
          <Legend iconType="circle" />
          <Bar dataKey="income" name="Income" fill="#22c55e" radius={[4, 4, 0, 0]} />
          <Bar dataKey="expenses" name="Expenses" fill="#f87171" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}