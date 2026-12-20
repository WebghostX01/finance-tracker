import { describe, expect, it } from "vitest";
import { as, createCategory, createTransaction, signUp } from "./helpers.js";

const row = (overrides: Record<string, unknown> = {}) => ({
  date: "2026-03-10",
  amount: 1500,
  type: "EXPENSE",
  category: "Transport",
  note: "Bus fare",
  ...overrides,
});

// split the export into lines, without the byte order mark
const csvLines = (text: string) => text.replace(/^\uFEFF/, "").trimEnd().split("\r\n");

describe("GET /transactions/export", () => {
  it("returns a CSV file, oldest first, with readable columns", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const salary = await createCategory(token, "Salary");
    await createTransaction(token, { categoryId: food.id, amount: 2500.5, date: "2026-03-08", note: "Groceries" });
    await createTransaction(token, { categoryId: salary.id, type: "INCOME", amount: 450000, date: "2026-03-01" });

    const res = await as(token).get("/transactions/export");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toBe('attachment; filename="trackr-transactions-all.csv"');
    expect(res.text.startsWith("\uFEFF")).toBe(true); // so Excel reads it as UTF-8
    expect(csvLines(res.text)).toEqual([
      "Date,Type,Category,Amount,Note",
      "2026-03-01,Income,Salary,450000.00,",
      "2026-03-08,Expense,Food,2500.50,Groceries",
    ]);
  });

  it("escapes commas, quotes and line breaks", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food, drinks");
    await createTransaction(token, { categoryId: food.id, note: 'Said "thanks", then\nleft' });

    const res = await as(token).get("/transactions/export");

    expect(res.text).toContain('"Food, drinks"');
    expect(res.text).toContain('"Said ""thanks"", then\nleft"');
  });

  it.each(["=SUM(A1:A9)", "+2348012345678", "-1", "@cmd"])("neutralises %s so spreadsheets don't run it", async (note) => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createTransaction(token, { categoryId: food.id, note });

    const res = await as(token).get("/transactions/export");
    expect(csvLines(res.text)[1]).toMatch(new RegExp(`,'${note.replace(/[+()=]/g, "\\$&")}$`));
  });

  it("applies the month and category filters, and names the file after the month", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    const rent = await createCategory(token, "Rent");
    await createTransaction(token, { categoryId: food.id, date: "2026-03-05", note: "march food" });
    await createTransaction(token, { categoryId: rent.id, date: "2026-03-01", note: "march rent" });
    await createTransaction(token, { categoryId: food.id, date: "2026-04-02", note: "april food" });

    const res = await as(token).get(`/transactions/export?month=2026-03&categoryId=${food.id}`);

    expect(res.headers["content-disposition"]).toContain("trackr-transactions-2026-03.csv");
    expect(csvLines(res.text).slice(1)).toEqual(["2026-03-05,Expense,Food,1000.00,march food"]);
  });

  it("only exports your own transactions", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const food = await createCategory(ada.token, "Food");
    await createTransaction(ada.token, { categoryId: food.id });

    const res = await as(bob.token).get("/transactions/export");
    expect(csvLines(res.text)).toEqual(["Date,Type,Category,Amount,Note"]);
  });

  it("requires a token", async () => {
    const res = await as("bad-token").get("/transactions/export");
    expect(res.status).toBe(401);
  });
});

