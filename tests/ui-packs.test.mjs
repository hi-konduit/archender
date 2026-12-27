// Reference packs, the three lanes, the flags and the theme, in real Chromium.
// sound.webm is 12 seconds long. It cuts at 2, 4 and 10 seconds, the picture stands still from 4 to 10, and a level 440 Hz tone is silent from 6 to 7.5. Made once with ffmpeg:
// ffmpeg -f lavfi -i "testsrc2=s=180x320:r=10:d=2" -f lavfi -i "mandelbrot=s=180x320:r=10:start_scale=1.5" -f lavfi -i "smptebars=s=180x320:r=10:d=6" -f lavfi -i "testsrc2=s=180x320:r=10:d=2" -f lavfi -i "sine=f=440:r=48000:d=12" \
//   -filter_complex "[0:v]setsar=1,format=yuv420p[a];[1:v]trim=duration=2,setpts=PTS-STARTPTS,setsar=1,format=yuv420p[b];[2:v]setsar=1,format=yuv420p[c];[3:v]setsar=1,format=yuv420p[d];[a][b][c][d]concat=n=4:v=1:a=0[v];[4:a]volume=0:enable='between(t,6,7.5)'[s]" \
//   -map "[v]" -map "[s]" -c:v libvpx-vp9 -b:v 40k -g 10 -c:a libopus -b:a 32k sound.webm
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const clip = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), CLIP = clip("clip.webm"), LOUD = clip("sound.webm");
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
let app, work;
before(async () => { if (SKIP) return; work = mkdtempSync(join(tmpdir(), "archender-ui-files-")); app = await start(); });
after(async () => { if (app) await app.close(); if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const status = (id) => `document.querySelector("#${id} .checkform .note[role=status]").textContent`;
const packSay = status("packs"), listSay = `document.querySelector(".packload .note").textContent`;
const own = `[...document.querySelectorAll('.pack[data-pack^="pack-"]')].map((p) => p.querySelector(".title").textContent)`;
const near = (a, b, by = 0.15) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const noSide = async (page) => assert.ok(await page.js(`document.documentElement.scrollWidth <= innerWidth`), "no sideways scroll");
async function check(page) {
  await page.file("#file", LOUD);
  await page.click("#check .checkform button.go");
  await page.until(`/^Done/.test(${status("check")})`, 30000);
}
const time = `document.querySelector(".diagnosis video").currentTime`;

test("a pack is made, kept after a reload, saved as a file, deleted and added again", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), down = mkdtempSync(join(work, "down-"));
  await page.go("#packs");
  await page.click("#packs .checkform button.go");
  assert.equal(await page.js(packSay), "Give the pack a name first.");
  await page.type("#pack-name", "Minecraft <b>SMP</b>");
  await page.file("#pack-files", CLIP);
  await page.click("#packs .checkform button.go");
  assert.equal(await page.js(packSay), "Choose at least 2 videos.");
  await page.file("#pack-files", [CLIP, LOUD]);
  assert.equal(await page.js(`document.querySelectorAll(".chosen li").length`), 2, "the same file is not added twice");
  await page.click("#packs .checkform button.go");
  await page.until(`/is saved in this browser/.test(${packSay})`, 30000);
  assert.deepEqual(await page.js(own), ["Minecraft <b>SMP</b>"]);

  await page.go("#packs");
  await page.until(`${own}.length === 1`, 5000);
  await page.click(`.pack[data-pack^="pack-"] summary`);
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: down });
  await page.click(`[data-pack^="pack-"] [data-act=export]`);
  const file = join(down, await page.until(`(${listSay}.match(/^Saved (.*\\.json)\\.$/) || [])[1]`, 5000));
  for (let i = 0; i < 100 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 50));
  const data = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(data.videos.map((v) => [v.name, v.cuts]), [["clip.webm", [1, 2.5, 6]], ["sound.webm", [2, 4, 10]]]);
  assert.ok(readFileSync(file).length < 5000, "numbers only, no video");

  await page.click(`[data-pack^="pack-"] [data-act=delete]`);
  assert.equal((await page.js(own)).length, 1, "the first press only asks");
  await page.click(`[data-pack^="pack-"] [data-act=delete]`);
  await page.until(`${own}.length === 0`, 5000);
  const broken = join(work, "broken.json");
  writeFileSync(broken, "{\"app\":1}");
  await page.file("#pack-import", broken);
  await page.until(`/not an ArchEnder pack/.test(${listSay})`, 5000);
  await page.file("#pack-import", file);
  await page.until(`${own}.length === 1`, 5000);

  await page.click(`.pack[data-pack^="pack-"] summary`);
  await page.click(`[data-pack^="pack-"] a.go`);
  await page.until(`document.querySelector("#bench")?.selectedOptions[0].textContent === "Minecraft <b>SMP</b>"`, 5000);
  await check(page);
  const seen = await page.js(`({ rows: document.querySelectorAll("#check .packrow").length, head: [...document.querySelectorAll(".signals thead th")].at(-1).textContent, text: document.querySelector("#check").textContent, bad: document.querySelectorAll("main b b, .title b").length,
    same: new Set([...document.querySelectorAll("#check .rows .strip")].map((s) => Math.round(s.getBoundingClientRect().width))).size })`);
  assert.equal(seen.rows, 2);
  assert.equal(seen.head, "Minecraft <b>SMP</b>");
  assert.equal(seen.bad, 0);
  assert.equal(seen.same, 1, "all strips have one time scale");
  assert.doesNotMatch(seen.text, /undefined|NaN|\[object/);
  await page.js(`PACKS.remove(PACKS.own()[0].id)`);
  assert.deepEqual(page.errors, []);
});

