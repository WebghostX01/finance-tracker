import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, BarChart3, CalendarClock, Lightbulb, PieChart, PiggyBank, Plus, Target, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import BudgetProgress from "../components/BudgetProgress";
import { useApiGet } from "../hooks/useApiGet";
import Card from "../components/Card";
import Delta from "../components/Delta";
import { useAuth } from "../context/useAuth";
import { useSummary } from "../hooks/useSummary";
import { useMonthly } from "../hooks/useMonthly";
import { formatMoney, percentChange } from "../lib/format";
import { useState } from "react";
import TransactionModal from "../components/TransactionsModal";
import type { BudgetsResponse, Goal, InsightsResponse, RecurringRule, TransactionType } from "../types";
import InsightsCard from "../components/InsightsCard";
import SavingsGoalsCard from "../components/SavingsGoalsCard";
import UpcomingRecurring from "../components/UpcomingRecurring";
import IncomeExpenseChart from "../components/IncomeExpenseChart";
import SpendingBreakdown from "../components/SpendingBreakdown";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function Placeholder({ className = "h-8 w-32" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-slate-100 ${className}`} />;
}

function Stat({
  value,
  change,
  goodWhenUp,
}: {
  value?: number;
  change: number | null;
  goodWhenUp: boolean;
}) {
  if (value === undefined) return <Placeholder />;
  return (
    <>
      <p className="text-2xl font-semibold text-slate-900">{formatMoney(value)}</p>
      <Delta value={change} goodWhenUp={goodWhenUp} />
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();

  const { data, error, refetch } = useSummary();
  const [modalType, setModalType] = useState<TransactionType | null>(null);
  const { data: monthly, refetch: refetchMonthly } = useMonthly();
  const { data: budgetData, refetch: refetchBudgets } = useApiGet<BudgetsResponse>("/budgets");
  const { data: recurring, refetch: refetchRecurring } = useApiGet<RecurringRule[]>("/recurring");
  const { data: goals } = useApiGet<Goal[]>("/goals");
  const { data: insights, refetch: refetchInsights } = useApiGet<InsightsResponse>("/insights");
  const budgets = budgetData?.budgets;
  const overBudget = budgets?.filter((b) => b.status === "over") ?? [];

  // first name; accounts made before sign-up asked for a name fall back to the email
  const name = user?.name?.trim().split(/\s+/)[0] || user?.email.split("@")[0];
  const monthLabel = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const burnRate = data && data.income > 0 ? (data.expenses / data.income) * 100 : null;
  const savingsRatio = data && data.income > 0 ? ((data.income - data.expenses) / data.income) * 100 : null;

  return (
    <div className="space-y-6">
      {/* greeting + actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            {greeting()}, {name} 👋
          </h1>
          <p className="mt-1 text-sm text-slate-500">Here's your overview for {monthLabel}.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setModalType("EXPENSE")} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-inverse hover:bg-slate-800">
            <Plus size={16} /> Add Expense
          </button>
          <button onClick={() => setModalType("INCOME")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Plus size={16} /> Add Income
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {overBudget.length > 0 && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <p>
            You're over budget on{" "}
            {overBudget.map((b, i) => (
              <span key={b.categoryId}>
                {i > 0 && (i === overBudget.length - 1 ? " and " : ", ")}
                <strong>{b.name}</strong> ({formatMoney(b.spent)} of {formatMoney(b.budget)})
              </span>
            ))}
            .
          </p>
        </div>
      )}

      {/* summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Net Balance" icon={<Wallet size={16} />} className="sm:col-span-2 lg:row-span-2">
          {!data ? (
            <>
              <Placeholder className="h-10 w-40" />
              <Placeholder className="mt-6 h-3 w-full" />
            </>
          ) : (
            <>
              <p className="text-3xl font-semibold text-slate-900">{formatMoney(data.balance)}</p>
              <div className="mt-6">
                <div className="mb-1 flex justify-between text-xs text-slate-500">
                  <span>Burn rate</span>
                  <span>{burnRate === null ? "—" : `${burnRate.toFixed(0)}%`}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className={`h-2 rounded-full ${burnRate !== null && burnRate > 100 ? "bg-red-500" : "bg-blue-600"}`}
                    style={{ width: `${Math.min(burnRate ?? 0, 100)}%` }}
                  />
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  {burnRate === null
                    ? "Add some income to see your burn rate."
                    : `You've spent ${burnRate.toFixed(0)}% of this month's income.`}
                </p>
              </div>
            </>
          )}
        </Card>

        <Card title="Income" icon={<ArrowDownCircle size={16} />}>
          <Stat
            value={data?.income}
            change={data ? percentChange(data.income, data.previous.income) : null}
            goodWhenUp
          />
        </Card>

        <Card title="Expenses" icon={<ArrowUpCircle size={16} />}>
          <Stat
            value={data?.expenses}
            change={data ? percentChange(data.expenses, data.previous.expenses) : null}
            goodWhenUp={false}
          />
        </Card>

        <Card title="Savings Ratio" icon={<PiggyBank size={16} />} className="sm:col-span-2">
          {!data ? (
            <Placeholder />
          ) : (
            <>
              <p className="text-2xl font-semibold text-slate-900">
                {savingsRatio === null ? "—" : `${savingsRatio.toFixed(0)}%`}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {savingsRatio === null ? "No income recorded this month." : "of this month's income saved."}
              </p>
            </>
          )}
        </Card>
      </div>

      <Card title="Insights" icon={<Lightbulb size={16} />}>
        {insights ? <InsightsCard data={insights} skip={["budget_over"]} /> : <Placeholder className="h-16 w-full" />}
      </Card>

      {/* chart + breakdown (next steps) */}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Income vs Expenses" icon={<BarChart3 size={16} />} className="lg:col-span-2">
            {monthly ? <IncomeExpenseChart data={monthly} /> : <Placeholder className="h-56 w-full" />}
        </Card>
        <Card title="Spending Breakdown" icon={<PieChart size={16} />}>
            {data ? <SpendingBreakdown data={data.byCategory} /> : <Placeholder className="h-56 w-full" />}
        </Card>
    </div>

      {/* budgets + upcoming recurring */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Budgets this month" icon={<Target size={16} />} className="lg:col-span-2">
          {!budgets ? (
            <Placeholder className="h-16 w-full" />
          ) : budgets.length === 0 ? (
            <p className="text-sm text-slate-500">
              No budgets yet.{" "}
              <Link to="/budgets" className="font-medium text-blue-600 hover:underline">
                Set a monthly limit
              </Link>{" "}
              for a category to track your spending against it.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                {budgets.map((b) => (
                  <BudgetProgress key={b.categoryId} budget={b} />
                ))}
              </div>
              <Link to="/budgets" className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline">
                Manage budgets
              </Link>
            </>
          )}
        </Card>

        <Card title="Upcoming" icon={<CalendarClock size={16} />}>
          {recurring ? <UpcomingRecurring rules={recurring} /> : <Placeholder className="h-16 w-full" />}
        </Card>
      </div>

      <Card title="Savings goals" icon={<PiggyBank size={16} />}>
        {goals ? <SavingsGoalsCard goals={goals} /> : <Placeholder className="h-16 w-full" />}
      </Card>

      <TransactionModal
        open={modalType !== null}
        defaultType={modalType ?? "EXPENSE"}
        onClose={() => setModalType(null)}
        onSaved={() => {
            refetch();
            refetchMonthly();
            refetchBudgets();
            refetchRecurring();
            refetchInsights();
        }}
      />
    </div>
  );
}