describe("POST /transactions/import", () => {
  it("imports rows, creating missing categories and reusing existing ones whatever their case", async () => {
    const { token } = await signUp();
    await createCategory(token, "Food");

    const res = await as(token).post("/transactions/import", {
      rows: [
        row({ category: "food", note: "Groceries", amount: 12000 }),
        row({ category: "Salary", type: "INCOME", amount: 450000, note: "December salary" }),
        row({ category: "salary", type: "INCOME", amount: 50000, note: "Bonus" }),
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: 3, summary: { new: 3, duplicate: 0, error: 0 }, newCategories: ["Salary"] });

    const categories = (await as(token).get("/categories")).body.map((c: { name: string }) => c.name);
    expect(categories).toEqual(["Food", "Salary"]);
    const list = (await as(token).get("/transactions")).body.items;
    expect(list).toHaveLength(3);
    expect(list.find((t: { note: string }) => t.note === "Groceries").category.name).toBe("Food");
  });

  it("a dry run reports what would happen but saves nothing", async () => {
    const { token } = await signUp();

    const res = await as(token).post("/transactions/import", {
      dryRun: true,
      rows: [row(), row({ amount: -5 })],
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      dryRun: true,
      summary: { new: 1, duplicate: 0, error: 1 },
      rows: [
        { row: 1, status: "new" },
        { row: 2, status: "error", message: "Amount must be more than 0" },
      ],
      newCategories: ["Transport"],
    });
    expect((await as(token).get("/transactions")).body.items).toEqual([]);
    expect((await as(token).get("/categories")).body).toEqual([]);
  });

  it("skips duplicates of existing transactions and of earlier rows in the file", async () => {
    const { token } = await signUp();
    const transport = await createCategory(token, "Transport");
    await createTransaction(token, { categoryId: transport.id, amount: 1500, date: "2026-03-10", note: "Bus fare" });

    const res = await as(token).post("/transactions/import", {
      rows: [
        row({ note: "BUS FARE" }), // same as the existing one, ignoring case
        row({ date: "2026-03-11", note: "Uber" }),
        row({ date: "2026-03-11", note: "Uber" }), // same as row 2
        row({ date: "2026-03-11", note: "Uber", amount: 1600 }), // different amount: not a duplicate
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body.summary).toEqual({ new: 2, duplicate: 2, error: 0 });
    expect(res.body.rows).toEqual([
      { row: 1, status: "duplicate", message: "Already in your transactions" },
      { row: 2, status: "new" },
      { row: 3, status: "duplicate", message: "Same as row 2" },
      { row: 4, status: "new" },
    ]);
    expect((await as(token).get("/transactions")).body.items).toHaveLength(3);
  });

  it.each([
    ["a date in the wrong format", { date: "10/03/2026" }, "Date doesn't match the chosen date format"],
    ["a date that doesn't exist", { date: "2026-02-30" }, "Date isn't a real calendar date"],
    ["a missing amount", { amount: null }, "Amount is missing or not a number"],
    ["an unknown type", { type: "TRANSFER" }, "Type must be income or expense"],
    ["a blank category", { category: "  " }, "Category is missing"],
    ["a note over 200 characters", { note: "x".repeat(201) }, "Note is longer than 200 characters"],
  ])("reports %s with its row number", async (_label, override, message) => {
    const { token } = await signUp();

    const res = await as(token).post("/transactions/import", { dryRun: true, rows: [row(), row(override)] });
    expect(res.body.rows[1]).toEqual({ row: 2, status: "error", message });
  });

  it("saves nothing when a real import contains an invalid row", async () => {
    const { token } = await signUp();

    const res = await as(token).post("/transactions/import", { rows: [row(), row({ date: "not a date" })] });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Some rows have errors/);
    expect((await as(token).get("/transactions")).body.items).toEqual([]);
    expect((await as(token).get("/categories")).body).toEqual([]);
  });

  it("accepts 1,000 rows and rejects 1,001", async () => {
    const { token } = await signUp();
    const rows = Array.from({ length: 1001 }, (_, i) => row({ note: `row ${i}` }));

    const tooMany = await as(token).post("/transactions/import", { dryRun: true, rows });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error).toBe("A file can have at most 1000 rows");

    const max = await as(token).post("/transactions/import", { rows: rows.slice(0, 1000) });
    expect(max.status).toBe(201);
    expect(max.body.created).toBe(1000);
  });

  it("rejects an empty file", async () => {
    const { token } = await signUp();
    const res = await as(token).post("/transactions/import", { rows: [] });
    expect(res.status).toBe(400);
  });

  it("imports into your own account only, never linking to another user's category", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    await createCategory(ada.token, "Transport");

    const res = await as(bob.token).post("/transactions/import", { rows: [row()] });

    expect(res.body.newCategories).toEqual(["Transport"]); // Bob gets his own, not Ada's
    expect((await as(ada.token).get("/transactions")).body.items).toEqual([]);
    const [bobs] = (await as(bob.token).get("/transactions")).body.items;
    expect(bobs.category.name).toBe("Transport");
  });

  it("round-trips: an exported file imports back as all duplicates", async () => {
    const { token } = await signUp();
    const food = await createCategory(token, "Food");
    await createTransaction(token, { categoryId: food.id, amount: 2500.5, date: "2026-03-08", note: "Groceries" });

    const [, line] = csvLines((await as(token).get("/transactions/export")).text);
    const [date, type, category, amount, note] = line!.split(",");
    const res = await as(token).post("/transactions/import", {
      dryRun: true,
      rows: [{ date, type: type!.toUpperCase(), category, amount: Number(amount), note }],
    });

    expect(res.body.rows).toEqual([{ row: 1, status: "duplicate", message: "Already in your transactions" }]);
  });
});
