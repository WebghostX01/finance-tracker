import { API_URL, WEB_URL } from "../env";
import { expect, newUser, signInAs, test } from "../helpers";

test("signing out other devices ends their login, and this one stays signed in", async ({ page, browser, request }) => {
  const user = await newUser(request);

  // a second device: its own browser session, with its own login
  const phoneLogin = await request.post(`${API_URL}/auth/login`, { data: { email: user.email, password: user.password } });
  const phoneContext = await browser.newContext({ baseURL: WEB_URL });
  const phone = await phoneContext.newPage();
  await signInAs(phone, { ...user, token: (await phoneLogin.json()).token });
  await expect(phone.getByRole("heading", { name: /Ada/ })).toBeVisible();

  // this device: Settings > Devices, asks first
  await signInAs(page, user, "/settings");
  await page.getByRole("button", { name: "Sign out other devices" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("You'll stay signed in here.");
  await dialog.getByRole("button", { name: "Sign out others" }).click();
  await expect(page.getByText("Signed out of every other device")).toBeVisible();

  // the phone's next request sends it to the login page with the expiry note
  await phone.getByRole("link", { name: "Transactions" }).click();
  await expect(phone).toHaveURL(/\/login\?expired=1/);

  // this device carries on, even after a reload
  await page.reload();
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: /Ada/ })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
  await phoneContext.close();
});

test("the shared demo account can't sign out other devices", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Explore the demo" }).click();
  await expect(page.getByRole("heading", { name: /Demo/ })).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Sign out other devices" })).toBeDisabled();
});
