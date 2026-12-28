import { expect, test } from "@playwright/test";

import { seedProfile } from "./run";

function email(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

test("account shows counts and requires the exact phrase before deleting", async ({ page }) => {
  const address = email("delete");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  await seedProfile(page);
  expect((await page.request.post("/api/v1/dev/sample/scholarship")).ok()).toBeTruthy();
  const runRes = await page.request.post("/api/v1/dev/sample/loan_approvals");
  expect(runRes.ok()).toBeTruthy();
  const run = await runRes.json();
  expect((await page.request.post(`/api/v1/analyses/${run.id}/shares`)).ok()).toBeTruthy();

  await page.goto("/account");
  await expect(page.getByTestId("signin-method")).toHaveValue("Email and password");
  await expect(page.getByLabel("Appearance")).toBeVisible();
  const counts = page.getByTestId("delete-counts");
  await expect(counts).toContainText("2 analyses");
  await expect(counts).toContainText("1 share link");
  await expect(counts).toContainText("0 chat messages");

  const input = page.getByLabel(/Type delete my account to confirm/i);
  const button = page.getByRole("button", { name: "Delete everything" });
  await expect(button).toBeDisabled();
  await input.fill("delete my account!");
  await expect(button).toBeDisabled();
  await input.fill("  Delete My Account  ");
  await expect(button).toBeEnabled();
  await button.click();

  await page.waitForURL(/\/\?account=deleted/);
  await expect(page.getByTestId("account-deleted")).toContainText("Your account and its data are gone");
  await expect(page.locator(".appbar").getByRole("button", { name: "Analyse a file" })).toBeVisible();
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
});

test("profile details save, persist and update the account menu", async ({ page }) => {
  const address = email("details");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  await seedProfile(page);

  await page.goto("/account");
  const save = page.getByRole("button", { name: "Save details" });
  await expect(save).toBeDisabled();
  await page.getByLabel("Display name").fill("Maya Chen");
  await page.getByLabel("Job title").fill("Senior Data Scientist");
  await page.getByLabel("Role").selectOption("data_scientist");
  await page.getByLabel("Organisation").fill("Example Lab");
  await page.getByLabel("Sector").selectOption("research");
  await page.getByLabel("Team size").selectOption("11_50");
  await page.getByLabel("Primary use").selectOption("dataset_review");
  await page.getByLabel("Experience with fairness").selectOption("practitioner");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.locator(".notice--success")).toContainText("Account details saved");
  await expect(save).toBeDisabled();

  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Maya Chen");
  await expect(page.getByLabel("Job title")).toHaveValue("Senior Data Scientist");
  await expect(page.getByLabel("Role")).toHaveValue("data_scientist");
  await expect(page.getByLabel("Organisation")).toHaveValue("Example Lab");
  await expect(page.getByLabel("Sector")).toHaveValue("research");
  await expect(page.getByLabel("Team size")).toHaveValue("11_50");
  await expect(page.getByLabel("Primary use")).toHaveValue("dataset_review");
  await expect(page.getByLabel("Experience with fairness")).toHaveValue("practitioner");
  await expect(page.getByLabel("Email address")).toHaveValue(address);
  await expect(page.getByTestId("signin-method")).toHaveValue("Email and password");

  await expect(page.getByTestId("account-menu-trigger")).toHaveText("M");
  await page.getByTestId("account-menu-trigger").click();
  const menu = page.getByTestId("account-menu");
  await expect(menu).toContainText("Maya Chen");
  await expect(menu).not.toContainText(address);
  await expect(menu.locator(".account-menu__email")).toHaveCount(0);
});

test("password change keeps this session and signs out other sessions", async ({ page, browser }) => {
  const address = email("password");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  await seedProfile(page);

  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  expect((await other.request.post("/api/v1/auth/login", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  expect((await other.request.get("/api/v1/me")).ok()).toBeTruthy();

  await page.goto("/account");
  await page.getByLabel("Current password").fill(password);
  const rules = page.locator("#new-password-rules");
  await expect(rules).toBeVisible();
  await expect(rules).toContainText("At least 8 characters");
  await expect(rules).toContainText("At least one capital letter");
  await expect(rules).toContainText("At least one lowercase letter");
  await expect(rules).toContainText("At least one number");
  await expect(rules).toContainText("At least one special character");

  await page.getByLabel("New password", { exact: true }).fill("ALLUPPERCASE1!");
  await expect(page.getByRole("button", { name: "Change password" })).toBeDisabled();
  await page.getByLabel("New password", { exact: true }).fill("Another-horse-1");
  await page.getByLabel("Confirm new password").fill("Another-horse-2");
  await expect(page.getByRole("button", { name: "Change password" })).toBeDisabled();
  await expect(page.locator("#confirm-password-hint")).toContainText("do not match");
  await page.getByLabel("Confirm new password").fill("Another-horse-1");
  await expect(page.getByRole("button", { name: "Change password" })).toBeEnabled();
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.locator(".notice--success")).toContainText("Other sessions have been signed out");
  expect((await page.request.get("/api/v1/me")).ok()).toBeTruthy();
  expect((await other.request.get("/api/v1/me")).status()).toBe(401);
  expect((await other.request.post("/api/v1/auth/login", {
    data: { email: address, password },
  })).status()).toBe(401);
  expect((await other.request.post("/api/v1/auth/login", {
    data: { email: address, password: "Another-horse-1" },
  })).ok()).toBeTruthy();
  await otherContext.close();
});
