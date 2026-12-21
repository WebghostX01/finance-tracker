import { apiPost, expect, newUser, signInAs, test, today } from "../helpers";

test("overspending a budget shows the red alert on the dashboard", async ({ page, request }) => {
  const user = await newUser(request);
  const food = await apiPost<{ id: number }>(request, user, "/categories", { name: "Food" });
  await apiPost(request, user, "/transactions", { amount: 8000, type: "EXPENSE", date: today(), categoryId: food.id });
  await signInAs(page, user, "/budgets");

  await page.getByLabel("Monthly budget for Food", { exact: true }).fill("5000");
  await page.getByRole("listitem").filter({ hasText: "Food" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Budget saved for Food")).toBeVisible();

  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("You're over budget on Food (₦8,000 of ₦5,000)")).toBeVisible();
});

test("a budget can be removed again", async ({ page, request }) => {
  const user = await newUser(request);
  await apiPost(request, user, "/categories", { name: "Transport" });
  await signInAs(page, user, "/budgets");

  const row = page.getByRole("listitem").filter({ hasText: "Transport" });
  await page.getByLabel("Monthly budget for Transport", { exact: true }).fill("20000");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Budget saved for Transport")).toBeVisible();

  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Budget removed from Transport")).toBeVisible();
  await expect(page.getByLabel("Monthly budget for Transport", { exact: true })).toHaveValue("");
});
