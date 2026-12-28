// Text under the app's buttons (safe.js) and the opening line (hook.js): the counting, the plan and the saved reports.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { open, transcript } = await import("../films.mjs"), { rank, markdown, compare } = await import("../compare.mjs"), { whatNext } = await import("../mcp.mjs");
const { SAFE, HOOK, NEXT, SIGNALS, EXPORT, REPORT, PACKS, LIBRARY: L } = globalThis;

const GOOD = { lufs: -14, energy: [], quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } };
const film = (extra = {}) => ({ name: "film.mp4", seconds: 40, cuts: Array.from({ length: 39 }, (_, i) => i + 1), motion: Array(400).fill(5), still: [], sound: GOOD, ...extra });
const row = (from, to, top, bottom, left = 30, right = 70) => ({ from, to, left, right, top, bottom });
const LOW = [row(1, 3, 84, 88), row(10, 14, 84, 88), row(20, 24, 60, 64)], HIGH = [row(1, 20, 60, 66)];
const words = (text, step = 0.25, start = 0) => text.split(" ").map((word, i) => ({ word, start: start + i * step, end: start + (i + 1) * step }));

// "Letters" of 13 x 20 made of strokes, white on grey, at a height.
function picture(y, x = 120, letters = 6) {
  const w = SAFE.WIDE, h = SAFE.TALL, p = new Uint8ClampedArray(w * h * 4).fill(255);
  const paint = (px, py, v) => { const i = 4 * (py * w + px); p[i] = p[i + 1] = p[i + 2] = v; };
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) paint(px, py, 90);
  for (let n = 0; n < letters; n++) for (let a = 0; a < 20; a++) for (let b = 0; b < 13; b++) if (b < 4 || a < 4 || (a >= 8 && a < 12)) paint(x + n * 17 + b, y + a, 250);
  return p;
}

test("a row of letters is found where it is, and a plain picture has none", () => {
  const [one, ...more] = SAFE.lines(picture(400), SAFE.WIDE, SAFE.TALL);
  assert.equal(more.length, 0);
  assert.deepEqual([one.x0, one.y0, one.y1, one.letters, one.light], [120, 400, 420, 6, true]);
  assert.deepEqual(SAFE.lines(new Uint8ClampedArray(SAFE.WIDE * SAFE.TALL * 4).fill(120), SAFE.WIDE, SAFE.TALL), []);
});

test("text that stays or keeps its height counts, a sign in one shot does not", () => {
  const look = (at, base, x0, x1, extra = {}) => ({ at, lines: [{ x0, x1, y0: base - 20, y1: base, tall: 20, base, level: 1, edge: 200, light: true, letters: 6, ...extra }] }), cuts = [3, 6, 9];
  const times = Array.from({ length: 36 }, (_, i) => Math.round(i * 3) / 10);
  // The same title over the whole video is one row.
  const title = SAFE.film(times.map((t) => look(t, 500, 100, 260)), cuts, 10.8);
  assert.equal(title.length, 1); assert.deepEqual([title[0].from, title[0].to, title[0].bottom], [0, 10.8, 78.1]);
  // A new word in every look: only the height stays.
  const quick = (extra) => SAFE.film(times.map((t, i) => look(t, 500, 180 - 20 - 12 * (i % 7), 180 + 20 + 12 * (i % 7), extra)), [], 10.8);
  assert.ok(quick().length > 20);
  assert.deepEqual(quick({ edge: 80, x0: 100, x1: 160, base: 0 }).length <= 1, true);
  // Captions of one long shot, two looks each.
  assert.ok(SAFE.film(times.slice(0, 10).map((t, i) => look(t, 500, 180 - 30 * (1 + (i >> 1) % 4), 180 + 30 * (1 + (i >> 1) % 4))), [8], 10.8).length >= 4);
  // A sign that is only in the second shot.
  assert.deepEqual(SAFE.film(times.filter((t) => t > 3 && t < 6).map((t) => look(t, 300, 40, 90)), cuts, 10.8), []);
  // Letters that jump around.
  assert.deepEqual(SAFE.film(times.map((t, i) => look(t, 100 + (i * 97) % 500, 20 + (i * 53) % 150, 200)), cuts, 10.8), []);
});

test("a short caption that moves for one shot is found by its looks, and a sign that looks different is not", () => {
  const letters = { y0: 380, y1: 400, tall: 20, base: 400, level: 0.9, edge: 200, light: true, letters: 6, thick: 5, fill: 0.5, color: [250, 250, 250] };
  const low = { ...letters, y0: 527, y1: 547, base: 547, x0: 130, x1: 230 };
  const all = (extra) => SAFE.film(Array.from({ length: 40 }, (_, i) => ({ at: Math.round(i * 3) / 10, lines: [i === 20 ? { ...low, ...extra } : { ...letters, x0: 150 - 12 * (i % 7), x1: 210 + 12 * (i % 7) }] })), [6, 6.2], 12), moved = (extra) => all(extra).filter((r) => r.bottom > 80);
  assert.deepEqual(moved().map((r) => [r.from, r.to]), [[6, 6.2]], "one look is enough, and the cuts say when it came and went");
  for (const [why, extra] of Object.entries({ colour: { color: [250, 200, 40] }, size: { y0: 510, tall: 37 }, side: { x0: 20, x1: 120 }, thickness: { thick: 9 }, soft: { edge: 110 }, dark: { light: false } })) assert.deepEqual(moved(extra), [], why);
});

