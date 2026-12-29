// Runs ArchEnder and real Chromium, and uses the pages the way a person does. One browser for the whole file.
// Tests/browser/clip.webm (VP9, 180x320, 10 pictures a second, 8 seconds, 44 KB) was made once with ffmpeg:
//
// ffmpeg -y -f lavfi -i "testsrc2=s=180x320:r=10:d=1.0" \
//   -f lavfi -i "smptebars=s=180x320:r=10:d=1.5" \
//   -f lavfi -i "mandelbrot=s=180x320:r=10:start_scale=1.5" \
//   -f lavfi -i "testsrc=s=180x320:r=10:d=2.0" \
//   -filter_complex "[0:v]setsar=1[a];[1:v]setsar=1[b];[2:v]trim=duration=3.5,setpts=PTS-STARTPTS,setsar=1,format=yuv420p[c];[3:v]setsar=1[d];[a][b][c][d]concat=n=4:v=1:a=0,format=yuv420p[v]" \
//   -map "[v]" -an -c:v libvpx-vp9 -b:v 45k -g 10 -deadline good -cpu-used 5 -pass 1 -passlogfile /tmp/clip-pass -f webm /dev/null
// ffmpeg -y ...the same inputs and filter... -map "[v]" -an -c:v libvpx-vp9 -b:v 45k -g 10 -deadline good -cpu-used 5 -pass 2 -passlogfile /tmp/clip-pass tests/browser/clip.webm
//
// The four pictures change at exactly 1.0, 2.5 and 6.0 seconds (testsrc2 | smptebars | mandelbrot | testsrc).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const CLIP = fileURLToPath(new URL("browser/clip.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer (looked at CHROMIUM, /usr/bin/chromium, /usr/bin/chromium-browser, /usr/bin/google-chrome)";
const SECTIONS = ["ask", "answer", "library", "video", "check", "versus", "changes", "packs", "connect"];
const WAIT = 30000; // for "Check mine" to read the clip, or to give up
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let app, work, clip;
before(async () => {
  if (SKIP) return;
  work = mkdtempSync(join(tmpdir(), "archender-ui-files-"));
  clip = join(work, "clip.webm");
  copyFileSync(CLIP, clip);
  app = await start();
});
after(async () => {
  if (app) await app.close();
  if (work) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// Fails when the page threw or logged an error.
const clean = (page, where) => assert.deepEqual(page.errors, [], `errors in the page at ${where}`);
// The result of "Check mine" as a whole. The video preview's address is new each time, so it is left out.
// A missing YouTube picture swaps to its smaller one while it loads, so only the video's part of that address counts.
// The line about connecting an AI comes a moment after the rest, so this waits for it.
const result = (page) => page.until(`(() => {
  if (!document.querySelector('#check > div[aria-live] a[href="#connect"]')) return "";
  const copy = document.querySelector("#check > div[aria-live]").cloneNode(true);
  copy.querySelectorAll("video").forEach((v) => v.removeAttribute("src"));
  copy.querySelector(".timeline")?.remove(); // it fits itself to its width a moment later; ui-scores.test.mjs tests it
  copy.querySelectorAll("img").forEach((i) => i.setAttribute("src", i.src.replace(/[^/]+$/, "")));
  return copy.innerHTML;
})()`);
// The status line of the Check mine form.
const say = `document.querySelector("#check .checkform .note[role=status]").textContent`;
const done = (page) => page.until(`/^Done\\. Your result is below\\.$/.test(${say})`, WAIT);

test("every page shows its own part, fits the screen and has no errors", { skip: SKIP }, async () => {
  // [hash, sections that should show, nav link marked, until this is ready]
  const pages = [
    ["#", ["ask"], "ask", (p) => p.js(`document.querySelector("#hello h1").textContent`).then((t) => assert.match(t, /How are good Shorts made/))],
    ["#library", ["library"], "library", (p) => p.until(`document.querySelectorAll("#library .rows .row").length === 20`, 5000)],
    ["#check", ["check"], "check", (p) => p.until(`!!document.querySelector("#check .checkform button.go")`, 5000)],
    ["#versus", ["versus"], "check", (p) => p.until(`document.querySelectorAll("#vs-ref option").length > 5`, 5000)],
    ["#changes", ["changes"], "check", (p) => p.until(`!!document.querySelector("#changes .checkform button.go")`, 5000)],
    ["#packs", ["packs"], "check", (p) => p.until(`document.querySelectorAll("#packs details.pack").length === 6`, 5000)],
    ["#connect", ["connect"], "connect", (p) => p.until(`!!document.querySelector("#connect .panel h1")`, 5000)],
    ["#video/QZcwFjPHT3Y", ["video"], "library", (p) => p.until(`document.querySelectorAll("#video .one h1").length === 1`, 5000)],
    // An answer keeps the question bar above it (#ask, shrunk to the bar), so both show.
    ["#q/how fast should I cut a story video", ["ask", "answer"], "ask", (p) => p.until(`document.querySelectorAll("#answer .rows .row").length > 0`, 10000)],
  ];
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await app.page(w, h);
    for (const [hash, shown, tab, ready] of pages) {
      await page.go(hash);
      await ready(page);
      await sleep(100);
      const at = `${hash || "the ask page"} at ${w}x${h}`;
      const shownNow = await page.js(`[...document.querySelectorAll("main > section")].filter((s) => s.getClientRects().length > 0).map((s) => s.id)`);
      assert.deepEqual(shownNow, shown, `${at}: only #${shown.join(" and #")} should show`);
      // The other sections are hidden for real, not just empty.
      const hidden = await page.js(`[...document.querySelectorAll("main > section")].filter((s) => s.hidden).map((s) => s.id)`);
      assert.deepEqual(hidden, SECTIONS.filter((s) => !shown.includes(s)), `${at}: the other sections should be hidden`);
      // On an answer the only thing left of the question page is the question bar.
      if (shown.includes("answer")) {
        const rest = await page.js(`[...document.querySelectorAll("#ask > *")].filter((e) => e.getClientRects().length > 0).map((e) => e.id || e.tagName.toLowerCase())`);
        assert.deepEqual(rest, ["form"], `${at}: only the question bar stays above the answer`);
      }
      const side = await page.js(`({ page: document.documentElement.scrollWidth, screen: innerWidth })`);
      assert.ok(side.page <= side.screen, `${at}: scrolls sideways (${side.page} > ${side.screen})`);
      // The top bar marks the link for this page as the current one.
      const marked = await page.js(`[...document.querySelectorAll("nav a[aria-current=page]")].map((a) => a.dataset.page)`);
      assert.deepEqual(marked, [tab], `${at}: current link in the top bar`);
      clean(page, at);
    }
  }
});

test("a question typed and sent with Enter gets an answer with Proven facts and videos", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("");
  await page.type("#q", "How fast should I cut a story video?");
  await page.key("Enter");
  await page.until(`location.hash.startsWith("#q/") && !document.querySelector("#answer").hidden`, 5000);
  await page.until(`document.querySelectorAll("#answer .rows .row").length > 0`, 10000);
  const answer = await page.js(`({
    proven: [...document.querySelectorAll("#answer .mark.proven")].filter((m) => m.getClientRects().length > 0).length,
    provenText: [...document.querySelectorAll("#answer .mark.proven")].filter((m) => m.getClientRects().length > 0).map((m) => m.textContent),
    videos: [...document.querySelectorAll("#answer .rows .row")].filter((r) => r.getClientRects().length > 0).map((r) => r.getAttribute("href")),
    over: [...document.querySelectorAll("#answer h2.over")].map((h) => h.textContent),
  })`);
  assert.ok(answer.proven >= 1, "at least one Proven mark");
  assert.ok(answer.provenText.every((t) => t === "Proven"), "marks say Proven");
  assert.ok(answer.videos.length > 0, "videos behind the answer");
  assert.ok(answer.videos.every((h) => /^#video\/[\w-]+$/.test(h)), "each video is a link to its page");
  assert.ok(answer.over.includes("The videos behind it"));
  clean(page, "answer");
});

test("the library filter buttons change the 20 rows and which one is pressed", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#library");
  const state = () => page.js(`({
    pressed: [...document.querySelectorAll("#library .filters button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent),
    all: [...document.querySelectorAll("#library .filters button")].map((b) => b.getAttribute("aria-pressed")),
    rows: [...document.querySelectorAll("#library .rows .row")].map((r) => r.getAttribute("href")),
    meta: [...document.querySelectorAll("#library .rows .row .meta")].map((m) => m.textContent),
  })`);
  let s = await state();
  assert.equal(s.rows.length, 20);
  assert.equal(new Set(s.rows).size, 20, "20 different videos");
  assert.deepEqual(s.pressed, ["Story"]);
  assert.ok(s.meta.every((m) => / · (Story|Breakout|Famous creator|Normal|Flop)$/.test(m)), "only story videos");
  for (const [i, name, kind] of [[1, "Small business", / · (Small business|Breakout|Famous creator|Normal|Flop)$/], [2, "Explainers", / · (Explainer|Breakout|Famous creator|Normal|Flop)$/], [0, "Story", / · (Story|Breakout|Famous creator|Normal|Flop)$/]]) {
    const before = s.rows.join();
    await page.click(`#library .filters button:nth-child(${i + 1})`);
    await page.until(`document.querySelectorAll("#library .filters button")[${i}].getAttribute("aria-pressed") === "true"`, 5000);
    s = await state();
    assert.equal(s.rows.length, 20, name);
    assert.equal(new Set(s.rows).size, 20, `${name}: 20 different videos`);
    assert.notEqual(s.rows.join(), before, `${name}: other videos than before`);
    assert.deepEqual(s.pressed, [name]);
    assert.deepEqual(s.all, ["Story", "Small business", "Explainers"].map((n) => String(n === name)), `${name}: one button pressed`);
    assert.ok(s.meta.every((m) => kind.test(m)), `${name}: only its kind of video`);
  }
  clean(page, "library");
});

test("Check mine: no file first, then the clip gives 3 cuts with their strip and claims", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#check");
  await page.click("#check .checkform button.go");
  await page.until(`${say} === "Choose a video file first."`, 5000);
  assert.equal(await page.js(`document.querySelectorAll("#check .rows").length`), 0);

  await page.file("#file", clip);
  await page.until(`document.querySelector("#check .drop strong").textContent === "clip.webm"`, 5000);
  await page.click("#check .checkform button.go");
  await done(page);
  const result = await page.js(`({
    mine: document.querySelector("#check .rows .row.mine .meta").textContent,
    cuts: document.querySelectorAll("#check .rows .row.mine svg.strip rect.cut").length,
    bar: document.querySelectorAll("#check .rows .row.mine svg.strip rect.bar").length,
    labels: document.querySelector("#check .rows .row.mine svg.strip").getAttribute("aria-label"),
    others: document.querySelectorAll("#check .rows .row:not(.mine)").length,
    claims: [...document.querySelectorAll("#check .claims li")].map((li) => li.textContent),
    disabled: document.querySelector("#check .checkform button.go").disabled,
  })`);
  assert.match(result.mine, /3 cuts$/, "the row says 3 cuts");
  assert.equal(result.cuts, 3, "three cut lines in the strip");
  assert.equal(result.bar, 1, "one bar for the video");
  assert.match(result.labels, /^3 changes in 8 seconds$/);
  assert.ok(result.others > 0, "real Shorts to compare with");
  assert.ok(result.claims.length > 0, "claims about the numbers");
  assert.ok(result.claims.some((c) => /breakout/.test(c)), "the claims are counted from the library");
  assert.equal(result.disabled, false, "the button is ready again");
  clean(page, "check result");
});

