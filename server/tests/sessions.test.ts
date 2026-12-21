import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { DEMO_EMAIL } from "../src/lib/demo.js";
import { app, as, signUp } from "./helpers.js";

const login = (email: string, password: string) => request(app).post("/auth/login").send({ email, password });
const signOutOthers = (token: string) => request(app).post("/auth/logout-others").set("Authorization", `Bearer ${token}`).send({});
const works = async (token: string) => (await as(token).get("/categories")).status;

describe("POST /auth/logout-others", () => {
  it("ends every other login and keeps this device signed in", async () => {
    const { token: laptop } = await signUp("ada@example.com", "password123");
    const phone = (await login("ada@example.com", "password123")).body.token as string;
    expect(await works(phone)).toBe(200);

    const res = await signOutOthers(laptop);

    expect(res.status).toBe(200);
    expect(await works(res.body.token)).toBe(200); // the fresh token
    expect(await works(laptop)).toBe(401); // the token that asked is replaced too
    const phoneRes = await as(phone).get("/categories");
    expect(phoneRes.status).toBe(401);
    expect(phoneRes.body.error).toBe("Your session has ended. Log in again");
    // logging in again works as normal
    expect(await works((await login("ada@example.com", "password123")).body.token)).toBe(200);
  });

  it("only affects that user", async () => {
    const { token: ada } = await signUp("ada@example.com");
    const { token: grace } = await signUp("grace@example.com");
    await signOutOthers(ada);
    expect(await works(grace)).toBe(200);
  });

  it("is refused for the shared demo account", async () => {
    const { token: demo } = await signUp(DEMO_EMAIL, "demo1234");

    const res = await signOutOthers(demo);

    expect(res.status).toBe(403);
    expect(await works(demo)).toBe(200);
  });

  it("needs a login", async () => {
    expect((await request(app).post("/auth/logout-others").send({})).status).toBe(401);
  });
});

describe("changing the password", () => {
  it("signs out every other device and returns a fresh token", async () => {
    const { token: laptop } = await signUp("ada@example.com", "password123");
    const phone = (await login("ada@example.com", "password123")).body.token as string;

    const res = await as(laptop).put("/auth/password", { currentPassword: "password123", newPassword: "betterpass456" });

    expect(res.status).toBe(200);
    expect(await works(res.body.token)).toBe(200);
    expect(await works(phone)).toBe(401);
  });

  it("a wrong current password changes nothing, and signs no one out", async () => {
    const { token } = await signUp("ada@example.com", "password123");
    const res = await as(token).put("/auth/password", { currentPassword: "nope", newPassword: "betterpass456" });
    expect(res.status).toBe(400);
    expect(await works(token)).toBe(200);
  });
});

describe("the auth check", () => {
  it("accepts a login issued before session versions existed, until the version moves on", async () => {
    const { token, userId } = await signUp("ada@example.com", "password123");
    const old = jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: "7d" }); // no v in it
    expect(await works(old)).toBe(200);

    await signOutOthers(token);
    expect(await works(old)).toBe(401);
  });

  it("refuses the login of a deleted account", async () => {
    const { token } = await signUp("ada@example.com", "password123");
    const del = await request(app).delete("/auth/account").set("Authorization", `Bearer ${token}`).send({ password: "password123" });
    expect(del.status).toBe(204);

    const res = await as(token).get("/categories");
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Your session has ended. Log in again");
  });

  it("still refuses missing, forged and expired tokens", async () => {
    const { userId } = await signUp("ada@example.com");
    expect((await request(app).get("/categories")).status).toBe(401);
    expect(await works(jwt.sign({ userId, v: 0 }, "not-the-secret"))).toBe(401);
    expect(await works(jwt.sign({ userId, v: 0 }, process.env.JWT_SECRET!, { expiresIn: -10 }))).toBe(401);
  });
});
