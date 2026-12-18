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
};

export type MonthlyPoint = { month: string; income: number; expenses: number };