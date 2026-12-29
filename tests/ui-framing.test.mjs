// Shots in a row with the same framing, in real Chromium. framing-old.webm: 11.5 seconds of our own film small-house, where 3 shots keep one view (the mayor by the sign).
// framing-new.webm: the same part, made for this test, with a closer view in the last of those 3 shots.
// framing-wide.webm and framing-wide-new.webm: both, squeezed into a 16:9 picture for this test, because the row is only worth a look in a wide video.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const clip = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), TALL = clip("framing-old.webm"), OLD = clip("framing-wide.webm"), NEW = clip("framing-wide-new.webm");
const SKIP = CHROMIUM ? false : "No Chromium on this computer", SIZES = [[1280, 900], [390, 844]];
let app;
before(async () => { if (!SKIP) app = await start(); });
after(async () => { await app?.close(); });
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);
const clean = async (page, id) => { assert.ok(await page.js(`document.documentElement.scrollWidth <= innerWidth`), "no sideways scroll"); assert.doesNotMatch(await page.js(`document.querySelector("${id}").innerText`), /undefined|NaN|\[object|null/); assert.deepEqual(page.errors, []); };

test("the timeline marks the row on the cuts, a press goes there, and the plan names the shot to change", { skip: SKIP }, async () => {
  for (const [w, h] of SIZES) {
    const page = await app.page(w, h), at = `document.querySelector("#check .cut-layout video").currentTime`;
    await page.go("#check");
    await page.file("#file", OLD);
    await page.click("#check .checkform button.go");
    await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 45000);
    assert.equal(await page.js(`document.querySelectorAll("[data-flag=framing]").length`), 1);
    assert.match(await page.js(`document.querySelector("[data-flag=framing]").textContent`), /3 shots in a row with the same framing/);
    // The mark is behind the cuts, from the first to the last of the 3 shots, and both cuts inside it can still be pressed.
    const mark = await page.js(`(() => { const s = document.querySelector(".flagspan.framing"), b = s.parentElement, r = s.getBoundingClientRect(), marks = [...b.querySelectorAll(".cutmark")], inside = marks.map((m) => m.getBoundingClientRect()).map((m) => m.x + m.width / 2).filter((x) => x > r.x + 2 && x < r.right - 2);
      return { first: b.children[[...b.children].indexOf(marks[0]) - 1] === s, share: r.width / b.getBoundingClientRect().width, cuts: inside.length, free: inside.every((x) => document.elementFromPoint(x, r.y + r.height / 2)?.closest(".cutmark") || r.y < 0 || r.bottom > innerHeight) }; })()`);
    near(mark.share, 6.9 / 11.5, 0.03); assert.deepEqual([mark.first, mark.cuts, mark.free], [true, 2, true]);
    await page.click("[data-flag=framing]");
    await page.until(`Math.abs(${at} - 2.6) < 0.2`, 5000);
    assert.match(await page.js(`document.querySelector("[data-flag=framing] + .flagtip").innerText`), /by our estimate[\s\S]*closer, go wider/);
    assert.match(await page.js(`document.querySelector(".next .fixes").innerText`), /Change the framing in a row of 3 shots[\s\S]*0:07\.5/);
    assert.match(await page.js(`document.querySelector("[data-row=framing]").innerText`), /% of the cuts/);
    await clean(page, "#check");
  }
});

test("the old and the new cut: one row before, none after, and the other way round it is in the first 3 steps", { skip: SKIP }, async () => {
  for (const [w, h] of SIZES) {
    const page = await app.page(w, h), part = `document.querySelector("[data-part=framing]").innerText`, done = () => page.until(`/^Done/.test(document.querySelector("#changes .checkform .note[role=status]").textContent)`, 60000);
    await page.go("#changes");
    await page.file("#ch-old", OLD); await page.file("#ch-new", NEW);
    await page.click("#changes button.go"); await done();
    assert.match(await page.js(part), /Old\s+1 row: 3 shots\s+0:02\.\d[\s\S]*New\s+None/);
    assert.match(await page.js(`document.querySelector(".changed .say").textContent`), /same framing: 3 before, 0 now/);
    assert.doesNotMatch(await page.js(`document.querySelector("[data-part=next]").innerText`), /framing/);
    assert.match(await page.js(`document.querySelector("[data-row=framing]").innerText`), /fewer repeats/);
    await page.click("[data-part=framing] .jump");
    await page.until(`[...document.querySelectorAll(".twin video")].every((v) => Math.abs(v.currentTime - 2.6) < 0.2)`, 5000);
    await clean(page, "#changes");
    await page.click("[data-act=swap]"); await page.click("#changes button.go"); await page.until(`/New\\s+1 row/.test(${part})`, 60000);
    assert.match(await page.js(`document.querySelector("[data-part=next]").innerText`), /Change the framing in a row of 3 shots/);
    await clean(page, "#changes");
  }
});

test("the same row in 9:16 is no flag and no step: the plan says it is fine, and so does the comparison", { skip: SKIP }, async () => {
  for (const [w, h] of SIZES) {
    const page = await app.page(w, h), part = `document.querySelector("[data-part=framing]").innerText`;
    await page.go("#check");
    await page.file("#file", TALL);
    await page.click("#check .checkform button.go");
    await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 45000);
    assert.equal(await page.js(`document.querySelectorAll("[data-flag=framing], .flagspan.framing").length`), 0);
    assert.match(await page.js(`document.querySelector("[data-row=framing]").innerText`), /% of the cuts/, "the number stays");
    assert.doesNotMatch(await page.js(`document.querySelector(".next .fixes").innerText`), /Change the framing/);
    assert.match(await page.js(`document.querySelector(".next").textContent`), /1 row of shots keeps one steady view[\s\S]*Do not slide the crop/);
    await clean(page, "#check");
    await page.go("#changes");
    await page.file("#ch-old", TALL); await page.file("#ch-new", clip("framing-new.webm"));
    await page.click("#changes button.go");
    await page.until(`/^Done/.test(document.querySelector("#changes .checkform .note[role=status]").textContent)`, 60000);
    assert.match(await page.js(part), /None to change\. 1 row with one steady view, which is fine in 9:16/);
    await clean(page, "#changes");
  }
});
