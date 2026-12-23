import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { createRun, type Verdict } from "./run";

const VERDICTS: Verdict[] = ["fail", "warn", "inconclusive", "pass"];

for (const verdict of VERDICTS) {
  test(`${verdict} verdict has no critical axe violations`, async ({ page }) => {
    const result = await createRun(page, verdict);
    await page.goto(`/analysis/${result.id}`);
    await expect(page.getByTestId("verdict-banner")).toHaveAttribute("data-verdict", verdict);

    const { violations } = await new AxeBuilder({ page }).analyze();
    const critical = violations.filter((violation) => violation.impact === "critical");
    expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
  });
}

test("login has no critical axe violations", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  const critical = violations.filter((violation) => violation.impact === "critical");
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});
