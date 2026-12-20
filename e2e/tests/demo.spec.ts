import { expect, test } from "../helpers";

test("the demo button opens a dashboard full of sample data", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Explore the demo/ }).click();

  await expect(page.getByRole("heading", { name: /, Demo 👋/ })).toBeVisible();
  await expect(page.getByText("You're over budget on Entertainment")).toBeVisible();
  await expect(page.getByText("Upcoming")).toBeVisible();
});

test("the shared demo account can't change its password, name or be deleted", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Explore the demo/ }).click();
  await expect(page.getByRole("heading", { name: /, Demo 👋/ })).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByLabel("Current password")).toBeDisabled();
  await expect(page.getByLabel("Name")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
});
