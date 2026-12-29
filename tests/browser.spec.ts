import { test, expect } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
test("browser runs buggy crash, opens evidence, reruns fixed, compares, exports and checks mobile", async ({
  page,
}) => {
  await mkdir("evidence", { recursive: true });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/runs", async (route) => {
    if (route.request().method() === "GET") await hold;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.getByText("Reading lab evidence…")).toBeVisible();
  release();
  await expect(page.getByText("Lab ready", { exact: true })).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Scenarios", exact: true }).click();
  await expect(page.getByText("Crash after commit", { exact: true })).toBeVisible();
  // Test the scenario form and equivalent JSON editor against real versioned persistence.
  const fixtureName = "Browser version fixture " + Date.now();
  await page.getByRole("button", { name: "New scenario", exact: true }).click();
  await page.getByLabel("Scenario name").fill(fixtureName);
  await page.getByRole("button", { name: "JSON view", exact: true }).click();
  await expect(page.getByLabel("Scenario JSON")).toHaveValue(new RegExp(fixtureName));
  await page.getByRole("button", { name: "Save version", exact: true }).click();
  let card = page
    .locator(".scenario-card")
    .filter({ has: page.getByRole("heading", { name: fixtureName, exact: true }) });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Scenario name").fill(fixtureName + " edited");
  await page.getByRole("button", { name: "Save version", exact: true }).click();
  card = page.locator(".scenario-card").filter({
    has: page.getByRole("heading", { name: fixtureName + " edited", exact: true }),
  });
  await expect(card).toContainText("V2");
  await page.screenshot({ path: "evidence/browser-scenarios.png", fullPage: true });
  await page.getByRole("button", { name: "Run buggy", exact: true }).click();
  await expect(page).toHaveURL(/#run\//);
  await expect(page.getByRole("button", { name: "Rerun fixed", exact: true })).toBeVisible({
    timeout: 45000,
  });
  await expect(
    page.locator(".detail-header .badge.danger").filter({ hasText: "failed" }),
  ).toBeVisible();
  await expect(page.getByText("No duplicate persisted outputs", { exact: true })).toBeVisible();
  await page.getByText("No duplicate persisted outputs", { exact: true }).click();
  await expect(page.locator(".assertion[open] .json")).toContainText("outputIds");
  await page.screenshot({ path: "evidence/browser-buggy.png", fullPage: true });
  const baseline = page.url().split("run/")[1];
  await page.getByRole("button", { name: "Rerun fixed", exact: true }).click();
  await expect(page).not.toHaveURL(new RegExp(baseline));
  await expect(page.getByRole("button", { name: "Rerun", exact: true })).toBeVisible({
    timeout: 45000,
  });
  await expect(page.getByText("No duplicate persisted outputs", { exact: true })).toBeVisible();
  await expect(
    page.locator(".detail-header .badge.success").filter({ hasText: "passed" }),
  ).toBeVisible();
  const candidate = page.url().split("run/")[1];
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "JSON", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain(candidate);
  await download.saveAs("evidence/browser-fixed-export.json");
  const downloaded = JSON.parse(await readFile("evidence/browser-fixed-export.json", "utf8"));
  expect(downloaded.accounting.duplicateOutputs).toBe(0);
  expect(downloaded.verdict).toBe("passed");
  await page.getByRole("button", { name: "Compare", exact: true }).last().click();
  await page.getByLabel("Baseline run").selectOption(baseline);
  await page.getByLabel("Candidate run").selectOption(candidate);
  await page.getByRole("button", { name: "Compare", exact: true }).last().click();
  await expect(page.getByText(/Compatible scenario configuration/)).toBeVisible();
  await expect(page.locator(".compare-number").first()).toContainText("1");
  await expect(page.locator(".compare-number").last()).toContainText("0");
  await page.screenshot({ path: "evidence/browser-compare.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "evidence/browser-mobile-compare.png", fullPage: true });
  await page.goto("/#run/" + candidate);
  await expect(page.getByText("Correctness assertions", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "evidence/browser-mobile-run.png", fullPage: true });
  await page.getByRole("button", { name: "Open menu" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Environment / guide" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Lab readiness", { exact: true })).toBeVisible();
  await page.screenshot({ path: "evidence/browser-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page.screenshot({ path: "evidence/browser-overview.png", fullPage: true });
});
