import { describe, expect, it } from "vitest";
import { as, createCategory, createTransaction, signUp } from "./helpers.js";

describe("transactions", () => {
  it("creates a transaction and returns it with its category", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const res = await as(token).post("/transactions", {
      amount: 2500.5,
      type: "EXPENSE",
      date: "2026-03-10",
      note: "Groceries",
      categoryId: food.id,
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ amount: "2500.5", type: "EXPENSE", note: "Groceries", category: { name: "Food" } });
  });

  it.each([
    ["a negative amount", { amount: -5 }],
    ["a zero amount", { amount: 0 }],
    ["an unknown type", { type: "REFUND" }],
    ["a note over 200 characters", { note: "x".repeat(201) }],
    ["a missing date", { date: undefined }],
  ])("rejects %s", async (_label, override) => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const res = await as(token).post("/transactions", {
      amount: 100,
      type: "EXPENSE",
      date: "2026-03-10",
      categoryId: food.id,
      ...override,
    });
    expect(res.status).toBe(400);
  });

  it("lists newest first and filters by month and category", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const rent = await createCategory(token, "Rent");
    await createTransaction(token, { categoryId: food.id, date: "2026-03-05", note: "march food" });
    await createTransaction(token, { categoryId: rent.id, date: "2026-03-01", note: "march rent" });
    await createTransaction(token, { categoryId: food.id, date: "2026-04-02", note: "april food" });

    const notes = async (query: string) =>
      (await as(token).get(`/transactions${query}`)).body.map((t: { note: string }) => t.note);

    expect(await notes("")).toEqual(["april food", "march food", "march rent"]);
    expect(await notes("?month=2026-03")).toEqual(["march food", "march rent"]);
    expect(await notes(`?categoryId=${food.id}`)).toEqual(["april food", "march food"]);
    expect(await notes(`?month=2026-03&categoryId=${food.id}`)).toEqual(["march food"]);
  });

  it("rejects a badly formatted month filter", async () => {
    const { token } = await signUp();
    const res = await as(token).get("/transactions?month=March");
    expect(res.status).toBe(400);
  });

  it("updates a transaction", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const t = await createTransaction(token, { categoryId: food.id, amount: 1000 });

    const res = await as(token).put(`/transactions/${t.id}`, {
      amount: 4321,
      type: "EXPENSE",
      date: "2026-03-20",
      note: "updated",
      categoryId: food.id,
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ amount: "4321", note: "updated" });
  });

  it("deletes a transaction", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const t = await createTransaction(token, { categoryId: food.id });

    expect((await as(token).delete(`/transactions/${t.id}`)).status).toBe(204);
    expect((await as(token).get("/transactions")).body).toEqual([]);
  });

  it("returns 404 for a transaction that doesn't exist", async () => {
    const { token } = await signUp();
    expect((await as(token).delete("/transactions/99999")).status).toBe(404);
  });
});
