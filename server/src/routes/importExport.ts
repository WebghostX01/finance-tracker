import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { toCsv } from "../lib/csv.js";
import type { Prisma } from "../generated/prisma/client.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

// Mounted at /transactions, alongside the main transactions router.
const router = Router();
router.use(requireAuth);

export const MAX_IMPORT_ROWS = 1000;

const exportQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), // e.g. 2026-12
  categoryId: z.coerce.number().int().optional(),
});

// EXPORT: the same filters as the list, as a CSV file
router.get("/export", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const query = exportQuery.safeParse(req.query);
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
    orderBy: [{ date: "asc" }, { id: "asc" }],
  });

  const csv = toCsv([
    ["Date", "Type", "Category", "Amount", "Note"],
    ...transactions.map((t) => [
      t.date.toISOString().slice(0, 10),
      t.type === "INCOME" ? "Income" : "Expense",
      t.category.name,
      t.amount.toFixed(2),
      t.note,
    ]),
  ]);

  const filename = `trackr-transactions-${query.data.month ?? "all"}.csv`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send("\uFEFF" + csv); // byte order mark, so Excel reads the file as UTF-8
});

// IMPORT: rows already mapped by the client into Trackr's shape
const isRealDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
};

const rowSchema = z.object({
  date: z
    .string({ error: "Date is missing" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date doesn't match the chosen date format")
    .refine(isRealDate, "Date isn't a real calendar date"),
  amount: z
    .number({ error: "Amount is missing or not a number" })
    .positive("Amount must be more than 0")
    .max(9_999_999_999.99, "Amount is too large"),
  type: z.enum(["INCOME", "EXPENSE"], { error: "Type must be income or expense" }),
  category: z
    .string({ error: "Category is missing" })
    .trim()
    .min(1, "Category is missing")
    .max(40, "Category name is longer than 40 characters"),
  note: z.string().trim().max(200, "Note is longer than 200 characters").optional(),
});
type ImportRow = z.infer<typeof rowSchema>;

const importBody = z.object({
  rows: z
    .array(z.unknown())
    .min(1, "The file has no rows")
    .max(MAX_IMPORT_ROWS, `A file can have at most ${MAX_IMPORT_ROWS} rows`),
  dryRun: z.boolean().default(false),
});

type RowResult = { row: number; status: "new" | "duplicate" | "error"; message?: string };

// what makes two transactions "the same" for duplicate detection
const duplicateKey = (date: string, amount: string, type: string, note: string | null | undefined) =>
  `${date}|${amount}|${type}|${(note ?? "").trim().toLowerCase()}`;

router.post("/import", async (req, res) => {
  const userId = (req as AuthRequest).userId!;
  const body = importBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid import" });
    return;
  }
  const { rows: rawRows, dryRun } = body.data;

  // 1. validate every row on its own, so each error can be reported with its row number
  const results: RowResult[] = [];
  const valid: { index: number; row: ImportRow }[] = [];
  rawRows.forEach((raw, i) => {
    const parsed = rowSchema.safeParse(raw);
    if (parsed.success) {
      valid.push({ index: i, row: parsed.data });
      results[i] = { row: i + 1, status: "new" };
    } else {
      results[i] = { row: i + 1, status: "error", message: parsed.error.issues[0]?.message ?? "Invalid row" };
    }
  });

  // 2. duplicates: against the user's existing transactions in the same date range, and earlier rows in the file
  const seen = new Map<string, number>(); // key -> row number
  if (valid.length > 0) {
    const dates = valid.map((v) => v.row.date).sort();
    const existing = await prisma.transaction.findMany({
      where: {
        userId,
        date: { gte: new Date(`${dates[0]}T00:00:00Z`), lte: new Date(`${dates.at(-1)}T00:00:00Z`) },
      },
      select: { date: true, amount: true, type: true, note: true },
    });
    for (const t of existing) {
      seen.set(duplicateKey(t.date.toISOString().slice(0, 10), t.amount.toFixed(2), t.type, t.note), 0);
    }
  }

  const toCreate: ImportRow[] = [];
  for (const { index, row } of valid) {
    const key = duplicateKey(row.date, row.amount.toFixed(2), row.type, row.note);
    const firstSeen = seen.get(key);
    if (firstSeen === undefined) {
      seen.set(key, index + 1);
      toCreate.push(row);
    } else {
      results[index] = {
        row: index + 1,
        status: "duplicate",
        message: firstSeen === 0 ? "Already in your transactions" : `Same as row ${firstSeen}`,
      };
    }
  }

  // 3. categories: match existing ones ignoring case; the rest will be created
  const categories = await prisma.category.findMany({ where: { userId } });
  const categoryIds = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const newCategories = new Map<string, string>(); // lower-case -> name as first written
  for (const row of toCreate) {
    const lower = row.category.toLowerCase();
    if (!categoryIds.has(lower) && !newCategories.has(lower)) newCategories.set(lower, row.category);
  }

  const summary = {
    new: toCreate.length,
    duplicate: results.filter((r) => r.status === "duplicate").length,
    error: results.filter((r) => r.status === "error").length,
  };
  const report = { dryRun, summary, rows: results, newCategories: [...newCategories.values()] };

  if (dryRun) {
    res.json(report);
    return;
  }
  // a real import is all or nothing: any invalid row and nothing is saved
  if (summary.error > 0) {
    res.status(400).json({ ...report, error: "Some rows have errors. Fix or remove them, then import again." });
    return;
  }

  await prisma.$transaction(async (tx) => {
    for (const [lower, name] of newCategories) {
      const created = await tx.category.create({ data: { name, userId } });
      categoryIds.set(lower, created.id);
    }
    await tx.transaction.createMany({
      data: toCreate.map((row) => ({
        userId,
        categoryId: categoryIds.get(row.category.toLowerCase())!,
        date: new Date(`${row.date}T00:00:00Z`),
        amount: row.amount,
        type: row.type,
        note: row.note ? row.note : null,
      })),
    });
  });

  res.status(201).json({ ...report, created: toCreate.length });
});

export default router;
