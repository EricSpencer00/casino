// Records the core moment (deal, select, play, count-up) as screencast frames and contact sheets
// for the design-critic pass.
// usage: npx tsx scripts/capture.ts <outdir> [seed] [query]
import { chromium, devices } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

const out = process.argv[2];
const seed = process.argv[3] ?? "proto-1";
const query = process.argv[4] ?? "";
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/f`, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const ctx = await browser.newContext({ ...devices["Pixel 7"], reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const frames: { t: number; data: string }[] = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ t: f.metadata.timestamp ?? Date.now() / 1000, data: f.data });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId });
});
await page.goto(`http://localhost:5177/casino/?seed=${seed}${query}`);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: 412, everyNthFrame: 1 });
await page.waitForTimeout(1600);
const cards: number[] = await page.evaluate(() => (window as any).__eb.best());
for (const c of cards) {
  await page.click(`.card[data-card="${c}"]`, { position: { x: 12, y: 16 } }); // the rank corner, always visible
  await page.waitForTimeout(180);
}
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/selected.png` });
await page.click(".play");
await page.waitForTimeout(9000);
await page.screenshot({ path: `${out}/after.png` });
await cdp.send("Page.stopScreencast");
await browser.close();

// Resample to a fixed 8 fps so contact sheets show real timing.
const t0 = frames[0].t;
const fps = 8;
const end = frames[frames.length - 1].t - t0;
let k = 0;
for (let i = 0; i * (1 / fps) <= end; i++) {
  const t = t0 + i / fps;
  while (k + 1 < frames.length && frames[k + 1].t <= t) k++;
  writeFileSync(`${out}/f/${String(i).padStart(4, "0")}.jpg`, Buffer.from(frames[k].data, "base64"));
}
execSync(`ffmpeg -loglevel error -y -framerate ${fps} -i ${out}/f/%04d.jpg -vf "scale=300:-1,tile=6x2" ${out}/sheet-%02d.png`);
console.log("ok", frames.length, "frames,", Math.round(end * 10) / 10, "s");
