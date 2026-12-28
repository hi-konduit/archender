// The page that puts two videos side by side, in real Chromium.
// clip.webm is 8 seconds long and cuts at 1.0, 2.5 and 6.0 seconds (see ui.test.mjs).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const CLIP = fileURLToPath(new URL("browser/clip.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
let app, work;
before(async () => { if (SKIP) return; work = mkdtempSync(join(tmpdir(), "archender-ui-files-")); app = await start(); });
after(async () => { if (app) await app.close(); if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const say = `document.querySelector("#versus .checkform .note[role=status]").textContent`;
const compare = async (page) => { await page.click("#versus button.go"); await page.until(`/^Done/.test(${say})`, 30000); };
const cells = (page) => page.js(`Object.fromEntries([...document.querySelectorAll(".vstable tbody tr")].map((r) => [r.querySelector("th").textContent, [...r.querySelectorAll(".vsval")].map((e) => e.textContent)]))`);
const noSide = async (page) => assert.ok(await page.js(`document.documentElement.scrollWidth <= innerWidth`), "no sideways scroll");

test("your file next to a library video: strips, numbers, rhythm and meaning", { skip: SKIP }, async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await app.page(w, h);
    await page.go("#versus");
    await page.click("#versus button.go");
    assert.equal(await page.js(say), "Choose a video file first.");
    await page.file("#vs-file-a", CLIP);
    await compare(page);
    const want = await page.js(`(async () => { const id = document.querySelector("#vs-ref").value, v = LIBRARY.videos.find((x) => x.id === id), m = LIBRARY.measured.videos[id];
      return { type: v.type, cuts: m.cuts.length, rows: REPORT.versus({ ...(await SIGNALS.file(document.querySelector("#vs-file-a").files[0])), name: "clip.webm" }, { ...m, name: UI.clean(v.title) }, "story", LIBRARY).rows.map((r) => [r.label, [r.a, r.b]]) }; })()`);
    assert.equal(want.type, "breakout", "starts on a breakout");
    assert.deepEqual(await cells(page), Object.fromEntries(want.rows));
    const seen = await page.js(`({
      cuts: [...document.querySelectorAll(".vsstrips svg.strip")].map((s) => s.querySelectorAll("rect.cut").length),
      wide: [...document.querySelectorAll(".vsstrips svg.strip rect.bar")].map((r) => r.getBoundingClientRect().width),
      floors: [...new Set([...document.querySelectorAll(".rhythm .vpair")].map((e) => Math.round(e.getBoundingClientRect().bottom)))].length,
      text: document.querySelector(".versus").textContent, exports: document.querySelectorAll("#versus [data-export]").length })`);
    assert.deepEqual(seen.cuts, [3, want.cuts]);
    assert.ok(seen.wide[0] < seen.wide[1], "one time scale: 8 seconds is the shorter strip");
    assert.equal(seen.floors, 1, "all rhythm bars stand on one line");
    assert.match(seen.text, /does not say how good it is or how many views/);
    assert.doesNotMatch(seen.text, /undefined|NaN|\[object/);
    assert.equal(seen.exports, 3);
    await noSide(page);
    assert.deepEqual(page.errors, []);
  }
});

test("two files: the same clip twice gives the same numbers, and the report is saved", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), name = "<img src=x onerror=alert(1)>.webm", other = join(work, name), down = mkdtempSync(join(work, "down-"));
  let saved = "";
  copyFileSync(CLIP, other);
  await page.go("#versus");
  await page.click(`#versus label:has(input[name=vs-source][value=file])`);
  await page.file("#vs-file-a", CLIP);
  await page.click("#versus button.go");
  assert.equal(await page.js(say), "Choose a video file first.", "the second file is still missing");
  await page.file("#vs-file-b", other);
  await compare(page);
  for (const [label, [a, b]] of Object.entries(await cells(page))) assert.equal(a, b, label);
  assert.equal(await page.js(`document.querySelectorAll(".vsfast").length`), 0, "nobody is faster");
  assert.deepEqual(await page.js(`[...document.querySelectorAll(".vsside .title")].map((e) => e.textContent)`), ["clip.webm", name]);
  assert.equal(await page.js(`document.querySelectorAll("img[src=x]").length`), 0);

  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: down });
  for (const kind of ["html", "md", "json"]) {
    await page.click(`#versus [data-export=${kind}]`);
    const file = join(down, await page.until(`(document.querySelector("#versus .export-say").textContent.match(/^Saved (.*\\.${kind})\\.$/) || [])[1]`, 5000));
    for (let i = 0; i < 100 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 50));
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /undefined|NaN|\[object/);
    if (kind === "json") assert.equal(JSON.parse(text).kind, "versus"); else if (kind === "html") { assert.match(text, /id="strips"/); assert.ok(!/<img|<script/.test(text) && text.includes("&lt;img src=x")); saved = file; } else assert.match(text, /out of 100/);
  }
  // The saved page itself, on a desktop and on a phone.
  for (const [w, h] of [[1280, 900], [390, 844], [320, 700]]) {
    const own = await app.page(w, h);
    await own.send("Page.navigate", { url: pathToFileURL(saved).href });
    await own.until(`document.readyState === "complete" && !!document.querySelector("#strips")`, 10000);
    await noSide(own);
    assert.equal(await own.js(`performance.getEntriesByType("resource").length`), 0, "loads nothing");
  }
  assert.deepEqual(page.errors, []);
});

