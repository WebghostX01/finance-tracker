import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as, createCategory, createTransaction, signUp } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import { DEMO_EMAIL, DEMO_PASSWORD } from "../src/lib/demo.js";
import { ensureFreshDemo, lagosDay, resetDemoAccount } from "../src/lib/demoData.js";

const demoLogin = () => request(app).post("/auth/login").send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
const demoUser = () => prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

describe("daily demo reset", () => {
  it("creates the demo account on the first demo login if it doesn't exist", async () => {
    expect(await demoUser()).toBeNull();

    const res = await demoLogin();
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: DEMO_EMAIL, name: "Demo" });

    const page = (await as(res.body.token).get("/transactions")).body;
    expect(page.total).toBeGreaterThan(100); // about 6 months of sample data
    expect((await as(res.body.token).get("/recurring")).body).toHaveLength(3);
    expect((await as(res.body.token).get("/budgets")).body.budgets).toHaveLength(3);
  });

  it("rebuilds an account last built before today's midnight in Lagos", async () => {
    await resetDemoAccount(hoursAgo(48)); // built two days ago
    const token = (await demoLogin()).body.token; // first login today: resets
    const user = await demoUser();
    expect(lagosDay(user!.createdAt)).toBe(lagosDay(new Date()));

    // a visitor's change, then the account goes stale again
    await createTransaction(token, { categoryId: (await createCategory(token, "Vandalism")).id, note: "graffiti", date: new Date().toISOString().slice(0, 10) });
    await prisma.user.update({ where: { email: DEMO_EMAIL }, data: { createdAt: hoursAgo(30) } });

    const fresh = (await demoLogin()).body.token;
    const notes = ((await as(fresh).get("/transactions?month=" + new Date().toISOString().slice(0, 7))).body.items as { note: string | null }[]).map((t) => t.note);
    expect(notes).not.toContain("graffiti");
    expect((await as(fresh).get("/categories")).body.map((c: { name: string }) => c.name)).not.toContain("Vandalism");
  });

  it("leaves an account built today alone, visitors' changes included", async () => {
    const token = (await demoLogin()).body.token;
    const before = (await demoUser())!;
    await createTransaction(token, { categoryId: (await createCategory(token, "Mine")).id, note: "kept", date: new Date().toISOString().slice(0, 10) });

    const again = (await demoLogin()).body.token;
    expect((await demoUser())!.id).toBe(before.id); // not rebuilt
    const notes = ((await as(again).get("/transactions?month=" + new Date().toISOString().slice(0, 7))).body.items as { note: string | null }[]).map((t) => t.note);
    expect(notes).toContain("kept");
  });

  it("handles simultaneous demo logins with exactly one rebuild", async () => {
    await resetDemoAccount(hoursAgo(48));
    const results = await Promise.all(Array.from({ length: 5 }, demoLogin));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);

    const users = await prisma.user.findMany({ where: { email: DEMO_EMAIL } });
    expect(users).toHaveLength(1);
    // every token belongs to the one surviving account
    for (const r of results) expect(r.body.user.id).toBe(users[0]!.id);
  });

  it("never resets on an ordinary login", async () => {
    await resetDemoAccount(hoursAgo(48));
    const built = (await demoUser())!.createdAt;

    await signUp("ada@example.com");
    const res = await request(app).post("/auth/login").send({ email: "ada@example.com", password: "password123" });
    expect(res.status).toBe(200);
    expect((await demoUser())!.createdAt).toEqual(built);
  });

  it("only counts as stale after midnight in Lagos (UTC+1), not at UTC midnight", async () => {
    expect(lagosDay(new Date("2026-12-19T22:59:00Z"))).toBe("2026-12-19"); // 23:59 in Lagos
    expect(lagosDay(new Date("2026-12-19T23:00:00Z"))).toBe("2026-12-20"); // midnight in Lagos

    await resetDemoAccount(new Date("2026-12-19T22:30:00Z")); // 23:30 in Lagos on the 19th
    expect(await ensureFreshDemo(new Date("2026-12-19T22:59:00Z"))).toBe(false); // same Lagos day
    expect(await ensureFreshDemo(new Date("2026-12-19T23:01:00Z"))).toBe(true); // a new Lagos day
  });
});
