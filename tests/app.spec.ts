import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function setup(page: Page, pin = false) {
  await page.goto("/");
  await button(page, "Get started").click();
  await page.getByLabel("Display name").fill("Aria");
  await button(page, "Continue").click();
  for (const [name, value] of [
    ["Bank", "2000000"],
    ["Cash", "100000"],
  ]) {
    await button(page, "Add wallet").click();
    await page.getByLabel("Wallet name").fill(name);
    await page.getByLabel("Opening balance").fill(value);
    await button(page, "Save wallet").click();
  }
  await button(page, "Continue").click();
  if (pin) {
    await page.getByLabel("New PIN").fill("823445");
    await page.getByLabel("Confirm PIN").fill("823445");
    await button(page, "Enable PIN").click();
  } else await button(page, "Continue without encryption").click();
  await expect(page.locator(".hero")).toContainText("Rp 2.100.000");
}
test("optional workspace keeps Personal available without configuration", async ({
  page,
}, info) => {
  test.skip(!!process.env.VITE_SUPABASE_URL, "Uses an unconfigured build");
  await setup(page);
  await button(page, "Our Wallet").click();
  if (await page.getByLabel("Email", { exact: true }).count()) return;
  await expect(page.getByText("Shared access unavailable")).toBeVisible();
  await page.screenshot({
    path: "test-results/" + info.project.name + "our.png",
  });
  await button(page, "Return to Personal").click();
  await expect(page.locator(".hero")).toContainText("Rp 2.100.000");
});
test("journal", async ({ page, context }, info) => {
  page.on("pageerror", (err) => console.log(err.message));
  page.on("dialog", (dlg) => dlg.accept());
  await page.goto("/");
  await expect(button(page, "Get started")).toBeVisible();
  const shot = async (name: string) => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: "test-results/" + info.project.name + name + ".png",
    });
  };
  await shot("welcome");
  await setup(page);
  async function post(type: string, n: string, note: string) {
    await button(page, "Add transaction").click();
    await button(page, type).click();
    await page.getByLabel("Amount (IDR)").fill(n);
    await page.getByLabel("Notes").fill(note);
    await button(page, "Save transaction").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await post("Transfer", "200000", "Move");
  await expect(page.locator(".hero")).toContainText("Rp 2.100.000");
  await post("Expense", "50000", "Lunch");
  await post("Income", "1000000", "Pay");
  await expect(page.locator(".hero")).toContainText("Rp 3.050.000");
  await shot("home");
  await page.getByText("Lunch", { exact: true }).click();
  await page.getByLabel("Amount (IDR)").fill("60000");
  await button(page, "Save transaction").click();
  await expect(page.locator(".hero")).toContainText("Rp 3.040.000");
  await page.getByText("Lunch", { exact: true }).click();
  await button(page, "Delete").click();
  await expect(page.locator(".hero")).toContainText("Rp 3.100.000");
  await button(page, "Undo").click();
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page.locator(".grid7")).toBeVisible();
  await page.waitForTimeout(450);
  await shot("calendar");
  const month = await page.getByLabel("Choose month").inputValue();
  await button(page, "Next month").click();
  await expect(page.getByLabel("Choose month")).not.toHaveValue(month);
  await page.getByRole("link", { name: "Recurring" }).click();
  await expect(page.getByRole("heading", { name: "Your plans" })).toBeVisible();
  await button(page, "Add payment").click();
  await page.getByLabel("Payment name").fill("Internet");
  await page.getByLabel("Amount (IDR)").fill("40000");
  await page.getByLabel("Recording").selectOption("Automatic");
  await button(page, "Save payment").click();
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.locator(".hero")).toContainText("Rp 3.000.000");
  await page.reload();
  await expect(page.locator(".hero")).toContainText("Rp 3.000.000");
  await page.getByRole("link", { name: "Insights" }).click();
  await expect(page.locator(".stats").first()).toContainText("Rp 100.000");
  await button(page, "Privacy mode").click();
  await expect(page.locator(".stats").first()).not.toContainText("Rp");
  await button(page, "Privacy mode").click();
  await expect(page.locator(".stats").first()).toContainText("Rp");
  await page.getByRole("link", { name: "Home" }).click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".hero")).toContainText("Rp 3.000.000");
  await post("Expense", "100", "Offline");
  await page.reload();
  await expect(page.locator(".hero")).toContainText("Rp 2.999.900");
});
test("vault and recovery", async ({ page }) => {
  await setup(page, true);
  await button(page, "Lock").click();
  await page.getByLabel("PIN", { exact: true }).fill("823445");
  await button(page, "Unlock").click();
  await expect(page.locator(".hero")).toContainText("Rp 2.100.000");
  await button(page, "Settings").click();
  await page.getByText("Export a backup").click();
  await page.getByLabel("Backup password").first().fill("longpassword");
  await page.getByLabel("Repeat password").fill("longpassword");
  const file = page.waitForEvent("download");
  await button(page, "Download JSON").click();
  const path = await (await file).path();
  await page.getByText("Restore a backup").click();
  await page.getByLabel("JSON backup").setInputFiles(path!);
  await page.getByLabel("Backup password, if encrypted").fill("longpassword");
  await button(page, "Preview backup").click();
  page.on("dialog", (d) => d.accept());
  await button(page, "Replace records").click();
  await expect(button(page, "Unlock")).toBeVisible();
  await page.getByLabel("PIN", { exact: true }).fill("823445");
  await button(page, "Unlock").click();
  await expect(page.locator(".hero")).toContainText("Rp 2.100.000");
});
test("tablet and desktop", async ({ page }) => {
  await setup(page);
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});

