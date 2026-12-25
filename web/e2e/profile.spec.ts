import { expect, test } from "@playwright/test";

import { seedProfile } from "./run";

function email(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

test("profile avatar opens the account menu, closes on Escape and signs out", async ({ page }) => {
  const address = email("profile");
  const password = "Correct-horse-1";
  expect((await page.request.post("/api/v1/auth/signup", {
    data: { email: address, password },
  })).ok()).toBeTruthy();
  await seedProfile(page, { display_name: "Profile User" });

  await page.goto("/");
  const trigger = page.getByTestId("account-menu-trigger");
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveText("P");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  const rightGap = await trigger.evaluate(
    (node) => window.innerWidth - node.getBoundingClientRect().right,
  );
  expect(rightGap).toBeLessThan(64);

  await trigger.click();
  const menu = page.getByTestId("account-menu");
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(menu.locator(".account-menu__email")).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "History" })).toHaveAttribute("href", "/history");
  await expect(menu.getByRole("menuitem", { name: "Account" })).toHaveAttribute("href", "/account");

  const signOut = page.getByTestId("account-signout");
  const colours = await signOut.evaluate((node) => {
    const toCss = (raw: string) => {
      const value = raw.trim();
      if (value.startsWith("#")) {
        const n = parseInt(value.slice(1), 16);
        return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
      }
      return value;
    };
    return {
      painted: getComputedStyle(node).color,
      fail: toCss(getComputedStyle(document.documentElement).getPropertyValue("--fail")),
    };
  });
  expect(colours.painted).toBe(colours.fail);

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await menu.getByRole("menuitem", { name: "Account" }).click();
  await page.waitForURL(/\/account$/);
  await expect(menu).toBeHidden();

  await trigger.click();
  await page.getByTestId("account-signout").click();
  await expect(page.locator(".appbar").getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(trigger).toHaveCount(0);
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
});
