import type { Page } from "@playwright/test";
import { apiGet, apiPost, expect, newUser, signInAs, test } from "../helpers";

const card = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Insights", exact: true }) });

test("a new user sees how to get insights", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await expect(card(page)).toContainText("Add a few transactions and insights will appear here.");
});

test("insights describe the month's spending in plain words", async ({ page, request }) => {
  const user = await newUser(request);
  // the month the dashboard describes: this month, or last month in its first 3 days
  const { month } = await apiGet<{ month: string }>(request, user, "/insights");
  const rent = await apiPost<{ id: number }>(request, user, "/categories", { name: "Rent" });
  const food = await apiPost<{ id: number }>(request, user, "/categories", { name: "Food" });
  await apiPost(request, user, "/transactions", { amount: 120000, type: "EXPENSE", date: `${month}-01`, categoryId: rent.id, note: "flat" });
  await apiPost(request, user, "/transactions", { amount: 30000, type: "EXPENSE", date: `${month}-01`, categoryId: food.id });

  await signInAs(page, user);
  const insights = card(page);
  await expect(insights).toContainText("Rent is 80% of your spending (₦120,000).");
  await expect(insights).toContainText("Your biggest expense was ₦120,000 on Rent (flat)");
});

test("the demo account has insights", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(page.getByRole("heading", { name: /Demo/ })).toBeVisible();
  await expect(card(page).getByRole("listitem").first()).toBeVisible();
});
