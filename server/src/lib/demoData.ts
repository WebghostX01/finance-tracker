// The demo account's sample data: about 6 months of realistic transactions, relative to today.
// Rebuilt by the first demo login of each day (see ensureFreshDemo) and by `npm run seed`.
import bcrypt from "bcrypt";
import { prisma } from "./prisma.js";
import { catchUp, utcDay } from "./recurring.js";
import { addMonths } from "./goals.js";
import { DEMO_EMAIL, DEMO_PASSWORD } from "./demo.js";

const MONTHS = 6;

// small deterministic PRNG so the demo data looks the same on every run
let state = 42;
function rand() {
  state = (state * 1664525 + 1013904223) % 2 ** 32;
  return state / 2 ** 32;
}
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));
const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)]!;

type Entry = { category: string; type: "INCOME" | "EXPENSE"; amount: number; day: number; note?: string };

// Recurring rules, started at the beginning of the demo period. Their transactions are created by
// the same catch-up code the API runs, so the demo exercises the real path.
const recurringRules: Entry[] = [
  { category: "Salary", type: "INCOME", amount: 450_000, day: 1, note: "Monthly salary" },
  { category: "Rent", type: "EXPENSE", amount: 120_000, day: 1, note: "Apartment rent" },
  { category: "Data & Airtime", type: "EXPENSE", amount: 8_000, day: 3, note: "Monthly data bundle" },
];

// the rest of a typical month
function monthEntries(): Entry[] {
  const entries: Entry[] = [
    { category: "Utilities", type: "EXPENSE", amount: between(12_000, 22_000), day: 5, note: "Electricity token" },
  ];

  if (rand() < 0.6) {
    entries.push({
      category: "Freelance",
      type: "INCOME",
      amount: between(5, 15) * 10_000,
      day: between(8, 20),
      note: pick(["Website project", "Logo design", "Landing page fix", "Consulting call"]),
    });
  }

  for (let week = 0; week < 4; week++) {
    entries.push({
      category: "Food & Groceries",
      type: "EXPENSE",
      amount: between(8_000, 25_000),
      day: week * 7 + between(1, 6),
      note: pick(["Weekly groceries", "Market run", "Supermarket", "Lunch with team"]),
    });
  }

  for (let i = 0; i < between(6, 10); i++) {
    entries.push({
      category: "Transport",
      type: "EXPENSE",
      amount: between(15, 60) * 100,
      day: between(1, 28),
      note: pick(["Uber to work", "Bolt ride", "Fuel", "Bus fare"]),
    });
  }

  for (let i = 0; i < between(1, 3); i++) {
    entries.push({
      category: "Entertainment",
      type: "EXPENSE",
      amount: between(5, 30) * 1_000,
      day: between(1, 28),
      note: pick(["Cinema", "Netflix", "Spotify", "Dinner out", "Concert ticket"]),
    });
  }

  if (rand() < 0.5) {
    entries.push({
      category: "Shopping",
      type: "EXPENSE",
      amount: between(15, 80) * 1_000,
      day: between(1, 28),
      note: pick(["New shoes", "Clothes", "Headphones", "Home items"]),
    });
  }

  if (rand() < 0.3) {
    entries.push({
      category: "Health",
      type: "EXPENSE",
      amount: between(5, 40) * 1_000,
      day: between(1, 28),
      note: pick(["Pharmacy", "Clinic visit", "Gym membership"]),
    });
  }

  return entries;
}

