import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const name = z.string().trim().min(1).max(40);
const categorySchema = z.object({ name });

// another of the user's categories with this name, ignoring case ("food" and "Food" are the same)
function findByName(userId: number, categoryName: string, exceptId?: number) {
  return prisma.category.findFirst({
    where: {
      userId,
      name: { equals: categoryName, mode: "insensitive" },
      ...(exceptId === undefined ? {} : { id: { not: exceptId } }),
    },
  });
}

// LIST, with how many transactions and recurring rules use each category
router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    include: { _count: { select: { transactions: true, recurring: true } } },
  });
  res.json(
    categories.map(({ _count, ...c }) => ({
      ...c,
      transactionCount: _count.transactions,
      recurringCount: _count.recurring,
    }))
  );
});

router.post("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Category name is required" });
    return;
  }

  const existing = await findByName(userId, parsed.data.name);
  if (existing) {
    res.status(409).json({ error: `You already have a category called ${existing.name}` });
    return;
  }

  const category = await prisma.category.create({
    data: { name: parsed.data.name, userId },
  });
  res.status(201).json(category);
});

const updateSchema = z
  .object({
    name: name.optional(),
    // a positive monthly limit, or null to remove the budget
    monthlyBudget: z.number().positive().max(9_999_999_999.99).nullable().optional(),
  })
  .refine((u) => u.name !== undefined || u.monthlyBudget !== undefined);

// UPDATE: rename, and/or set or clear the monthly budget
router.patch("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const id = Number(req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({
      error: "Send a name of 1 to 40 characters, and/or a budget that is a positive amount (or null to remove it)",
    });
    return;
  }

  const existing = await prisma.category.findFirst({ where: { id, userId } });
  if (!existing) {
    res.status(404).json({ error: "Category not found" });
    return;
  }

  if (parsed.data.name !== undefined) {
    const clash = await findByName(userId, parsed.data.name, id); // renaming "food" to "Food" is fine
    if (clash) {
      res.status(409).json({ error: `You already have a category called ${clash.name}` });
      return;
    }
  }

  const { name: newName, monthlyBudget } = parsed.data;
  const category = await prisma.category.update({
    where: { id },
    data: {
      ...(newName === undefined ? {} : { name: newName }),
      ...(monthlyBudget === undefined ? {} : { monthlyBudget }),
    },
  });
  res.json(category);
});

const deleteQuery = z.object({ moveTo: z.coerce.number().int().optional() });

// DELETE. A category still in use needs ?moveTo=<id>: its transactions and recurring rules
// move to that category first, all in one database transaction (this is also how to merge two).
router.delete("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const id = Number(req.params.id);
  const query = deleteQuery.safeParse(req.query);
  if (!Number.isInteger(id) || !query.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }

  const category = await prisma.category.findFirst({
    where: { id, userId },
    include: { _count: { select: { transactions: true, recurring: true } } },
  });
  if (!category) {
    res.status(404).json({ error: "Category not found" });
    return;
  }

  const { transactions, recurring } = category._count;
  const moveTo = query.data.moveTo;

  if (moveTo === undefined) {
    if (transactions > 0 || recurring > 0) {
      res.status(409).json({
        error: "This category is still in use. Choose a category to move its transactions to.",
        transactionCount: transactions,
        recurringCount: recurring,
      });
      return;
    }
    await prisma.category.delete({ where: { id } });
    res.status(204).send();
    return;
  }

  if (moveTo === id) {
    res.status(400).json({ error: "Choose a different category to move them to" });
    return;
  }
  const target = await prisma.category.findFirst({ where: { id: moveTo, userId } });
  if (!target) {
    res.status(400).json({ error: "Category to move to not found" });
    return;
  }

  await prisma.$transaction([
    prisma.transaction.updateMany({ where: { categoryId: id, userId }, data: { categoryId: moveTo } }),
    prisma.recurringTransaction.updateMany({ where: { categoryId: id, userId }, data: { categoryId: moveTo } }),
    prisma.category.delete({ where: { id } }),
  ]);
  res.status(204).send();
});

export default router;
