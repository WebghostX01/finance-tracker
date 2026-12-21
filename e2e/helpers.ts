import { readFileSync } from "node:fs";
import { test as base, expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./env";

export { expect };

// Fixed exchange rates, so no test depends on the outside rates service.
export const RATES = { NGN: 1, USD: 0.0008, GBP: 0.0006, EUR: 0.0007, KES: 0.09, GHS: 0.008, ZAR: 0.012, CAD: 0.001 };

// The live site's security headers (client/vercel.json, which Vercel applies), with the live
// API's address swapped for the local one. vite preview doesn't read that file, so the tests do.
const LIVE_API = "https://finance-tracker-ui6h.onrender.com";
export const HEADERS_FILE = new URL("../client/vercel.json", import.meta.url);
type VercelConfig = { headers: { source: string; headers: { key: string; value: string }[] }[] };
export function siteHeaders(): Record<string, string> {
  const config = JSON.parse(readFileSync(HEADERS_FILE, "utf8")) as VercelConfig;
  const everyPage = config.headers.find((rule) => rule.source === "/(.*)");
  if (!everyPage) throw new Error("client/vercel.json has no headers rule for every page");
  return Object.fromEntries(everyPage.headers.map(({ key, value }) => [key, value.replaceAll(LIVE_API, API_URL)]));
}

type CspViolation = { directive: string; blocked: string; source: string };

export const test = base.extend<{ fakeRates: void; siteSecurity: CspViolation[] }>({
  // Every test gets the faked rates automatically.
  fakeRates: [
    async ({ page }, use) => {
      await page.route("**/rates", (route) =>
        route.fulfill({ json: { base: "NGN", rates: RATES, updatedAt: new Date().toISOString() } })
      );
      await use();
    },
    { auto: true },
  ],

  // Every page runs under the real Content-Security-Policy, and any test that makes the browser
  // block something fails: so all the tests also prove the policy doesn't break the app.
  // A test that blocks something on purpose empties the returned list.
  siteSecurity: [
    async ({ page }, use) => {
      const headers = siteHeaders();
      await page.route(`${WEB_URL}/**`, async (route) => {
        if (route.request().resourceType() !== "document") return route.continue();
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
      });

      const violations: CspViolation[] = [];
      await page.exposeFunction("__reportCspViolation", (v: CspViolation) => violations.push(v));
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) =>
          (window as unknown as { __reportCspViolation: (v: object) => void }).__reportCspViolation({
            directive: e.effectiveDirective,
            blocked: e.blockedURI,
            source: `${e.sourceFile}:${e.lineNumber}`,
          })
        );
      });

      await use(violations);
      expect(violations, "the Content-Security-Policy blocked something the app needs").toEqual([]);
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

// Pick a date (YYYY-MM-DD) in one of the app's date fields: open its calendar, choose the year and
// month in the dropdowns, then click the day.
export async function pickDate(scope: Page | Locator, label: string, iso: string) {
  const page = "page" in scope ? scope.page() : scope;
  await scope.getByLabel(label, { exact: true }).click();
  const calendar = page.locator(".trackr-calendar");
  const [year, month] = iso.split("-").map(Number);
  await calendar.getByLabel("Choose the Year").selectOption(String(year));
  await calendar.getByLabel("Choose the Month").selectOption(String(month - 1));
  await calendar.locator(`[data-day="${iso}"]:not([data-outside]) button`).click();
  await expect(calendar).toBeHidden();
}

// Choose an option in one of the app's dropdowns (Headless UI listbox), by its label.
export async function choose(page: Page, label: string | RegExp, option: string, scope = page.locator("body")) {
  await scope.getByRole("button", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
