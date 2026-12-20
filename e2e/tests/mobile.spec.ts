import { expect, newUser, signInAs, test } from "../helpers";
import type { Page } from "@playwright/test";

// Runs at iPhone 13 size (see playwright.config.ts): real layout, measured.

const pageScrolls = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);

test("the login page fits the screen without scrolling, in both modes", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  expect(await pageScrolls(page)).toBe(false);

  await page.getByRole("radio", { name: "Sign up" }).click();
  await expect(page.getByLabel("Name")).toBeVisible();
  expect(await pageScrolls(page)).toBe(false);
});

test("the menu opens and navigates", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Transactions" }).click();

  await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Budgets" })).toBeHidden(); // the menu closed itself
});

test("in the add form, the Amount and Date fields line up and stay inside the dialog", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/transactions");
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog");
  // measure once the dialog has finished zooming open, not part-way through
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));

  const amount = await dialog.getByLabel(/^Amount/).boundingBox();
  const date = await dialog.getByLabel("Date").boundingBox();
  const form = await dialog.locator("form").boundingBox();
  if (!amount || !date || !form) throw new Error("fields not visible");

  expect(Math.abs(amount.y - date.y)).toBeLessThanOrEqual(1); // same top
  expect(Math.abs(amount.height - date.height)).toBeLessThanOrEqual(1); // same height
  expect(date.x + date.width).toBeLessThanOrEqual(form.x + form.width + 1); // not poking out
});

test("form fields use 16px text, so phones don't zoom in when you tap them", async ({ page }) => {
  await page.goto("/login");
  const size = await page.getByLabel("Email").evaluate((el) => getComputedStyle(el).fontSize);
  expect(size).toBe("16px");
});
