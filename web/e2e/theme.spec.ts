import { expect, test } from "@playwright/test";

import { createRun } from "./run";

const ORIGIN = new URL(process.env.BASE_URL ?? "http://localhost:3000").origin;
const DARK_CANVAS = "rgb(7, 22, 19)";
const LIGHT_CANVAS = "rgb(243, 246, 243)";

const background = (page: import("@playwright/test").Page) =>
  page.locator("body").evaluate((node) => getComputedStyle(node).backgroundColor);

test("an explicit dark cookie is in the first byte of HTML", async ({ page, context }) => {
  const result = await createRun(page, "pass");
  await context.addCookies([{ name: "theme", value: "dark", url: ORIGIN }]);

  const raw = await (await page.request.get(`/analysis/${result.id}`)).text();
  expect(raw).toContain('data-theme="dark"');

  await page.goto(`/analysis/${result.id}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background(page)).toBe(DARK_CANVAS);
});

test("the account control switches themes across a reload without a flash", async ({ page }) => {
  await createRun(page, "pass");
  await page.goto("/account");

  const dark = page.getByRole("radio", { name: "Dark" });
  await dark.check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background(page)).toBe(DARK_CANVAS);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background(page)).toBe(DARK_CANVAS);
  expect(await (await page.request.get("/account")).text()).toContain('data-theme="dark"');

  await page.getByRole("radio", { name: "Light" }).check();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await background(page)).toBe(LIGHT_CANVAS);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("radio", { name: "System" }).check();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the theme is resolved and painted on the server", async ({ page }) => {
    const result = await createRun(page, "pass");
    await page.context().addCookies([{ name: "theme", value: "light", url: ORIGIN }]);
    await page.goto(`/analysis/${result.id}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await background(page)).toBe(LIGHT_CANVAS);
  });
});
