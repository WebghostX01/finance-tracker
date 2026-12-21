// Monthly spending insights, worked out with plain rules (no AI, no outside service).
// The server returns facts as data, ranked by importance; the web app words them, so amounts
// follow the user's currency setting.

export type InsightTx = { type: "INCOME" | "EXPENSE"; amount: number; date: Date; categoryId: number; note: string | null };
export type InsightCategory = { id: number; name: string; monthlyBudget: number | null };

type Tone = "good" | "warning" | "neutral";
export type Insight =
  | { kind: "budget_over"; tone: "warning"; category: string; budget: number; spent: number }
  | { kind: "budget_pace"; tone: "warning"; category: string; budget: number; spent: number; overOn: string }
  | { kind: "pace"; tone: Tone; direction: "up" | "down" | "same"; percent: number; current: number; previous: number }
  | { kind: "category_change"; tone: Tone; category: string; current: number; previous: number; percent: number | null }
  | { kind: "savings_rate"; tone: Tone; rate: number; previousRate: number | null }
  | { kind: "top_share"; tone: "neutral"; category: string; percent: number; total: number }
  | { kind: "largest_expense"; tone: "neutral"; category: string; amount: number; date: string; note: string | null };

export type InsightsResult = {
  month: string; // YYYY-MM the insights describe
  comparedWith: string; // the month before it
  period: "month_to_date" | "full_month";
  days: number; // how many days of each month are compared
  insights: Insight[];
};

// Fewer days than this into a month, there's too little to say: review last month instead.
export const EARLY_MONTH_DAYS = 3;
const MAX_INSIGHTS = 5;

const daysIn = (year: number, monthIndex: number) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
const monthKey = (year: number, monthIndex: number) => new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 7);
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (txs: InsightTx[]) => round2(txs.reduce((s, t) => s + t.amount, 0));

// Which month to describe, and how many days of it (and of the month before) to compare.
// No month asked for: this month so far, or last month in full during the first days of a month.
export function insightsPeriod(now: Date, month?: string) {
  const thisMonth = now.toISOString().slice(0, 7);
  let year: number;
  let monthIndex: number;
  if (month) {
    year = Number(month.slice(0, 4));
    monthIndex = Number(month.slice(5, 7)) - 1;
  } else if (now.getUTCDate() <= EARLY_MONTH_DAYS) {
    year = now.getUTCFullYear();
    monthIndex = now.getUTCMonth() - 1; // Date.UTC rolls -1 back to December
  } else {
    year = now.getUTCFullYear();
    monthIndex = now.getUTCMonth();
  }
  const start = new Date(Date.UTC(year, monthIndex, 1));
  const key = start.toISOString().slice(0, 7);
  const current = key === thisMonth;
  const days = current ? now.getUTCDate() : daysIn(start.getUTCFullYear(), start.getUTCMonth());
  return {
    month: key,
    comparedWith: monthKey(start.getUTCFullYear(), start.getUTCMonth() - 1),
    start,
    previousStart: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1)),
    end: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)),
    period: (current ? "month_to_date" : "full_month") as InsightsResult["period"],
    days,
    future: key > thisMonth,
  };
}

