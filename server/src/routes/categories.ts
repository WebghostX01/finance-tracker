import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

const categorySchema = z.object({ name: z.string().trim().min(1).max(40) });

router.get("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
  });
  res.json(categories);
});

router.post("/", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Category name is required" });
    return;
  }

  const existing = await prisma.category.findFirst({
    where: { userId, name: parsed.data.name },
  });
  if (existing) {
    res.status(409).json({ error: "Category already exists" });
    return;
  }

  const category = await prisma.category.create({
    data: { name: parsed.data.name, userId },
  });
  res.status(201).json(category);
});

const updateSchema = z.object({
  // a positive monthly limit, or null to remove the budget
  monthlyBudget: z.number().positive().max(9_999_999_999.99).nullable(),
});

// UPDATE (currently: set or clear the monthly budget)
router.patch("/:id", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const id = Number(req.params.id);
  const parsed = updateSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: "Budget must be a positive amount, or null to remove it" });
    return;
  }

  const existing = await prisma.category.findFirst({ where: { id, userId } });
  if (!existing) {
    res.status(404).json({ error: "Category not found" });
    return;
  }

  const category = await prisma.category.update({
    where: { id },
    data: { monthlyBudget: parsed.data.monthlyBudget },
  });
  res.json(category);
});

export default router;