test("three finished films: the low captions of one are found, the other two stay free", () => {
  const films = JSON.parse(gunzipSync(readFileSync(new URL("captions.json.gz", import.meta.url)))), of = ({ looks, cuts, seconds }) => SAFE.check(SAFE.film(looks, cuts, seconds));
  const moves = of(films.moves), on = (t) => moves.moments.some((m) => m.from <= t && m.to > t);
  for (const t of [1.4, 1.8, 40.6, 42.5]) assert.ok(on(t), `${t}: ${JSON.stringify(moves.moments)}`);
  assert.ok(![0.5, 5, 20, 35, 39.5].some(on));
  for (const name of ["lava", "loudest"]) assert.deepEqual([of(films[name]).worst, of(films[name]).moments], [0, []], name);
});

test("each app gets its own share, moments are merged, and free text is free", () => {
  assert.equal(SAFE.check([]), null); assert.equal(SAFE.check(null), null);
  const c = SAFE.check(LOW);
  assert.equal(c.seconds, 10);
  for (const id of ["tiktok", "reels", "shorts"]) assert.equal(c.apps[id].share, 60, id);
  assert.deepEqual(c.moments.map((m) => [m.from, m.to, m.under]), [[1, 3, ["Name and caption"]], [10, 14, ["Name and caption"]]]);
  assert.deepEqual([c.highest, c.lowest, c.worst], [84, 88, 60]);
  assert.deepEqual(SAFE.check(HIGH).moments, []);
  // Between the edge of Reels (78.1%) and the one of TikTok (82.8%) only Reels covers it.
  assert.deepEqual(SAFE.check([row(0, 4, 78.5, 81)]).moments[0].apps, ["reels"]);
  assert.deepEqual(SAFE.check([row(0, 4, 60, 64, 86, 99)]).moments[0].under, ["Buttons"]);
  assert.deepEqual(SAFE.check([row(0, 4, 1, 5)]).moments[0].under, ["Top bar"]);
  assert.deepEqual([SAFE.isTall(1080, 1920), SAFE.isTall(1920, 1080), SAFE.isTall(1080, 1080)], [true, false, false]);
});

