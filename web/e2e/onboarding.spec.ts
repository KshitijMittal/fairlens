import { expect, test } from "@playwright/test";

import { seedProfile } from "./run";

function email(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function signInWithEmptyProfile(page: import("@playwright/test").Page) {
  const address = email("onboard");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  // The providers fetch starts from useEffect, so its response proves hydration
  // finished before the fields are filled (WebKit can hydrate after networkidle).
  const providers = page.waitForResponse((r) => r.url().includes("/api/v1/auth/providers"));
  await page.goto("/login");
  await providers;
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/$/);
  return address;
}

test("after sign-in the card gates required fields, then optional ones can be skipped", async ({ page }) => {
  await signInWithEmptyProfile(page);
  const card = page.getByTestId("onboarding");
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-step", "1");
  await expect(card.getByRole("heading", { name: "Finish setting up your account" })).toBeVisible();
  await expect(card).not.toContainText("Required");
  const continueButton = page.getByTestId("onboarding-continue");
  await expect(continueButton).toBeDisabled();
  await expect(page.getByTestId("onboarding-skip")).toHaveCount(0);

  // Mandatory step cannot be dismissed with Escape.
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();

  await card.getByLabel(/Display name/).fill("Maya Chen");
  await card.getByLabel(/Role/).selectOption("data_scientist");
  await card.getByLabel(/Primary use/).selectOption("dataset_review");
  await expect(continueButton).toBeEnabled();
  await continueButton.click();

  await expect(card).toHaveAttribute("data-step", "2");
  await expect(card.getByRole("heading", { name: "Tell us more about your work" })).toBeVisible();
  const save = page.getByTestId("onboarding-save");
  const skip = page.getByTestId("onboarding-skip");
  await expect(skip).toBeVisible();
  const cardBox = await card.boundingBox();
  const saveBox = await save.boundingBox();
  const skipBox = await skip.boundingBox();
  expect(skipBox!.x).toBeGreaterThan(saveBox!.x);
  expect(cardBox!.x + cardBox!.width - (skipBox!.x + skipBox!.width)).toBeLessThan(40);
  expect(saveBox!.y + saveBox!.height - (skipBox!.y + skipBox!.height)).toBeLessThan(20);
  expect(cardBox!.y + cardBox!.height - (skipBox!.y + skipBox!.height)).toBeLessThan(56);

  await skip.click();
  await expect(card).toBeHidden();
  const account = await (await page.request.get("/api/v1/account")).json();
  expect(account.display_name).toBe("Maya Chen");
  expect(account.job_role).toBe("data_scientist");
  expect(account.use_case).toBe("dataset_review");
  expect(account.job_title).toBeNull();
  expect(account.organisation).toBeNull();

  await page.reload();
  await expect(page.getByTestId("onboarding")).toBeHidden();
  await expect(page.getByTestId("account-menu-trigger")).toHaveText("M");

  const gap = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll("header .btn--primary")).pop();
    const avatar = document.querySelector("[data-testid=account-menu-trigger]");
    if (!button || !avatar) return null;
    return avatar.getBoundingClientRect().left - button.getBoundingClientRect().right;
  });
  expect(gap).not.toBeNull();
  expect(gap!).toBeGreaterThanOrEqual(23.9);
});

test("optional details can be saved from the card", async ({ page }) => {
  await signInWithEmptyProfile(page);
  const card = page.getByTestId("onboarding");
  await expect(card).toBeVisible();
  await card.getByLabel(/Display name/).fill("Maya Chen");
  await card.getByLabel(/Role/).selectOption("data_scientist");
  await card.getByLabel(/Primary use/).selectOption("dataset_review");
  await page.getByTestId("onboarding-continue").click();

  await card.getByLabel("Job title").fill("Senior Data Scientist");
  await card.getByLabel("Organisation").fill("Example Lab");
  await card.getByLabel("Sector").selectOption("research");
  await card.getByLabel("Team size").selectOption("11_50");
  await card.getByLabel("Experience with fairness").selectOption("practitioner");
  await expect(card).toContainText("saved to your account");
  await expect(card).not.toContainText("tailor FairLens");

  await page.getByTestId("onboarding-back").click();
  await expect(card).toHaveAttribute("data-step", "1");
  await expect(card.getByLabel(/Display name/)).toHaveValue("Maya Chen");
  await expect(card.getByLabel(/Role/)).toHaveValue("data_scientist");
  await expect(card.getByLabel(/Primary use/)).toHaveValue("dataset_review");
  await page.getByTestId("onboarding-continue").click();
  await expect(card).toHaveAttribute("data-step", "2");
  await expect(card.getByLabel("Job title")).toHaveValue("Senior Data Scientist");
  await expect(card.getByLabel("Experience with fairness")).toHaveValue("practitioner");

  await page.getByTestId("onboarding-save").click();
  await expect(card).toBeHidden();

  const account = await (await page.request.get("/api/v1/account")).json();
  expect(account.job_title).toBe("Senior Data Scientist");
  expect(account.organisation).toBe("Example Lab");
  expect(account.sector).toBe("research");
  expect(account.team_size).toBe("11_50");
  expect(account.experience_level).toBe("practitioner");

  await page.goto("/account");
  await expect(page.getByLabel("Job title")).toHaveValue("Senior Data Scientist");
  await expect(page.getByLabel("Organisation")).toHaveValue("Example Lab");
  await expect(page.getByTestId("onboarding")).toBeHidden();

  await page.goto("/privacy");
  await expect(page.locator("body")).toContainText("Optional profile details you enter");
  await expect(page.locator("body")).toContainText("experience level");
});

test("header Analyse a file scrolls to the top then blinks the drop panel once", async ({ page }) => {
  const address = email("analyse");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  await seedProfile(page);
  await page.goto("/");
  await expect(page.getByTestId("onboarding")).toBeHidden();

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await page.locator(".appbar").getByRole("link", { name: "Analyse a file" }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 7000 }).toBe(0);
  await expect(page.locator("#analyse")).toHaveClass(/hero__panel--highlight/);
  expect(await page.locator("#analyse .dropzone").evaluate((node) => getComputedStyle(node).animationName))
    .toContain("fl-drop-blink");
  await expect(page.locator("#analyse")).not.toHaveClass(/hero__panel--highlight/, { timeout: 3000 });
  expect(await page.evaluate(() =>
    document.getElementById("analyse")!.getAnimations().filter((a) => a.playState === "running").length,
  )).toBe(0);

  await page.goto("/history");
  await page.locator(".appbar").getByRole("link", { name: "Analyse a file" }).click();
  await page.waitForURL(/\/$/);
  await expect(page.locator("#analyse")).toHaveClass(/hero__panel--highlight/);
});
