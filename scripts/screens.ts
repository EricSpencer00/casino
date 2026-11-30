// Screenshots of every screen at phone size, for review.
// usage: npx tsx scripts/screens.ts <outdir>
import { chromium, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const ctx = await browser.newContext({ ...devices["Pixel 7"], reducedMotion: "reduce" });
const page = await ctx.newPage();
const base = "http://localhost:5177/casino/";
await page.goto(base);
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/home.png` });
await page.click(".to-locker");
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/locker.png` });
await page.goto(base);
await page.click(".to-board");
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/board.png` });
// Lose a run fast: play the single lowest card four times.
await page.goto(base + "?seed=screens-1");
await page.waitForTimeout(1200);
for (let i = 0; i < 4; i++) {
  const c = await page.evaluate(() => { const s = (window as any).__eb.state(); return s.hand.slice().sort((a: number, b: number) => (a % 13) - (b % 13))[0]; });
  await page.click(`.card[data-card="${c}"]`, { position: { x: 12, y: 16 } });
  await page.click(".play");
  await page.waitForFunction(() => (window as any).__eb.idle(), null, { timeout: 20000 });
  await page.waitForTimeout(400);
}
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/end-lost.png` });
await browser.close();
console.log("ok");
