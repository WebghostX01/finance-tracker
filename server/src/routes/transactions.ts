import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const transactionSchema = z.object({
  amount: z.number().positive(),
  type: z.enum(["INCOME", "EXPENSE"]),
  date: z.coerce.date(),
  note: z.string().max(200).optional(),
  categoryId: z.number().int(),
});

const listQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
  categoryId: z.coerce.number().int().optional(),
});

// LIST (with optional filters)
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = listQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid filters" });
    return;
  }

  const where: Prisma.TransactionWhereInput = { userId };
  if (query.data.categoryId) where.categoryId = query.data.categoryId;
  if (query.data.month) {
    const year = Number(query.data.month.slice(0, 4));
    const month = Number(query.data.month.slice(5, 7));
    where.date = {
      gte: new Date(Date.UTC(year, month - 1, 1)),
      lt: new Date(Date.UTC(year, month, 1)),
    };
  }

  const transactions = await prisma.transaction.findMany({
    where,
    include: { category: true },
    orderBy: { date: "desc" },
  });
  res.json(transactions);
});

// CREATE
router.post("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = transactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid transaction data" });
    return;
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, userId },
  });
  if (!category) {
    res.status(400).json({ error: "Category not found" });
    return;
  }

  const transaction = await prisma.transaction.create({
    data: { ...parsed.data, note: parsed.data.note ?? null, userId },
    include: { category: true },
  });
  res.status(201).json(transaction);
});

// UPDATE
router.put("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const id = Number(req.params.id);
  const parsed = transactionSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }

  const existing = await prisma.transaction.findFirst({ where: { id, userId } });
  if (!existing) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, userId },
  });
  if (!category) {
    res.status(400).json({ error: "Category not found" });
    return;
  }

  const { note, ...data } = parsed.data;
  const updated = await prisma.transaction.update({
    where: { id },
    data: { ...data, ...(note === undefined ? {} : { note }) },
    include: { category: true },
  });
  res.json(updated);
});

// DELETE
router.delete("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const existing = await prisma.transaction.findFirst({ where: { id, userId } });
  if (!existing) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }

  await prisma.transaction.delete({ where: { id } });
  res.status(204).send();
});

export default router;