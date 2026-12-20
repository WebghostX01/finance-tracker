import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as, createCategory, createTransaction, signUp } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import { addMonths, goalProgress } from "../src/lib/goals.js";

const patch = (token: string, url: string, body: object) =>
  request(app).patch(url).set({ Authorization: `Bearer ${token}` }).send(body);

const iso = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const monthsFromNow = (n: number) => iso(addMonths(today(), n));
const daysAgo = (n: number) => iso(new Date(today().getTime() - n * 86_400_000));

async function createGoal(token: string, body: object = {}) {
  const res = await as(token).post("/goals", { name: "Laptop", targetAmount: 500_000, ...body });
  expect(res.status).toBe(201);
  return res.body as { id: number };
}

describe("goal maths", () => {
  const now = new Date("2026-12-20T10:00:00Z");
  const entry = (amount: number, date: string) => ({ amount, date: new Date(`${date}T00:00:00Z`) });

  it("adds calendar months, keeping month ends sensible", () => {
    expect(iso(addMonths(new Date("2027-01-31T00:00:00Z"), 1))).toBe("2027-02-28");
    expect(iso(addMonths(new Date("2028-01-31T00:00:00Z"), 1))).toBe("2028-02-29"); // leap year
    expect(iso(addMonths(new Date("2026-12-20T00:00:00Z"), -3))).toBe("2026-09-20");
  });

  it("measures the pace over the last 3 months only, withdrawals included", () => {
    const p = goalProgress({ targetAmount: 500_000, targetDate: null }, [
      entry(200_000, "2026-08-01"), // too old for the pace, still saved
      entry(90_000, "2026-10-01"),
      entry(90_000, "2026-11-01"),
      entry(-30_000, "2026-12-01"),
    ], now);
    expect(p.saved).toBe("350000");
    expect(p.monthlyPace).toBe("50000"); // (90k + 90k - 30k) / 3
    expect(p.remaining).toBe("150000");
    expect(p.percent).toBe(70);
    expect(iso(new Date(p.projectedDate!))).toBe("2027-03-20"); // 3 more months
    expect(p.status).toBe("open"); // no target date
  });

  it("is on track when the projection lands by the target date, behind when it doesn't", () => {
    const entries = [entry(50_000, "2026-11-15"), entry(100_000, "2026-12-15")]; // 50k a month
    const onTrack = goalProgress({ targetAmount: 300_000, targetDate: new Date("2027-04-01") }, entries, now);
    expect(onTrack.status).toBe("on_track"); // 150k left at 50k/month: around 20 March
    const behind = goalProgress({ targetAmount: 300_000, targetDate: new Date("2027-02-01") }, entries, now);
    expect(behind.status).toBe("behind");
    expect(behind.requiredPerMonth).toBe("75000"); // 150k over the 2 months left
  });

  it("has no projection without recent saving, so a dated goal counts as behind", () => {
    const p = goalProgress({ targetAmount: 100_000, targetDate: new Date("2027-06-01") }, [entry(10_000, "2026-01-05")], now);
    expect(p.monthlyPace).toBe("0");
    expect(p.projectedDate).toBeNull();
    expect(p.status).toBe("behind");
    expect(p.requiredPerMonth).toBe("15000"); // 90k over 6 months
  });

  it("is overdue once the target date has passed, and reached whatever the date once it's met", () => {
    const late = goalProgress({ targetAmount: 100_000, targetDate: new Date("2026-12-01") }, [entry(40_000, "2026-11-01")], now);
    expect(late.status).toBe("overdue");
    expect(late.requiredPerMonth).toBeNull();

    const done = goalProgress({ targetAmount: 100_000, targetDate: new Date("2026-12-01") }, [entry(120_000, "2026-11-01")], now);
    expect(done).toMatchObject({ status: "reached", percent: 100, remaining: "0", projectedDate: null });
  });

  it("asks for at least a month's worth when the target date is days away", () => {
    const p = goalProgress({ targetAmount: 100_000, targetDate: new Date("2026-12-25") }, [], now);
    expect(p.requiredPerMonth).toBe("100000");
  });

  it("adds money exactly, with no floating-point drift", () => {
    const entries = Array.from({ length: 10 }, () => entry(0.1, "2026-12-01"));
    expect(goalProgress({ targetAmount: 1, targetDate: null }, entries, now)).toMatchObject({ saved: "1", status: "reached" });
  });
});

