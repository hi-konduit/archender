// Old and new cuts next to a pack or nothing, pauses in the talking, and the profile of a pack. No browser.
import test from "node:test";
import assert from "node:assert/strict";
import "../films.mjs";
const { CHANGES, EXPORT, HOOK, LIBRARY: L, NEXT, PACKS, REPORT, RETENTION, SIGNALS } = globalThis;

const film = (name, cuts, more = {}) => ({ name, seconds: 12, cuts, ...more });
const pack = { name: "My <b>pack</b>", videos: [film("a", [1, 3, 5]), film("b", [2, 6]), film("c", [])] };
// A transcript with a stop of 2 seconds after "door." and one of 0.8 seconds.
const said = (extra = []) => ({ words: [["Open", 0.1, 0.4], ["the", 0.4, 0.6], ["door.", 0.6, 1], ["Now", 3, 3.3], ["run", 4.1, 4.4], ...extra].map(([word, start, end]) => ({ word, start, end })) });

test("old and new next to a pack, a genre or nothing", () => {
  const a = film("old", [4]), b = film("new", [1, 3]), of = (bench) => CHANGES.changes(a, b, bench);
  assert.equal(of("story").compared_with, "our measured story videos");
  assert.equal(of(undefined).kind, "story", "the command line keeps its default");
  assert.equal(of(pack).compared_with, "the videos in “My <b>pack</b>”");
  assert.equal(of(pack).kind, null);
  const none = of(null);
  assert.equal(none.compared_with, null);
  assert.ok(!none.numbers.some((r) => ["hook", "pacing"].includes(r.key)), "no scores without a comparison");
  assert.doesNotMatch(JSON.stringify(none), /undefined|NaN/);
  assert.match(CHANGES.markdown(none), /Scores: none/);
  assert.doesNotMatch(CHANGES.markdown(of(pack)), /<b>/);
  const report = { kind: "diff", made: "2026-12-28", diff: none, videos: [a, b] };
  assert.equal(JSON.parse(EXPORT.json(report)).kind, "diff");
  assert.match(EXPORT.markdown(report), /# ArchEnder: old cut and new cut/);
  assert.doesNotMatch(EXPORT.html(report), /next to null|undefined/);
});

test("pauses come from the whole transcript, also after the words we keep", () => {
  const many = Array.from({ length: 200 }, (_, i) => [`w${i}`, 5 + i * 0.3, 5.2 + i * 0.3]), late = [["late", 70, 70.5]];
  const read = HOOK.read(said([...many, ...late]));
  assert.equal(read.words.length, 120);
  assert.deepEqual(read.pauses.map((p) => [p.from, p.to, p.after, p.before]), [[1, 3, "door.", "Now"], [3.3, 4.1, "Now", "run"], [64.9, 70, "w199", "late"]]);
  assert.deepEqual(HOOK.keep(read), read, "a saved report gives the same");
  assert.equal(HOOK.stops(read, 12).longest.to, 3);
  assert.deepEqual(HOOK.stops(read, 66).long.map((p) => p.to), [3], "a pause after the end of the video does not count");
  assert.equal(HOOK.stops(HOOK.read("Only text here."), 12), null, "text without times");
  assert.equal(HOOK.stops({ times: "word", words: read.words }, 12), null, "an old report");
  for (const pauses of ["x", [{ from: 3, to: 1, after: "a", before: "b" }], [{ from: 1, to: 2 }], [{ from: 1, to: 1e9, after: "a", before: "b" }]]) assert.throws(() => HOOK.keep({ ...read, pauses }), /can't read/);
  const over = HOOK.read({ words: [["a", 0, 5], ["b", 1, 2], ["c", 5.1, 6]].map(([word, start, end]) => ({ word, start, end })) });
  assert.deepEqual(over.pauses, [], "a word inside a longer one makes no pause");
});

test("a long pause is a choice in the plan, and dead air is not named twice", () => {
  const sound = (quiet) => ({ lufs: -14, energy: Array(120).fill(-14), quiet, hook: { start: 0, rise: 9, at: 1, against: 0, flat: "" } });
  const v = { ...film("x", [1, 3, 5, 7, 9]), motion: Array(120).fill(9), still: [], sound: sound([]), opening: HOOK.read(said()) };
  const flag = SIGNALS.flags(v).find((f) => f.kind === "pause");
  assert.deepEqual([flag.at, flag.to, flag.title], [1, 3, "2 seconds without talking"]);
  const plan = NEXT.plan(v, "business", L), step = plan.fixes.find((f) => f.gap === "talking_pause"), study = plan.research.find((r) => r.gap === "talking_pause");
  assert.equal(step.kind, "choice");
  assert.match(step.ask_first, /picture/);
  assert.match(study.numbers, /Yours: 2 seconds\./);
  assert.ok(study.videos.length && study.videos.every((x) => /^Longest pause [\d.]+ second/.test(x.shows)));
  assert.doesNotMatch(NEXT.lines(NEXT.plan(v, "story", L)).join("\n"), /undefined|NaN|null/);
  assert.ok(!SIGNALS.flags({ ...v, sound: sound([{ from: 1.1, to: 2.9 }]) }).some((f) => f.kind === "pause"));
  const short = { ...v, opening: HOOK.read({ words: said().words.slice(3) }) };
  assert.ok(!NEXT.plan(short, "story", L).fixes.some((f) => f.gap === "talking_pause"));
  assert.ok(NEXT.plan(short, "story", L).keep.some((t) => /never stops for 1\.5 seconds/.test(t)));
  const drop = NEXT.plan({ ...v, retention: RETENTION.parse("0:00 100%, 0:01 95%, 0:03 50%, 0:12 45%", 12) }, "story", L).fixes.find((f) => f.gap === "talking_pause");
  assert.equal(drop.drops.length, 1, "the drop stands beside the pause");
});

test("a pause from subtitle lines is called an estimate", () => {
  const opening = HOOK.read("1\n00:00:00,000 --> 00:00:01,000\nOpen the door.\n\n2\n00:00:03,000 --> 00:00:04,000\nNow run.\n");
  const v = { ...film("x", [2]), motion: Array(120).fill(9), still: [], opening };
  assert.match(SIGNALS.flags(v)[0].title, /^About 2 seconds/);
  assert.match(NEXT.plan(v, null, L).fixes.find((f) => f.gap === "talking_pause").fact, /estimate/);
});

test("the profile of a pack: middle, range, and how many videos have the number", () => {
  const rows = Object.fromEntries(REPORT.profile(pack.videos).map((r) => [r.key, r]));
  assert.deepEqual([rows.first_change.middle, rows.first_change.range, rows.first_change.of], ["1.5 seconds", "1 second to 2 seconds", 2], "a video without cuts has no first cut");
  assert.deepEqual([rows.cuts.middle, rows.cuts.range], ["2 cuts", "0 cuts to 3 cuts"]);
  assert.equal(rows.length.range, "12 seconds");
  assert.ok(!rows.loudness, "nothing is shown that was not measured");
  assert.equal(REPORT.profile([film("a", [1.001]), film("b", [1.002])]).find((r) => r.key === "first_change").range, "1 second", "two numbers that read the same are one");
  for (const p of PACKS.starters(L)) { const all = REPORT.profile(p.videos); assert.ok(all.some((r) => r.key === "loudness")); assert.doesNotMatch(JSON.stringify(all), /undefined|NaN|null/); }
});

test("a saved pack can change, stays the same pack, and wrong changes leave it alone", async () => {
  const saved = await PACKS.save({ name: "One", videos: pack.videos.slice(0, 2), made: "2026-12-28" });
  await PACKS.save({ name: "Two", videos: pack.videos.slice(0, 2), made: "2026-12-28" });
  const next = await PACKS.change(saved.id, { name: "Uno", videos: pack.videos });
  assert.deepEqual([next.id, next.name, next.videos.length, next.made], [saved.id, "Uno", 3, "2026-12-28"]);
  assert.equal(PACKS.own().length, 2);
  await assert.rejects(PACKS.change(saved.id, { name: "Two" }), /name already/);
  await assert.rejects(PACKS.change(saved.id, { videos: pack.videos.slice(0, 1) }), /2 to 5/);
  await assert.rejects(PACKS.change("gone", { name: "x" }), /gone/);
  assert.equal(PACKS.bench(saved.id, L).name, "Uno");
});
