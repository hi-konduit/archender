// The scores, the cut timeline and the saved reports of "Check mine", in real Chromium.
// clip.webm is 8 seconds long and cuts at 1.0, 2.5 and 6.0 seconds (see ui.test.mjs).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const CLIP = fileURLToPath(new URL("browser/clip.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
let app, work;
before(async () => { if (SKIP) return; work = mkdtempSync(join(tmpdir(), "archender-ui-files-")); app = await start(); });
after(async () => { if (app) await app.close(); if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

async function check(page, path = CLIP) {
  await page.go("#check");
  await page.file("#file", path);
  await page.click("#check .checkform button.go");
  await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
}
const pressed = (page) => page.js(`[...document.querySelectorAll(".cutmark")].map((m) => m.getAttribute("aria-pressed"))`);

test("the scores show with their parts and with what they do not mean", { skip: SKIP }, async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await app.page(w, h);
    await check(page);
    const seen = await page.js(`({
      want: REPORT.diagnose({ seconds: 8, cuts: [1, 2.5, 6] }, "story", LIBRARY),
      hook: document.querySelector("[data-score=hook] .score-num").textContent,
      pacing: document.querySelector("[data-score=pacing] .score-num").textContent,
      parts: [...document.querySelectorAll("[data-score] dt")].map((e) => e.textContent),
      meaning: document.querySelector(".diagnosis .meaning").textContent,
      side: document.documentElement.scrollWidth, screen: innerWidth,
    })`);
    assert.equal(seen.hook, String(seen.want.hook.score));
    assert.equal(seen.pacing, String(seen.want.pacing.score));
    assert.deepEqual(seen.parts, [...seen.want.hook.parts, ...seen.want.pacing.parts].map((p) => p.label));
    assert.equal(seen.meaning, seen.want.meaning);
    assert.match(seen.meaning, /does not say how good it is or how many views/);
    assert.ok(seen.side <= seen.screen, `${w}: scrolls sideways`);
    assert.deepEqual(page.errors, []);
  }
});

test("each cut has a mark at its time, and mouse and keyboard move the player there", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await check(page);
  const marks = await page.js(`[...document.querySelectorAll(".cutmark")].map((m) => ({ time: Number(m.dataset.time), left: parseFloat(m.style.left), label: m.getAttribute("aria-label"), tab: m.tabIndex }))`);
  assert.deepEqual(marks.map((m) => m.time), [1, 2.5, 6]);
  assert.deepEqual(marks.map((m) => m.left), [12.5, 31.25, 75]);
  assert.deepEqual(marks.map((m) => m.label), ["Cut 1 at 0:01.0", "Cut 2 at 0:02.5", "Cut 3 at 0:06.0"]);
  assert.deepEqual(marks.map((m) => m.tab), [0, -1, -1], "the marks are one Tab stop");
  const longest = await page.js(`(({ left, width }) => [parseFloat(left), parseFloat(width)])(document.querySelector(".longest-shot").style)`);
  assert.deepEqual(longest, [31.25, 43.75], "the longest shot runs from 2.5 to 6.0");

  await page.click(`.cutmark[data-time="2.5"]`);
  await page.until(`Math.abs(document.querySelector(".diagnosis video").currentTime - 2.5) < .05`, 5000);
  assert.deepEqual(await pressed(page), ["false", "true", "false"]);
  assert.equal(await page.js(`document.querySelector(".cutstatus").textContent`), "Cut 2 of 3, at 0:02.5. This shot lasts 3.5 seconds.");

  const focus = `Number(document.activeElement.dataset.time)`;
  await page.key("ArrowRight");
  assert.equal(await page.js(focus), 6);
  await page.key("ArrowRight");
  assert.equal(await page.js(focus), 6, "stays on the last mark");
  await page.key("Enter");
  await page.until(`Math.abs(document.querySelector(".diagnosis video").currentTime - 6) < .05`, 5000);
  await page.key("Home");
  assert.equal(await page.js(focus), 1);
  await page.key("ArrowLeft");
  assert.equal(await page.js(focus), 1, "stays on the first mark");
  assert.deepEqual(page.errors, []);
});

test("a video without cuts, and one we have nothing to compare with, still draw", { skip: SKIP }, async () => {
  const page = await app.page(390, 844);
  await page.go("#check");
  const seen = await page.js(`(() => {
    const box = PANEL.diagnosis(REPORT.diagnose({ seconds: 8, cuts: [] }, "story", LIBRARY), "");
    return { marks: box.querySelectorAll(".cutmark").length, text: box.textContent, status: box.querySelector(".cutstatus").textContent, none: PANEL.diagnosis(null, "") };
  })()`);
  assert.equal(seen.marks, 0);
  assert.equal(seen.status, "We found no cuts in this video.");
  assert.doesNotMatch(seen.text, /undefined|NaN|null|Infinity/);
  assert.equal(seen.none, null);
});

test("the report is saved as Markdown and JSON, also for a file named like HTML", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), name = "<img src=x onerror=alert(1)>.webm", path = join(work, name), down = mkdtempSync(join(work, "down-"));
  copyFileSync(CLIP, path);
  await check(page, path);
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: down });
  const saved = async (kind) => {
    await page.click(`#check [data-export=${kind}]`);
    const say = await page.until(`(document.querySelector("#check .export-say").textContent.match(/^Saved (.*\\.${kind})\\.$/) || [])[1]`, 5000);
    for (let i = 0; i < 100 && !existsSync(join(down, say)); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(existsSync(join(down, say)), `${say} was saved (found: ${readdirSync(down)})`);
    assert.match(say, /^[\w.-]+$/, "a safe file name");
    return readFileSync(join(down, say), "utf8");
  };
  const md = await saved("md"), json = JSON.parse(await saved("json"));
  const score = await page.js(`document.querySelector("[data-score=hook] .score-num").textContent`);
  assert.match(md, new RegExp(`${score} out of 100`));
  assert.match(md, /does not say how good it is or how many views/);
  assert.doesNotMatch(md, /undefined|NaN|\[object/);
  assert.ok(JSON.stringify(json).includes("onerror=alert(1)"), "the JSON keeps the real name");
  assert.ok(JSON.stringify(json).includes("[1,2.5,6]"), "the JSON has the cuts");
  assert.equal(await page.js(`document.querySelectorAll("img[src=x]").length`), 0);
  assert.deepEqual(page.errors, []);
});