test("Check mine again, and coming back to it, keeps the result", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#check");
  await page.file("#file", clip);
  await page.until(`document.querySelector("#check .drop strong").textContent === "clip.webm"`, 5000);
  await page.click("#check .checkform button.go");
  await done(page);
  const first = await result(page);

  // A second check straight after the first.
  await page.click("#check .checkform button.go");
  // Until the status changes, this is still the first result (just checked, or being checked again).
  await page.until(`document.querySelectorAll("#check .rows .row.mine").length === 0 || !/^Done/.test(${say})`, WAIT);
  await done(page);
  assert.equal(await result(page), first, "same result after checking twice");
  assert.equal(await page.js(`document.querySelectorAll("#check .rows .row.mine svg.strip rect.cut").length`), 3);

  // Another page and back.
  await page.click(`nav a[data-page="library"]`);
  await page.until(`!document.getElementById("library").hidden && document.querySelectorAll("#library .rows .row").length === 20`, 5000);
  await page.click(`nav a[data-page="check"]`);
  await page.until(`!document.getElementById("check").hidden`, 5000);
  assert.equal(await result(page), first, "same result after leaving and coming back");
  assert.equal(await page.js(`document.querySelector("#check .rows .row.mine .meta").textContent`), "Story · 3 cuts");
  clean(page, "check twice");
});

