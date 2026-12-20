import { expect, newUser, signInAs, test } from "../helpers";

// Each page is its own file, downloaded when first opened (client/src/App.tsx).

const pages: [path: string, heading: string | RegExp][] = [
  ["/", /Good (morning|afternoon|evening)/],
  ["/transactions", "Transactions"],
  ["/budgets", "Budgets"],
  ["/import", "Import transactions"],
  ["/recurring", "Recurring"],
  ["/categories", "Categories"],
  ["/settings", "Settings"],
];

test("every page opens directly by its address", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  for (const [path, heading] of pages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("the login page loads only what it needs, then fetches the dashboard in the background", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "script") scripts.push(new URL(r.url()).pathname);
  });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  // other pages' code never loads on the login page
  for (const name of ["Settings", "Budgets", "ImportTransactions", "Recurring", "Categories", "Transactions"]) {
    expect(scripts.some((s) => s.includes(`/${name}-`)), `${name} loaded on the login page`).toBe(false);
  }
  // the dashboard's does, shortly after, so logging in feels instant
  await expect.poll(() => scripts.some((s) => s.includes("/Dashboard-")), { timeout: 10_000 }).toBe(true);
});

test("a page whose code fails to download recovers by reloading, not a blank screen", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await expect(page.getByRole("heading", { level: 1, name: /Good/ })).toBeVisible();

  // as if a deploy had happened since the tab opened: the first request for Budgets' file fails
  let blocked = 0;
  await page.route("**/assets/Budgets-*.js", (route) => (blocked++ === 0 ? route.abort() : route.continue()));
  let loads = 0;
  page.on("load", () => loads++);

  await page.getByRole("navigation").getByRole("link", { name: "Budgets" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Budgets" })).toBeVisible();
  expect(blocked).toBeGreaterThanOrEqual(2); // it failed once, then loaded
  expect(loads).toBe(1); // after exactly one reload
  await expect(page).toHaveURL(/\/budgets$/);
});
