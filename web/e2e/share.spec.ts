import { expect, test } from "@playwright/test";

import { createRun } from "./run";

test("a share link opens signed out with the same figures and revokes immediately", async ({
  page,
  browser,
}) => {
  const result = await createRun(page, "fail");
  await page.goto(`/analysis/${result.id}`);
  const ownerHeadline = await page.getByTestId("verdict-headline").textContent();
  const ownerC1 = await page.getByTestId("figure-C1").textContent();

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByTestId("share-panel")).toBeVisible();
  await page.getByRole("button", { name: "Create link" }).click();

  const row = page.getByTestId("share-row");
  await expect(row).toBeVisible();
  const link = await row.getByLabel("Share link").inputValue();
  expect(link).toContain("/shared/");
  const token = link.split("/shared/")[1];

  const payload = await (await page.request.get(`/api/v1/shared/${token}`)).json();
  expect(payload.id).toBe(result.id);
  expect(Array.isArray(payload.rows)).toBeFalsy();
  expect(payload.dataset.rows).toBeGreaterThan(0);

  const viewerContext = await browser.newContext();
  const viewer = await viewerContext.newPage();
  await viewer.goto(`/shared/${token}`);

  await expect(viewer.getByTestId("shared-banner")).toContainText("Shared view");
  await expect(viewer.getByTestId("verdict-headline")).toHaveText(ownerHeadline ?? "");
  await expect(viewer.getByTestId("figure-C1")).toHaveText(ownerC1 ?? "");
  await expect(viewer.locator(".appbar")).toHaveCount(0);
  await expect(viewer.getByTestId("site-footer")).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
  await expect(viewer.getByTestId("repair-run")).toHaveCount(0);

  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByTestId("share-row")).toHaveCount(0);

  expect((await viewer.request.get(`/api/v1/shared/${token}`)).status()).toBe(404);
  const gone = await viewer.goto(`/shared/${token}`);
  expect(gone?.status()).toBe(404);
  await viewerContext.close();
});
