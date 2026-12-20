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
      (await as(token).get(`/transactions${query}`)).body.items.map((t: { note: string }) => t.note);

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
    expect((await as(token).get("/transactions")).body.items).toEqual([]);
  });

  it("returns 404 for a transaction that doesn't exist", async () => {
    const { token } = await signUp();
    expect((await as(token).delete("/transactions/99999")).status).toBe(404);
  });
});

describe("transactions list: pages and totals", () => {
  type Item = { id: number; note: string; date: string };
  type Page = { items: Item[]; nextCursor: string | null; total: number; totals: { income: string; expense: string } };

  // n transactions through the import endpoint (one request), notes "t1".."tn"
  async function addMany(token: string, n: number, day: (i: number) => string, extra: Record<string, unknown> = {}) {
    const rows = Array.from({ length: n }, (_, i) => ({
      date: day(i),
      amount: 100,
      type: "EXPENSE",
      category: "Food",
      note: `t${i + 1}`,
      ...extra,
    }));
    const res = await as(token).post("/transactions/import", { rows });
    expect(res.status).toBe(201);
  }

  async function allPages(token: string, query = "") {
    const pages: Page[] = [];
    let cursor: string | null = null;
    do {
      const sep = query ? "&" : "?";
      const url: string = `/transactions${query}${cursor ? `${sep}cursor=${encodeURIComponent(cursor)}` : ""}`;
      const res = await as(token).get(url);
      expect(res.status).toBe(200);
      pages.push(res.body as Page);
      cursor = (res.body as Page).nextCursor;
    } while (cursor && pages.length < 10);
    return pages;
  }

  const spread = (i: number) => `2026-03-${String((i % 28) + 1).padStart(2, "0")}`;

  it("returns 50 at a time, and the pages join up with no gaps or repeats", async () => {
    const { token } = await signUp();
    await addMany(token, 120, spread);

    const pages = await allPages(token);
    expect(pages.map((p) => p.items.length)).toEqual([50, 50, 20]);
    expect(pages.at(-1)?.nextCursor).toBeNull();

    const ids = pages.flatMap((p) => p.items.map((t) => t.id));
    expect(new Set(ids).size).toBe(120);

    // newest first throughout, with id breaking ties on the same day
    const rows = pages.flatMap((p) => p.items);
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = [rows[i - 1]!, rows[i]!];
      expect(a.date > b.date || (a.date === b.date && a.id > b.id)).toBe(true);
    }
  });

  it("keeps same-day transactions in a stable order across pages", async () => {
    const { token } = await signUp();
    await addMany(token, 75, () => "2026-03-10"); // all on one day

    const first = (await allPages(token)).flatMap((p) => p.items.map((t) => t.id));
    const again = (await allPages(token)).flatMap((p) => p.items.map((t) => t.id));
    expect(first).toHaveLength(75);
    expect(new Set(first).size).toBe(75);
    expect(again).toEqual(first);
  });

  it("doesn't repeat or skip rows when one is added between pages", async () => {
    const { token } = await signUp();
    await addMany(token, 60, spread);

    const page1 = (await as(token).get("/transactions")).body as Page;
    await createTransaction(token, { categoryId: (await createCategory(token, "Late")).id, date: "2026-03-31", note: "new" });
    const page2 = (await as(token).get(`/transactions?cursor=${page1.nextCursor}`)).body as Page;

    const ids = [...page1.items, ...page2.items].map((t) => t.id);
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
  });

  it("applies the filters across pages, and the totals cover every match", async () => {
    const { token } = await signUp();
    await addMany(token, 55, spread); // March expenses, 100 each
    await addMany(token, 3, () => "2026-03-05", { type: "INCOME", amount: 1000, category: "Salary" });
    await addMany(token, 5, () => "2026-04-02", { amount: 7 }); // April, not counted

    const pages = await allPages(token, "?month=2026-03");
    expect(pages.flatMap((p) => p.items)).toHaveLength(58);
    expect(pages[0]).toMatchObject({ total: 58, totals: { income: "3000", expense: "5500" } });

    const food = (await as(token).get("/categories")).body.find((c: { name: string }) => c.name === "Food");
    const foodPages = await allPages(token, `?month=2026-03&categoryId=${food.id}`);
    expect(foodPages.map((p) => p.items.length)).toEqual([50, 5]);
    expect(foodPages[0]).toMatchObject({ total: 55, totals: { income: "0", expense: "5500" } });
  });

  it("refuses a cursor that's been tampered with", async () => {
    const { token } = await signUp();
    for (const bad of ["nonsense", Buffer.from("not-a-date_5").toString("base64url"), Buffer.from("2026-03-01T00:00:00.000Z_x").toString("base64url")]) {
      const res = await as(token).get(`/transactions?cursor=${bad}`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Invalid cursor");
    }
  });

  it("a cursor from another user's list only ever pages through your own", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    await addMany(ada.token, 60, spread);
    await addMany(bob.token, 2, spread);

    const adaPage = (await as(ada.token).get("/transactions")).body as Page;
    const bobWithAdasCursor = (await as(bob.token).get(`/transactions?cursor=${adaPage.nextCursor}`)).body as Page;
    const bobIds = new Set(((await as(bob.token).get("/transactions")).body as Page).items.map((t) => t.id));
    expect(bobWithAdasCursor.items.every((t) => bobIds.has(t.id))).toBe(true);
    expect(bobWithAdasCursor.total).toBe(2);
  });
});