test("a library video opens the page with itself picked, and the kind changes the list", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#library");
  const id = await page.js(`LIBRARY.videos.find((v) => v.genre === "explainer" && LIBRARY.measured.videos[v.id]).id`);
  await page.go(`#video/${id}`);
  await page.click(`#video a[href="#versus/${id}"]`);
  await page.until(`location.hash === "#versus/${id}" && !document.getElementById("versus").hidden`, 5000);
  const picked = `({ ref: document.querySelector("#vs-ref").value, kind: document.querySelector("input[name=vs-kind]:checked").value })`;
  assert.deepEqual(await page.js(picked), { ref: id, kind: "explainer" });
  await page.click(`#versus label:has(input[name=vs-kind][value=business])`);
  assert.ok(await page.js(`[...document.querySelectorAll("#vs-ref option")].every((o) => LIBRARY.videos.find((v) => v.id === o.value).genre === "business")`));
  await page.go("#versus/not-a-video");
  assert.equal((await page.js(picked)).kind, "story", "an unknown id opens the normal page");
  await page.click(`#versus .switch a[href="#check"]`);
  await page.until(`!document.getElementById("check").hidden`, 5000);
  assert.equal(await page.js(`document.querySelector("#check .switch a[aria-current=page]").getAttribute("href")`), "#check");
  assert.deepEqual(page.errors, []);
});

test("a file dropped on the second field stays there, and a text file gives a message", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900), text = join(work, "notes.txt");
  writeFileSync(text, "Not a video.\n");
  await page.go("#versus");
  await page.click(`#versus label:has(input[name=vs-source][value=file])`);
  const drop = (selector, name) => page.js(`(() => { const data = new DataTransfer(); data.items.add(new File(["x"], ${JSON.stringify(name)}, { type: "video/mp4" }));
    document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data })); })()`);
  const names = `[...document.querySelectorAll("#versus .drop strong")].map((e) => e.textContent)`;
  await drop("label[for=vs-file-b]", "b.mp4");
  assert.deepEqual(await page.js(names), ["Choose a video, or drop it here", "b.mp4"]);
  await drop("label[for=vs-file-a]", "a.mp4");
  assert.deepEqual(await page.js(names), ["a.mp4", "b.mp4"]);
  await page.file("#vs-file-a", text);
  await page.click("#versus button.go");
  assert.equal(await page.js(say), "That is not a video file. Choose another one.");
  assert.equal(await page.js(`document.querySelector("#versus button.go").disabled`), false);
  assert.deepEqual(page.errors, []);
});
