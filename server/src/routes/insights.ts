import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { buildInsights, insightsPeriod } from "../lib/insights.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const insightsQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
});

// Plain-English spending insights for a month, as data (lib/insights.ts has the rules).
// No month: this month so far, or last month in full during the first 3 days of a month.
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = insightsQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Month must look like 2026-12" });
    return;
  }

  const period = insightsPeriod(new Date(), query.data.month);
  const select = { type: true, amount: true, date: true, categoryId: true, note: true } as const;
  const [transactions, categories] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, date: { gte: period.previousStart, lt: period.end } },
      select,
    }),
    prisma.category.findMany({ where: { userId }, select: { id: true, name: true, monthlyBudget: true } }),
  ]);

  const rows = transactions.map((t) => ({ ...t, amount: t.amount.toNumber() }));
  res.json(
    buildInsights(
      period,
      rows.filter((t) => t.date >= period.start),
      rows.filter((t) => t.date < period.start),
      categories.map((c) => ({ ...c, monthlyBudget: c.monthlyBudget?.toNumber() ?? null }))
    )
  );
});

export default router;
