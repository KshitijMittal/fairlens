import { expect, test } from "@playwright/test";

import { createRun } from "./run";

test("history lists runs, filters samples, and deletes a row with its share links", async ({
  page,
  browser,
}) => {
  const uploaded = await createRun(page, "pass");
  const sampleRes = await page.request.post("/api/v1/dev/sample/scholarship");
  expect(sampleRes.ok()).toBeTruthy();
  const sample = await sampleRes.json();

  const shareRes = await page.request.post(`/api/v1/analyses/${uploaded.id}/shares`);
  expect(shareRes.ok()).toBeTruthy();
  const { token } = await shareRes.json();

  await page.goto("/history");
  const rows = page.getByTestId("history-row");
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId("sample-chip")).toHaveCount(1);
  await expect(page.getByTestId("history-list")).toContainText("scholarship.csv");
  await expect(rows.first().locator(".chip--pass")).toBeVisible();

  await page.getByRole("button", { name: "Hide samples" }).click();
  await expect(page.getByTestId("sample-chip")).toHaveCount(0);
  await expect(page.getByTestId("history-row")).toHaveCount(1);
  await expect(page.getByTestId("samples-filtered-note")).toBeVisible();
  await page.getByRole("button", { name: "Show samples" }).click();
  await expect(page.getByTestId("history-row")).toHaveCount(2);

  const uploadedRow = page.getByTestId("history-row").filter({
    hasText: "scholarship.csv",
  }).filter({ hasNot: page.getByTestId("sample-chip") });
  await uploadedRow.getByRole("button", { name: "Delete" }).click();
  const dialog = page.locator("dialog.confirm-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("share links");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator(`a[href="/analysis/${uploaded.id}"]`)).toHaveCount(0);
  await expect(page.getByTestId("history-row")).toHaveCount(1);

  const viewer = await (await browser.newContext()).newPage();
  expect((await viewer.request.get(`/api/v1/shared/${token}`)).status()).toBe(404);
  expect((await page.request.get(`/api/v1/analyses/${sample.id}`)).ok()).toBeTruthy();
});
