import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { GoalEntry, SavingsGoal } from "../generated/prisma/client.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";
import { goalProgress, toKobo } from "../lib/goals.js";
import { todayUtc, utcDay } from "../lib/recurring.js";

const router = Router();
router.use(requireAuth);

export const MAX_GOALS = 20;
const MAX_AMOUNT = 9_999_999_999.99;

const notInPast = (d: Date) => d >= todayUtc();
const goalFields = {
  name: z.string().trim().min(1, "Give the goal a name").max(60, "Keep the name under 60 characters"),
  targetAmount: z.number().positive("The target must be more than 0").max(MAX_AMOUNT, "That target is too large"),
  targetDate: z.coerce.date().transform(utcDay).refine(notInPast, "The target date can't be in the past").nullable(),
};
const createSchema = z.object({ ...goalFields, targetDate: goalFields.targetDate.optional() });
const updateSchema = z.object(goalFields).partial();

const entrySchema = z.object({
  // positive adds money, negative withdraws it
  amount: z
    .number()
    .refine((n) => n !== 0, "Enter an amount")
    .refine((n) => Math.abs(n) <= MAX_AMOUNT, "That amount is too large"),
  date: z.coerce
    .date()
    .transform(utcDay)
    .refine((d) => d <= todayUtc(), "The date can't be in the future")
    .optional(),
  note: z.string().trim().max(200, "Keep the note under 200 characters").optional(),
});

function badRequest(error: z.ZodError, fallback: string) {
  return { error: error.issues[0]?.message ?? fallback };
}

type GoalWithEntries = SavingsGoal & { entries: Pick<GoalEntry, "amount" | "date">[] };

function toResponse(goal: GoalWithEntries) {
  const { entries, ...rest } = goal;
  return { ...rest, ...goalProgress(goal, entries) };
}

const withEntries = { entries: { select: { amount: true, date: true } } } as const;

async function findOwnGoal(id: number, userId: number) {
  return Number.isInteger(id) ? prisma.savingsGoal.findFirst({ where: { id, userId }, include: withEntries }) : null;
}

const savedKobo = (goal: GoalWithEntries) => goal.entries.reduce((sum, e) => sum + toKobo(e.amount), 0);
const naira = (kobo: number) => (kobo / 100).toLocaleString("en-NG", { style: "currency", currency: "NGN" });

// LIST: oldest first, so goals keep their place
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const goals = await prisma.savingsGoal.findMany({ where: { userId }, include: withEntries, orderBy: { id: "asc" } });
  res.json(goals.map(toResponse));
});

router.post("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(badRequest(parsed.error, "Invalid goal"));
    return;
  }
  if ((await prisma.savingsGoal.count({ where: { userId } })) >= MAX_GOALS) {
    res.status(400).json({ error: `You can have up to ${MAX_GOALS} goals` });
    return;
  }
  const goal = await prisma.savingsGoal.create({
    data: { ...parsed.data, targetDate: parsed.data.targetDate ?? null, userId },
    include: withEntries,
  });
  res.status(201).json(toResponse(goal));
});

router.patch("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const goal = await findOwnGoal(Number(req.params.id), userId);
  if (!goal) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(badRequest(parsed.error, "Invalid goal"));
    return;
  }
  const { name, targetAmount, targetDate } = parsed.data;
  const updated = await prisma.savingsGoal.update({
    where: { id: goal.id },
    data: {
      ...(name !== undefined && { name }),
      ...(targetAmount !== undefined && { targetAmount }),
      ...(targetDate !== undefined && { targetDate }),
    },
    include: withEntries,
  });
  res.json(toResponse(updated));
});

// deleting a goal deletes its history with it (the database cascades)
router.delete("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const goal = await findOwnGoal(Number(req.params.id), userId);
  if (!goal) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  await prisma.savingsGoal.delete({ where: { id: goal.id } });
  res.status(204).send();
});

// HISTORY: newest first
router.get("/:id/entries", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const goal = await findOwnGoal(Number(req.params.id), userId);
  if (!goal) {
    res.status(404).json({ error: "Goal not found" });
    return;
  }
  const entries = await prisma.goalEntry.findMany({
    where: { goalId: goal.id },
    orderBy: [{ date: "desc" }, { id: "desc" }],
  });
  res.json(entries);
});

// ADD MONEY (positive amount) or WITHDRAW (negative). Answers with the updated goal, and whether
// this entry is the one that reached it, so the app can celebrate.
router.post("/:id/entries", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = entrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(badRequest(parsed.error, "Invalid amount"));
    return;
  }

  // in one transaction, so two withdrawals at once can't both pass the balance check
  const result = await prisma.$transaction(async (tx) => {
    const id = Number(req.params.id);
    // lock the goal first, then read its balance: a second request waits here until this one
    // commits, so it sees the new balance instead of a stale one
    const locked = Number.isInteger(id)
      ? await tx.$queryRaw<{ id: number }[]>`SELECT id FROM "SavingsGoal" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`
      : [];
    if (locked.length === 0) return { status: 404, body: { error: "Goal not found" } } as const;
    const goal = await tx.savingsGoal.findUniqueOrThrow({ where: { id }, include: withEntries });

    const before = savedKobo(goal);
    const change = toKobo(parsed.data.amount);
    if (before + change < 0) {
      return { status: 400, body: { error: `You can't withdraw more than the ${naira(before)} saved` } } as const;
    }
    await tx.goalEntry.create({
      data: { goalId: goal.id, amount: parsed.data.amount, date: parsed.data.date ?? todayUtc(), note: parsed.data.note || null },
    });
    const updated = await tx.savingsGoal.findUniqueOrThrow({ where: { id: goal.id }, include: withEntries });
    const target = toKobo(goal.targetAmount);
    return { status: 201, body: { goal: toResponse(updated), reachedNow: before < target && before + change >= target } } as const;
  });
  res.status(result.status).json(result.body);
});

// REMOVE AN ENTRY (to fix a mistake), unless that would leave the goal below zero
router.delete("/:id/entries/:entryId", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const goal = await findOwnGoal(Number(req.params.id), userId);
  const entryId = Number(req.params.entryId);
  const entry =
    goal && Number.isInteger(entryId) ? await prisma.goalEntry.findFirst({ where: { id: entryId, goalId: goal.id } }) : null;
  if (!goal || !entry) {
    res.status(404).json({ error: "Entry not found" });
    return;
  }
  if (savedKobo(goal) - toKobo(entry.amount) < 0) {
    res.status(400).json({ error: "Removing this would leave the goal below zero. Remove the withdrawal first." });
    return;
  }
  await prisma.goalEntry.delete({ where: { id: entry.id } });
  res.status(204).send();
});

export default router;