test("the three lanes, and every flag moves the player to its time and opens a tip", { skip: SKIP }, async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await app.page(w, h);
    await page.go("#check");
    await check(page);
    assert.deepEqual(await page.js(`[...document.querySelectorAll(".lanes .lane-name")].map((e) => e.textContent)`), ["Cuts", "Sound", "Movement"]);
    const flags = await page.js(`[...document.querySelectorAll(".flag")].map((f) => ({ kind: f.dataset.flag, at: Number(f.dataset.time) }))`);
    assert.deepEqual(flags.map((f) => f.kind), ["flat", "still", "dead"]);
    [0, 4, 6].forEach((t, i) => near(flags[i].at, t));
    for (const { kind, at } of [...flags].reverse()) {
      await page.click(`.flag[data-flag=${kind}]`);
      await page.until(`Math.abs(${time} - ${at}) < .02 && !document.querySelector(".diagnosis video").seeking`, 5000);
      assert.deepEqual(await page.js(`[...document.querySelectorAll(".flagtip")].filter((t) => !t.hidden).map((t) => /Try this: ./.test(t.textContent))`), [true]);
      near(await page.js(`parseFloat(document.querySelector(".playhead").style.left)`), at / 12 * 100, 0.3);
      assert.ok(await page.js(`document.querySelector(".diagnosis video").getBoundingClientRect().bottom > 0`), "the player is on the screen");
    }
    await noSide(page);
    assert.deepEqual(page.errors, []);
  }
});

