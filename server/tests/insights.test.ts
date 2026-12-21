import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildInsights, insightsPeriod, type InsightCategory, type InsightTx } from "../src/lib/insights.js";
import { app, as as asUser, createCategory, createTransaction, signUp } from "./helpers.js";

// PATCH, for setting budgets
function as(token: string) {
  return {
    ...asUser(token),
    patch: (url: string, body: object) => request(app).patch(url).set("Authorization", `Bearer ${token}`).send(body),
  };
}

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const tx = (date: string, amount: number, categoryId = 1, type: InsightTx["type"] = "EXPENSE", note: string | null = null): InsightTx => ({
  date: day(date),
  amount,
  categoryId,
  type,
  note,
});
const cats: InsightCategory[] = [
  { id: 1, name: "Food", monthlyBudget: null },
  { id: 2, name: "Rent", monthlyBudget: null },
  { id: 3, name: "Salary", monthlyBudget: null },
];
// the rules on their own, with a fixed "today"
function run(now: string, current: InsightTx[], previous: InsightTx[], categories = cats, month?: string) {
  const period = insightsPeriod(day(now), month);
  return buildInsights(period, current, previous, categories);
}
const kinds = (r: ReturnType<typeof run>) => r.insights.map((i) => i.kind);
const find = <K extends string>(r: ReturnType<typeof run>, kind: K) => r.insights.find((i) => i.kind === kind) as Extract<ReturnType<typeof run>["insights"][number], { kind: K }>;

describe("which month the insights describe", () => {
  it("is this month so far, compared with the same days of last month", () => {
    const p = insightsPeriod(day("2026-12-10"));
    expect(p).toMatchObject({ month: "2026-12", comparedWith: "2026-11", period: "month_to_date", days: 10 });
  });

  it("is last month in full during the first 3 days of a month", () => {
    const p = insightsPeriod(day("2027-01-03"));
    expect(p).toMatchObject({ month: "2026-12", comparedWith: "2026-11", period: "full_month", days: 31 });
    expect(insightsPeriod(day("2027-01-04")).month).toBe("2027-01");
  });

  it("is a whole past month when one is asked for", () => {
    expect(insightsPeriod(day("2026-12-10"), "2026-03")).toMatchObject({ month: "2026-03", comparedWith: "2026-02", period: "full_month", days: 31 });
  });
});

