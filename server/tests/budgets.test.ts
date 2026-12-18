import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as as asUser, createCategory, createTransaction, signUp } from "./helpers.js";

// the shared helper plus PATCH, which only these tests need
function as(token: string) {
  return {
    ...asUser(token),
    patch: (url: string, body: object) => request(app).patch(url).set("Authorization", `Bearer ${token}`).send(body),
  };
}

describe("PATCH /categories/:id (monthly budget)", () => {
  it("sets a budget", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const res = await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 70000 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: food.id, monthlyBudget: "70000" });
  });

  it("removes a budget with null", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 70000 });

    const res = await as(token).patch(`/categories/${food.id}`, { monthlyBudget: null });

    expect(res.status).toBe(200);
    expect(res.body.monthlyBudget).toBeNull();
    expect((await as(token).get("/budgets?month=2026-03")).body.budgets).toEqual([]);
  });

  it.each([
    ["a negative amount", -100],
    ["zero", 0],
    ["text", "lots"],
  ])("rejects %s", async (_label, monthlyBudget) => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const res = await as(token).patch(`/categories/${food.id}`, { monthlyBudget });
    expect(res.status).toBe(400);
  });

  it("returns 404 for a category that doesn't exist", async () => {
    const { token } = await signUp();
    expect((await as(token).patch("/categories/99999", { monthlyBudget: 100 })).status).toBe(404);
  });
});

describe("GET /budgets", () => {
  it("counts only that month's expenses in each budgeted category", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const salary = await createCategory(token, "Salary");
    const rent = await createCategory(token, "Rent"); // no budget: not listed
    await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 50000 });

    await createTransaction(token, { categoryId: food.id, amount: 12000, date: "2026-03-02" });
    await createTransaction(token, { categoryId: food.id, amount: 8000.5, date: "2026-03-31" });
    await createTransaction(token, { categoryId: food.id, amount: 99999, date: "2026-04-01" }); // other month
    await createTransaction(token, { categoryId: food.id, type: "INCOME", amount: 5000, date: "2026-03-10" }); // income
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 450000, date: "2026-03-01" });
    await createTransaction(token, { categoryId: rent.id, amount: 120000, date: "2026-03-01" });

    const res = await as(token).get("/budgets?month=2026-03");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: "2026-03",
      budgets: [
        {
          categoryId: food.id,
          name: "Food",
          budget: 50000,
          spent: 20000.5,
          remaining: 29999.5,
          percent: 40,
          status: "ok",
        },
      ],
    });
  });

  it("flags 80% as a warning and 100% as over, most at risk first", async () => {
    const { token } = await signUp();
    const budgets: [string, number][] = [
      ["Under", 79],
      ["Warning", 80],
      ["Over", 100],
    ];
    for (const [name, spent] of budgets) {
      const c = await createCategory(token, name);
      await as(token).patch(`/categories/${c.id}`, { monthlyBudget: 100 });
      await createTransaction(token, { categoryId: c.id, amount: spent, date: "2026-03-15" });
    }

    const res = await as(token).get("/budgets?month=2026-03");

    expect(res.body.budgets.map((b: { name: string; status: string; remaining: number }) => [b.name, b.status, b.remaining])).toEqual([
      ["Over", "over", 0],
      ["Warning", "warning", 20],
      ["Under", "ok", 21],
    ]);
  });

  it("shows a budget with nothing spent yet as 0%", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 30000 });

    const [budget] = (await as(token).get("/budgets?month=2026-03")).body.budgets;
    expect(budget).toMatchObject({ spent: 0, percent: 0, remaining: 30000, status: "ok" });
  });

  it("rejects a badly formatted month", async () => {
    const { token } = await signUp();
    expect((await as(token).get("/budgets?month=03-2026")).status).toBe(400);
  });
});

describe("budget isolation between users", () => {
  it("Bob can't set a budget on Ada's category or see her budgets", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const adaFood = await createCategory(ada.token, "Food");
    await as(ada.token).patch(`/categories/${adaFood.id}`, { monthlyBudget: 50000 });

    expect((await as(bob.token).patch(`/categories/${adaFood.id}`, { monthlyBudget: 1 })).status).toBe(404);
    expect((await as(bob.token).get("/budgets?month=2026-03")).body.budgets).toEqual([]);

    const [adaBudget] = (await as(ada.token).get("/budgets?month=2026-03")).body.budgets;
    expect(adaBudget.budget).toBe(50000); // unchanged
  });
});
