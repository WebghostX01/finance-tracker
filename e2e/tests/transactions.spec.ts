import { apiPost, choose, expect, newUser, pickDate, signInAs, test, today } from "../helpers";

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

test("an amount can be typed in another currency while viewing naira", async ({ page, request }) => {
  const user = await newUser(request);
  await apiPost(request, user, "/categories", { name: "Subscriptions" });
  await signInAs(page, user, "/transactions");
  await page.getByRole("button", { name: "Add transaction" }).click();

  const dialog = page.getByRole("dialog");
  await choose(page, "Currency for Amount", "USD US dollar", dialog);
  await dialog.getByLabel(/^Amount/).fill("10");
  await expect(dialog.getByText("≈ ₦12,500 at today's rate")).toBeVisible(); // $10 ÷ 0.0008 (the faked rate)
  await choose(page, "Category", "Subscriptions", dialog);
  await dialog.getByLabel("Note (optional)").fill("streaming");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Expense added")).toBeVisible();
  // saved in naira; the page still shows naira
  await expect(page.getByRole("listitem").filter({ hasText: "streaming" })).toContainText("₦12,500");
});

test("the date picker sets the date and won't pick days outside the allowed range", async ({ page, request }) => {
  const user = await newUser(request);
  await apiPost(request, user, "/categories", { name: "Food" });
  await signInAs(page, user, "/transactions");

  // pick an earlier date for a transaction
  await page.getByRole("button", { name: "Add transaction" }).click();
  let dialog = page.getByRole("dialog");
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 40);
  const earlier = d.toISOString().slice(0, 10);
  await pickDate(dialog, "Date", earlier);
  await dialog.getByLabel(/^Amount/).fill("1500");
  await choose(page, "Category", "Food", dialog);
  await dialog.getByLabel("Note (optional)").fill("back-dated");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Expense added")).toBeVisible();

  // it lands in its own month: pick that month in the filter
  const [y, m] = earlier.split("-").map(Number);
  const monthName = new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  await page.getByRole("button", { name: /^Month:/ }).click();
  for (let shown = new Date().getUTCFullYear(); shown > y; shown--) await page.getByRole("button", { name: "Previous year" }).click();
  await page.getByRole("button", { name: monthName, exact: true }).click();
  await expect(page.getByRole("button", { name: `Month: ${monthName}` })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "back-dated" })).toBeVisible();

  // a goal's target date can't be in the past: yesterday is greyed out and can't be chosen
  await page.getByRole("link", { name: "Goals" }).click();
  await page.getByRole("button", { name: "New goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("By (optional)", { exact: true }).click();
  // "today" in the forms is the UTC date, like the rest of the app
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const iso = yesterday.toISOString().slice(0, 10);
  const calendar = page.locator(".trackr-calendar");
  // the calendar opens on today's month; yesterday may be in last month, which the min date hides
  if (iso.slice(0, 7) === today().slice(0, 7)) {
    await expect(calendar.locator(`[data-day="${iso}"] button`)).toBeDisabled();
  } else {
    await expect(calendar.getByRole("button", { name: /previous month/i })).toHaveAttribute("aria-disabled", "true");
  }
});

test("opening the date picker doesn't scroll the page behind the form", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const user = await newUser(request);
  const cat = await apiPost<{ id: number }>(request, user, "/categories", { name: "Food" });
  for (let i = 0; i < 25; i++) await apiPost(request, user, "/transactions", { amount: 100, type: "EXPENSE", date: today(), categoryId: cat.id });
  await signInAs(page, user, "/transactions");
  await expect(page.getByRole("listitem")).toHaveCount(25);

  // edit a transaction far down the list
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole("button", { name: /edit/i }).last().click();
  const dialog = page.getByRole("dialog");
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const before = await page.evaluate(() => window.scrollY);

  await dialog.getByLabel("Date", { exact: true }).click();
  await expect(page.locator(".trackr-calendar [aria-selected=true] button")).toBeFocused(); // keyboard users still land on the day
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});
