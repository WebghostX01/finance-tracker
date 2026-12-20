import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, newUser, signInAs, test, thisMonth, type TestUser } from "../helpers";
import type { Page } from "@playwright/test";

const SAMPLE = fileURLToPath(new URL("../../docs/sample-bank-statement.csv", import.meta.url));

async function previewSample(page: Page) {
  await page.locator('input[type="file"]').setInputFiles(SAMPLE);
  await expect(page.getByText("We've guessed which column is which")).toBeVisible();
  await page.getByRole("button", { name: "Preview import" }).click();
}

test("importing the sample statement previews 15 new rows, then imports them", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/import");
  await previewSample(page);

  await expect(page.getByRole("button", { name: "15 new" })).toBeVisible();
  await page.getByRole("button", { name: "Import 15 transactions" }).click();
  await expect(page.getByText("Imported 15 transactions")).toBeVisible();
});

test("importing the same statement again finds 15 duplicates and imports nothing", async ({ page, request }) => {
  const user: TestUser = await newUser(request);
  await signInAs(page, user, "/import");
  await previewSample(page);
  await page.getByRole("button", { name: "Import 15 transactions" }).click();
  await expect(page.getByText("Imported 15 transactions")).toBeVisible();

  await page.getByRole("button", { name: "Import another file" }).click();
  await previewSample(page);
  await expect(page.getByRole("button", { name: "15 duplicates" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import 0 transactions/ })).toBeDisabled();
});

test("Export CSV downloads this month's transactions", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/transactions");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;

  expect(file.suggestedFilename()).toBe(`trackr-transactions-${thisMonth()}.csv`);
  const text = readFileSync(await file.path(), "utf8").replace(/^\uFEFF/, "");
  expect(text.split(/\r?\n/)[0]).toBe("Date,Type,Category,Amount,Note");
});
