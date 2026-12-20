import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as as asUser, createCategory, createTransaction, signUp } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";

// the shared helper plus PATCH, which only these tests need
function as(token: string) {
  return {
    ...asUser(token),
    patch: (url: string, body: object) => request(app).patch(url).set("Authorization", `Bearer ${token}`).send(body),
  };
}

async function createRule(token: string, categoryId: number) {
  const res = await as(token).post("/recurring", {
    categoryId,
    amount: 5000,
    type: "EXPENSE",
    frequency: "MONTHLY",
    startDate: "2099-01-01", // in the future, so it creates no transactions
  });
  if (res.status !== 201) throw new Error(`create rule failed: ${res.status}`);
  return res.body as { id: number };
}

describe("categories", () => {
  it("creates a category and lists them alphabetically", async () => {
    const { token } = await signUp();
    await createCategory(token, "Transport");
    await createCategory(token, "Food");

    const res = await as(token).get("/categories");

    expect(res.status).toBe(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(["Food", "Transport"]);
  });

  it("rejects a duplicate name", async () => {
    const { token } = await signUp();
    await createCategory(token, "Food");

    const res = await as(token).post("/categories", { name: "Food" });
    expect(res.status).toBe(409);
  });

  it("rejects a duplicate name that only differs in case", async () => {
    const { token } = await signUp();
    await createCategory(token, "Food");

    const res = await as(token).post("/categories", { name: "  fOOD " });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("You already have a category called Food");
  });

  it("lists how many transactions and recurring rules use each category", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createCategory(token, "Rent");
    await createTransaction(token, { categoryId: food.id });
    await createTransaction(token, { categoryId: food.id });
    await createRule(token, food.id);

    const res = await as(token).get("/categories");

    expect(res.body).toMatchObject([
      { name: "Food", transactionCount: 2, recurringCount: 1 },
      { name: "Rent", transactionCount: 0, recurringCount: 0 },
    ]);
  });

  it("rejects an empty name", async () => {
    const { token } = await signUp();
    const res = await as(token).post("/categories", { name: "   " });
    expect(res.status).toBe(400);
  });

  it("lets two users have a category with the same name", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    await createCategory(ada.token, "Food");

    const res = await as(bob.token).post("/categories", { name: "Food" });
    expect(res.status).toBe(201);
  });
});

describe("PATCH /categories/:id (rename)", () => {
  it("renames a category, and its transactions follow", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createTransaction(token, { categoryId: food.id });

    const res = await as(token).patch(`/categories/${food.id}`, { name: "  Food & Groceries " });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: food.id, name: "Food & Groceries" });
    const list = await as(token).get("/transactions");
    expect(list.body.items[0].category.name).toBe("Food & Groceries");
  });

  it("refuses a name another category already has, ignoring case", async () => {
    const { token } = await signUp();
    await createCategory(token, "Food");
    const snacks = await createCategory(token, "Snacks");

    const res = await as(token).patch(`/categories/${snacks.id}`, { name: "FOOD" });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("You already have a category called Food");
  });

  it("allows changing only the capitals of its own name", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "food");

    const res = await as(token).patch(`/categories/${food.id}`, { name: "Food" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Food");
  });

  it("can rename and set a budget in one request, leaving the other unchanged when omitted", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const both = await as(token).patch(`/categories/${food.id}`, { name: "Groceries", monthlyBudget: 60000 });
    expect(both.body).toMatchObject({ name: "Groceries", monthlyBudget: "60000" });

    const renameOnly = await as(token).patch(`/categories/${food.id}`, { name: "Food" });
    expect(renameOnly.body).toMatchObject({ name: "Food", monthlyBudget: "60000" });
  });

  it.each([
    ["an empty name", { name: "   " }],
    ["a name over 40 characters", { name: "x".repeat(41) }],
    ["an empty body", {}],
  ])("rejects %s", async (_label, body) => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    expect((await as(token).patch(`/categories/${food.id}`, body)).status).toBe(400);
  });
});

describe("DELETE /categories/:id", () => {
  it("deletes a category nothing uses", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    expect((await as(token).delete(`/categories/${food.id}`)).status).toBe(204);
    expect((await as(token).get("/categories")).body).toEqual([]);
  });

  it("refuses to delete a category in use without somewhere to move its transactions", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createTransaction(token, { categoryId: food.id });
    await createRule(token, food.id);

    const res = await as(token).delete(`/categories/${food.id}`);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ transactionCount: 1, recurringCount: 1 });
    expect(await prisma.category.count()).toBe(1);
  });

  it("moves transactions and recurring rules to another category, then deletes it", async () => {
    const { token } = await signUp();
    const groceries = await createCategory(token, "Groceries");
    const food = await createCategory(token, "Food");
    await as(token).patch(`/categories/${groceries.id}`, { monthlyBudget: 10000 });
    await as(token).patch(`/categories/${food.id}`, { monthlyBudget: 80000 });
    await createTransaction(token, { categoryId: groceries.id, amount: 300 });
    await createTransaction(token, { categoryId: groceries.id, amount: 200 });
    await createTransaction(token, { categoryId: food.id, amount: 100 });
    const rule = await createRule(token, groceries.id);

    const res = await as(token).delete(`/categories/${groceries.id}?moveTo=${food.id}`);

    expect(res.status).toBe(204);
    const categories = (await as(token).get("/categories")).body;
    expect(categories).toMatchObject([
      { id: food.id, name: "Food", monthlyBudget: "80000", transactionCount: 3, recurringCount: 1 },
    ]);
    expect((await prisma.recurringTransaction.findUnique({ where: { id: rule.id } }))?.categoryId).toBe(food.id);
  });

  it("refuses to move into the same category", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");

    const res = await as(token).delete(`/categories/${food.id}?moveTo=${food.id}`);

    expect(res.status).toBe(400);
    expect(await prisma.category.count()).toBe(1);
  });
});

describe("category isolation", () => {
  it("doesn't let one user rename, delete or move into another user's category", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const adaFood = await createCategory(ada.token, "Food");
    const bobFood = await createCategory(bob.token, "Food");
    await createTransaction(bob.token, { categoryId: bobFood.id });

    expect((await as(bob.token).patch(`/categories/${adaFood.id}`, { name: "Mine" })).status).toBe(404);
    expect((await as(bob.token).delete(`/categories/${adaFood.id}`)).status).toBe(404);
    expect((await as(bob.token).delete(`/categories/${bobFood.id}?moveTo=${adaFood.id}`)).status).toBe(400);

    expect(await prisma.category.count()).toBe(2);
    expect((await as(ada.token).get("/categories")).body).toMatchObject([{ name: "Food", transactionCount: 0 }]);
  });
});
