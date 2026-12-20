import { apiPost, choose, expect, newUser, signInAs, test, today } from "../helpers";

test("adding an expense creates its category and shows it in the list", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/transactions");
  await page.getByRole("button", { name: "Add transaction" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("2500");
  // a new user has no categories, so the form goes straight to creating one
  await dialog.getByLabel("New category name").fill("Groceries");
  await dialog.getByLabel("Note (optional)").fill("weekly shop");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Expense added")).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "weekly shop" });
  await expect(row).toContainText("Groceries");
  await expect(row).toContainText("₦2,500");
});

test("editing a transaction opens it filled in and saves the change", async ({ page, request }) => {
  const user = await newUser(request);
  const cat = await apiPost<{ id: number }>(request, user, "/categories", { name: "Transport" });
  await apiPost(request, user, "/transactions", { amount: 1200, type: "EXPENSE", date: today(), note: "bus fare", categoryId: cat.id });
  await signInAs(page, user, "/transactions");

  const row = page.getByRole("listitem").filter({ hasText: "bus fare" });
  await row.getByRole("button", { name: "Edit" }).click();
  const amount = page.getByRole("dialog").getByLabel(/^Amount/);
  await expect(amount).toHaveValue("1200");
  await amount.fill("1500");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Transaction updated")).toBeVisible();
  await expect(row).toContainText("₦1,500");
});

test("deleting a transaction asks first, then removes it", async ({ page, request }) => {
  const user = await newUser(request);
  const cat = await apiPost<{ id: number }>(request, user, "/categories", { name: "Fun" });
  await apiPost(request, user, "/transactions", { amount: 5000, type: "EXPENSE", date: today(), note: "cinema", categoryId: cat.id });
  await signInAs(page, user, "/transactions");

  const row = page.getByRole("listitem").filter({ hasText: "cinema" });
  await row.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete transaction?" });
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(row).toHaveCount(0);
});

test("the category filter shows only that category, and clearing it shows everything", async ({ page, request }) => {
  const user = await newUser(request);
  const rent = await apiPost<{ id: number }>(request, user, "/categories", { name: "Rent" });
  const food = await apiPost<{ id: number }>(request, user, "/categories", { name: "Food" });
  await apiPost(request, user, "/transactions", { amount: 120000, type: "EXPENSE", date: today(), note: "flat", categoryId: rent.id });
  await apiPost(request, user, "/transactions", { amount: 9000, type: "EXPENSE", date: today(), note: "market", categoryId: food.id });
  await signInAs(page, user, "/transactions");

  const rows = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Edit" }) });
  await expect(rows).toHaveCount(2);

  await choose(page, /^Category/, "Rent");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("flat");

  await choose(page, /^Category/, "All categories");
  await expect(rows).toHaveCount(2);
});

test("Add Income from the dashboard starts on Income and updates the totals", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await page.getByRole("button", { name: "Add Income" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "Income" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByLabel(/^Amount/).fill("50000");
  await dialog.getByLabel("New category name").fill("Salary");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Income added")).toBeVisible();
  await expect(page.getByText("₦50,000").first()).toBeVisible();
});

test("long lists load 50 at a time, and the summary covers every match", async ({ page, request }) => {
  const user = await newUser(request);
  const rows = [
    ...Array.from({ length: 55 }, (_, i) => ({ date: today(), amount: 100, type: "EXPENSE", category: "Food", note: `item ${i + 1}` })),
    ...Array.from({ length: 5 }, (_, i) => ({ date: today(), amount: 1000, type: "INCOME", category: "Salary", note: `pay ${i + 1}` })),
  ];
  await apiPost(request, user, "/transactions/import", { rows }); // 60 in one request
  await signInAs(page, user, "/transactions");

  const summary = page.getByTestId("list-summary");
  await expect(summary).toContainText("60 transactions");
  await expect(summary).toContainText("Income ₦5,000");
  await expect(summary).toContainText("Expenses ₦5,500");

  const rowsShown = page.getByRole("main").getByRole("listitem");
  await expect(rowsShown).toHaveCount(50);
  await expect(page.getByText("Showing 50 of 60")).toBeVisible();

  await page.getByRole("button", { name: "Load more" }).click();
  await expect(rowsShown).toHaveCount(60);
  await expect(page.getByRole("button", { name: "Load more" })).toBeHidden(); // nothing left to load

  // a filter starts again from the first page, and the summary follows it
  await choose(page, /^Category/, "Salary");
  await expect(rowsShown).toHaveCount(5);
  await expect(summary).toContainText("5 transactions");
  await expect(summary).toContainText("Expenses ₦0");
});
