// In real Chromium: a video it can't decode, a broken file, and the report as a web page that opens without internet.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";
const at = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), PROGRAM = fileURLToPath(new URL("../archender.mjs", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer", say = `document.querySelector("#check .checkform [role=status]")`;

test("the page names the fix for a video it can't decode, and saves a report that opens without internet", { skip: SKIP, timeout: 120000 }, async () => {
  const app = await start(), dir = mkdtempSync(join(tmpdir(), "archender-report-")), out = join(dir, "archender-captions.html");
  try {
    const page = await app.page(1280, 900), check = async (file, done) => { await page.file("#file", file); await page.click("#check .checkform button.go"); await page.until(done, 30000); };
    await page.go("#check");
    await check(at("old-codec.mp4"), `${say}.querySelector("code")`);
    assert.equal(await page.js(`${say}.querySelector("code").textContent`), "ffmpeg -i old-codec.mp4 -c:v libx264 -pix_fmt yuv420p -c:a aac old-codec-fixed.mp4");
    assert.match(await page.js(`${say}.textContent`), /^The browser can't decode this video\. Make a fresh copy/);
    const broken = join(dir, "broken.mp4");
    writeFileSync(broken, "not a film");
    await check(broken, `/damaged/.test(${say}.textContent)`);
    assert.equal(await page.js(`Boolean(${say}.querySelector("code"))`), false, "ffmpeg can't help a broken file");

    await check(at("captions.webm"), `/^Done/.test(${say}.textContent)`);
    await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
    await page.click("[data-export=html]");
    for (let i = 0; i < 100 && !existsSync(out); i++) await new Promise((r) => setTimeout(r, 50));
    assert.match(readFileSync(out, "utf8"), /^<!doctype html>/);
    await page.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    for (const [w, h] of [[1280, 900], [390, 844], [320, 700]]) {
      await app.page(w, h);
      await page.send("Page.navigate", { url: pathToFileURL(out).href });
      await page.until(`document.readyState === "complete" && document.querySelector("#next")`);
      assert.deepEqual(await page.js(`({ wide: document.documentElement.scrollWidth <= innerWidth, out: [...document.querySelectorAll("main *")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length, loaded: performance.getEntriesByType("resource").length, styled: getComputedStyle(document.querySelector(".card")).borderTopWidth })`), { wide: true, out: 0, loaded: 0, styled: "1px" }, `${w}`);
    }
    await page.click("#next input");
    assert.equal(await page.js(`document.querySelector("#next input").checked`), true);
    assert.deepEqual(page.errors, []);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("the command line gives one line with the fix, for one video and in a comparison", { skip: SKIP, timeout: 90000 }, async () => {
  const cache = mkdtempSync(join(tmpdir(), "archender-cache-")), run = (...args) => new Promise((r) => { const p = spawn(process.execPath, [PROGRAM, ...args], { env: { ...process.env, ARCHENDER_CACHE: cache } }); let out = "", err = ""; p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; }); p.on("close", (code) => r({ code, out, err })); });
  const old = at("old-codec.mp4");
  try {
    const one = await run("check", old), last = one.err.trim().split("\n").at(-1);
    assert.equal(one.code, 1); assert.equal(one.out, "");
    assert.match(last, /^The browser can't decode this video\. Make a fresh copy with ffmpeg and use that one: ffmpeg -i \S+old-codec\.mp4 -c:v libx264 -pix_fmt yuv420p -c:a aac \S+old-codec-fixed\.mp4$/);
    const many = await run("compare", old, at("captions.webm"), at("wide.webm"));
    assert.equal(many.code, 0, many.err);
    assert.match(many.out, /## Not measured[\s\S]*use that one: `ffmpeg -i \S+old-codec\.mp4 .*-fixed\.mp4`/);
  } finally { rmSync(cache, { recursive: true, force: true }); }
});