// current: the month's transactions (all of them so far); previous: the month before's
export function buildInsights(
  period: ReturnType<typeof insightsPeriod>,
  current: InsightTx[],
  previous: InsightTx[],
  categories: InsightCategory[]
): InsightsResult {
  const base = { month: period.month, comparedWith: period.comparedWith, period: period.period, days: period.days };
  if (period.future) return { ...base, insights: [] };

  const names = new Map(categories.map((c) => [c.id, c.name]));
  const name = (id: number) => names.get(id) ?? "Unknown";

  // compare like with like: the first `days` days of each month (all of last month when it's shorter)
  const inFirstDays = (t: InsightTx) => t.date.getUTCDate() <= period.days;
  const cur = current.filter(inFirstDays);
  const prev = previous.filter(inFirstDays);
  const curExpenses = cur.filter((t) => t.type === "EXPENSE");
  const prevExpenses = prev.filter((t) => t.type === "EXPENSE");
  const spent = sum(curExpenses);
  const spentBefore = sum(prevExpenses);

  const ranked: { score: number; insight: Insight }[] = [];
  const add = (score: number, insight: Insight) => ranked.push({ score, insight });

  // 1. budgets: already over, or on course to go over before the month ends
  const monthDays = daysIn(period.start.getUTCFullYear(), period.start.getUTCMonth());
  for (const c of categories) {
    if (c.monthlyBudget === null) continue;
    const used = sum(current.filter((t) => t.type === "EXPENSE" && t.categoryId === c.id));
    if (used <= 0) continue;
    if (used >= c.monthlyBudget) {
      add(100 + used / c.monthlyBudget, { kind: "budget_over", tone: "warning", category: c.name, budget: c.monthlyBudget, spent: used });
    } else if (period.period === "month_to_date") {
      const perDay = used / period.days;
      const overDay = Math.ceil(c.monthlyBudget / perDay); // the day spending at this rate reaches the budget
      if (overDay <= monthDays) {
        const overOn = new Date(Date.UTC(period.start.getUTCFullYear(), period.start.getUTCMonth(), overDay));
        add(90 - overDay / 100, {
          kind: "budget_pace",
          tone: "warning",
          category: c.name,
          budget: c.monthlyBudget,
          spent: used,
          overOn: overOn.toISOString().slice(0, 10),
        });
      }
    }
  }

  // 2. overall spending against the same days last month
  if (spentBefore > 0 && spent > 0) {
    const percent = Math.round(((spent - spentBefore) / spentBefore) * 100);
    const direction = Math.abs(percent) < 5 ? "same" : percent > 0 ? "up" : "down";
    add(Math.abs(percent) >= 10 ? 70 : 30, {
      kind: "pace",
      tone: direction === "down" ? "good" : percent >= 10 ? "warning" : "neutral",
      direction,
      percent: Math.abs(percent),
      current: spent,
      previous: spentBefore,
    });
  }

  // 3. the category whose spending moved the most (and meaningfully: 20%+, or new this month)
  if (spentBefore > 0) {
    const ids = new Set([...curExpenses, ...prevExpenses].map((t) => t.categoryId));
    let best: { id: number; now: number; before: number } | null = null;
    for (const id of ids) {
      const now = sum(curExpenses.filter((t) => t.categoryId === id));
      const before = sum(prevExpenses.filter((t) => t.categoryId === id));
      const change = Math.abs(now - before);
      const meaningful = before === 0 || change / before >= 0.2;
      // small amounts don't count: at least 5% of the bigger month's spending
      if (!meaningful || change < 0.05 * Math.max(spent, spentBefore)) continue;
      if (!best || change > Math.abs(best.now - best.before)) best = { id, now, before };
    }
    if (best) {
      add(65, {
        kind: "category_change",
        tone: best.now > best.before ? "warning" : "good",
        category: name(best.id),
        current: best.now,
        previous: best.before,
        percent: best.before === 0 ? null : Math.round((Math.abs(best.now - best.before) / best.before) * 100),
      });
    }
  }

  // 4. how much of the income was kept
  const income = sum(cur.filter((t) => t.type === "INCOME"));
  if (income > 0) {
    const rate = Math.round(((income - spent) / income) * 100);
    const incomeBefore = sum(prev.filter((t) => t.type === "INCOME"));
    const previousRate = incomeBefore > 0 ? Math.round(((incomeBefore - spentBefore) / incomeBefore) * 100) : null;
    add(rate < 0 ? 80 : 50, {
      kind: "savings_rate",
      tone: rate < 0 ? "warning" : rate >= 20 ? "good" : "neutral",
      rate,
      previousRate,
    });
  }

  // 5. one category taking a large share of the spending
  const allExpenses = current.filter((t) => t.type === "EXPENSE");
  const total = sum(allExpenses);
  const byCategory = new Map<number, number>();
  for (const t of allExpenses) byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + t.amount);
  if (byCategory.size >= 2) {
    const [topId, topTotal] = [...byCategory].sort((a, b) => b[1] - a[1])[0]!;
    const percent = Math.round((topTotal / total) * 100);
    if (percent >= 30) add(40, { kind: "top_share", tone: "neutral", category: name(topId), percent, total: round2(topTotal) });
  }

  // 6. the single largest expense
  const largest = [...allExpenses].sort((a, b) => b.amount - a.amount || a.date.getTime() - b.date.getTime())[0];
  if (largest) {
    add(20, {
      kind: "largest_expense",
      tone: "neutral",
      category: name(largest.categoryId),
      amount: largest.amount,
      date: largest.date.toISOString().slice(0, 10),
      note: largest.note,
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return { ...base, insights: ranked.slice(0, MAX_INSIGHTS).map((r) => r.insight) };
}
