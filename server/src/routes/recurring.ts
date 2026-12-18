import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { RecurringTransaction, Category } from "../generated/prisma/client.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";
import { addDays, catchUp, catchUpRecurring, nextOccurrence, todayUtc, utcDay } from "../lib/recurring.js";

const router = Router();
router.use(requireAuth);
router.use(catchUpRecurring); // so the list always shows the next date still to come

const ruleSchema = z
  .object({
    amount: z.number().positive(),
    type: z.enum(["INCOME", "EXPENSE"]),
    note: z.string().max(200).optional(),
    categoryId: z.number().int(),
    frequency: z.enum(["WEEKLY", "MONTHLY", "YEARLY"]),
    startDate: z.coerce.date().transform(utcDay),
    endDate: z.coerce.date().transform(utcDay).nullable().optional(),
  })
  .refine((r) => !r.endDate || r.endDate >= r.startDate, { message: "The end date can't be before the start date" });

type RuleWithCategory = RecurringTransaction & { category: Category };

function toResponse(rule: RuleWithCategory) {
  return {
    ...rule,
    status: rule.paused ? "paused" : rule.nextDate ? "active" : "ended",
  };
}

function badRequest(error: z.ZodError) {
  const custom = error.issues.find((i) => i.code === "custom");
  return { error: custom?.message ?? "Invalid recurring transaction" };
}

async function findOwnRule(id: number, userId: number) {
  return Number.isInteger(id) ? prisma.recurringTransaction.findFirst({ where: { id, userId } }) : null;
}

async function ownsCategory(categoryId: number, userId: number) {
  return (await prisma.category.count({ where: { id: categoryId, userId } })) > 0;
}

// LIST: active rules first, soonest first
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const rules = await prisma.recurringTransaction.findMany({
    where: { userId },
    include: { category: true },
    orderBy: [{ paused: "asc" }, { nextDate: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });
  res.json(rules.map(toResponse));
});

// CREATE: occurrences from the start date up to today are created straight away
router.post("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(badRequest(parsed.error));
    return;
  }
  if (!(await ownsCategory(parsed.data.categoryId, userId))) {
    res.status(400).json({ error: "Category not found" });
    return;
  }

  const { note, endDate, ...data } = parsed.data;
  const rule = await prisma.recurringTransaction.create({
    data: {
      ...data,
      note: note?.trim() || null,
      endDate: endDate ?? null,
      nextDate: data.startDate,
      userId,
    },
  });
  await catchUp(userId);

  const created = await prisma.recurringTransaction.findUniqueOrThrow({
    where: { id: rule.id },
    include: { category: true },
  });
  res.status(201).json(toResponse(created));
});

// UPDATE: changes apply from tomorrow; transactions already created stay as they were
router.put("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(badRequest(parsed.error));
    return;
  }
  const existing = await findOwnRule(Number(req.params.id), userId);
  if (!existing) {
    res.status(404).json({ error: "Recurring transaction not found" });
    return;
  }
  if (!(await ownsCategory(parsed.data.categoryId, userId))) {
    res.status(400).json({ error: "Category not found" });
    return;
  }

  // anything due up to today happens under the old rule first
  await catchUp(userId);

  const { note, endDate, ...data } = parsed.data;
  const schedule = { ...data, endDate: endDate ?? null };
  const tomorrow = addDays(todayUtc(), 1);
  const from = schedule.startDate > tomorrow ? schedule.startDate : tomorrow;

  const updated = await prisma.recurringTransaction.update({
    where: { id: existing.id },
    data: { ...schedule, note: note?.trim() || null, nextDate: nextOccurrence(schedule, from) },
    include: { category: true },
  });
  res.json(toResponse(updated));
});

// PAUSE / RESUME. Resuming continues from today; occurrences missed while paused aren't created.
router.patch("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = z.object({ paused: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Send { paused: true } or { paused: false }" });
    return;
  }
  const existing = await findOwnRule(Number(req.params.id), userId);
  if (!existing) {
    res.status(404).json({ error: "Recurring transaction not found" });
    return;
  }

  if (parsed.data.paused) {
    await catchUp(userId); // occurrences due before the pause still happen
    await prisma.recurringTransaction.update({ where: { id: existing.id }, data: { paused: true } });
  } else if (existing.paused) {
    await prisma.recurringTransaction.update({
      where: { id: existing.id },
      data: { paused: false, nextDate: nextOccurrence(existing, todayUtc()) },
    });
    await catchUp(userId); // today's occurrence, if there is one
  }

  const rule = await prisma.recurringTransaction.findUniqueOrThrow({
    where: { id: existing.id },
    include: { category: true },
  });
  res.json(toResponse(rule));
});

// DELETE: stops future occurrences; past transactions are kept, unlinked from the rule
router.delete("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const existing = await findOwnRule(Number(req.params.id), userId);
  if (!existing) {
    res.status(404).json({ error: "Recurring transaction not found" });
    return;
  }
  await prisma.recurringTransaction.delete({ where: { id: existing.id } });
  res.status(204).send();
});

export default router;
