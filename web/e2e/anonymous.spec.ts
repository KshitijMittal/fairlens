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

test("usage limits and the retry wait are shown before and after a sample is refused", async ({
  page,
}) => {
  const headers = { "Retry-After": "125" };
  await page.route("**/api/v1/dev/sample/scholarship", (route) =>
    route.fulfill({
      status: 429,
      headers,
      contentType: "application/json",
      body: JSON.stringify({
        type: "urn:fairlens:error:rate_limited",
        title: "Too many requests",
        status: 429,
        detail: "Too many requests. Try again later.",
        code: "rate_limited",
      }),
    }),
  );

  await page.goto("/");
  await expect(page.locator("#analyse")).toContainText("5 sample runs/hour");
  await expect(page.locator("#samples")).toContainText("5-per-hour signed-out limit");
  await page.getByTestId("run-scholarship").click();
  await expect(page.getByTestId("card-scholarship").locator(".notice"))
    .toHaveText("Too many requests. Try again in 3 minutes.");

  await page.locator("#faq summary", { hasText: "Are there usage limits?" }).click();
  await expect(page.locator("#faq")).toContainText("If a network has used its 5 signed-out runs");
  await page.goto("/privacy#limits");
  await expect(page.locator("body")).toContainText("Usage limits");
  await expect(page.locator("body")).toContainText("20 per hour when signed in");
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
