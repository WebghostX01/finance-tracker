import { beforeEach, describe, expect, it } from "vitest";
import { as, createCategory, createTransaction, signUp } from "./helpers.js";

// Two users share the database. Nothing Ada owns may be visible to, or changeable by, Bob.
describe("data isolation between users", () => {
  let ada: { token: string };
  let bob: { token: string };
  let adaCategory: { id: number };
  let adaTransaction: { id: number };

  beforeEach(async () => {
    ada = await signUp("ada@example.com");
    bob = await signUp("bob@example.com");
    adaCategory = await createCategory(ada.token, "Salary");
    adaTransaction = await createTransaction(ada.token, { categoryId: adaCategory.id, type: "INCOME", amount: 500000 });
  });

  it("Bob doesn't see Ada's transactions or categories", async () => {
    expect((await as(bob.token).get("/transactions")).body.items).toEqual([]);
    expect((await as(bob.token).get("/categories")).body).toEqual([]);
  });

  it("Bob can't filter his way into Ada's data with her category id", async () => {
    const res = await as(bob.token).get(`/transactions?categoryId=${adaCategory.id}`);
    expect(res.body.items).toEqual([]);
  });

  it("Bob can't update Ada's transaction", async () => {
    const bobCategory = await createCategory(bob.token, "Food");
    const res = await as(bob.token).put(`/transactions/${adaTransaction.id}`, {
      amount: 1,
      type: "EXPENSE",
      date: "2026-03-01",
      categoryId: bobCategory.id,
    });

    expect(res.status).toBe(404);
    const [stillAdas] = (await as(ada.token).get("/transactions")).body.items;
    expect(stillAdas).toMatchObject({ amount: "500000", type: "INCOME" });
  });

  it("Bob can't delete Ada's transaction", async () => {
    expect((await as(bob.token).delete(`/transactions/${adaTransaction.id}`)).status).toBe(404);
    expect((await as(ada.token).get("/transactions")).body.items).toHaveLength(1);
  });

  it("Bob can't attach a transaction to Ada's category", async () => {
    const res = await as(bob.token).post("/transactions", {
      amount: 100,
      type: "EXPENSE",
      date: "2026-03-01",
      categoryId: adaCategory.id,
    });
    expect(res.status).toBe(400);
  });

  it("Ada's money doesn't show up in Bob's summary", async () => {
    const res = await as(bob.token).get("/summary?month=2026-03");
    expect(res.body).toMatchObject({ income: 0, expenses: 0, balance: 0, byCategory: [] });
  });
});