test("a text file given as a video gives a message, and the button works again", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#check");
  const text = join(work, "not a video.txt");
  writeFileSync(text, "This is some text, not a video.\n");
  await page.file("#file", text);
  await page.until(`document.querySelector("#check .drop strong").textContent === "not a video.txt"`, 5000);
  await page.click("#check .checkform button.go");
  await page.until(`${say} !== "" && !/Measuring/.test(${say})`, WAIT);
  const said = await page.js(say);
  assert.match(said, /not a video|can't read/i, `message for a text file: ${said}`);
  assert.notEqual(said, "Done. Your result is below.");
  const after = await page.js(`({ disabled: document.querySelector("#check .checkform button.go").disabled, input: document.getElementById("file").disabled, bar: document.querySelector("#check progress").hidden, rows: document.querySelectorAll("#check .rows").length })`);
  assert.deepEqual(after, { disabled: false, input: false, bar: true, rows: 0 }, "the form is usable again and shows no result");

  // The button still checks a real video after the mistake.
  await page.file("#file", clip);
  await page.until(`document.querySelector("#check .drop strong").textContent === "clip.webm"`, 5000);
  await page.click("#check .checkform button.go");
  await done(page);
  assert.equal(await page.js(`document.querySelectorAll("#check .rows .row.mine svg.strip rect.cut").length`), 3);
  clean(page, "check text file");
});

