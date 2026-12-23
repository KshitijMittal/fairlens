import path from "node:path";

import { expect, test } from "@playwright/test";

import { createRun } from "./run";

test("repairs re-run the sample and serve the repaired CSV", async ({ page }) => {
  const result = await createRun(page, "fail");
  await page.goto(`/analysis/${result.id}`);

  await expect(page.getByTestId("repairs")).toBeVisible();
  await page.locator('input[type="file"]')
    .setInputFiles(path.join(__dirname, "../../samples/loan_approvals.csv"));
  await page.getByTestId("repair-run").click();

  await expect(page.getByTestId("repair-table")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId("repair-row-reweigh")).toBeVisible();
  await expect(page.getByTestId("repair-recommended").first()).toBeVisible();

  const link = page.getByRole("link", { name: "Download CSV" }).first();
  const href = await link.getAttribute("href");
  expect(href).toBeTruthy();
  const download = await page.request.get(href!);
  expect(download.ok()).toBeTruthy();
  expect(await download.text()).toContain("not for production inference");
});

test("a passing report says there is nothing to repair", async ({ page }) => {
  const result = await createRun(page, "pass");
  await page.goto(`/analysis/${result.id}`);
  await expect(page.getByTestId("repairs-not-offered")).toBeVisible();
  await expect(page.getByTestId("repair-run")).toHaveCount(0);
});
