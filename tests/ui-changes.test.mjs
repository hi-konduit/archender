// The page "Old and new cut", the two players in step, changing a pack, and pauses in the talking, in real Chromium.
// clip.webm: 8 seconds, cuts at 1, 2.5 and 6, no sound track. sound.webm: 12 seconds, cuts at 2, 4 and 10, still from 4 to 10, silent from 6 to 7.5.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const clip = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), CLIP = clip("clip.webm"), LOUD = clip("sound.webm");
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
let app, work;
before(async () => { if (SKIP) return; work = mkdtempSync(join(tmpdir(), "archender-ui-files-")); app = await start(); });
after(async () => { if (app) await app.close(); if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const say = `document.querySelector("#changes .checkform .note[role=status]").textContent`;
const times = `[...document.querySelectorAll(".twin video")].map((v) => v.currentTime)`, lines = `[...document.querySelectorAll(".twinline")].map((l) => parseFloat(l.style.left))`;
const near = (a, b, by = 0.1) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const clean = async (page, id) => { assert.ok(await page.js(`document.documentElement.scrollWidth <= ${parseInt(page.name)}`), "no sideways scroll"); assert.doesNotMatch(await page.js(`document.querySelector("${id}").innerText`), /undefined|NaN|\[object|null/); assert.deepEqual(page.errors, []); };

test("old and new cut: what is fixed and new, a jump, a swap and the saved report", { skip: SKIP }, async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await app.page(w, h);
    await page.go("#changes");
    await page.click("#changes button.go");
    assert.equal(await page.js(say), "Choose the old cut first.");
    await page.file("#ch-old", LOUD);
    await page.click("#changes button.go");
    assert.equal(await page.js(say), "Choose the new cut first.");
    await page.file("#ch-new", CLIP);
    await page.click("#changes button.go");
    await page.until(`/^Done/.test(${say})`, 30000);
    const result = `Object.fromEntries([...document.querySelectorAll("[data-problem]")].map((l) => [l.dataset.problem, l.dataset.result]))`, first = await page.js(result);
    assert.equal(first.still_picture, "fixed");
    assert.equal(first.sound, "new", "the new file has no sound");
    assert.equal(first.dead_air, "unknown", "without sound nobody can say that a gap is fixed");
    await page.click("[data-problem=still_picture] .jump");
    await page.until(`${times}.every((t) => Math.abs(t - 4) < .05)`, 5000);
    (await page.js(lines)).forEach((x) => near(x, 4 / 12 * 100, 0.5));
    await page.click("[data-act=swap]");
    await page.click("#changes button.go");
    await page.until(`(${result}).sound === "fixed"`, 5000);
    assert.equal((await page.js(result)).still_picture, "new");
    assert.equal(await page.js(`document.querySelectorAll(".twin").length`), 1);
    await clean(page, "#changes");
    if (w < 700) continue;
    const down = mkdtempSync(join(work, "down-"));
    await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: down });
    for (const [kind, want] of [["html", /Every number/], ["md", /old cut and new cut/], ["json", /"kind": "diff"/]]) {
      await page.click(`#changes [data-export=${kind}]`);
      const file = join(down, await page.until(`(document.querySelector("#changes .export-say").textContent.match(/^Saved (archender-diff-.*\\.${kind})\\.$/) || [])[1]`, 5000));
      for (let i = 0; i < 100 && !(existsSync(file) && statSync(file).size); i++) await new Promise((r) => setTimeout(r, 50));
      assert.match(readFileSync(file, "utf8"), want);
    }
  }
});