test("a YouTube link: a library video gets a link to it, other links are explained", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  await page.go("#check");
  const found = `document.querySelector("#check .linkform .note").textContent`;
  const href = `document.querySelector("#check .linkform .note a")?.getAttribute("href") || null`;

  await page.type("#link", "https://www.youtube.com/shorts/QZcwFjPHT3Y");
  await page.click("#check .linkform button");
  assert.match(await page.js(found), /already in the library/);
  assert.equal(await page.js(href), "#video/QZcwFjPHT3Y", "links to the video in the library");
  // The link opens that video's page.
  await page.click("#check .linkform .note a");
  await page.until(`!document.getElementById("video").hidden && location.hash === "#video/QZcwFjPHT3Y"`, 5000);
  assert.match(await page.js(`document.querySelector("#video .one h1").textContent`), /In This World/);

  await page.click(`nav a[data-page="check"]`);
  await page.until(`!document.getElementById("check").hidden`, 5000);
  // Another YouTube video, not in the library.
  await page.type("#link", "https://www.youtube.com/watch?v=abcdefghijk");
  await page.click("#check .linkform button");
  assert.match(await page.js(found), /can't fetch videos from YouTube/);
  assert.equal(await page.js(href), null);
  // Not YouTube at all.
  await page.type("#link", "https://example.com/some-page");
  await page.click("#check .linkform button");
  assert.match(await page.js(found), /not a YouTube link/);
  assert.equal(await page.js(href), null);
  clean(page, "link");
});

test("a video named like HTML shows as text and makes no img", { skip: SKIP }, async () => {
  const page = await app.page(1280, 900);
  const name = "<img src=x onerror=alert(1)>.webm";
  const evil = join(work, name);
  copyFileSync(clip, evil);
  await page.go("#check");
  // Count any alert the page tries to show (the HTML in the name would call one).
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__alerts = 0; window.alert = () => { window.__alerts++; };" });
  await page.go("#check");
  await page.file("#file", evil);
  await page.until(`document.querySelector("#check .drop strong").textContent === ${JSON.stringify(name)}`, 5000);
  await page.click("#check .checkform button.go");
  await done(page);
  const seen = await page.js(`({
    title: document.querySelector("#check .rows .row.mine .title").textContent,
    x: document.querySelectorAll("img[src=x]").length,
    injected: [...document.querySelectorAll("#check *")].filter((e) => e.tagName === "IMG" && !/^https:\\/\\/i\\.ytimg\\.com\\//.test(e.getAttribute("src") || "")).length,
    alerts: window.__alerts,
    name: document.querySelector("#check .drop strong").textContent,
  })`);
  assert.equal(seen.title, name, "the name is shown as plain text");
  assert.equal(seen.name, name);
  assert.equal(seen.x, 0, "no img with src x");
  assert.equal(seen.injected, 0, "no picture from anywhere but YouTube's thumbnails");
  assert.equal(seen.alerts, 0, "no script ran from the name");
  clean(page, "html name");
});
