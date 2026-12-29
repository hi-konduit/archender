// Light that jumps back and forth between bright and dark, in real Chromium. light-old.webm: 9 seconds of the first version of our own film Ep 6, where 5 short shots in a row flip.
// light-new.webm: the same part of the final version, where the night keeps one light.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const clip = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), OLD = clip("light-old.webm"), NEW = clip("light-new.webm");
const SKIP = CHROMIUM ? false : "No Chromium on this computer", SIZES = [[1280, 900], [390, 844]];
let app;
before(async () => { if (!SKIP) app = await start(); });
after(async () => { await app?.close(); });
const clean = async (page, id) => { assert.ok(await page.js(`document.documentElement.scrollWidth <= innerWidth`), "no sideways scroll"); assert.doesNotMatch(await page.js(`document.querySelector("${id}").innerText`), /undefined|NaN|\[object|null/); assert.deepEqual(page.errors, []); };
const check = async (page, file) => {
  await page.go("#check"); await page.file("#file", file); await page.click("#check .checkform button.go");
  await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 45000);
};

test("the flickering version gets a flag, a mark on the cuts and a step; the final version gets none", { skip: SKIP }, async () => {
  for (const [w, h] of SIZES) {
    const page = await app.page(w, h);
    await check(page, OLD);
    assert.equal(await page.js(`document.querySelectorAll("[data-flag=light]").length`), 1);
    assert.match(await page.js(`document.querySelector("[data-flag=light]").textContent`), /The light jumps back and forth for 5 shots/);
    const mark = await page.js(`(() => { const s = document.querySelector(".flagspan.light"), b = s.parentElement, first = b.querySelector(".cutmark"); return { behind: [...b.children].indexOf(s) < [...b.children].indexOf(first), share: s.getBoundingClientRect().width / b.getBoundingClientRect().width }; })()`);
    assert.ok(mark.behind); assert.ok(Math.abs(mark.share - 6.5 / 9) < 0.04, `the mark is ${mark.share} wide`);
    await page.click("[data-flag=light]");
    await page.until(`Math.abs(document.querySelector("#check .cut-layout video").currentTime - 1.2) < 0.25`, 5000);
    assert.match(await page.js(`document.querySelector(".next .fixes").innerText`), /Keep the light the same from shot to shot/);
    await clean(page, "#check");
    await check(page, NEW);
    assert.equal(await page.js(`document.querySelectorAll("[data-flag=light], .flagspan.light").length`), 0);
    assert.match(await page.js(`document.querySelector(".next").textContent`), /The light does not jump back and forth/);
    await clean(page, "#check");
  }
});

test("the comparison calls it fixed, and new the other way round", { skip: SKIP }, async () => {
  for (const [w, h] of SIZES) {
    const page = await app.page(w, h), text = `document.querySelector("#changes .changed").innerText`, result = `document.querySelector("#changes [data-problem=lighting_whiplash]")?.dataset.result`;
    await page.go("#changes");
    await page.file("#ch-old", OLD); await page.file("#ch-new", NEW);
    await page.click("#changes button.go");
    await page.until(`/^Done/.test(document.querySelector("#changes .checkform .note[role=status]").textContent)`, 60000);
    assert.equal(await page.js(result), "fixed"); await clean(page, "#changes");
    await page.click("[data-act=swap]"); await page.click("#changes button.go");
    await page.until(`${result} === "new"`, 60000);
    assert.match(await page.js(text), /Keep the light the same from shot to shot/); await clean(page, "#changes");
  }
});
