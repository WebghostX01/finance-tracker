import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, as as asUser, createCategory, signUp } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import {
  MAX_OCCURRENCES_PER_RUN,
  addDays,
  catchUp,
  firstOccurrenceFrom,
  nextOccurrence,
  nthOccurrence,
  todayUtc,
} from "../src/lib/recurring.js";

// the shared helper plus PATCH, which only these tests need
function as(token: string) {
  return {
    ...asUser(token),
    patch: (url: string, body: object) => request(app).patch(url).set("Authorization", `Bearer ${token}`).send(body),
  };
}

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const today = todayUtc();

type NewRule = {
  categoryId: number;
  startDate: string;
  amount?: number;
  type?: "INCOME" | "EXPENSE";
  frequency?: "WEEKLY" | "MONTHLY" | "YEARLY";
  endDate?: string | null;
  note?: string;
};

async function createRule(token: string, rule: NewRule) {
  const res = await as(token).post("/recurring", { amount: 1000, type: "EXPENSE", frequency: "MONTHLY", ...rule });
  if (res.status !== 201) throw new Error(`create rule failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: number; nextDate: string | null; status: string; amount: string };
}

// the dates of a rule's transactions, oldest first
async function occurrences(ruleId: number) {
  const rows = await prisma.transaction.findMany({ where: { recurringId: ruleId }, orderBy: { date: "asc" } });
  return rows.map((t) => ({ date: iso(t.date), amount: t.amount.toString() }));
}

describe("date maths", () => {
  it("counts monthly occurrences from the start date, clamping to the end of short months", () => {
    const start = d("2028-01-31"); // 2028 is a leap year
    const dates = [0, 1, 2, 3, 13].map((n) => iso(nthOccurrence(start, "MONTHLY", n)));
    expect(dates).toEqual(["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30", "2029-02-28"]);
  });

  it("moves a 29 February yearly rule to the 28th in non-leap years", () => {
    const start = d("2028-02-29");
    const dates = [0, 1, 4].map((n) => iso(nthOccurrence(start, "YEARLY", n)));
    expect(dates).toEqual(["2028-02-29", "2029-02-28", "2032-02-29"]);
  });

  it("steps weekly rules by 7 days, across month and year ends", () => {
    const dates = [0, 1, 2].map((n) => iso(nthOccurrence(d("2026-12-24"), "WEEKLY", n)));
    expect(dates).toEqual(["2026-12-24", "2026-12-31", "2027-01-07"]);
  });

  it("finds the first occurrence on or after a date", () => {
    const start = d("2026-01-31");
    expect(iso(firstOccurrenceFrom(start, "MONTHLY", d("2025-06-01")))).toBe("2026-01-31"); // before the start
    expect(iso(firstOccurrenceFrom(start, "MONTHLY", d("2026-03-01")))).toBe("2026-03-31");
    expect(iso(firstOccurrenceFrom(start, "MONTHLY", d("2026-02-28")))).toBe("2026-02-28"); // exactly on one
    expect(iso(firstOccurrenceFrom(start, "MONTHLY", d("2026-03-01")))).toBe("2026-03-31");
    expect(iso(firstOccurrenceFrom(d("2026-01-01"), "WEEKLY", d("2026-01-09")))).toBe("2026-01-15");
    expect(iso(firstOccurrenceFrom(d("2024-02-29"), "YEARLY", d("2026-03-01")))).toBe("2027-02-28");
  });

  it("returns no next occurrence once the end date has passed", () => {
    const rule = { frequency: "MONTHLY" as const, startDate: d("2026-01-15"), endDate: d("2026-03-20") };
    expect(iso(nextOccurrence(rule, d("2026-03-01"))!)).toBe("2026-03-15");
    expect(nextOccurrence(rule, d("2026-03-16"))).toBeNull();
  });
});

describe("POST /recurring", () => {
  it("creates every occurrence from the start date up to today, and none in the future", async () => {
    const { token } = await signUp();
    const rent = await createCategory(token, "Rent");
    const start = nthOccurrence(today, "MONTHLY", -3);

    const rule = await createRule(token, { categoryId: rent.id, startDate: iso(start), amount: 120000 });

    const expected = [0, 1, 2, 3].map((n) => iso(nthOccurrence(start, "MONTHLY", n)));
    expect((await occurrences(rule.id)).map((o) => o.date)).toEqual(expected);
    expect(expected.at(-1)! <= iso(today)).toBe(true);
    expect(rule.status).toBe("active");
    expect(iso(new Date(rule.nextDate!))).toBe(iso(nthOccurrence(start, "MONTHLY", 4)));
  });

  it("creates nothing yet for a rule that starts in the future", async () => {
    const { token } = await signUp();
    const food = await createCategory(token);
    const start = addDays(today, 10);

    const rule = await createRule(token, { categoryId: food.id, startDate: iso(start), frequency: "WEEKLY" });

    expect(await occurrences(rule.id)).toEqual([]);
    expect(iso(new Date(rule.nextDate!))).toBe(iso(start));
  });

  it("stops at the end date and marks the rule as ended", async () => {
    const { token } = await signUp();
    const gym = await createCategory(token, "Gym");

    const rule = await createRule(token, {
      categoryId: gym.id,
      frequency: "WEEKLY",
      startDate: iso(addDays(today, -28)),
      endDate: iso(addDays(today, -14)),
    });

    expect((await occurrences(rule.id)).map((o) => o.date)).toEqual(
      [-28, -21, -14].map((n) => iso(addDays(today, n)))
    );
    expect(rule.status).toBe("ended");
    expect(rule.nextDate).toBeNull();
  });

  it(`creates at most ${MAX_OCCURRENCES_PER_RUN} occurrences at once, and catches up the rest on later visits`, async () => {
    const { token } = await signUp();
    const food = await createCategory(token);
    const start = addDays(today, -7 * 500);

    const rule = await createRule(token, { categoryId: food.id, frequency: "WEEKLY", startDate: iso(start) });
    expect(await occurrences(rule.id)).toHaveLength(MAX_OCCURRENCES_PER_RUN);

    await as(token).get("/transactions");
    expect(await occurrences(rule.id)).toHaveLength(501); // weeks 0 to 500, today included
  });

  it.each([
    ["an end date before the start date", { startDate: "2026-05-01", endDate: "2026-04-01" }, "The end date can't be before the start date"],
    ["an unknown frequency", { startDate: "2026-05-01", frequency: "DAILY" }, "Invalid recurring transaction"],
    ["a negative amount", { startDate: "2026-05-01", amount: -5 }, "Invalid recurring transaction"],
    ["a missing start date", { startDate: undefined }, "Invalid recurring transaction"],
  ])("rejects %s", async (_label, body, error) => {
    const { token } = await signUp();
    const food = await createCategory(token);

    const res = await as(token).post("/recurring", {
      amount: 1000,
      type: "EXPENSE",
      frequency: "MONTHLY",
      categoryId: food.id,
      ...body,
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(error);
  });
});

describe("catching up", () => {
  it("creates due occurrences before the dashboard, transactions and budgets load", async () => {
    const { token, userId } = await signUp();
    const salary = await createCategory(token, "Salary");
    // as if the rule had been created earlier and today's occurrence hasn't been made yet
    const rule = await prisma.recurringTransaction.create({
      data: { amount: 450000, type: "INCOME", frequency: "MONTHLY", startDate: today, nextDate: today, userId, categoryId: salary.id },
    });

    const summary = await as(token).get(`/summary?month=${iso(today).slice(0, 7)}`);

    expect(summary.body.income).toBe(450000);
    const list = await as(token).get("/transactions");
    expect(list.body.items).toEqual([expect.objectContaining({ recurringId: rule.id, note: null })]);
  });

  it("never creates the same occurrence twice, even with requests at the same time", async () => {
    const { token, userId } = await signUp();
    const rent = await createCategory(token, "Rent");
    const start = nthOccurrence(today, "MONTHLY", -5);
    const rule = await prisma.recurringTransaction.create({
      data: { amount: 1000, type: "EXPENSE", frequency: "MONTHLY", startDate: start, nextDate: start, userId, categoryId: rent.id },
    });

    const api = as(token);
    await Promise.all([
      api.get("/transactions"),
      api.get("/summary"),
      api.get("/budgets"),
      api.get("/summary/monthly"),
      api.get("/recurring"),
      api.get("/transactions"),
    ]);
    await api.get("/transactions");

    expect(await occurrences(rule.id)).toHaveLength(6);
  });

  it("does not recreate an occurrence the user deleted", async () => {
    const { token } = await signUp();
    const rent = await createCategory(token, "Rent");
    const rule = await createRule(token, { categoryId: rent.id, startDate: iso(nthOccurrence(today, "MONTHLY", -1)) });
    const [first] = await prisma.transaction.findMany({ where: { recurringId: rule.id }, orderBy: { date: "asc" } });

    await as(token).delete(`/transactions/${first!.id}`);
    await as(token).get("/transactions");

    expect(await occurrences(rule.id)).toHaveLength(1);
  });
});

describe("PUT /recurring/:id", () => {
  it("changes only future occurrences", async () => {
    const { token, userId } = await signUp();
    const rent = await createCategory(token, "Rent");
    const start = nthOccurrence(today, "MONTHLY", -2);
    const rule = await createRule(token, { categoryId: rent.id, startDate: iso(start), amount: 100000 });

    const res = await as(token).put(`/recurring/${rule.id}`, {
      categoryId: rent.id,
      startDate: iso(start),
      amount: 130000,
      type: "EXPENSE",
      frequency: "MONTHLY",
      note: "New lease",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ amount: "130000", note: "New lease", status: "active" });
    expect((await occurrences(rule.id)).map((o) => o.amount)).toEqual(["100000", "100000", "100000"]);

    // the next occurrence uses the new amount
    const next = nthOccurrence(start, "MONTHLY", 3);
    expect(iso(new Date(res.body.nextDate))).toBe(iso(next));
    await catchUp(userId, next);
    expect((await occurrences(rule.id)).map((o) => o.amount)).toEqual(["100000", "100000", "100000", "130000"]);
  });

  it("ends the rule when the end date is moved into the past", async () => {
    const { token } = await signUp();
    const gym = await createCategory(token, "Gym");
    const start = addDays(today, -14);
    const rule = await createRule(token, { categoryId: gym.id, frequency: "WEEKLY", startDate: iso(start) });

    const res = await as(token).put(`/recurring/${rule.id}`, {
      categoryId: gym.id,
      startDate: iso(start),
      endDate: iso(addDays(today, -1)),
      amount: 1000,
      type: "EXPENSE",
      frequency: "WEEKLY",
    });

    expect(res.body).toMatchObject({ status: "ended", nextDate: null });
    expect(await occurrences(rule.id)).toHaveLength(3); // created ones stay
  });
});

describe("PATCH /recurring/:id (pause and resume)", () => {
  it("creates nothing while paused", async () => {
    const { token, userId } = await signUp();
    const gym = await createCategory(token, "Gym");
    const rule = await createRule(token, { categoryId: gym.id, frequency: "WEEKLY", startDate: iso(today) });

    const res = await as(token).patch(`/recurring/${rule.id}`, { paused: true });
    expect(res.body.status).toBe("paused");

    await catchUp(userId, addDays(today, 30));
    expect(await occurrences(rule.id)).toHaveLength(1);
  });

  it("resumes from today without back-filling what was missed", async () => {
    const { token, userId } = await signUp();
    const gym = await createCategory(token, "Gym");
    const start = addDays(today, -21);
    // paused three weeks ago, before its first occurrence was created
    const rule = await prisma.recurringTransaction.create({
      data: { amount: 5000, type: "EXPENSE", frequency: "WEEKLY", startDate: start, nextDate: start, paused: true, userId, categoryId: gym.id },
    });

    const res = await as(token).patch(`/recurring/${rule.id}`, { paused: false });

    expect(res.body.status).toBe("active");
    expect((await occurrences(rule.id)).map((o) => o.date)).toEqual([iso(today)]);
    expect(iso(new Date(res.body.nextDate))).toBe(iso(addDays(today, 7)));
  });

  it("rejects a body without paused", async () => {
    const { token } = await signUp();
    const gym = await createCategory(token, "Gym");
    const rule = await createRule(token, { categoryId: gym.id, startDate: iso(addDays(today, 3)) });

    expect((await as(token).patch(`/recurring/${rule.id}`, { paused: "yes" })).status).toBe(400);
  });
});

describe("DELETE /recurring/:id", () => {
  it("stops the rule but keeps the transactions it created", async () => {
    const { token } = await signUp();
    const rent = await createCategory(token, "Rent");
    const rule = await createRule(token, { categoryId: rent.id, startDate: iso(nthOccurrence(today, "MONTHLY", -1)) });

    const res = await as(token).delete(`/recurring/${rule.id}`);

    expect(res.status).toBe(204);
    const list = await as(token).get("/transactions");
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.every((t: { recurringId: number | null }) => t.recurringId === null)).toBe(true);
    expect((await as(token).get("/recurring")).body).toEqual([]);
  });
});

describe("isolation", () => {
  it("keeps each user's recurring transactions private", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const adaRent = await createCategory(ada.token, "Rent");
    const bobFood = await createCategory(bob.token, "Food");
    const rule = await createRule(ada.token, { categoryId: adaRent.id, startDate: iso(addDays(today, 5)) });
    const body = { categoryId: bobFood.id, startDate: iso(today), amount: 1, type: "EXPENSE", frequency: "WEEKLY" };

    expect((await as(bob.token).get("/recurring")).body).toEqual([]);
    expect((await as(bob.token).put(`/recurring/${rule.id}`, body)).status).toBe(404);
    expect((await as(bob.token).patch(`/recurring/${rule.id}`, { paused: true })).status).toBe(404);
    expect((await as(bob.token).delete(`/recurring/${rule.id}`)).status).toBe(404);
    expect((await as(bob.token).post("/recurring", { ...body, categoryId: adaRent.id })).status).toBe(400);
    expect(await prisma.recurringTransaction.findUnique({ where: { id: rule.id } })).toMatchObject({ paused: false });
  });

  it("only catches up the signed-in user's rules", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const rent = await createCategory(ada.token, "Rent");
    await prisma.recurringTransaction.create({
      data: { amount: 1000, type: "EXPENSE", frequency: "MONTHLY", startDate: today, nextDate: today, userId: ada.userId, categoryId: rent.id },
    });

    await as(bob.token).get("/transactions");

    expect(await prisma.transaction.count()).toBe(0);
  });

  it("requires a token", async () => {
    expect((await request(app).get("/recurring")).status).toBe(401);
  });
});
