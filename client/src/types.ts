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