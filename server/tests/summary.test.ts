import { describe, expect, it } from "vitest";
import { as, createCategory, createTransaction, signUp } from "./helpers.js";

describe("GET /summary", () => {
  it("totals one month, compares with the previous one and breaks spending down by category", async () => {
    const { token } = await signUp();
    const salary = await createCategory(token, "Salary");
    const rent = await createCategory(token, "Rent");
    const food = await createCategory(token, "Food");

    // February (the previous month)
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 400000, date: "2026-02-01" });
    await createTransaction(token, { categoryId: food.id, amount: 30000, date: "2026-02-10" });
    // March
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 450000, date: "2026-03-01" });
    await createTransaction(token, { categoryId: rent.id, amount: 120000, date: "2026-03-01" });
    await createTransaction(token, { categoryId: food.id, amount: 15000.5, date: "2026-03-08" });
    await createTransaction(token, { categoryId: food.id, amount: 9999.5, date: "2026-03-31" });
    // April, which must not count
    await createTransaction(token, { categoryId: food.id, amount: 77777, date: "2026-04-01" });

    const res = await as(token).get("/summary?month=2026-03");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: "2026-03",
      income: 450000,
      expenses: 145000,
      balance: 305000,
      previous: { income: 400000, expenses: 30000 },
      byCategory: [
        { categoryId: rent.id, name: "Rent", total: 120000 },
        { categoryId: food.id, name: "Food", total: 25000 },
      ],
    });
  });

  it("compares January with December of the previous year", async () => {
    const { token } = await signUp();
    const salary = await createCategory(token, "Salary");
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 300000, date: "2025-12-15" });

    const res = await as(token).get("/summary?month=2026-01");
    expect(res.body.previous).toEqual({ income: 300000, expenses: 0 });
  });

  it("rejects a badly formatted month", async () => {
    const { token } = await signUp();
    expect((await as(token).get("/summary?month=2026-13")).status).toBe(400);
  });
});

describe("GET /summary/monthly", () => {
  it("returns one entry per month, oldest first, ending with this month", async () => {
    const { token } = await signUp();
    const salary = await createCategory(token, "Salary");
    const today = new Date().toISOString().slice(0, 10);
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 1000, date: today });

    const res = await as(token).get("/summary/monthly?months=3");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);
    expect(res.body[2]).toEqual({ month: today.slice(0, 7), income: 1000, expenses: 0 });
    expect(res.body[0].month < res.body[1].month && res.body[1].month < res.body[2].month).toBe(true);
  });

  it("rejects more than 12 months", async () => {
    const { token } = await signUp();
    expect((await as(token).get("/summary/monthly?months=13")).status).toBe(400);
  });
});
