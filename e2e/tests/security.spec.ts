import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { HEADERS_FILE, expect, newUser, signInAs, siteHeaders, test } from "../helpers";
import { API_URL } from "../env";

const docs = (name: string) => fileURLToPath(new URL(`../../docs/${name}`, import.meta.url));

test("the dark-mode script in index.html is allowed by its hash in vercel.json", () => {
  const html = readFileSync(new URL("../../client/index.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (script === undefined) throw new Error("no inline script in index.html");
  const hash = `sha256-${createHash("sha256").update(script.replace(/\r\n/g, "\n")).digest("base64")}`;

  expect(
    readFileSync(HEADERS_FILE, "utf8"),
    `index.html's inline script changed: put '${hash}' in client/vercel.json's Content-Security-Policy (and its Windows line-ending twin)`
  ).toContain(hash);
});

test("the policy blocks a script injected into the page", async ({ page, request, siteSecurity }) => {
  await signInAs(page, await newUser(request));
  await expect(page.getByText("Net Balance")).toBeVisible();

  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.__injected = true";
    document.body.append(script);
  });

  expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected)).toBeUndefined();
  await expect.poll(() => siteSecurity.length).toBeGreaterThan(0);
  expect(siteSecurity[0].directive).toBe("script-src-elem");
  siteSecurity.length = 0; // blocked on purpose: don't fail the test for it
});

test("the site sends its security headers", async ({ page }) => {
  const response = await page.goto("/login");
  const headers = response!.headers();
  for (const [name, value] of Object.entries(siteHeaders())) expect(headers[name.toLowerCase()]).toBe(value);
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("the API sends helmet's headers and doesn't advertise Express", async ({ request }) => {
  const res = await request.get(`${API_URL}/health`);
  expect(res.headers()["x-powered-by"]).toBeUndefined();
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
});

// the Excel and PDF readers load big libraries and a background worker: the policy must allow them
for (const file of ["sample-bank-statement.xlsx", "sample-bank-statement.pdf"]) {
  test(`importing ${file.split(".").pop()!.toUpperCase()} works under the policy`, async ({ page, request }) => {
    await signInAs(page, await newUser(request), "/import");
    await page.locator('input[type="file"]').setInputFiles(docs(file));
    await expect(page.getByText("We've guessed which column is which")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Preview import" }).click();
    await expect(page.getByRole("button", { name: "15 new" })).toBeVisible();
  });
}
