import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const budgetsQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
});

// share of the budget at which a category is flagged
const WARNING_PERCENT = 80;

// every category with a budget, with how much of it was spent in the month
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = budgetsQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Month must look like 2026-12" });
    return;
  }

  const month = query.data.month ?? new Date().toISOString().slice(0, 7);
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));

  const categories = await prisma.category.findMany({
    where: { userId, monthlyBudget: { not: null } },
  });

  const spending = await prisma.transaction.groupBy({
    by: ["categoryId"],
    where: {
      userId,
      type: "EXPENSE",
      categoryId: { in: categories.map((c) => c.id) },
      date: {
        gte: new Date(Date.UTC(year, m - 1, 1)),
        lt: new Date(Date.UTC(year, m, 1)),
      },
    },
    _sum: { amount: true },
  });
  const spentByCategory = new Map(spending.map((s) => [s.categoryId, s._sum.amount?.toNumber() ?? 0]));

  const budgets = categories
    .map((c) => {
      const budget = c.monthlyBudget!.toNumber();
      const spent = spentByCategory.get(c.id) ?? 0;
      const percent = Math.round((spent / budget) * 1000) / 10; // one decimal place
      return {
        categoryId: c.id,
        name: c.name,
        budget,
        spent,
        remaining: Math.round((budget - spent) * 100) / 100,
        percent,
        status: percent >= 100 ? "over" : percent >= WARNING_PERCENT ? "warning" : "ok",
      };
    })
    .sort((a, b) => b.percent - a.percent); // most at risk first

  res.json({ month, budgets });
});

export default router;
