import { choose, expect, newUser, signInAs, test } from "../helpers";

test("choosing 'Every month' in the add form sets up a recurring rule", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/transactions");
  await page.getByRole("button", { name: "Add transaction" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("4400");
  await dialog.getByLabel("New category name").fill("Subscriptions");
  await dialog.getByLabel("Note (optional)").fill("streaming plan");
  await choose(page, /^Repeat/, "Every month", dialog);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Recurring transaction set up")).toBeVisible();

  // today's occurrence is created straight away, marked as recurring
  const row = page.getByRole("listitem").filter({ hasText: "streaming plan" });
  await expect(row.getByLabel("Recurring")).toBeVisible();

  await page.getByRole("navigation").getByRole("link", { name: "Recurring" }).click();
  const rule = page.getByRole("listitem").filter({ hasText: "streaming plan" });
  await expect(rule).toContainText("Monthly on the");
  await expect(rule).toContainText("₦4,400");
});

test("a recurring rule can be paused and resumed", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/recurring");
  await page.getByRole("button", { name: "Add recurring" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("120000");
  await dialog.getByLabel("New category name").fill("Rent");
  await dialog.getByLabel("Note (optional)").fill("apartment");
  await dialog.getByRole("button", { name: "Save" }).click();

  const rule = page.getByRole("listitem").filter({ hasText: "apartment" });
  await rule.getByRole("button", { name: "Pause" }).click();
  await expect(rule).toContainText(/paused/i);
  await rule.getByRole("button", { name: "Resume" }).click();
  await expect(rule.getByRole("button", { name: "Pause" })).toBeVisible();
});
