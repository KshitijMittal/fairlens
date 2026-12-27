import { expect, test } from "@playwright/test";

import { createRun } from "./run";

test("short print hides the method and keeps one clean document with a footer", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {
      (window as unknown as { __printed: boolean }).__printed = true;
    };
  });
  const result = await createRun(page, "pass");
  await page.goto(`/analysis/${result.id}`);

  await page.getByRole("button", { name: "Report" }).click();
  await page.getByRole("menuitem", { name: "Short report" }).click();

  await expect(page.locator("html")).toHaveAttribute("data-print", "short");
  expect(await page.evaluate(() => (window as unknown as { __printed?: boolean }).__printed))
    .toBe(true);
  expect(await page.title()).toContain("scholarship.csv");

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#method")).toBeHidden();
  await expect(page.locator(".appbar")).toBeHidden();
  await expect(page.locator(".report-actions")).toBeHidden();
  await expect(page.locator("#checks .check")).toHaveCount(5);
  await expect(page.getByTestId("threshold-C1")).toBeVisible();
  await expect(page.locator("button:visible")).toHaveCount(0);

  const foot = page.locator(".report__foot");
  await expect(foot).toBeVisible();
  await expect(foot).toContainText("not a legal determination");

  const chart = page.locator('svg[role="img"]');
  await expect(chart).toBeVisible();
  const box = await chart.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box).not.toBeNull();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 1);
});

test("full print includes the technical method and no buttons", async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      (window as unknown as { __printed: boolean }).__printed = true;
    };
  });
  const result = await createRun(page, "pass");
  await page.goto(`/analysis/${result.id}`);

  await page.getByRole("button", { name: "Report" }).click();
  await page.getByRole("menuitem", { name: "Full report with method" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-print", "full");

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#method")).toBeVisible();
  await expect(page.locator("#method").getByText("Model card").first()).toBeVisible();
  await expect(page.locator("button:visible")).toHaveCount(0);
  await expect(page.locator(".report__foot")).toContainText("not a legal determination");
});

test("report menu closes on Escape and returns focus to its trigger", async ({ page }) => {
  const result = await createRun(page, "pass");
  await page.goto(`/analysis/${result.id}`);

  const trigger = page.getByRole("button", { name: "Report" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Short report" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Short report" })).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("fail print hides repair controls", async ({ page }) => {
  const result = await createRun(page, "fail");
  await page.goto(`/analysis/${result.id}`);
  await expect(page.getByTestId("repairs")).toBeVisible();
  await expect(page.locator(".repairs__controls")).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".repairs__controls")).toBeHidden();
});
