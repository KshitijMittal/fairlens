import { expect, test } from "@playwright/test";

import { createRun, HEADLINES } from "./run";

test("with no AI key the full report renders with a labelled template narrative", async ({
  page,
}) => {
  const result = await createRun(page, "fail");
  await page.goto(`/analysis/${result.id}`);

  await expect(page.getByTestId("verdict-headline")).toHaveText(HEADLINES.fail);
  await expect(page.locator("#checks .check")).toHaveCount(5);
  await expect(page.getByTestId("narrative-label")).toHaveText("Template-generated narrative");
  await expect(page.getByTestId("narrative-note")).toContainText("Template-generated narrative");
  await expect(page.getByTestId("narrative-note")).toContainText("engine");

  const chat = page.getByTestId("chat");
  await expect(chat).not.toHaveAttribute("open", "");
  await expect(chat.locator("summary")).toContainText("Ask a question about this report");

  // A provider failure during chat leaves the report complete and shows one error line.
  await page.route(`**/api/v1/analyses/${result.id}/chat`, async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ detail: "The AI provider is unavailable." }),
      });
    } else {
      await route.continue();
    }
  });
  await chat.locator("summary").click();
  await page.getByLabel("Ask a question", { exact: true }).fill("Why did this fail?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(chat.getByRole("alert")).toContainText("The AI provider is unavailable.");
  await expect(page.getByTestId("verdict-headline")).toBeVisible();
  await expect(page.locator("#checks .check")).toHaveCount(5);
  await expect(page.getByTestId("narrative-label")).toBeVisible();
});

test("owner chat stores its transcript and a shared viewer's chat is not stored", async ({
  page,
  browser,
}) => {
  const result = await createRun(page, "fail");
  await page.goto(`/analysis/${result.id}`);

  const chat = page.getByTestId("chat");
  await chat.locator("summary").click();
  await page.getByLabel("Ask a question", { exact: true }).fill("Why did this fail?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(chat.getByTestId("chat-message-assistant")).toHaveCount(1);
  await expect(chat.getByTestId("chat-message-assistant")).toContainText(HEADLINES.fail);

  await page.reload();
  await page.getByTestId("chat").locator("summary").click();
  await expect(page.getByTestId("chat-message-user")).toHaveCount(1);
  await expect(page.getByTestId("chat-message-assistant")).toHaveCount(1);

  const share = await (await page.request.post(`/api/v1/analyses/${result.id}/shares`)).json();
  const viewerContext = await browser.newContext();
  const viewer = await viewerContext.newPage();
  await viewer.goto(`/shared/${share.token}`);

  const viewerChat = viewer.getByTestId("chat");
  await viewerChat.locator("summary").click();
  await expect(viewerChat).toContainText("not saved");
  await viewer.getByLabel("Ask a question", { exact: true }).fill("What repairs can fix this?");
  await viewer.getByRole("button", { name: "Ask" }).click();
  await expect(viewerChat.getByTestId("chat-message-assistant")).toContainText("Reweigh");
  await viewerContext.close();

  await page.reload();
  await page.getByTestId("chat").locator("summary").click();
  await expect(page.getByTestId("chat-message-user")).toHaveCount(1);
  await expect(page.getByTestId("chat-message-assistant")).toHaveCount(1);
});
