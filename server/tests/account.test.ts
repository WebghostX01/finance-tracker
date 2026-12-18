import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as, createCategory, createTransaction, signUp } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import { DEMO_EMAIL } from "../src/lib/demo.js";

const changePassword = (token: string, body: object) =>
  request(app).put("/auth/password").set("Authorization", `Bearer ${token}`).send(body);

const deleteAccount = (token: string, body: object) =>
  request(app).delete("/auth/account").set("Authorization", `Bearer ${token}`).send(body);

const login = (email: string, password: string) => request(app).post("/auth/login").send({ email, password });

describe("PUT /auth/password", () => {
  it("changes the password: the new one logs in, the old one doesn't", async () => {
    const { token } = await signUp("ada@example.com", "password123");

    const res = await changePassword(token, { currentPassword: "password123", newPassword: "betterpass456" });

    expect(res.status).toBe(204);
    expect((await login("ada@example.com", "betterpass456")).status).toBe(200);
    expect((await login("ada@example.com", "password123")).status).toBe(401);
  });

  it("refuses a wrong current password with 400, so the web app doesn't sign the user out", async () => {
    const { token } = await signUp("ada@example.com", "password123");

    const res = await changePassword(token, { currentPassword: "wrong-password", newPassword: "betterpass456" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Your current password is incorrect");
    expect((await login("ada@example.com", "password123")).status).toBe(200);
  });

  it.each([
    ["a new password under 8 characters", { currentPassword: "password123", newPassword: "short" }, "Your new password needs at least 8 characters"],
    ["the same password again", { currentPassword: "password123", newPassword: "password123" }, "Choose a password different from your current one"],
    ["a missing current password", { newPassword: "betterpass456" }, "Your new password needs at least 8 characters"],
  ])("refuses %s", async (_label, body, error) => {
    const { token } = await signUp("ada@example.com", "password123");

    const res = await changePassword(token, body);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
  });

  it("refuses to change the demo account's password", async () => {
    const { token } = await signUp(DEMO_EMAIL, "demo1234");

    const res = await changePassword(token, { currentPassword: "demo1234", newPassword: "hijacked123" });

    expect(res.status).toBe(403);
    expect((await login(DEMO_EMAIL, "demo1234")).status).toBe(200);
  });

  it("requires a token", async () => {
    const res = await request(app).put("/auth/password").send({ currentPassword: "a", newPassword: "betterpass456" });
    expect(res.status).toBe(401);
  });
});

describe("DELETE /auth/account", () => {
  it("deletes the account and everything in it, leaving other users alone", async () => {
    const ada = await signUp("ada@example.com", "password123");
    const bob = await signUp("bob@example.com", "password123");
    const rent = await createCategory(ada.token, "Rent");
    await createTransaction(ada.token, { categoryId: rent.id });
    await as(ada.token).post("/recurring", {
      categoryId: rent.id,
      amount: 1000,
      type: "EXPENSE",
      frequency: "MONTHLY",
      startDate: "2026-01-01",
    });
    const bobFood = await createCategory(bob.token, "Food");
    await createTransaction(bob.token, { categoryId: bobFood.id });

    const res = await deleteAccount(ada.token, { password: "password123" });

    expect(res.status).toBe(204);
    const where = { userId: ada.userId };
    expect(await prisma.user.findUnique({ where: { id: ada.userId } })).toBeNull();
    expect(await prisma.transaction.count({ where })).toBe(0);
    expect(await prisma.recurringTransaction.count({ where })).toBe(0);
    expect(await prisma.category.count({ where })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: bob.userId } })).toBe(1);
    expect((await login("ada@example.com", "password123")).status).toBe(401);
  });

  it("lets the same email register again afterwards", async () => {
    const ada = await signUp("ada@example.com", "password123");
    await deleteAccount(ada.token, { password: "password123" });

    const res = await request(app).post("/auth/register").send({ email: "ada@example.com", password: "password123" });
    expect(res.status).toBe(201);
  });

  it("refuses a wrong password and keeps the account", async () => {
    const ada = await signUp("ada@example.com", "password123");

    const res = await deleteAccount(ada.token, { password: "nope-nope" });

    expect(res.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { id: ada.userId } })).not.toBeNull();
  });

  it("refuses a missing password", async () => {
    const ada = await signUp("ada@example.com", "password123");
    expect((await deleteAccount(ada.token, {})).status).toBe(400);
  });

  it("refuses to delete the demo account", async () => {
    const demo = await signUp(DEMO_EMAIL, "demo1234");

    const res = await deleteAccount(demo.token, { password: "demo1234" });

    expect(res.status).toBe(403);
    expect(await prisma.user.findUnique({ where: { id: demo.userId } })).not.toBeNull();
  });

  it("requires a token", async () => {
    expect((await request(app).delete("/auth/account").send({ password: "x" })).status).toBe(401);
  });
});
