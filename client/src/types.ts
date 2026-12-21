export type TransactionType = "INCOME" | "EXPENSE";

export type Summary = {
  month: string;
  income: number;
  expenses: number;
  balance: number;
  previous: { income: number; expenses: number };
  byCategory: { categoryId: number; name: string; total: number }[];
};


export type Category = {
  id: number;
  name: string;
  monthlyBudget: string | null; // Prisma sends decimals as strings
  transactionCount?: number; // included in the GET /categories list
  recurringCount?: number;
};

export type BudgetStatus = "ok" | "warning" | "over";

export type Budget = {
  categoryId: number;
  name: string;
  budget: number;
  spent: number;
  remaining: number;
  percent: number;
  status: BudgetStatus;
};

export type BudgetsResponse = { month: string; budgets: Budget[] };

export type Transaction = {
  id: number;
  amount: string; // Prisma sends decimals as strings
  type: TransactionType;
  date: string;
  note: string | null;
  categoryId: number;
  category: Category;
  recurringId: number | null; // set when a recurring rule created it
};

// one page of GET /transactions; total and totals cover everything the filters match
export type TransactionPage = {
  items: Transaction[];
  nextCursor: string | null;
  total: number;
  totals: { income: string; expense: string };
};

export type Frequency = "WEEKLY" | "MONTHLY" | "YEARLY";

export type RecurringStatus = "active" | "paused" | "ended";

export type RecurringRule = {
  id: number;
  amount: string; // Prisma sends decimals as strings
  type: TransactionType;
  note: string | null;
  frequency: Frequency;
  startDate: string;
  endDate: string | null;
  paused: boolean;
  nextDate: string | null; // next transaction still to be created; null once ended
  categoryId: number;
  category: Category;
  status: RecurringStatus;
};

export type MonthlyPoint = { month: string; income: number; expenses: number };
// A savings goal with its progress, worked out by the server (server/src/lib/goals.ts).
// Money is in naira, as strings, like every other amount the API sends.
export type GoalStatus = "reached" | "on_track" | "behind" | "overdue" | "open";

export type Goal = {
  id: number;
  name: string;
  targetAmount: string;
  targetDate: string | null;
  createdAt: string;
  saved: string;
  remaining: string;
  percent: number;
  monthlyPace: string; // average added per month over the last 3 months
  projectedDate: string | null; // when it's reached at that pace; null without a pace or once reached
  requiredPerMonth: string | null; // to reach it by the target date
  status: GoalStatus;
};

// money added to a goal (positive) or withdrawn (negative)
export type GoalEntry = { id: number; goalId: number; amount: string; date: string; note: string | null };

// GET /insights: facts about a month's spending, most important first. Amounts are in naira.
type Tone = "good" | "warning" | "neutral";
export type Insight =
  | { kind: "budget_over"; tone: "warning"; category: string; budget: number; spent: number }
  | { kind: "budget_pace"; tone: "warning"; category: string; budget: number; spent: number; overOn: string }
  | { kind: "pace"; tone: Tone; direction: "up" | "down" | "same"; percent: number; current: number; previous: number }
  | { kind: "category_change"; tone: Tone; category: string; current: number; previous: number; percent: number | null }
  | { kind: "savings_rate"; tone: Tone; rate: number; previousRate: number | null }
  | { kind: "top_share"; tone: "neutral"; category: string; percent: number; total: number }
  | { kind: "largest_expense"; tone: "neutral"; category: string; amount: number; date: string; note: string | null };

export type InsightsResponse = {
  month: string; // YYYY-MM described
  comparedWith: string;
  period: "month_to_date" | "full_month";
  days: number;
  insights: Insight[];
};