async function rebuild(now: Date) {
  // remove the old demo data (transactions first: categories can't be deleted while in use)
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (existing) {
    await prisma.$transaction([
      prisma.transaction.deleteMany({ where: { userId: existing.id } }),
      prisma.recurringTransaction.deleteMany({ where: { userId: existing.id } }),
      prisma.category.deleteMany({ where: { userId: existing.id } }),
      prisma.user.delete({ where: { id: existing.id } }),
    ]);
  }

  const user = await prisma.user.create({
    // createdAt doubles as "last rebuilt", which ensureFreshDemo checks
    data: { email: DEMO_EMAIL, name: "Demo", passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10), createdAt: now },
  });

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const categoryIds = new Map<string, number>();
  const rows = [];

  async function categoryFor(name: string) {
    let id = categoryIds.get(name);
    if (id === undefined) {
      id = (await prisma.category.create({ data: { name, userId: user.id } })).id;
      categoryIds.set(name, id);
    }
    return id;
  }

  for (const rule of recurringRules) {
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS - 1), rule.day));
    await prisma.recurringTransaction.create({
      data: {
        userId: user.id,
        categoryId: await categoryFor(rule.category),
        type: rule.type,
        amount: rule.amount,
        note: rule.note ?? null,
        frequency: "MONTHLY",
        startDate,
        nextDate: startDate,
      },
    });
  }

  for (let monthsAgo = MONTHS - 1; monthsAgo >= 0; monthsAgo--) {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() - monthsAgo; // Date.UTC handles negative months

    for (const entry of monthEntries()) {
      const date = new Date(Date.UTC(year, month, entry.day));
      if (date.getTime() > today) continue; // nothing in the future

      rows.push({
        userId: user.id,
        categoryId: await categoryFor(entry.category),
        type: entry.type,
        amount: entry.amount,
        date,
        note: entry.note ?? null,
      });
    }
  }

  await prisma.transaction.createMany({ data: rows });
  await catchUp(user.id, utcDay(now)); // creates the recurring rules' transactions up to today
  const total = await prisma.transaction.count({ where: { userId: user.id } });

  // Savings goals with a few months of history, so the demo shows a projection: the laptop is on
  // track, the emergency fund behind (it would take far longer than its 6 months at this pace).
  const day = utcDay(now);
  const savings: { name: string; target: number; months: number; monthly: number; start: number }[] = [
    { name: "New laptop", target: 600_000, months: 7, monthly: 60_000, start: 0 },
    { name: "Emergency fund", target: 1_200_000, months: 6, monthly: 50_000, start: 100_000 },
  ];
  for (const g of savings) {
    const entries = [];
    if (g.start > 0) entries.push({ amount: g.start, date: addMonths(day, -5), note: "Opening balance" });
    for (let monthsAgo = 3; monthsAgo >= 0; monthsAgo--) {
      const date = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - monthsAgo, 2)); // after payday
      if (date <= day) entries.push({ amount: g.monthly, date, note: "From salary" });
    }
    await prisma.savingsGoal.create({
      data: {
        userId: user.id,
        name: g.name,
        targetAmount: g.target,
        targetDate: addMonths(day, g.months),
        createdAt: addMonths(day, -5),
        entries: { create: entries },
      },
    });
  }

  // Budgets, sized from this month's actual spending so the demo always shows every state:
  // Food on track, Transport close to its limit, Entertainment over.
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const budgetTargets: [string, number, number][] = [
    // category, share of the budget spent so far, budget to use if nothing was spent yet
    ["Food & Groceries", 0.55, 80_000],
    ["Transport", 0.9, 30_000],
    ["Entertainment", 1.15, 20_000],
  ];
  for (const [name, share, fallback] of budgetTargets) {
    const categoryId = categoryIds.get(name);
    if (categoryId === undefined) continue;
    const spent = rows
      .filter((r) => r.categoryId === categoryId && r.date >= monthStart)
      .reduce((sum, r) => sum + r.amount, 0);
    const budget = spent > 0 ? Math.max(500, Math.round(spent / share / 500) * 500) : fallback;
    await prisma.category.update({ where: { id: categoryId }, data: { monthlyBudget: budget } });
  }

  return { transactions: total, categories: categoryIds.size, recurringRules: recurringRules.length, budgets: budgetTargets.length };
}


/** Wipes the demo account and builds it again with fresh sample data. */
export async function resetDemoAccount(now = new Date()) {
  state = 42; // the same sample data every time
  return rebuild(now);
}

// The calendar day in Lagos (UTC+1), e.g. "2026-12-20": the demo resets at midnight there.
export const lagosDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);

// One reset at a time: a second demo login arriving mid-reset waits, then finds fresh data. This
// lock lives in memory, which suits one server (like the rate limits); several would need a
// database lock instead.
let running: Promise<unknown> = Promise.resolve();

/**
 * Rebuilds the demo account if it was last built before today's midnight in Lagos (or doesn't
 * exist). The account's createdAt is when it was last built, since a reset recreates it.
 * Returns whether it reset.
 */
export function ensureFreshDemo(now = new Date()): Promise<boolean> {
  const job = running.then(async () => {
    const demo = await prisma.user.findUnique({ where: { email: DEMO_EMAIL }, select: { createdAt: true } });
    if (demo && lagosDay(demo.createdAt) === lagosDay(now)) return false;
    await resetDemoAccount(now);
    return true;
  });
  running = job.catch(() => undefined); // a failed reset mustn't block the next one
  return job;
}
