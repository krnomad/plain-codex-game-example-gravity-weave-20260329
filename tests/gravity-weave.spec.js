import { expect, test } from "@playwright/test";

async function startRun(page) {
  await page.goto("/");
  await expect(page.locator("#start-screen")).toBeVisible();
  await page.locator("#start-button").click();
  await expect(page.locator("#start-screen")).toBeHidden();
  await expect(page.locator("#hud")).toBeVisible();
}

test("starts and harvests a node for score and stability pressure change", async ({ page }) => {
  await startRun(page);
  const before = await page.evaluate(() => window.__GW__.snapshot());
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(1500);
  await page.keyboard.up("ArrowRight");
  const after = await page.evaluate(() => window.__GW__.snapshot());

  expect(after.score).toBeGreaterThan(before.score);
  expect(after.nodesLeft).toBeLessThan(before.nodesLeft);
  expect(after.stability).not.toBe(before.stability);
});

test("idle play creates real fail-state pressure", async ({ page }) => {
  await startRun(page);
  await page.waitForFunction(() => window.__GW__.snapshot().mode === "lost", null, { timeout: 30_000 });
  await expect(page.locator("#end-screen")).toBeVisible();
  await expect(page.locator("#end-title")).toHaveText("Probe Lost");
});

test("restart resets the run state cleanly", async ({ page }) => {
  await startRun(page);
  await page.waitForFunction(() => window.__GW__.snapshot().mode === "lost", null, { timeout: 30_000 });
  await page.locator("#restart-button").click();

  const snapshot = await page.evaluate(() => window.__GW__.snapshot());
  expect(snapshot.mode).toBe("playing");
  expect(snapshot.score).toBe(0);
  expect(snapshot.stageIndex).toBe(0);
  expect(snapshot.nodesLeft).toBe(4);
  expect(snapshot.stability).toBeGreaterThan(95);
  await expect(page.locator("#end-screen")).toBeHidden();
});