test("two players: they start together, stay together, wait at the end, and only one is heard", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#versus");
  await page.click(`#versus label:has(input[name=vs-source][value=file])`);
  await page.file("#vs-file-a", CLIP);
  await page.file("#vs-file-b", LOUD);
  await page.click("#versus button.go");
  await page.until(`/^Done/.test(document.querySelector("#versus .checkform .note[role=status]").textContent)`, 30000);
  const muted = `[...document.querySelectorAll(".twin video")].map((v) => v.muted)`, paused = `[...document.querySelectorAll(".twin video")].map((v) => v.paused)`;
  assert.deepEqual(await page.js(muted), [false, true]);
  await page.until(`[...document.querySelectorAll(".twin video")].every((v) => v.readyState > 1)`, 5000); // the pictures have their size, so nothing moves under the mouse
  await page.click("[data-hear=B]");
  assert.deepEqual(await page.js(muted), [true, false]);
  await page.click(".twin [data-act=play]");
  await page.until(`${times}.every((t) => t > 2)`, 10000);
  const [a, b] = await page.js(times);
  near(a, b, 0.25);
  await page.js(`document.querySelectorAll(".twin video")[0].currentTime = 5`); // knock one out of step
  await page.until(`(([a, b]) => Math.abs(a - b) < .2 && b > 2.3)(${times})`, 5000);
  await page.click(".twin [data-act=play]");
  assert.deepEqual(await page.js(paused), [true, true]);

  // A press on a strip after the end of the short one: it waits at its end, the other one goes there.
  const box = await page.js(`(() => { const e = document.querySelectorAll(".twintrack")[1]; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + 10, w: r.width }; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x + box.w * 10.5 / 12, y: box.y, button: "left", clickCount: 1 });
  await page.until(`Math.abs(${times}[1] - 10.5) < .1`, 5000);
  const [short, long] = await page.js(lines);
  near(short, 8 / 12 * 100, 0.5); near(long, 87.5, 0.5);
  assert.deepEqual(await page.js(`[...document.querySelectorAll(".twinframe")].map((f) => f.classList.contains("over"))`), [true, false]);
  await page.click(".twin [data-act=play]");
  await page.until(`document.querySelector(".twin [data-act=play]").textContent === "Play both" && document.querySelector(".twin input").value === "12"`, 8000);
  await page.click(".twin [data-act=play]"); // starts again from the beginning
  await page.until(`(([a, b]) => b > .3 && b < 4 && a > .3)(${times})`, 5000);
  await page.go("#library");
  await page.until(`${paused}.every(Boolean)`, 3000);
  await clean(page, "#versus");
});

test("the keys: play, jump, one frame, sound, and nothing while the focus is elsewhere", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), srt = join(work, "talk.srt"), playing = `[...document.querySelectorAll(".twin video")].map((v) => !v.paused)`, muted = `[...document.querySelectorAll(".twin video")].map((v) => v.muted)`, all = (t, by = 0.05) => page.until(`${times}.every((x) => Math.abs(x - ${t}) < ${by})`, 5000);
  writeFileSync(srt, "1\n00:00:00,100 --> 00:00:01,500\nOpen the door.\n\n2\n00:00:03,500 --> 00:00:05,000\nNow run.\n");
  await page.go("#changes");
  await page.file("#ch-old", LOUD); await page.file("#ch-new", CLIP);
  await page.js(`document.querySelector(".changesaid").open = true`); await page.file("#ch-said-new", srt);
  await page.click("#changes button.go");
  await page.until(`/^Done/.test(${say})`, 30000);
  assert.notEqual(await page.js(`getComputedStyle(document.querySelector(".twinkeys")).display`), "none", "a computer shows the keys");
  assert.match(await page.js(`document.querySelector("[data-silence=pauses]").innerText`), /not checked[\s\S]*0:01/);
  assert.ok(await page.js(`document.querySelectorAll("#changes .nextlist li").length <= 3`));
  await page.until(`[...document.querySelectorAll(".twin video")].every((v) => v.readyState > 1)`, 5000);
  await page.js(`document.activeElement.blur()`);
  await page.key("l"); await page.key("2");
  assert.deepEqual([await page.js(times), await page.js(muted)], [[0, 0], [false, true]], "the page keeps its keys");
  await page.click(".twinframe video");
  await page.key("l"); await page.key("l"); await page.key("l"); await all(3);
  await page.key("j"); await all(2);
  await page.key("Right"); await all(2 + 1 / 30, 0.01);
  await page.key("Left"); await all(2, 0.01);
  await page.key("2"); assert.deepEqual(await page.js(muted), [true, false]);
  await page.key("3"); assert.deepEqual(await page.js(muted), [true, true]);
  await page.click("[data-hear=Old]"); assert.deepEqual(await page.js(muted), [false, true]);
  const top = await page.js("scrollY");
  await page.key("Space"); await page.until(`${playing}.every(Boolean)`, 5000); // after a mouse press on a sound button Space still plays
  await page.key("l"); await page.until(`${times}.every((t) => t > 3) && ${playing}.every(Boolean)`, 5000);
  await page.key("k"); await page.until(`!${playing}.some(Boolean)`, 5000);
  assert.equal(await page.js("scrollY"), top, "Space does not scroll");
  // The play button itself: Space presses it once, not twice.
  await page.js(`document.querySelector(".twin [data-act=play]").focus()`);
  await page.key("Space"); await page.until(`${playing}.every(Boolean)`, 5000); await page.key("Right"); await page.until(`!${playing}.some(Boolean)`, 5000);
  await page.js(`document.querySelector(".twin input").focus()`); await page.key("1"); assert.deepEqual(await page.js(muted), [false, true]);
  await page.js(`document.querySelector("#ch-bench").focus()`); const t = await page.js(times); await page.key("j"); assert.deepEqual(await page.js(times), t);
  await page.click("[data-silence=pauses] .jump"); await all(1.5); await page.key("l"); await all(2.5);
  await clean(page, "#changes");
});

test("a library video has no file: one player, two lines", { skip: SKIP }, async () => {
  const page = await app.page(390, 844);
  await page.go("#versus");
  await page.file("#vs-file-a", CLIP);
  await page.click("#versus button.go");
  await page.until(`/^Done/.test(document.querySelector("#versus .checkform .note[role=status]").textContent)`, 30000);
  assert.equal(await page.js(`document.querySelectorAll(".twin video").length`), 1);
  assert.match(await page.js(`document.querySelector(".twin").textContent`), /only have the numbers of B/);
  await page.js(`(() => { const s = document.querySelector(".twin input"); s.value = 6; s.dispatchEvent(new Event("input")); })()`);
  await page.until(`Math.abs(${times}[0] - 6) < .05`, 5000);
  const [a, b] = await page.js(lines);
  near(a, b, 0.01);
  await clean(page, "#versus");
});

test("a pack gets a new name and another video, and loses one", { skip: SKIP }, async () => {
  const page = await app.page(390, 844), names = `PACKS.own()[0].videos.map((v) => v.name)`, note = `document.querySelector('[data-pack^="pack-"] .acts .note[role=status]').textContent`;
  await page.go("#packs");
  await page.js(`PACKS.save({ name: "Mine", made: "2026-12-28", videos: [{ name: "one.mp4", seconds: 9, cuts: [2, 5] }, { name: "two.mp4", seconds: 7, cuts: [1] }] })`);
  await page.click(`[data-pack^="pack-"] summary`);
  await page.click(`[data-pack^="pack-"] [data-act=change]`);
  assert.equal(await page.js(`[...document.querySelectorAll(".packchange:not([hidden]) .chosen button")].every((b) => b.disabled)`), true, "two is the least");
  await page.file(`.packchange:not([hidden]) input[type=file]`, LOUD);
  await page.until(`/is added/.test(${note})`, 30000);
  assert.deepEqual(await page.js(names), ["one.mp4", "two.mp4", "sound.webm"]);
  await page.file(`.packchange:not([hidden]) input[type=file]`, LOUD);
  await page.until(`/has that video already/.test(${note})`, 30000);
  await page.click(`.packchange:not([hidden]) .chosen li:nth-child(1) button`);
  await page.until(`/is out/.test(${note})`, 5000);
  await page.js(`document.querySelector(".packchange:not([hidden]) .packname").value = "Yours <i>"`);
  await page.click(`.packchange:not([hidden]) .packrename button`);
  await page.until(`/now called “Yours <i>”/.test(${note})`, 5000);
  await page.click(`[data-pack^="pack-"] .packprofile summary`);
  assert.match(await page.js(`document.querySelector('[data-pack^="pack-"] [data-row=cuts]').innerText`), /2 cuts\s+1 cut to 3 cuts/);
  assert.match(await page.js(`document.querySelector('[data-pack^="starter-"] .meta').textContent`), /from the library, cuts, sound and movement/);
  await clean(page, "#packs");
  await page.send("Page.reload"); await new Promise((r) => setTimeout(r, 500)); await page.until(`globalThis.PACKS && PACKS.own().length === 1`, 8000);
  assert.deepEqual(await page.js(`[PACKS.own()[0].name, ...${names}]`), ["Yours <i>", "two.mp4", "sound.webm"], "kept after a reload");
});

test("a transcript shows the pause in the talking on the timeline and in the plan", { skip: SKIP }, async () => {
  const page = await app.page(390, 844), file = join(work, "said.srt");
  writeFileSync(file, "1\n00:00:00,100 --> 00:00:01,500\nIn this town nobody can lie.\n\n2\n00:00:03,500 --> 00:00:05,000\nUntil today.\n");
  await page.go("#check");
  await page.file("#file", LOUD);
  await page.click("#check .checkform button.go");
  await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
  await page.js(`document.querySelector(".saidform").open = true`);
  await page.file("#said-file", file);
  await page.until(`document.querySelector(".flag[data-flag=pause]")`, 5000);
  await page.click(".flag[data-flag=pause]");
  await page.until(`Math.abs(document.querySelector(".diagnosis video").currentTime - 1.5) < .05`, 5000);
  assert.match(await page.js(`document.querySelector(".opening-line").innerText`), /Longest pause in the talking\s+about 2\.0 s, after “lie\.”/);
  assert.match(await page.js(`document.querySelector(".fixes [data-gap=talking_pause]").innerText`), /Your choice[\s\S]*estimate/);
  await clean(page, "#check");
});