test("covered text becomes the first step, with its times, and it says that the zones are an estimate", () => {
  const p = NEXT.plan(film({ safe: LOW }), "story", L), step = p.fixes[0];
  assert.deepEqual([step.gap, step.kind, step.moments.map((m) => m.from)], ["covered_text", "problem", [1, 10]]);
  assert.match(`${step.why ?? JSON.stringify(step)}`, /by our estimate/);
  assert.equal(p.safe_zones.apps.reels.share, 60);
  assert.ok(SIGNALS.report(film({ safe: LOW })).flags.some((f) => f.kind === "covered"));
  const free = NEXT.plan(film({ safe: HIGH }), "story", L);
  assert.ok(!free.fixes.some((f) => f.gap === "covered_text") && free.keep.some((k) => /stays clear of the buttons/.test(k)));
  // Not looked at, not 9:16, or nothing found: never "clear".
  for (const safe of [undefined, null, []]) { const q = NEXT.plan(film({ safe }), "story", L); assert.ok(!q.keep.some((k) => /stays clear/.test(k)) && q.not_measured.some((n) => /app's buttons/.test(n.topic)), String(safe)); }
});

test("every kind of transcript gives the same words", () => {
  const line = "In this town, nobody can lie.", srt = `1\r\n00:00:00,000 --> 00:00:02,000\r\n${line}\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,500\r\nExcept me.\r\n`, vtt = `WEBVTT\n\n00:00.000 --> 00:02.000 align:start\n<c>${line}</c>\n\n00:02.000 --> 00:03.500\nExcept me.\n`;
  const segments = [{ start: 0, end: 2, text: ` ${line}` }, { start: 2, end: 3.5, text: " Except me." }], cpp = { transcription: segments.map((s) => ({ offsets: { from: s.start * 1000, to: s.end * 1000 }, text: s.text })) };
  for (const [name, input, times] of [["srt", srt, "line"], ["vtt", vtt, "line"], ["segments", JSON.stringify({ segments }), "line"], ["whisper.cpp", cpp, "line"], ["words", { words: words(`${line} Except me.`) }, "word"], ["plain", `${line} Except me.`, "none"]]) {
    const o = HOOK.read(input), r = HOOK.report(o, L);
    assert.deepEqual([o.times, r.line, r.words], [times, line, 6], name);
  }
  for (const bad of ["", "{}", "{\"segments\":[]}", "...", 5, null, "[1,2]", { words: [{ word: "a", start: 5, end: 1 }] }]) assert.throws(() => HOOK.read(bad), /can't read this transcript/, JSON.stringify(bad));
});

test("speed, an open line and the tips come from the words and their times", () => {
  const of = (list) => HOOK.report(HOOK.read(typeof list === "string" ? list : { words: list }), L), has = (r, title) => r.tips.some((t) => t.title === title);
  const good = of(words("In this town, nobody can lie. Except for one boy who never talks.", 0.3));
  assert.deepEqual([good.words, good.ends, good.words_in_opening, good.pace.words_per_second, good.pace.words_per_minute, good.opens.kind !== undefined, good.tips.length], [6, 1.8, 10, 3.3, 200, true, 0]);
  assert.ok(has(of(words("Nobody can lie here.", 0.3, 1.2)), "Start on the first word"));
  assert.ok(has(of(words("Hey guys, today nobody can lie.", 0.3)), "Drop the warm-up"));
  assert.ok(has(of(words("The dog runs over the green grass.", 0.3)), "Leave one thing open"));
  assert.ok(has(of(words("Nobody can lie in this town because a wizard once put a spell on it.", 0.3)), "Keep the reason for later"));
  assert.ok(has(of(words("Nobody can lie in this town and that makes every single day very hard for me.", 0.4)), "Finish the line inside 3 seconds"));
  assert.ok(has(of(words("Nobody can lie here and nobody can hide here and nobody can run.", 0.15)), "Give the words more room"));
  assert.ok(has(of(words("Nobody can lie.", 1)), "Say it a bit faster, or say more"));
  const typed = of("Why does nobody lie?");
  assert.deepEqual([typed.pace, typed.ends, typed.words_in_opening, typed.opens.at], [null, null, null, null]);
  assert.ok(typed.estimated_seconds > 0);
  assert.match(good.about, /no proof of views/);
});

test("the plan, the Markdown and a saved report keep both, and strange text stays text", async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-safe-"));
  try {
    const v = film({ safe: LOW, opening: HOOK.read({ words: words("The <img src=x> dog | runs [over](http://x) grass.", 0.3) }) }), next = NEXT.plan(v, "story", L);
    assert.ok(next.fixes.some((f) => f.gap === "first_line"));
    const report = { kind: "check", name: v.name, seconds: v.seconds, cuts: v.cuts, genre: "story", diagnosis: REPORT.diagnose(v, "story", L), signals: SIGNALS.report(v), next, opening: v.opening };
    const md = EXPORT.markdown(report), json = EXPORT.json(report), file = join(dir, "r.json");
    assert.match(md, /Opening line/); assert.match(md, /Text and the buttons of the app/); assert.doesNotMatch(md, /<img|\]\(http:|undefined|NaN|\[object/);
    writeFileSync(file, json);
    const [back] = await open([file]);
    assert.deepEqual(back.video.safe, LOW); assert.deepEqual(back.video.opening, v.opening);
    const again = await whatNext({ file });
    assert.deepEqual(again.safe_zones, JSON.parse(JSON.stringify(next.safe_zones)));
    assert.throws(() => PACKS.video(film({ safe: [row(0, 99, 1, 2)] }))); assert.throws(() => PACKS.video(film({ safe: "x" }))); assert.throws(() => PACKS.video(film({ opening: { words: [{ word: 3 }], times: "word" } })));
    // A transcript next to the report, over the same code as MCP.
    const srt = join(dir, "t.srt"); writeFileSync(srt, "1\n00:00:00,000 --> 00:00:01,500\nIn this town, nobody can lie.\n");
    assert.equal((await transcript(srt)).times, "line");
    assert.equal((await whatNext({ file, transcript: srt })).opening_line.words, 6);
    assert.equal((await whatNext({ file, line: "Why does nobody lie?" })).opening_line.words, 4);
    await assert.rejects(transcript(join(dir, "none.srt")), /can't read that transcript/);
    const other = join(dir, "b.json"); writeFileSync(other, EXPORT.json({ ...report, name: "b.mp4", opening: undefined, signals: SIGNALS.report(film({ safe: HIGH })), next: NEXT.plan(film({ safe: HIGH }), "story", L) }));
    const c = await compare([file, other], "story", undefined, [null, srt]);
    assert.equal(c.videos[0].name, "b.mp4", "with the same scores, the one without a measured problem is first");
    assert.match(markdown(c), /Opening lines[\s\S]*In this town, nobody can lie\./);
    await assert.rejects(compare([file, other], "story", undefined, [srt, srt, srt]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the ranking counts covered text as a problem and shows a share for each app", () => {
  const c = rank([film({ name: "low.mp4", safe: LOW }), film({ name: "high.mp4", safe: HIGH })], "story");
  assert.deepEqual(c.videos.map((v) => v.name), ["high.mp4", "low.mp4"]);
  assert.match(markdown(c), /60%, 60%, 60%/);
  assert.match(markdown(rank([film({ name: "a.mp4", safe: null }), film({ name: "b.mp4" })], "story")), /\| a\.mp4 \|/);
});