describe("the rules", () => {
  it("compares this month so far with the same days of last month, not all of it", () => {
    // 10 days in: 5,000 spent; last month had 4,000 by the 10th and 20,000 more later on
    const r = run("2026-12-10", [tx("2026-12-05", 5000)], [tx("2026-11-04", 4000), tx("2026-11-25", 20000)]);
    expect(find(r, "pace")).toEqual({ kind: "pace", tone: "warning", direction: "up", percent: 25, current: 5000, previous: 4000 });
  });

  it("calls spending less good news, and a small difference about the same", () => {
    expect(find(run("2026-12-10", [tx("2026-12-05", 3000)], [tx("2026-11-04", 4000)]), "pace")).toMatchObject({ tone: "good", direction: "down", percent: 25 });
    expect(find(run("2026-12-10", [tx("2026-12-05", 4100)], [tx("2026-11-04", 4000)]), "pace")).toMatchObject({ tone: "neutral", direction: "same", percent: 3 });
  });

  it("names the category that moved the most, and ignores small changes", () => {
    const r = run(
      "2026-12-20",
      [tx("2026-12-02", 50000, 2), tx("2026-12-05", 13500, 1)],
      [tx("2026-11-02", 50000, 2), tx("2026-11-05", 10000, 1), tx("2026-11-06", 1000, 3)]
    );
    expect(find(r, "category_change")).toEqual({ kind: "category_change", tone: "warning", category: "Food", current: 13500, previous: 10000, percent: 35 });

    // a 30% change on a tiny amount (under 5% of the month's spending) isn't worth mentioning
    const small = run("2026-12-20", [tx("2026-12-02", 50000, 2), tx("2026-12-05", 1300, 1)], [tx("2026-11-02", 50000, 2), tx("2026-11-05", 1000, 1)]);
    expect(kinds(small)).not.toContain("category_change");
  });

  it("warns about a budget that's already over, and one on course to go over", () => {
    const budgeted = [
      { id: 1, name: "Food", monthlyBudget: 10000 },
      { id: 2, name: "Fun", monthlyBudget: 31000 },
    ];
    // 10 days in: Food 12,000 of 10,000; Fun 15,000 at 1,500 a day reaches 31,000 on day 21
    const r = run("2026-12-10", [tx("2026-12-03", 12000, 1), tx("2026-12-04", 15000, 2)], [], budgeted);
    expect(r.insights[0]).toEqual({ kind: "budget_over", tone: "warning", category: "Food", budget: 10000, spent: 12000 });
    expect(r.insights[1]).toEqual({ kind: "budget_pace", tone: "warning", category: "Fun", budget: 31000, spent: 15000, overOn: "2026-12-21" });
  });

  it("doesn't project budgets for a month that's already over", () => {
    const r = run("2026-12-10", [tx("2026-11-03", 15000, 1)], [], [{ id: 1, name: "Food", monthlyBudget: 31000 }], "2026-11");
    expect(kinds(r)).not.toContain("budget_pace");
  });

  it("reports how much income was kept, and warns when spending beat income", () => {
    const kept = run("2026-12-10", [tx("2026-12-01", 100000, 3, "INCOME"), tx("2026-12-05", 68000)], [tx("2026-11-01", 100000, 3, "INCOME"), tx("2026-11-05", 80000)]);
    expect(find(kept, "savings_rate")).toEqual({ kind: "savings_rate", tone: "good", rate: 32, previousRate: 20 });

    const over = run("2026-12-10", [tx("2026-12-01", 50000, 3, "INCOME"), tx("2026-12-05", 60000)], []);
    expect(find(over, "savings_rate")).toMatchObject({ tone: "warning", rate: -20, previousRate: null });
  });

  it("points out one category taking a large share, and the largest expense", () => {
    const r = run("2026-12-20", [tx("2026-12-02", 46000, 2), tx("2026-12-05", 30000, 1, "EXPENSE", "market"), tx("2026-12-06", 24000, 1)], []);
    expect(find(r, "top_share")).toEqual({ kind: "top_share", tone: "neutral", category: "Food", percent: 54, total: 54000 });
    expect(find(r, "largest_expense")).toEqual({ kind: "largest_expense", tone: "neutral", category: "Rent", amount: 46000, date: "2026-12-02", note: null });
  });

  it("returns at most 5 insights, most important first, and none without data", () => {
    const r = run(
      "2026-12-10",
      [tx("2026-12-01", 100000, 3, "INCOME"), tx("2026-12-02", 60000, 2), tx("2026-12-05", 20000, 1)],
      [tx("2026-11-01", 100000, 3, "INCOME"), tx("2026-11-02", 50000, 2), tx("2026-11-05", 5000, 1)],
      [cats[0]!, { id: 2, name: "Rent", monthlyBudget: 55000 }, cats[2]!]
    );
    expect(kinds(r)).toEqual(["budget_over", "pace", "category_change", "savings_rate", "top_share"]);
    expect(run("2026-12-10", [], []).insights).toEqual([]);
  });
});

describe("GET /insights", () => {
  it("describes a past month from the user's own transactions", async () => {
    const { token } = await signUp("ins@example.com");
    const food = await createCategory(token, "Food");
    const rent = await createCategory(token, "Rent");
    await createTransaction(token, { categoryId: rent.id, amount: 50000, date: "2026-02-01" });
    await createTransaction(token, { categoryId: food.id, amount: 10000, date: "2026-02-10" });
    await createTransaction(token, { categoryId: rent.id, amount: 50000, date: "2026-03-01" });
    await createTransaction(token, { categoryId: food.id, amount: 20000, date: "2026-03-10", note: "party" });
    await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 15000 });

    const res = await as(token).get("/insights?month=2026-03");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ month: "2026-03", comparedWith: "2026-02", period: "full_month", days: 31 });
    expect(res.body.insights[0]).toEqual({ kind: "budget_over", tone: "warning", category: "Food", budget: 15000, spent: 20000 });
    expect(res.body.insights).toContainEqual({ kind: "pace", tone: "warning", direction: "up", percent: 17, current: 70000, previous: 60000 });
    expect(res.body.insights).toContainEqual({ kind: "category_change", tone: "warning", category: "Food", current: 20000, previous: 10000, percent: 100 });
  });

  it("never includes another user's data", async () => {
    const a = await signUp("a-ins@example.com");
    const b = await signUp("b-ins@example.com");
    const cat = await createCategory(a.token, "Food");
    await createTransaction(a.token, { categoryId: cat.id, amount: 99000, date: "2026-03-10" });

    const res = await as(b.token).get("/insights?month=2026-03");
    expect(res.body.insights).toEqual([]);
  });

  it("works without a month, and refuses a malformed one or no login", async () => {
    const { token } = await signUp("now-ins@example.com");
    const res = await as(token).get("/insights");
    expect(res.status).toBe(200);
    expect(res.body.insights).toEqual([]);
    expect(["month_to_date", "full_month"]).toContain(res.body.period);

    expect((await as(token).get("/insights?month=March")).status).toBe(400);
    expect((await request(app).get("/insights")).status).toBe(401);
  });
});
