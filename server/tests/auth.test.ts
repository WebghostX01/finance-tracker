import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as, signUp } from "./helpers.js";

describe("POST /auth/register", () => {
  it("creates an account and returns a token", async () => {
    const res = await request(app).post("/auth/register").send({ email: "ada@example.com", password: "password123" });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: expect.any(Number), email: "ada@example.com", name: null });
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("saves the name, trimmed, and returns it on sign-up and login", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "ada@example.com", password: "password123", name: "  Ada Lovelace " });
    expect(res.status).toBe(201);
    expect(res.body.user.name).toBe("Ada Lovelace");

    const login = await request(app).post("/auth/login").send({ email: "ada@example.com", password: "password123" });
    expect(login.body.user).toEqual({ id: res.body.user.id, email: "ada@example.com", name: "Ada Lovelace" });
  });

  it.each([
    ["blank", "   "],
    ["longer than 50 characters", "x".repeat(51)],
  ])("rejects a name that is %s", async (_label, name) => {
    const res = await request(app).post("/auth/register").send({ email: "ada@example.com", password: "password123", name });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Enter your name (up to 50 characters)");
  });

  it("rejects an email that is already registered, whatever its case", async () => {
    await signUp("ada@example.com");
    const res = await request(app).post("/auth/register").send({ email: "ADA@example.com", password: "password123" });

    expect(res.status).toBe(409);
  });

  it("rejects a password shorter than 8 characters", async () => {
    const res = await request(app).post("/auth/register").send({ email: "ada@example.com", password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid email", async () => {
    const res = await request(app).post("/auth/register").send({ email: "not-an-email", password: "password123" });
    expect(res.status).toBe(400);
  });
});

describe("POST /auth/login", () => {
  it("logs in with the right password", async () => {
    await signUp("ada@example.com", "password123");
    const res = await request(app).post("/auth/login").send({ email: "ada@example.com", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
  });

  it("treats the email as case-insensitive", async () => {
    await signUp("ada@example.com", "password123");
    const res = await request(app).post("/auth/login").send({ email: "Ada@Example.com", password: "password123" });

    expect(res.status).toBe(200);
  });

  it("rejects a wrong password and an unknown email with the same message", async () => {
    await signUp("ada@example.com", "password123");
    const wrongPassword = await request(app).post("/auth/login").send({ email: "ada@example.com", password: "wrongpass1" });
    const unknownEmail = await request(app).post("/auth/login").send({ email: "nobody@example.com", password: "password123" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownEmail.body.error); // doesn't reveal which emails exist
  });
});

describe("protected routes", () => {
  it("reject requests without a token", async () => {
    const res = await request(app).get("/transactions");
    expect(res.status).toBe(401);
  });

  it("reject an invalid token", async () => {
    const res = await as("not-a-real-token").get("/transactions");
    expect(res.status).toBe(401);
  });

  it("accept the token returned at sign up", async () => {
    const { token } = await signUp();
    const res = await as(token).get("/transactions");
    expect(res.status).toBe(200);
  });
});