test("wallet tools, categories, history and reconciliation", async ({
  page,
}) => {
  await setup(page);
  const click = (name: string) => button(page, name).click();
  await click("Settings");
  await click("Categories");
  await click("New category");
  await page.locator("select[name=type]").selectOption("Expense");
  await page.getByLabel("Name", { exact: true }).fill("Lunches");
  await click("Save");
  await expect(page.getByText("Lunches", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Home" }).click();
  await page.getByText("Bank", { exact: true }).click();
  await click("Reconcile");
  await page.getByLabel("Actual balance").fill("2100000");
  await click("Save");
  await expect(page.locator(".hero")).toContainText("Rp 2.200.000");
  await expect(page.locator(".stats")).not.toContainText("100.000");
  await click("Add transaction");
  await page.getByLabel("Category").selectOption({ label: "Lunches" });
  await page.getByLabel("Amount (IDR)").fill("50000");
  await click("Save transaction");
  await click("History");
  await page.getByLabel("Search").fill("Lunches");
  await expect(page.locator(".item")).toHaveCount(1);
  await page.locator(".item").click();
  await click("Refund");
  await click("Save transaction");
  await expect(page.locator(".item")).toHaveCount(2);
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.locator(".hero")).toContainText("Rp 2.200.000");
  await page.getByText("Cash", { exact: true }).click();
  await click("Edit wallet");
  await page.getByLabel("Wallet name").fill("Pocket");
  await click("Save wallet");
  await expect(page.getByText("Pocket", { exact: true })).toBeVisible();
});

test("calendar curl, linked plans, refunds and price history", async ({
  page,
}, info) => {
  await setup(page);
  const click = (name: string) => button(page, name).click();
  const shot = async (s: string) =>
    page.screenshot({ path: "test-results/" + info.project.name + s + ".png" });
  await page.getByRole("link", { name: "Calendar" }).click();
  const base = await page.getByLabel("Choose month").inputValue();
  const [year, month] = base.split("-").map(Number);
  const first = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 8);
  for (const [day, name, icon, color] of [
    ["03", "Music club", "Headphones", "#367960"],
    ["09", "Storage", "Cloud", "#38649c"],
    ["12", "Gym", "Dumbbell", "#974135"],
    ["18", "Movies", "Film", "#705697"],
    ["26", "Book club", "BookOpen", "#b4721d"],
  ]) {
    await click("Schedule payment");
    await page.getByLabel("Payment name").fill(name);
    await page.getByLabel("Amount (IDR)").fill("30000");
    await page.locator("input[name=first]").fill(first + day);
    await page.getByText("Icon and color").click();
    await page.locator("select[name=icon]").selectOption(icon);
    await page.locator("input[type=color]").fill(color);
    await click("Save payment");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await click("Next month");
  if (info.project.name === "chromium") {
    await page.waitForTimeout(205);
    await shot("curl");
    await click("Next month");
  }
  await expect(page.locator(".monthTotal")).toContainText("Rp 150.000");
  await expect(page.locator(".turning")).toHaveCount(0);
  await expect(page.locator(".sticker")).toHaveCount(5);
  await expect(page.getByLabel("Choose month")).toHaveValue(first.slice(0, 7));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot("plans");
  await page.getByRole("button", { name: /Music club scheduled/ }).click();
  await expect(page.getByText("Scheduled", { exact: true })).toBeVisible();
  await expect(page.getByText("No transactions here yet.")).toBeVisible();
  await click("Previous month");
  await expect(page.locator(".turning")).toHaveCount(0);
  await expect(page.getByLabel("Choose month")).toHaveValue(base);
  await page.locator(".binding").evaluate((el) => {
    for (const [type, clientX] of [
      ["touchstart", 260],
      ["touchend", 40],
    ] as const) {
      const e = new Event(type, { bubbles: true });
      Object.defineProperty(
        e,
        type === "touchstart" ? "touches" : "changedTouches",
        { value: [{ clientX, clientY: 180 }] },
      );
      el.dispatchEvent(e);
    }
  });
  await expect(page.getByLabel("Choose month")).toHaveValue(first.slice(0, 7));
  await expect(page.locator(".turning")).toHaveCount(0);
  await click("Today");
  await expect(page.getByLabel("Choose month")).toHaveValue(base);
  await expect(page.locator(".turning")).toHaveCount(0);
  await page.getByRole("link", { name: "Recurring" }).click();
  await expect(page.getByRole("heading", { name: "Your plans" })).toBeVisible();
  await click("Add payment");
  await page.getByLabel("Payment name").fill("Shared plan");
  await page.getByLabel("Amount (IDR)").fill("90000");
  await page.getByLabel("Shared subscription").check();
  await page.getByLabel("Participants").fill("3");
  await page.getByLabel("Paid by you").fill("90000");
  await click("Save payment");
  const open = () =>
    page
      .locator("button.item")
      .filter({ hasText: "Shared plan" })
      .last()
      .click();
  await open();
  await click("Post due");
  await open();
  await page.getByText(/Outstanding/).click();
  await click("Record reimbursement");
  await open();
  await click("Edit payment");
  await page.locator("input[name=amount]").fill("120000");
  await page.getByLabel("Paid by you").fill("120000");
  await click("Save payment");
  await open();
  await expect(page.getByText("Price history")).toBeVisible();
  await expect(page.getByText(/33.3%/)).toBeVisible();
  await click("Pause");
  await expect(page.getByText(/Paused/)).toBeVisible();
  await open();
  await click("Resume from today");
  await expect(page.getByText(/Paused/)).toHaveCount(0);
  await page.getByRole("link", { name: "Home" }).click();
  await expect(page.locator(".hero")).toContainText("Rp 2.070.000");
});
test("free trial, reminders, cancellation and recurring income", async ({
  page,
}) => {
  await setup(page);
  const click = (name: string) => button(page, name).click();
  await page.getByRole("link", { name: "Recurring" }).click();
  await expect(page.getByRole("heading", { name: "Your plans" })).toBeVisible();
  await click("Add payment");
  await page.getByLabel("Payment name").fill("Trial service");
  await page.locator("[name=amount]").fill("40000");
  await page.getByLabel("Free trial").check();
  const date = await page.locator("[name=start]").inputValue();
  await page.locator("[name=expires]").fill(date);
  await page.locator("[name=first]").fill(date);
  await page.getByLabel("Recording").selectOption("Reminder");
  await click("Save payment");
  await expect(page.locator(".alerts")).toContainText("Trial ends");
  await page.getByText("Export calendar reminders").click();
  page.once("dialog", (dlg) => dlg.accept());
  const file = page.waitForEvent("download");
  await click("Download .ics");
  expect((await file).suggestedFilename()).toBe("personal-tracker.ics");
  await page.locator(".alerts button").first().click();
  await click("Convert to active");
  await page.locator(".alerts button").first().click();
  page.on("dialog", (dlg) => dlg.accept());
  await click("Cancel plan");
  await expect(page.getByText(/Cancelled/)).toBeVisible();
  await click("Add payment");
  await page.getByLabel("Payment name").fill("Freelance");
  await page.locator("[name=kind]").selectOption("Income");
  await page.locator("[name=frequency]").selectOption("Weekly");
  await page.locator("[name=amount]").fill("20000");
  await page.getByLabel("Recording").selectOption("Automatic");
  await click("Save payment");
  await page.getByRole("link", { name: "Home" }).click();
  await page.reload();
  await expect(page.locator(".hero")).toContainText("Rp 2.120.000");
});