describe("goals API", () => {
  it("creates, lists, edits and deletes a goal", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token, { targetDate: monthsFromNow(6) });

    const list = (await as(token).get("/goals")).body;
    expect(list).toEqual([
      expect.objectContaining({ id: goal.id, name: "Laptop", targetAmount: "500000", saved: "0", percent: 0, status: "behind" }),
    ]);

    const edited = await patch(token, `/goals/${goal.id}`, { name: "Gaming laptop", targetAmount: 650_000, targetDate: null });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ name: "Gaming laptop", targetAmount: "650000", targetDate: null, status: "open" });

    expect((await as(token).delete(`/goals/${goal.id}`)).status).toBe(204);
    expect((await as(token).get("/goals")).body).toEqual([]);
  });

  it.each([
    ["an empty name", { name: "  " }, "Give the goal a name"],
    ["a zero target", { targetAmount: 0 }, "The target must be more than 0"],
    ["a target date in the past", { targetDate: daysAgo(1) }, "The target date can't be in the past"],
  ])("refuses %s", async (_, body, message) => {
    const { token } = await signUp();
    const res = await as(token).post("/goals", { name: "Laptop", targetAmount: 500_000, ...body });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it("allows up to 20 goals", async () => {
    const { token } = await signUp();
    for (let i = 0; i < 20; i++) await createGoal(token, { name: `Goal ${i}` });
    const res = await as(token).post("/goals", { name: "One too many", targetAmount: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("You can have up to 20 goals");
  });

  it("adds money and withdraws it, never below zero", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token);

    const add = await as(token).post(`/goals/${goal.id}/entries`, { amount: 120_000, note: "From salary" });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ goal: { saved: "120000", percent: 24 }, reachedNow: false });

    const out = await as(token).post(`/goals/${goal.id}/entries`, { amount: -20_000 });
    expect(out.body.goal.saved).toBe("100000");

    const tooMuch = await as(token).post(`/goals/${goal.id}/entries`, { amount: -100_001 });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error).toMatch(/You can't withdraw more than the .*100,000(\.00)? saved/);

    const history = (await as(token).get(`/goals/${goal.id}/entries`)).body;
    expect(history.map((e: { amount: string }) => e.amount)).toEqual(["-20000", "120000"]); // newest first
    expect(history[1]).toMatchObject({ note: "From salary", date: `${iso(today())}T00:00:00.000Z` });
  });

  it("refuses an amount of zero or a date in the future", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token);
    expect((await as(token).post(`/goals/${goal.id}/entries`, { amount: 0 })).body.error).toBe("Enter an amount");
    const future = await as(token).post(`/goals/${goal.id}/entries`, { amount: 5, date: monthsFromNow(1) });
    expect(future.body.error).toBe("The date can't be in the future");
  });

  it("only lets simultaneous withdrawals take out what's there", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token);
    await as(token).post(`/goals/${goal.id}/entries`, { amount: 100_000 });

    const results = await Promise.all(
      Array.from({ length: 4 }, () => as(token).post(`/goals/${goal.id}/entries`, { amount: -40_000 }))
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect((await as(token).get("/goals")).body[0].saved).toBe("20000");
  });

  it("says when an entry is the one that reaches the goal", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token, { targetAmount: 100_000 });
    expect((await as(token).post(`/goals/${goal.id}/entries`, { amount: 60_000 })).body.reachedNow).toBe(false);
    const last = await as(token).post(`/goals/${goal.id}/entries`, { amount: 50_000 });
    expect(last.body).toMatchObject({ reachedNow: true, goal: { status: "reached", percent: 100, remaining: "0" } });
    expect((await as(token).post(`/goals/${goal.id}/entries`, { amount: 1 })).body.reachedNow).toBe(false); // only once
  });

  it("removes an entry, unless that would leave the goal below zero", async () => {
    const { token } = await signUp();
    const goal = await createGoal(token);
    const deposit = (await as(token).post(`/goals/${goal.id}/entries`, { amount: 50_000 })).body;
    await as(token).post(`/goals/${goal.id}/entries`, { amount: -30_000 });
    const [withdrawal, depositEntry] = (await as(token).get(`/goals/${goal.id}/entries`)).body;
    expect(deposit.goal.saved).toBe("50000");

    const blocked = await as(token).delete(`/goals/${goal.id}/entries/${depositEntry.id}`);
    expect(blocked.status).toBe(400);
    expect((await as(token).delete(`/goals/${goal.id}/entries/${withdrawal.id}`)).status).toBe(204);
    expect((await as(token).delete(`/goals/${goal.id}/entries/${depositEntry.id}`)).status).toBe(204);
    expect((await as(token).get("/goals")).body[0].saved).toBe("0");
  });

  it("deletes a goal's history with it, and a deleted account's goals", async () => {
    const { token, userId } = await signUp();
    const goal = await createGoal(token);
    await as(token).post(`/goals/${goal.id}/entries`, { amount: 10_000 });
    await as(token).delete(`/goals/${goal.id}`);
    expect(await prisma.goalEntry.count()).toBe(0);

    const second = await createGoal(token);
    await as(token).post(`/goals/${second.id}/entries`, { amount: 10_000 });
    const res = await request(app)
      .delete("/auth/account")
      .set({ Authorization: `Bearer ${token}` })
      .send({ password: "password123" });
    expect(res.status).toBe(204);
    expect(await prisma.savingsGoal.count({ where: { userId } })).toBe(0);
    expect(await prisma.goalEntry.count()).toBe(0);
  });

  it("keeps goals private to their owner", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const goal = await createGoal(ada.token);
    await as(ada.token).post(`/goals/${goal.id}/entries`, { amount: 10_000 });
    const [entry] = (await as(ada.token).get(`/goals/${goal.id}/entries`)).body;

    expect((await as(bob.token).get("/goals")).body).toEqual([]);
    expect((await as(bob.token).get(`/goals/${goal.id}/entries`)).status).toBe(404);
    expect((await patch(bob.token, `/goals/${goal.id}`, { name: "Mine now" })).status).toBe(404);
    expect((await as(bob.token).post(`/goals/${goal.id}/entries`, { amount: -10_000 })).status).toBe(404);
    expect((await as(bob.token).delete(`/goals/${goal.id}/entries/${entry.id}`)).status).toBe(404);
    expect((await as(bob.token).delete(`/goals/${goal.id}`)).status).toBe(404);
    expect((await as(ada.token).get("/goals")).body[0]).toMatchObject({ name: "Laptop", saved: "10000" });
  });

  it("doesn't count money set aside as spending", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createTransaction(token, { categoryId: food.id, amount: 5_000, date: iso(today()) });
    const before = (await as(token).get("/summary")).body;

    const goal = await createGoal(token);
    await as(token).post(`/goals/${goal.id}/entries`, { amount: 100_000 });

    expect((await as(token).get("/summary")).body).toEqual(before);
    expect((await as(token).get("/transactions")).body.total).toBe(1);
  });
});
