import { expect, newUser, signInAs, test, uniqueEmail } from "../helpers";

test("signing up with a name lands on the dashboard, greeted by first name", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("radio", { name: "Sign up" }).click();
  await page.getByLabel("Name").fill("Grace Hopper");
  await page.getByLabel("Email").fill(uniqueEmail("signup"));
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: /, Grace 👋/ })).toBeVisible();
  await expect(page.getByText("Net Balance")).toBeVisible();
});

test("a wrong password shows an error and stays on the login page", async ({ page, request }) => {
  const user = await newUser(request);
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();

  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("logging in with the right password works", async ({ page, request }) => {
  const user = await newUser(request, "Ada Lovelace");
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();

  await expect(page.getByRole("heading", { name: /, Ada 👋/ })).toBeVisible();
});

test("logging out asks first, then confirms with a toast", async ({ page, request }) => {
  await signInAs(page, await newUser(request));
  await expect(page.getByText("Net Balance")).toBeVisible();

  const sidebarLogOut = page.locator("aside").getByRole("button", { name: "Log out" });
  await sidebarLogOut.click();
  // (Headless UI's dialog element itself has no size, so check what's inside it)
  const dialog = page.getByRole("dialog", { name: "Log out?" });
  const message = dialog.getByText("You'll need to log in again to see your finances.");
  await expect(message).toBeVisible();

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(message).toBeHidden(); // closed, after its fade-out
  await expect(page.getByText("Net Balance")).toBeVisible(); // still signed in

  await sidebarLogOut.click();
  await dialog.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("You've been logged out")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull();
});

test("an expired login sends you back to log in, with a note", async ({ page, request }) => {
  const user = await newUser(request);
  await signInAs(page, { ...user, token: "expired-or-tampered-token" });

  await expect(page).toHaveURL(/\/login\?expired=1/);
  await expect(page.getByText("Your session expired. Please log in again.")).toBeVisible();
});
