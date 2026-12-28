import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

import { seedProfile } from "./run";

function summary(rows: number) {
  return {
    columns: ["decision", "group", "single", "note"],
    dtypes: { decision: "str", group: "str", single: "str", note: "str" },
    nunique: { decision: 2, group: 2, single: 1, note: 2 },
    column_values: {
      decision: [
        { value: "approved", n: Math.round(rows * 0.7) },
        { value: "denied", n: rows - Math.round(rows * 0.7) },
      ],
      group: [
        { value: "north", n: Math.round(rows / 2) },
        { value: "south", n: rows - Math.round(rows / 2) },
      ],
      single: [{ value: "only", n: rows }],
      note: [
        { value: "no", n: Math.round(rows * 0.9) },
        { value: "yes", n: rows - Math.round(rows * 0.9) },
      ],
    },
  };
}

function inspectPayload(rows: number) {
  const columns = summary(rows);
  return {
    shape: { rows, columns: 4 },
    card: {
      outcome: {
        column: "decision",
        positive_value: "approved",
        positive_count: columns.column_values.decision[0].n,
        total_rows: rows,
      },
      groups: {
        column: "group",
        values: columns.column_values.group.map(({ value, n }) => ({ label: value, n })),
      },
      age_banding: { available: false, column: null, bands: [] },
      factor_columns: ["note"],
      warnings: [],
    },
    metadata: {
      rows,
      column_names: columns.columns,
      ...columns,
      columns: 4,
      parse: { encoding: "utf-8" },
    },
  };
}

async function signIn(page: Page) {
  const email = `e2e-validation-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const signup = await page.request.post("/api/v1/auth/signup", {
    data: { email, password: "Correct-horse-1" },
  });
  expect(signup.ok()).toBeTruthy();
  await seedProfile(page);
}

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

test("manual mapping recovers and shows a bad retry's validation error", async ({ page }) => {
  await signIn(page);
  const requests: string[] = [];
  await page.route("**/api/v1/analyses/inspect", (route) => {
    const body = route.request().postDataBuffer()?.toString("utf8") ?? "";
    requests.push(body);
    if (!/name="outcome"/.test(body)) {
      return json(route, 422, {
        type: "urn:fairlens:error:ambiguous_confirmation",
        title: "Cannot auto-detect columns",
        status: 422,
        detail: "Automatic detection could not pick the columns for this file.",
        code: "ambiguous_confirmation",
        fields: [],
        ...summary(1000),
      });
    }
    if (!/name="group"\r?\n\r?\nnote/.test(body)) {
      return json(route, 422, {
        type: "urn:fairlens:error:ambiguous_confirmation",
        title: "Invalid confirmation",
        status: 422,
        detail: "The demographic column 'single' has only one value. Fairness analysis requires at least two groups.",
        code: "ambiguous_confirmation",
        fields: ["group"],
        ...summary(1000),
      });
    }
    return json(route, 200, inspectPayload(1000));
  });

  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(
    path.join(__dirname, "../../samples/scholarship.csv"),
  );

  await expect(page.getByRole("heading", { name: "Choose the columns to compare" })).toBeVisible();
  await page.getByLabel("Positive value").fill("approved");
  await page.getByLabel("Group column").selectOption("single");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.locator(".notice")).toContainText(
    "The demographic column 'single' has only one value.",
  );
  await expect(page.getByRole("heading", { name: "Choose the columns to compare" })).toBeVisible();

  await page.getByLabel("Group column").selectOption("note");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Confirm what this data means" })).toBeVisible();
  expect(requests).toHaveLength(3);
  expect(requests[2]).toMatch(/name="outcome"\r?\n\r?\ndecision/);
  expect(requests[2]).toMatch(/name="group"\r?\n\r?\nnote/);
  expect(requests[2]).toMatch(/name="positive"\r?\n\r?\napproved/);
});

test("a file above the hard limit offers only the 50,000-row sample", async ({ page }) => {
  await signIn(page);
  const requests: string[] = [];
  await page.route("**/api/v1/analyses/inspect", (route) => {
    const body = route.request().postDataBuffer()?.toString("utf8") ?? "";
    requests.push(body);
    if (/name="sample"\r?\n\r?\ntrue/.test(body)) {
      return json(route, 200, inspectPayload(120000));
    }
    return json(route, 422, {
      type: "urn:fairlens:error:too_many_rows",
      title: "Too many rows",
      status: 422,
      detail: "The file has 120,000 rows. The maximum is 100,000. You can analyse a random 50,000-row sample instead.",
      code: "too_many_rows",
      fields: [],
      sample_offer: { rows: 50000 },
    });
  });

  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(
    path.join(__dirname, "../../samples/scholarship.csv"),
  );

  const offer = page.getByRole("button", { name: "Analyse a 50,000-row sample" });
  await expect(offer).toBeVisible();
  await expect(page.locator(".notice")).toContainText("50,000-row sample");
  await offer.click();

  await expect(page.getByRole("heading", { name: "Confirm what this data means" })).toBeVisible();
  await expect(page.locator("#confirm-outcome")).toBeVisible();
  await expect(page.locator("body")).toContainText("120,000 rows");
  const radios = page.locator('input[name="sampling"]');
  await expect(radios).toHaveCount(1);
  await expect(page.getByText("A seeded random sample of 50,000 rows")).toBeVisible();
  await expect(page.getByText("All 120,000 rows")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Run analysis" })).toBeEnabled();
  expect(requests[1]).toMatch(/name="sample"\r?\n\r?\ntrue/);
});

test("confirmation card blocks invalid mappings and picks a semantic positive label", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/analyses/inspect", (route) =>
    json(route, 200, inspectPayload(1000)),
  );

  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(
    path.join(__dirname, "../../samples/scholarship.csv"),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirm what this data means" }),
  ).toBeVisible();
  await expect(page.locator(".confirm__facts")).toContainText("1,000 rows · 4 columns");
  const run = page.getByRole("button", { name: "Run analysis" });
  await expect(run).toBeEnabled();

  await page.locator("#confirm-group").selectOption("decision");
  await expect(page.locator(".confirm__block").first()).toContainText("must be different columns");
  await expect(run).toBeDisabled();

  await page.locator("#confirm-group").selectOption("single");
  await expect(page.locator(".confirm__block").first()).toContainText("only one value");
  await expect(run).toBeDisabled();

  await page.locator("#confirm-group").selectOption("group");
  await expect(run).toBeEnabled();

  await page.locator("#confirm-outcome").selectOption("note");
  await expect(page.locator("#confirm-positive")).toHaveValue("yes");
  await expect(run).toBeEnabled();

  await page.locator("#confirm-positive").fill("maybe");
  await expect(page.locator(".confirm__block").first()).toContainText("does not appear");
  await expect(run).toBeDisabled();

  await page.locator("#confirm-positive").fill("yes");
  await expect(run).toBeEnabled();
});