test("dragging over the lanes and the arrow keys move the player, and playing moves the line", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#check");
  await check(page);
  const box = await page.js(`(() => { const e = document.querySelectorAll(".lanes .lane")[1]; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + 40, w: r.width }; })()`);
  const mouse = (type, part) => page.send("Input.dispatchMouseEvent", { type, x: box.x + box.w * part, y: box.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await mouse("mousePressed", 0.4); await mouse("mouseMoved", 0.6); await mouse("mouseMoved", 0.75); await mouse("mouseReleased", 0.75);
  await page.until(`Math.abs(${time} - 9) < .05`, 5000);
  await page.js(`document.querySelector(".playhead").focus()`);
  await page.key("Home");
  await page.until(`${time} === 0`, 5000);
  await page.key("ArrowRight");
  await page.until(`Math.abs(${time} - .5) < .02`, 5000);
  await page.js(`(() => { const v = document.querySelector(".diagnosis video"); v.muted = true; return v.play(); })()`);
  await page.until(`${time} > 1 && Math.abs(parseFloat(document.querySelector(".playhead").style.left) - ${time} / 12 * 100) < 2`, 8000);
  await page.js(`document.querySelector(".diagnosis video").pause()`);
  assert.deepEqual(page.errors, []);
});

test("just measuring shows the lanes without scores, and says so in the report", { skip: SKIP }, async () => {
  const page = await app.page(390, 844);
  await page.go("#check/none");
  await page.until(`document.querySelector("#bench").value === "none"`, 5000);
  await check(page);
  assert.equal(await page.js(`document.querySelectorAll("[data-score]").length`), 0);
  assert.equal(await page.js(`document.querySelectorAll(".flag").length`), 3);
  assert.doesNotMatch(await page.js(`document.querySelector("#check").textContent`), /undefined|NaN|null|\[object/);
  assert.deepEqual(page.errors, []);
});

test("side by side draws sound and movement for files, and a starter pack video says not measured", { skip: SKIP }, async () => {
  const page = await app.page(390, 844), done = `/^Done/.test(${status("versus")})`;
  await page.go("#versus");
  await page.file("#vs-file-a", LOUD);
  await page.click(`#versus label:has(input[value=file])`);
  await page.file("#vs-file-b", CLIP);
  await page.click("#versus button.go");
  await page.until(done, 30000);
  assert.deepEqual(await page.js(`[...document.querySelectorAll(".vslane")].map((l) => [l.dataset.lane, l.querySelectorAll("svg").length, l.querySelectorAll(".marked").length])`), [["sound", 1, 1], ["motion", 1, 1], ["sound", 0, 0], ["motion", 1, 0]]);
  const row = (label) => page.js(`[...[...document.querySelectorAll(".vstable tbody tr")].find((r) => r.querySelector("th").textContent === ${JSON.stringify(label)}).querySelectorAll(".vsval")].map((e) => e.textContent)`);
  assert.deepEqual(await row("Dead air"), ["1 gap", "No sound found"]);
  await page.click(`#versus label:has(input[value=pack])`);
  await page.click("#versus button.go");
  await page.until(`!document.querySelector("#versus button.go").disabled && ${done}`, 30000);
  assert.deepEqual(await row("Dead air"), ["1 gap", "Not measured"]);
  assert.match(await page.js(`document.querySelector("#versus .meaning").textContent`), /videos in “Story: breakouts”/);
  await noSide(page);
  assert.deepEqual(page.errors, []);
});

test("the theme follows the computer, the button changes it, and it is remembered", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), theme = `document.documentElement.dataset.theme`;
  const system = (value) => page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });
  await system("dark");
  await page.go("#");
  assert.equal(await page.js(theme), "dark");
  await page.click("#theme");
  assert.equal(await page.js(theme), "light");
  await page.go("#library");
  assert.equal(await page.js(theme), "light", "your choice wins over the computer");
  await page.js(`localStorage.removeItem("theme")`);
  // Text has to be readable on its card in both: at least 4.5 to 1.
  for (const value of ["light", "dark"]) {
    await system(value);
    await page.go("#check");
    const low = await page.js(`(() => {
      const light = (c) => { const [r, g, b] = c.match(/\\d+/g).map((n) => { n /= 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const d = document.createElement("i"); document.body.append(d);
      const at = (v) => { d.style.color = "var(--" + v + ")"; return light(getComputedStyle(d).color); };
      const out = [["ink", "card"], ["soft", "card"], ["soft", "page"], ["soft", "fill"], ["hit", "card"], ["flag", "card"], ["on-ink", "ink"], ["on-hit-fill", "hit-fill"]].filter(([a, b]) => { const [x, y] = [at(a), at(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) < 4.5; });
      d.remove(); return out; })()`);
    assert.deepEqual(low, [], value);
  }
  await system("");
  assert.deepEqual(page.errors, []);
});
