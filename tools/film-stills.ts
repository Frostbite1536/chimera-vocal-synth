/**
 * Stills of a page at given song times, for checking a film's shots without capturing video.
 * Usage: bun tools/film-stills.ts <page url> <out dir> <t1> [t2 …] [--size 1920x1080]
 * Same clock trick as capture-show.ts: the page runs on Playwright's fake clock and the audio
 * clock reads the time asked for; each still draws the second before it first, so motion has history.
 */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const si = args.indexOf("--size");
const [width, height] = (si >= 0 ? args.splice(si, 2)[1] : "1920x1080").split("x").map(Number);
const [url, out, ...times] = args;
if (!url || !out || !times.length) {
  console.error("usage: bun tools/film-stills.ts <page url> <out dir> <t1> [t2 …] [--size 1920x1080]");
  process.exit(1);
}
mkdirSync(out, { recursive: true });
type W = { __captureT: number };
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM || undefined,
  args: ["--autoplay-policy=no-user-gesture-required", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.addInitScript(() => {
  const w = window as unknown as W;
  w.__captureT = 0;
  Object.defineProperty(BaseAudioContext.prototype, "currentTime", { get: () => w.__captureT, configurable: true });
  Object.defineProperty(AudioContext.prototype, "outputLatency", { get: () => 0, configurable: true });
  Object.defineProperty(AudioContext.prototype, "baseLatency", { get: () => 0, configurable: true });
  AudioContext.prototype.getOutputTimestamp = () => ({ contextTime: w.__captureT, performanceTime: performance.now() });
});
await page.clock.install({ time: 0 });
await page.goto(url);
const play = page.getByRole("button", { name: /^(Play|Again)$/ });
await play.waitFor({ state: "attached", timeout: 120_000 });
for (let i = 0; i < 1200 && (await play.isDisabled()); i++) await page.waitForTimeout(100);
const setT = (v: number) => page.evaluate((x) => ((window as unknown as W).__captureT = x), v);
await setT(0);
await play.click({ force: true });
// the pointer off the page: a bar shown under the pointer hides again
await page.mouse.move(width / 2, 0);
await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
for (const ts of times) {
  const t = Number(ts);
  for (let k = 30; k >= 0; k--) {
    await setT(t - k / 30);
    await page.clock.fastForward(1000 / 30);
  }
  const shot = await page.screenshot({ type: "jpeg", quality: 90 });
  writeFileSync(join(out, `t${t.toFixed(2)}.jpg`), shot);
  console.log(`t=${t}`);
}
if (errors.length) console.error(`page errors:\n${[...new Set(errors)].slice(0, 10).join("\n")}`);
await browser.close();
