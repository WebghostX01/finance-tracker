// Savings goal maths: how much is saved, the recent pace, when the goal will be reached at that
// pace, how much a month would hit the target date, and a status. Pure functions, so the tests
// can check them for any "today".
import { utcDay } from "./recurring.js";

export type GoalStatus = "reached" | "on_track" | "behind" | "overdue" | "open";

export const PACE_MONTHS = 3; // the pace is the average over the last 3 months
const DAYS_PER_MONTH = 365.25 / 12;
const DAY = 86_400_000;

// money in kobo (whole numbers), so sums never pick up floating-point errors
export const toKobo = (amount: { toString(): string } | number) => Math.round(Number(amount.toString()) * 100);
const fromKobo = (kobo: number) => String(kobo / 100);

/** `date` plus a number of calendar months, keeping the day where the month allows (31 Jan + 1 = 28/29 Feb). */
export function addMonths(date: Date, months: number) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), lastDay)));
}

type Entry = { amount: { toString(): string } | number; date: Date };
type Goal = { targetAmount: { toString(): string } | number; targetDate: Date | null };

export function goalProgress(goal: Goal, entries: Entry[], now = new Date()) {
  const today = utcDay(now);
  const target = toKobo(goal.targetAmount);
  const saved = entries.reduce((sum, e) => sum + toKobo(e.amount), 0);
  const remaining = Math.max(0, target - saved);

  // the pace: what went in (minus what came out) over the last 3 months, per month
  const paceStart = addMonths(today, -PACE_MONTHS);
  const recent = entries
    .filter((e) => e.date > paceStart && e.date <= today)
    .reduce((sum, e) => sum + toKobo(e.amount), 0);
  const pace = Math.max(0, Math.round(recent / PACE_MONTHS));

  // at that pace, the month it gets there
  const projectedDate = remaining > 0 && pace > 0 ? addMonths(today, Math.ceil(remaining / pace)) : null;

  // to make the target date: the remaining amount spread over the months left (at least one)
  const deadline = goal.targetDate ? utcDay(goal.targetDate) : null;
  let requiredPerMonth: number | null = null;
  if (deadline && remaining > 0 && deadline >= today) {
    const monthsLeft = Math.max(1, Math.ceil((deadline.getTime() - today.getTime()) / DAY / DAYS_PER_MONTH));
    requiredPerMonth = Math.ceil(remaining / monthsLeft / 100) * 100; // whole naira, rounded up
  }

  let status: GoalStatus;
  if (remaining === 0) status = "reached";
  else if (!deadline) status = "open";
  else if (deadline < today) status = "overdue";
  else if (projectedDate && projectedDate <= deadline) status = "on_track";
  else status = "behind";

  return {
    saved: fromKobo(saved),
    remaining: fromKobo(remaining),
    percent: target > 0 ? Math.min(100, Math.floor((saved / target) * 100)) : 0,
    monthlyPace: fromKobo(pace),
    projectedDate: projectedDate?.toISOString() ?? null,
    requiredPerMonth: requiredPerMonth === null ? null : fromKobo(requiredPerMonth),
    status,
  };
}
