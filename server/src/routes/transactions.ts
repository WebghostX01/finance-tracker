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

export const PAGE_SIZE = 50;

const listQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
  categoryId: z.coerce.number().int().optional(),
  cursor: z.string().max(100).optional(),
});

// A cursor marks the last row of the previous page (its date and id), base64url-encoded so
// clients treat it as opaque. Paging by "after this row" instead of ?page=N means adding or
// deleting a transaction never makes rows repeat or go missing, and the database can seek
// straight to it with the (userId, date) index instead of counting past skipped rows.
const encodeCursor = (t: { date: Date; id: number }) =>
  Buffer.from(`${t.date.toISOString()}_${t.id}`).toString("base64url");

function decodeCursor(cursor: string): { date: Date; id: number } | null {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("_");
  const date = new Date(iso ?? "");
  const n = Number(id);
  if (Number.isNaN(date.getTime()) || !Number.isInteger(n) || n < 1) return null;
  return { date, id: n };
}

// LIST (with optional filters), newest first, a page at a time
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

  let after: Prisma.TransactionWhereInput = {};
  if (query.data.cursor) {
    const c = decodeCursor(query.data.cursor);
    if (!c) {
      res.status(400).json({ error: "Invalid cursor" });
      return;
    }
    // rows that come after the cursor in (date desc, id desc) order
    after = { OR: [{ date: { lt: c.date } }, { date: c.date, id: { lt: c.id } }] };
  }

  const [rows, total, sums] = await Promise.all([
    prisma.transaction.findMany({
      where: { AND: [where, after] },
      include: { category: true },
      orderBy: [{ date: "desc" }, { id: "desc" }], // id breaks ties, so same-day rows keep their order
      take: PAGE_SIZE + 1, // one extra tells us whether there's another page
    }),
    prisma.transaction.count({ where }),
    prisma.transaction.groupBy({ by: ["type"], where, _sum: { amount: true } }),
  ]);

  const items = rows.slice(0, PAGE_SIZE);
  const last = items.at(-1);
  const sumOf = (type: string) => sums.find((s) => s.type === type)?._sum.amount?.toString() ?? "0";
  res.json({
    items,
    nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null,
    total, // totals cover everything the filters match, not just this page
    totals: { income: sumOf("INCOME"), expense: sumOf("EXPENSE") },
  });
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