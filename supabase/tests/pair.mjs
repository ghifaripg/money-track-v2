// Browser integration with real SQL and isolated Auth/PostgREST transport fixtures.
import { chromium, expect } from "@playwright/test";
import { createServer } from "vite";
import { database, call } from "./local.mjs";
import { mkdirSync } from "node:fs";
const db = await database();
const api = "http://127.0.0.1:24566";
const server = await createServer({
  server: { host: "127.0.0.1", port: 24565, strictPort: true },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(api),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
      JSON.stringify("test-only"),
  },
});
await server.listen();
const browser = await chromium.launch();
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
const sync = async (p) => {
  await p.getByRole("status").first().click();
  await expect(p.getByRole("status").first()).toHaveText("Synced");
};
async function partner(name, width, colorScheme) {
  const ctx = await browser.newContext({
    viewport: { width, height: 820 },
    colorScheme,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(7000);
  p.on("dialog", (d) => d.accept());
  const id = crypto.randomUUID(),
    user = {
      id,
      email: name + "@example.invalid",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    };
  await db.query("insert into auth.users values($1)", [id]);
  await ctx.route(api + "/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.startsWith("/auth/")) {
      const passwordGrant =
        path.endsWith("/token") &&
        new URL(req.url()).searchParams.get("grant_type") === "password";
      const signup = path.endsWith("/signup");
      if (signup || passwordGrant) {
        const body = req.postDataJSON();
        if (
          body.email !== user.email ||
          body.password !== " sample-password "
        ) {
          return route.fulfill({
            status: 400,
            json: { error: "invalid_grant", message: "Invalid credentials" },
          });
        }
      }
      const result =
        signup || passwordGrant
          ? {
              user,
              access_token: crypto.randomUUID(),
              refresh_token: crypto.randomUUID(),
              expires_in: 3600,
              token_type: "bearer",
            }
          : path.endsWith("/user")
            ? user
            : {};
      return route.fulfill({ json: result });
    }
    const f = path.split("/").pop(),
      { action, arg, target, change } = req.postDataJSON();
    try {
      const result = await call(
        db,
        id,
        f,
        action ? [action, arg] : change ? [target, change] : [target],
      );
      return route.fulfill({ json: result });
    } catch (e) {
      return route.fulfill({
        status: 400,
        json: { code: e.code, message: "rejected" },
      });
    }
  });
  p.on("pageerror", (e) => console.error(e.name));
  await p.goto("http://127.0.0.1:24565", { timeout: 45000 });
  await click(p, "Get started");
  await p.getByLabel("Display name").fill(name);
  await click(p, "Continue");
  await click(p, "Add wallet");
  await p.getByLabel("Wallet name").fill("Bank");
  await p.getByLabel("Opening balance").fill("2000000");
  await click(p, "Save wallet");
  await click(p, "Continue");
  await click(p, "Continue without encryption");
  await click(p, "Our Wallet");
  await expect(button(p, "Sign in")).toBeVisible();
  await shot(p, "password-" + colorScheme);
  if (colorScheme === "light") {
    await click(p, "Forgot password?");
    await p.getByLabel("Email", { exact: true }).fill(user.email);
    await click(p, "Send reset link");
    await expect(p.getByRole("status")).toContainText("reset link");
    await click(p, "Back to sign in");
  }
  if (colorScheme === "dark") await click(p, "Create account");
  await p.getByLabel("Email", { exact: true }).fill(user.email);
  if (colorScheme === "light") {
    await p.locator("[name=password]").fill("wrong-password");
    await click(p, "Sign in");
    await expect(p.getByRole("alert")).toContainText("Unable to sign in");
  }
  await p.locator("[name=password]").fill(" sample-password ");
  await click(p, colorScheme === "dark" ? "Create account" : "Sign in");
  await p.getByLabel("Partner-visible display name").fill(name);
  await click(p, "Save display name");
  await expect(p.getByText("Connect with one partner")).toBeVisible();
  return p;
}
async function shot(p, name) {
  await p.screenshot({ path: "debug-results/" + name + ".png" });
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
}
async function save(p) {
  await click(p, "Save to Our Wallet");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  if (await p.evaluate(() => navigator.onLine))
    await expect(p.getByRole("status").first()).toHaveText("Synced");
}
async function create(p, label, name, value) {
  await click(p, label);
  const d = p.getByRole("dialog");
  await d.getByLabel("Name", { exact: true }).fill(name);
  await d.locator("[name=amount]").fill(value);
  return d;
}
mkdirSync("debug-results", { recursive: true });
let a, b;
try {
  a = await partner("Alex", 402, "light");
  b = await partner("Jamie", 320, "dark");
  await a.getByText("Create a new workspace").click();
  await a.getByLabel("Workspace name").fill("Our little adventures");
  await a.getByRole("checkbox").check();
  await click(a, "Create workspace");
  await click(a, "Generate invitation");
  const code = (await a.getByLabel("Invitation link").inputValue()).split(
    "=",
  )[1];
  await b.getByLabel("Invitation code").fill(code);
  await click(b, "Preview invitation");
  await b.getByRole("checkbox").check();
  await click(b, "Accept invitation");
  await sync(b);
  await sync(a);
  await create(a, "+ Add wallet", "Together", "500000");
  await save(a);
  await sync(b);
  await expect(b.getByText("Together", { exact: true }).first()).toBeVisible();
  await click(a, "Add shared transaction");
  const d = a.getByRole("dialog");
  await d.getByLabel("Description").fill("Dinner");
  await d.locator("[name=amount]").fill("300000");
  await d.locator("[name=method]").selectOption("Equal");
  await click(a, "Review split");
  await shot(a, "split");
  await save(a);
  await sync(b);
  await expect(button(b, "Settle")).toBeVisible();
  await click(b, "Settle");
  await b.getByRole("dialog").locator("[name=amount]").fill("100000");
  await save(b);
  await sync(a);
  await expect(a.getByText("Outstanding ·").first()).toContainText("50.000");
  await shot(a, "joint");
  await shot(b, "joint-dark");
  await create(a, "+ New goal", "Holiday", "500000");
  await d.locator("[name=wallet]").selectOption({ label: "Together" });
  await d.locator("[name=method]").selectOption("Flexible");
  await save(a);
  for (const p of [a, b]) {
    await sync(p);
    await click(p, "+ Reserve");
    await p.locator("dialog [name=amount]").fill("100000");
    await p.locator("dialog [name=goal]").selectOption({ label: "Holiday" });
    await save(p);
    await create(p, "+ New plan", "Travel", "500000");
    await save(p);
  }
  await sync(a);
  await a.locator("select[name=ref]").selectOption({ index: 1 });
  await a.getByRole("checkbox").check();
  await click(a, "Share snapshot");
  await expect(button(a, "Revoke access")).toBeVisible();
  await sync(b);
  await expect(b.getByText("Balance ·", { exact: false }).last()).toContainText(
    "View",
  );
  await click(a, "Revoke access");
  await expect(button(a, "Revoke access")).toHaveCount(0);
  await sync(b);
  await expect(b.getByText("Shared fields")).toHaveCount(0);
  for (const p of [a, b]) {
    await p.context().setOffline(true);
    await p.locator("summary").filter({ hasText: "Together" }).first().click();
    await click(p, "Edit wallet");
    await p.locator("dialog [name=amount]").fill(p === a ? "510000" : "520000");
    await save(p);
  }
  await a.context().setOffline(false);
  await sync(a);
  await b.context().setOffline(false);
  await expect(button(b, "Discard proposal")).toBeVisible();
  await click(b, "Discard proposal");
  await sync(b);
  await click(b, "Workspace settings");
  const dl = b.waitForEvent("download");
  await click(b, "Export JSON");
  await dl;
  await b.getByText("Leave Our Wallet").click();
  await b.getByLabel("I understand and want to leave.").check();
  await click(b, "Confirm and leave");
  await expect(b.locator(".hero")).toContainText("2.000.000");
  console.log(
    "Two isolated browser contexts passed with SQL and simulated session transport",
  );
} finally {
  for (const [p, name] of [
    [a, "a"],
    [b, "b"],
  ])
    if (p) await p.screenshot({ path: "debug-results/last-" + name + ".png" });
  await browser.close();
  await server.close();
  await db.close();
}
