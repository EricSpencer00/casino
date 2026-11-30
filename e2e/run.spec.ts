import { expect, test } from "@playwright/test";

// A full run, start to finish, through the real UI. The reference bot picks each action;
// the test performs it with clicks. Reduced motion keeps it fast without skipping any screen.
test.use({ reducedMotion: "reduce" });

test("full run: 8 antes to the win screen", async ({ page }) => {
  test.setTimeout(900_000);
  await page.goto("/casino/?seed=e2e-24");
  for (let i = 0; i < 4000; i++) {
    if (await page.locator(".panel.end").isVisible()) break;
    const now = await page.evaluate(() => {
      const eb = (window as any).__eb;
      const s = eb.state();
      return { act: eb.bot(), idle: eb.idle(), shop: s.phase === "shop" && !!document.querySelector(".panel.shop"), at: `${s.phase} ${s.ante}.${s.blind}` };
    });
    if (i % 20 === 0) console.log(i, now.at, now.idle, now.shop);
    // Act only when the UI is idle: a sequence is never interrupted.
    if (!now.idle) {
      await page.waitForTimeout(200);
      continue;
    }
    if (now.shop) {
      // One click per engine action, then wait for the engine to move on.
      const before = await page.evaluate(() => JSON.stringify((window as any).__eb.state().shop) + (window as any).__eb.state().phase);
      if (now.act?.t === "buy") await page.locator(".offers .offer").nth(now.act.slot).click({ force: true });
      else await page.locator(".shop .next").click({ force: true });
      await page.waitForFunction((b) => JSON.stringify((window as any).__eb.state().shop) + (window as any).__eb.state().phase !== b, before, { timeout: 10_000 });
      continue;
    }
    if (now.act?.t !== "play" && now.act?.t !== "discard") {
      await page.waitForTimeout(200);
      continue;
    }
    for (const c of now.act.cards) await page.locator(`.card[data-card="${c}"] .rank`).click(); // rank corner
    await page.locator(now.act.t === "play" ? ".act.play" : ".act.discard").click();
    await page.waitForTimeout(100);
  }
  await expect(page.locator(".panel.end.won")).toBeVisible();
  await expect(page.locator(".panel.end .seed")).toContainText("e2e-24");
  const state = await page.evaluate(() => (window as any).__eb.state());
  expect(state.phase).toBe("won");
  expect(state.stats.cleared).toBe(24);
});

test("legal link is on every screen", async ({ page }) => {
  for (const path of ["/casino/", "/casino/?seed=x", "/casino/?locker=1"]) {
    await page.goto(path);
    await expect(page.locator("a.legal-link")).toBeVisible();
  }
  await page.goto("/casino/legal.html");
  await expect(page.locator("body")).toContainText("no cash value");
});

test("interrupting a deal (sort tap, resize) never freezes the run", async ({ page }) => {
  await page.goto("/casino/?seed=proto-1");
  await page.waitForFunction(() => (window as any).__eb.idle());
  const first = await page.locator(".card").first().getAttribute("data-card");
  await page.locator(`.card[data-card="${first}"] .rank`).click();
  await page.locator(".act.discard").click();
  await page.waitForTimeout(450); // the refill deal is in the air
  await page.locator(".sort").click({ force: true });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForFunction(() => (window as any).__eb.idle(), null, { timeout: 5000 });
  const c = await page.locator(".card").nth(2).getAttribute("data-card");
  await page.locator(`.card[data-card="${c}"] .rank`).click();
  await expect(page.locator(".act.play")).toBeEnabled();
});
