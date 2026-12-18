import type { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma.js";
import type { Frequency, RecurringTransaction } from "../generated/prisma/client.js";
import type { AuthRequest } from "../middleware/auth.js";

// Recurring rules are turned into real transactions when they come due.
//
// There is no scheduler: Render's free plan sleeps, so a nightly job can't be relied on.
// Instead, catchUpRecurring runs before the routes that read transactions and creates any
// occurrences that have come due since the user's last visit. The unique (recurringId, date)
// constraint means two requests running at once can't create the same occurrence twice.

const DAY = 24 * 60 * 60 * 1000;

// most occurrences one rule creates in one run (a weekly rule started years ago catches up over a few visits)
export const MAX_OCCURRENCES_PER_RUN = 366;

type Schedule = Pick<RecurringTransaction, "frequency" | "startDate" | "endDate">;

// midnight UTC of the given moment's day; all transaction dates are stored this way
export function utcDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export const todayUtc = () => utcDay(new Date());

export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);

// The nth occurrence (0 = the start date). Always counted from the start date, so a rule on
// the 31st lands on 28/29 Feb and is back on the 31st in March, rather than drifting to the 28th.
export function nthOccurrence(start: Date, frequency: Frequency, n: number) {
  if (frequency === "WEEKLY") return addDays(start, n * 7);

  const months = frequency === "MONTHLY" ? n : n * 12;
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + months; // Date.UTC rolls months past December over
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDayOfMonth)));
}

// the first occurrence on or after `from`
export function firstOccurrenceFrom(start: Date, frequency: Frequency, from: Date) {
  if (from <= start) return start;

  let n: number;
  if (frequency === "WEEKLY") {
    n = Math.ceil((from.getTime() - start.getTime()) / (7 * DAY));
  } else {
    // start from an estimate that can't be past `from`, then step forward
    const monthsApart =
      (from.getUTCFullYear() - start.getUTCFullYear()) * 12 + (from.getUTCMonth() - start.getUTCMonth());
    n = frequency === "MONTHLY" ? monthsApart : Math.floor(monthsApart / 12);
  }
  while (nthOccurrence(start, frequency, n) < from) n++;
  return nthOccurrence(start, frequency, n);
}

// the next occurrence on or after `from`, or null if the rule has ended by then
export function nextOccurrence(rule: Schedule, from: Date) {
  const next = firstOccurrenceFrom(rule.startDate, rule.frequency, from);
  return rule.endDate && next > rule.endDate ? null : next;
}

// Create one rule's due occurrences, from its nextDate up to today (or its end date).
async function catchUpRule(rule: RecurringTransaction, today: Date) {
  if (!rule.nextDate) return;

  const dates: Date[] = [];
  let next: Date | null = rule.nextDate;
  while (next && next <= today && dates.length < MAX_OCCURRENCES_PER_RUN) {
    dates.push(next);
    next = nextOccurrence(rule, addDays(next, 1));
  }
  if (dates.length === 0) return;

  await prisma.$transaction([
    prisma.transaction.createMany({
      data: dates.map((date) => ({
        date,
        amount: rule.amount,
        type: rule.type,
        note: rule.note,
        userId: rule.userId,
        categoryId: rule.categoryId,
        recurringId: rule.id,
      })),
      skipDuplicates: true, // another request may have just created some of these
    }),
    // only move nextDate on if nobody else changed it meanwhile (an edit, or another catch-up)
    prisma.recurringTransaction.updateMany({
      where: { id: rule.id, nextDate: rule.nextDate },
      data: { nextDate: next },
    }),
  ]);
}

// Create every due occurrence of the user's active rules.
export async function catchUp(userId: number, today = todayUtc()) {
  const due = await prisma.recurringTransaction.findMany({
    where: { userId, paused: false, nextDate: { lte: today } },
  });
  for (const rule of due) await catchUpRule(rule, today);
}

// Express middleware for routes that read transactions. Runs after requireAuth.
// A failed catch-up is logged rather than failing the request: the page still loads,
// and the next request tries again.
export async function catchUpRecurring(req: Request, _res: Response, next: NextFunction) {
  if (req.method === "GET") {
    try {
      await catchUp((req as AuthRequest).userId!);
    } catch (err) {
      console.error("Recurring catch-up failed", err);
    }
  }
  next();
}
