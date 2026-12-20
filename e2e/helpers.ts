import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import { API_URL } from "./env";

export { expect };

// Fixed exchange rates, so no test depends on the outside rates service.
export const RATES = { NGN: 1, USD: 0.0008, GBP: 0.0006, EUR: 0.0007, KES: 0.09, GHS: 0.008, ZAR: 0.012, CAD: 0.001 };

// Every test gets the faked rates automatically.
export const test = base.extend<{ fakeRates: void }>({
  fakeRates: [
    async ({ page }, use) => {
      await page.route("**/rates", (route) =>
        route.fulfill({ json: { base: "NGN", rates: RATES, updatedAt: new Date().toISOString() } })
      );
      await use();
    },
    { auto: true },
  ],
});

export type TestUser = { email: string; password: string; name: string; token: string; user: object };

let counter = 0;
export function uniqueEmail(prefix = "e2e") {
  return `${prefix}-${Date.now()}-${process.pid}-${counter++}@example.com`;
}

// A fresh account made through the API, so each test starts with an empty, private set of data.
export async function newUser(request: APIRequestContext, name = "Ada Lovelace"): Promise<TestUser> {
  const email = uniqueEmail();
  const password = "password123";
  const res = await request.post(`${API_URL}/auth/register`, { data: { email, password, name } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const body = await res.json();
  return { email, password, name, token: body.token, user: body.user };
}

export async function apiPost<T = Record<string, unknown>>(request: APIRequestContext, user: TestUser, path: string, data: object) {
  const res = await request.post(`${API_URL}${path}`, { data, headers: { Authorization: `Bearer ${user.token}` } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as T;
}

export async function apiGet<T = unknown>(request: APIRequestContext, user: TestUser, path: string) {
  const res = await request.get(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${user.token}` } });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as T;
}

// Signed in without going through the form: the app reads these two keys on load.
export async function signInAs(page: Page, user: TestUser, path = "/") {
  await page.addInitScript(
    ({ token, user }) => {
      if (!sessionStorage.getItem("e2e-signed-in")) {
        localStorage.setItem("token", token);
        localStorage.setItem("user", JSON.stringify(user));
        sessionStorage.setItem("e2e-signed-in", "1"); // only once, so logging out stays logged out
      }
    },
    { token: user.token, user: user.user }
  );
  await page.goto(path);
}

export const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => today().slice(0, 7);

// Choose an option in one of the app's dropdowns (Headless UI listbox), by its label.
export async function choose(page: Page, label: string | RegExp, option: string, scope = page.locator("body")) {
  await scope.getByRole("button", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
