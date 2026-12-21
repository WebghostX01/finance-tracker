import { expect, newUser, pickDate, signInAs, test } from "../helpers";

const inMonths = (n: number) => {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

test("a savings goal: create it, add and withdraw money, reach it, see it on the dashboard", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/goals");
  await expect(page.getByText("No savings goals yet")).toBeVisible();

  // create
  await page.getByRole("button", { name: "New goal" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("What are you saving for?").fill("Laptop");
  await dialog.getByLabel(/^Target/).fill("100000");
  await pickDate(dialog, "By (optional)", inMonths(6));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Goal added: Laptop")).toBeVisible();

  const card = page.getByRole("article", { name: "Laptop" });
  await expect(card).toContainText("₦0 of ₦100,000");
  await expect(card).toContainText("Behind");
  await expect(card).toContainText("Add money to see when you'll get there.");
  await expect(card).toContainText(/Save ₦[\d,]+ a month to reach it by/);
  await expect(card.getByRole("button", { name: "Withdraw" })).toBeDisabled(); // nothing saved yet

  // add money: the pace is the last 3 months' average, so 30,000 today is 10,000 a month
  await card.getByRole("button", { name: "Add money" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("30000");
  await dialog.getByLabel("Note (optional)").fill("From salary");
  await dialog.getByRole("button", { name: "Add money" }).click();
  await expect(page.getByText("Added ₦30,000 to Laptop")).toBeVisible();
  await expect(card).toContainText("₦30,000 of ₦100,000");
  await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "30");
  await expect(card).toContainText(/At ₦10,000 a month, you'll get there around \w+ \d{4}\./);

  // withdrawing more than is saved is refused; less is fine
  await card.getByRole("button", { name: "Withdraw" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("50000");
  await dialog.getByRole("button", { name: "Withdraw" }).click();
  await expect(dialog).toContainText(/You can't withdraw more than the ₦30,000(\.00)? saved/);
  await dialog.getByLabel(/^Amount/).fill("10000");
  await dialog.getByRole("button", { name: "Withdraw" }).click();
  await expect(card).toContainText("₦20,000 of ₦100,000");

  // the history lists both, newest first
  await card.getByRole("button", { name: "History" }).click();
  const rows = card.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("−₦10,000");
  await expect(rows.last()).toContainText("From salary");

  // reaching the target is celebrated
  await card.getByRole("button", { name: "Add money" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Amount/).fill("80000");
  await dialog.getByRole("button", { name: "Add money" }).click();
  await expect(page.getByText("🎉 You reached your goal: Laptop!")).toBeVisible();
  await expect(card).toContainText("Reached 🎉");
  await expect(rows).toHaveCount(3); // the open history reloads too

  // and the dashboard shows it
  await page.getByRole("navigation").getByRole("link", { name: "Dashboard" }).click();
  const dashboardGoals = page.locator("section").filter({ has: page.getByRole("heading", { name: "Savings goals" }) });
  await expect(dashboardGoals).toContainText("Laptop");
  await expect(dashboardGoals).toContainText("Reached 🎉");
});

test("editing and deleting a goal", async ({ page, request }) => {
  await signInAs(page, await newUser(request), "/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("What are you saving for?").fill("Holiday");
  await dialog.getByLabel(/^Target/).fill("250000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("article", { name: "Holiday" })).toContainText("No deadline");

  await page.getByRole("button", { name: "Edit Holiday" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/^Target/)).toHaveValue("250000");
  await dialog.getByLabel("What are you saving for?").fill("Zanzibar trip");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("article", { name: "Zanzibar trip" })).toContainText("₦0 of ₦250,000");

  await page.getByRole("button", { name: "Delete Zanzibar trip" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No savings goals yet")).toBeVisible();
});

test("the demo account shows one goal on track and one behind", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /Explore the demo/ }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Goals" }).click();
  await expect(page.getByRole("article", { name: "New laptop" })).toContainText("On track");
  await expect(page.getByRole("article", { name: "Emergency fund" })).toContainText("Behind");
  await expect(page.getByRole("article", { name: "Emergency fund" })).toContainText(/Save ₦[\d,]+ a month to reach it by/);
});
