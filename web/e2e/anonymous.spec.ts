import { expect, test } from "@playwright/test";

test("a signed-out dropzone issues no upload request", async ({ page }) => {
  let uploads = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/v1/analyses")) uploads += 1;
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Know what your data teaches/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Drop a CSV or XLSX file here/ })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);

  // Signed out, the dropzone is the sign-in door; it must not pick a file.
  await page.getByRole("button", { name: /Drop a CSV or XLSX file here/ }).click();
  await expect(page.locator("dialog.auth-dialog")).toBeVisible();
  expect(uploads).toBe(0);
});

test("the footer carries site navigation and legal links without overflowing a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const footer = page.getByTestId("site-footer");
  await expect(footer).toBeVisible();
  await expect(footer.getByRole("navigation", { name: "Footer" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "History" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Privacy" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "GitHub" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBe(0);

  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await page.locator(".appbar a.brand").click();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 8000 }).toBe(0);
});
