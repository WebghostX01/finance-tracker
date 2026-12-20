import { apiPost, choose, expect, newUser, signInAs, test, today } from "../helpers";

test("dark mode from the top bar survives a reload, with no white flash", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  // the class must be there before the app's JavaScript runs: check it at the very first moment
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      (window as unknown as { darkAtLoad: boolean }).darkAtLoad = document.documentElement.classList.contains("dark");
    });
  });
  await page.reload();
  expect(await page.evaluate(() => (window as unknown as { darkAtLoad: boolean }).darkAtLoad)).toBe(true);
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).not.toBe("rgb(248, 250, 252)"); // the light page colour
});

test("switching to US dollars converts every amount", async ({ page, request }) => {
  const user = await newUser(request);
  const cat = await apiPost<{ id: number }>(request, user, "/categories", { name: "Rent" });
  await apiPost(request, user, "/transactions", { amount: 100000, type: "EXPENSE", date: today(), categoryId: cat.id });
  await signInAs(page, user, "/settings");

  await choose(page, "Currency", "US dollar ($)");
  await expect(page.getByText("Amounts now shown in USD")).toBeVisible();

  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByText("$80").first()).toBeVisible(); // ₦100,000 × 0.0008 (the faked rate)
  await expect(page.getByText("₦100,000")).toHaveCount(0);
});

test("changing your name updates the dashboard greeting", async ({ page, request }) => {
  await signInAs(page, await newUser(request, "Ada Lovelace"), "/settings");
  await page.getByLabel("Name").fill("Grace Hopper");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved")).toBeVisible();

  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: /, Grace 👋/ })).toBeVisible();
});
