// The report as one web page: what is in it, that it loads nothing, and that names from outside stay text. Also the repair command for a video.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { checkCommand, command: compareCommand, rank } = await import("../compare.mjs");
const { changes } = await import("../diff.mjs");
const { EXPORT, CHECK, PACKS, MEASURE, REPORT, LIBRARY: L } = globalThis;
const film = (extra = {}) => ({ name: "film.mp4", seconds: 20, cuts: [1, 2, 9, 15], motion: Array(200).fill(9), still: [{ from: 2.5, to: 8.5 }], focus: null, safe: [{ from: 1, to: 3, left: 30, right: 70, top: 84, bottom: 88 }, { from: 5, to: 9, left: 30, right: 70, top: 60, bottom: 64 }],
  sound: { lufs: -14, energy: Array(200).fill(-20), quiet: [{ from: 10, to: 12 }], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } }, ...extra });
const report = (video = film(), kind = "story", line = "In this town, nobody can lie.") => EXPORT.build(CHECK.compare({ seconds: video.seconds, cuts: video.cuts }, kind, line, L), video, "2026-12-28", L);
const quiet = async (work) => { const said = [], log = console.error; console.error = (t) => said.push(t); try { return [await work(), said.join("\n")]; } finally { console.error = log; } };

test("the page holds the scores, the strip, the flags, the zones, the table and the checklist", () => {
  const r = report(), page = EXPORT.html(r);
  for (const id of ["scores", "next", "strip", "flags", "safe", "signals", "opening", "claims"]) assert.ok(page.includes(`id="${id}"`), id);
  assert.ok(page.includes(`>${r.diagnosis.hook.score} <small>out of 100`) && page.includes(`>${r.diagnosis.pacing.score} <small>out of 100`));
  assert.equal(page.match(/class="cut"/g).length, 4);
  assert.equal(page.match(/type="checkbox"/g).length, r.next.fixes.length + r.next.research.length);
  for (const f of r.next.fixes) assert.ok(page.includes(f.title), f.title);
  for (const s of r.signals.rows) assert.ok(page.includes(s.label), s.label);
  assert.match(page, /0:10\.0 to 0:12\.0/); assert.match(page, /TikTok, Instagram Reels, YouTube Shorts would cover text here/);
  assert.ok(!/undefined|NaN|\[object|null/.test(page.replace(/<style>.*?<\/style>/s, "")));
});

test("the page loads nothing and runs nothing", () => {
  const page = EXPORT.html(report());
  assert.ok(!/<script|<link|<img|<iframe|\ssrc=|url\(|@import|\son\w+=/i.test(page));
  assert.match(page, /default-src 'none'/); assert.match(page, /name="viewport"/);
  for (const [, to] of page.matchAll(/https?:\/\/([^"/ ]+)/g)) assert.equal(to, "www.youtube.com");
});

test("names, lines and a damaged saved report can't add HTML", () => {
  const bad = `"><img src=x onerror=alert(1)><script>alert(1)</script>'`, r = report(film({ name: bad }), "story", bad);
  const saved = JSON.parse(EXPORT.json(r));
  Object.assign(saved.signals.rows[0], { label: bad, show: bad }); saved.signals.motion = [bad, 5]; saved.cuts = [bad, 3]; saved.seconds = bad; saved.diagnosis.hook.score = bad; saved.next.research[0].videos = [{ id: `x" onclick="${bad}`, title: bad, creator: bad, shows: bad }];
  saved.next.safe_zones.apps.tiktok.share = bad; saved.claims = [{ mark: bad, text: bad }];
  for (const one of [r, saved]) { const page = EXPORT.html(one); assert.ok(!/<img|<script|\s(src|onclick)="|<[^>]*onerror/i.test(page)); assert.ok(page.includes("&lt;img src=x")); }
});

test("no comparison, no sound, a pack and missing parts still give a page", () => {
  assert.match(EXPORT.html(report(film(), null, "")), /There are no scores/);
  assert.match(EXPORT.html(report(film({ sound: null, safe: null, cuts: [] }))), /0 cuts[\s\S]*not 9:16/);
  assert.match(EXPORT.html(report(film(), PACKS.make("My <pack>", [film(), film({ name: "b.mp4" })]))), /next to the pack “My &lt;pack&gt;”/);
  assert.match(EXPORT.html({ kind: "check" }), /Your video/);
  for (const kind of [undefined, "pack", "constructor"]) assert.throws(() => EXPORT.html({ kind }), /can't be a web page/);
});

test("check --html writes the page from a saved report, and a wrong folder is one clear line", async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-html-")), json = join(dir, "saved.json"), out = join(dir, "out.html");
  try {
    writeFileSync(json, EXPORT.json(report()));
    assert.deepEqual(await quiet(() => checkCommand([json, "--html", out])), [0, `Saved the report: ${out}`]);
    assert.match(readFileSync(out, "utf8"), /What to research &amp; fix next[\s\S]*nobody can lie/);
    writeFileSync(json, EXPORT.json(report(film(), PACKS.make("My pack", [film(), film({ name: "b.mp4" })]))));
    assert.equal((await quiet(() => checkCommand([json, "--html", out])))[0], 0);
    assert.match(readFileSync(out, "utf8"), /This pack: /);
    const [code, said] = await quiet(() => checkCommand([json, "--html", join(dir, "none", "out.html")]));
    assert.equal(code, 1); assert.match(said, /ENOENT/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the repair command keeps plain names and drops the ones a terminal could misread", () => {
  const as = (from, to) => `ffmpeg -i ${from} -c:v libx264 -pix_fmt yuv420p -c:a aac ${to}`;
  assert.equal(MEASURE.command("in.mp4"), as("in.mp4", "in-fixed.mp4"));
  assert.equal(MEASURE.command("/home/me/My film.mov"), as('"/home/me/My film.mov"', '"/home/me/My film-fixed.mp4"'));
  for (const name of ["$(rm x).mp4", 'a".mp4', "`x`.mp4", "-y.mp4", "a!b.mp4", "a%b%.mp4", "a\nb.mp4", "", undefined]) assert.equal(MEASURE.command(name), as("in.mp4", "out.mp4"), String(name));
});

// The pages for more than one video.
const BAD = `"><img src=x onerror=alert(1)><script>alert(1)</script>'`;
const versus = (a, b) => ({ kind: "versus", made: "2026-12-28", versus: REPORT.versus(a, b, "story", L) });
const ranking = (videos) => ({ kind: "compare", made: "2026-12-28", ranking: rank(videos, "story"), videos });
const difference = (a, b) => ({ kind: "diff", made: "2026-12-28", diff: changes(a, b, "story"), videos: [a, b] });
const bodyOf = (page) => page.replace(/<style>.*?<\/style>/s, "");
const three = () => [film({ name: "a.mp4" }), film({ name: "b.mp4", seconds: 30, cuts: [3, 6, 20] }), film({ name: "c.mp4", cuts: [], sound: null, safe: null })];

test("the pages for two videos, a ranking and a diff hold their parts and load nothing", () => {
  const [a, b, c] = three();
  const want = [[versus(a, b), ["strips", "numbers", "rhythm", "claims"], 2], [ranking([a, b, c]), ["order", "strips", "next", "numbers"], 3], [difference(a, b), ["summary", "improved", "worse", "strips", "numbers", "next"], 2]];
  for (const [r, ids, films] of want) {
    const page = EXPORT.html(r), body = bodyOf(page);
    for (const id of ids) assert.ok(body.includes(`id="${id}"`), `${r.kind}: ${id}`);
    assert.equal(body.match(/class="lane cuts"/g).length, films, r.kind);
    assert.doesNotMatch(body, /undefined|NaN|\[object|null/, r.kind);
    assert.ok(!/<script|<link|<img|<iframe|\ssrc=|url\(|@import|\son\w+=|https?:/i.test(page), r.kind);
    assert.match(page, /default-src 'none'/); assert.match(page, /name="viewport"/);
    assert.equal((body.match(/<(section|table|div|p|span|svg)\b/g) || []).length, (body.match(/<\/(section|table|div|p|span|svg)>/g) || []).length, `${r.kind}: every tag is closed`);
  }
});

test("a saved side by side report gives the same page as the live one", () => {
  const [a, b] = three(), live = { ...versus(a, b) }, saved = JSON.parse(EXPORT.json(live));
  const page = EXPORT.html({ ...saved, made: live.made });
  for (const r of live.versus.rows) assert.ok(page.includes(r.label), r.label);
  assert.equal(page.match(/class="cut"/g).length, a.cuts.length + b.cuts.length);
});

test("strange names stay text on the pages for several videos", () => {
  const [a, b] = three().map((v, i) => ({ ...v, name: BAD + i }));
  for (const r of [versus(a, b), ranking([a, b]), difference(a, b)]) { const page = EXPORT.html(r); assert.ok(!/<img|<script|<[^>]*onerror/i.test(page), r.kind); assert.ok(page.includes("&lt;img src=x"), r.kind); }
});

test("compare --html writes one page, and a report that is not measured is named in it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-html-")), out = join(dir, "out.html"), files = ["one", "two"].map((n) => join(dir, `${n}.json`));
  try {
    files.forEach((f, i) => writeFileSync(f, EXPORT.json(report(film({ name: `film-${i}.mp4`, cuts: i ? [4, 8] : [1, 2, 9, 15] })))));
    const [code, said] = await quiet(() => compareCommand([...files, "--kind", "story", "--html", out]));
    assert.equal(code, 0, said); assert.ok(said.endsWith(`Saved the report: ${out}`), said);
    const page = readFileSync(out, "utf8");
    assert.match(page, /2 videos compared/); assert.match(page, /film-0\.mp4[\s\S]*film-1\.mp4/);
    const [again] = await quiet(() => compareCommand([...files, join(dir, "gone.mp4"), "--html", out]));
    assert.equal(again, 0); assert.match(readFileSync(out, "utf8"), /Not measured[\s\S]*gone\.mp4/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
