import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const summaryQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
});

// income and expense totals for one month (monthIndex is 0-based; -1 rolls back to December)
async function monthTotals(userId: number, year: number, monthIndex: number) {
  const totals = await prisma.transaction.groupBy({
    by: ["type"],
    where: {
      userId,
      date: {
        gte: new Date(Date.UTC(year, monthIndex, 1)),
        lt: new Date(Date.UTC(year, monthIndex + 1, 1)),
      },
    },
    _sum: { amount: true },
  });

  return {
    income: totals.find((t) => t.type === "INCOME")?._sum.amount?.toNumber() ?? 0,
    expenses: totals.find((t) => t.type === "EXPENSE")?._sum.amount?.toNumber() ?? 0,
  };
}

router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = summaryQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Month must look like 2026-12" });
    return;
  }

  // default to the current month
  const month = query.data.month ?? new Date().toISOString().slice(0, 7);
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));

  const [current, previous, expensesByCategory] = await Promise.all([
    monthTotals(userId, year, m - 1),
    monthTotals(userId, year, m - 2),
    prisma.transaction.groupBy({
      by: ["categoryId"],
      where: {
        userId,
        type: "EXPENSE",
        date: {
          gte: new Date(Date.UTC(year, m - 1, 1)),
          lt: new Date(Date.UTC(year, m, 1)),
        },
      },
      _sum: { amount: true },
    }),
  ]);

  const categories = await prisma.category.findMany({
    where: { userId, id: { in: expensesByCategory.map((c) => c.categoryId) } },
  });
  const names = new Map(categories.map((c) => [c.id, c.name]));

  const byCategory = expensesByCategory
    .map((c) => ({
      categoryId: c.categoryId,
      name: names.get(c.categoryId) ?? "Unknown",
      total: c._sum.amount?.toNumber() ?? 0,
    }))
    .sort((a, b) => b.total - a.total);

  res.json({
    month,
    income: current.income,
    expenses: current.expenses,
    balance: current.income - current.expenses,
    previous,
    byCategory,
  });
});

const monthlyQuery = z.object({
  months: z.coerce.number().int().min(1).max(12).default(6),
});

// income and expenses for each of the last N months, oldest first
router.get("/monthly", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = monthlyQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "months must be between 1 and 12" });
    return;
  }

  const now = new Date();
  const results = await Promise.all(
    Array.from({ length: query.data.months }, (_, i) => query.data.months - 1 - i).map(
      async (monthsAgo) => {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1));
        const totals = await monthTotals(userId, d.getUTCFullYear(), d.getUTCMonth());
        return { month: d.toISOString().slice(0, 7), ...totals };
      }
    )
  );

  res.json(results);
});

export default router;