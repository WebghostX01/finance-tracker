export type TransactionType = "INCOME" | "EXPENSE";

export type Summary = {
  month: string;
  income: number;
  expenses: number;
  balance: number;
  previous: { income: number; expenses: number };
  byCategory: { categoryId: number; name: string; total: number }[];
};


export type Category = { id: number; name: string };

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