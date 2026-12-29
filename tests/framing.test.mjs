// Shots in a row with the same framing: found in real pictures, then shown as a flag, a step, a part of the comparison and in every file.
// framing.bin.gz: small grey pictures from two of our own films. small-house: 8 shots, of which the 3rd, 4th and 5th keep one view. ball: 9 shots that all differ. 3 pictures of each shot.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import "../films.mjs";
import { rank, markdown as table } from "../compare.mjs";
const { CHANGES, EXPORT, FRAMING, LIBRARY: L, MEASURE, NEXT, PACKS, REPORT, SIGNALS } = globalThis;

const SIZE = MEASURE.WIDE * MEASURE.TALL, bytes = gunzipSync(readFileSync(new URL("framing.bin.gz", import.meta.url)));
const picture = (i) => { const out = new Uint8ClampedArray(SIZE * 4).fill(255); for (let k = 0; k < SIZE; k++) out.fill(bytes[i * SIZE + k], k * 4, k * 4 + 3); return out; };
const shot = (n) => [0, 1, 2].map((k) => picture(n * 3 + k)); // just after the cut before it, the middle, just before the next cut
const HOUSE = [0, 1, 2, 3, 4, 5, 6, 7].map(shot), BALL = [8, 9, 10, 11, 12, 13, 14, 15, 16].map(shot);
// Every shot is 11 pictures, so the three that get compared are the 3rd, 6th and 9th.
const film = (shots) => FRAMING.film(shots.flatMap(([a, b, c]) => [a, a, a, a, b, b, b, c, c, c, c]), shots.slice(1).map((_, i) => (i + 1) * 11), shots.length * 1.1);

test("three real shots with one view are found, and a varied film gives nothing", () => {
  assert.deepEqual(film(HOUSE), { same: 2, runs: [{ from: 2.2, to: 5.5, shots: 3 }] });
  assert.deepEqual(film(BALL), { same: 0, runs: [] });
});
test("two alike is no row, a row can run to the end, and one other view breaks it", () => {
  const [, other, a, b, c] = HOUSE;
  assert.deepEqual(film([other, a, b, other]).runs, []);
  assert.deepEqual(film([other, a, b, c]).runs, [{ from: 1.1, to: 4.4, shots: 3 }]);
  assert.deepEqual(film([a, b, other, b, c]), { same: 2, runs: [] });
  assert.deepEqual(film([a, b, c, other, b, a, b, c]).runs.map((r) => r.shots), [3, 4]);
});
test("a light that changes keeps the framing, and empty or missing pictures give nothing", () => {
  const dark = (p) => p.map((v, i) => (i % 4 === 3 ? v : v * 0.6)), [p] = HOUSE[2], flat = new Uint8ClampedArray(SIZE * 4).fill(255);
  assert.ok(FRAMING.likeness(p, dark(p)) > 1); assert.ok(FRAMING.likeness(p, HOUSE[0][0]) < 0.64);
  assert.equal(FRAMING.likeness(flat, flat), 0);
  assert.deepEqual(FRAMING.film(Array(9).fill(flat), [3, 6], 0.9), { same: 0, runs: [] });
  assert.deepEqual(FRAMING.film([p], [], 0.1), { same: 0, runs: [] });
  assert.deepEqual(FRAMING.film([p, p, p], [1, 2], 0.3), { same: 2, runs: [{ from: 0, to: 0.3, shots: 3 }] }, "very short shots");
});
test("changing the shots we name leaves no row of 3", () => {
  for (let shots = 3; shots <= 14; shots++) {
    const cuts = Array.from({ length: shots + 3 }, (_, i) => i + 1), change = FRAMING.starts({ from: 2, to: 2 + shots, shots }, cuts);
    assert.equal(change.length, Math.floor(shots / 3)); assert.ok(change.every((t) => t > 2 && t < 2 + shots));
    let row = 0; for (let t = 2; t < 2 + shots; t++) { row = change.includes(t) ? 0 : row + 1; assert.ok(row < 3); }
  }
});

const SOUND = { lufs: -14, energy: Array(200).fill(-20), quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } };
const video = (extra = {}) => ({ name: "film.mp4", seconds: 20, cuts: [1, 2, 4, 6, 8, 10, 12, 14, 16, 18], motion: Array(200).fill(9), still: [], sound: SOUND, framing: { same: 0, runs: [] }, ...extra });
const STUCK = { same: 3, runs: [{ from: 4, to: 12, shots: 4 }] };
const row = (v) => SIGNALS.rows(v).find((r) => r.key === "framing").show;

test("the flag, the number and the step tell the same, and say it is an estimate", () => {
  const [f, ...more] = SIGNALS.flags(video({ framing: STUCK }));
  assert.equal(more.length, 0); assert.deepEqual([f.kind, f.at, f.to, f.title], ["framing", 4, 12, "4 shots in a row with the same framing"]);
  assert.match(f.text, /3 cuts, by our estimate/); assert.match(f.fix, /shot at 8 seconds:.*on purpose, leave it/);
  assert.equal(row(video({ framing: STUCK })), "30% of the cuts"); assert.equal(row(video({ cuts: [] })), "No cuts"); assert.equal(row(video({ framing: undefined })), "Not measured");
  const step = NEXT.plan(video({ framing: STUCK }), "story", L).fixes.find((x) => x.gap === "same_framing");
  assert.equal(step.kind, "choice"); assert.deepEqual(step.moments, [{ from: 4, to: 12 }]); assert.match(step.action, /0:08\.0/); assert.ok(step.ask_first && step.caution && step.check);
});
test("the step is in the top 3: after the measured problems and before the other choices", () => {
  const plan = NEXT.plan(video({ framing: STUCK, cuts: [4, 6, 8, 12], still: [{ from: 13, to: 19 }], sound: { ...SOUND, quiet: [{ from: 5, to: 7 }] } }), "story", L);
  assert.deepEqual(plan.fixes.slice(0, 3).map((f) => f.gap), ["silence", "still_picture", "same_framing"]); assert.ok(plan.fixes.length > 3);
  const topic = plan.research.find((r) => r.gap === "same_framing"); assert.match(topic.note, /did not measure/); assert.deepEqual(topic.videos, []);
  assert.doesNotMatch(NEXT.lines(plan).join("\n"), /undefined|NaN/);
  const long = NEXT.plan(video({ seconds: 60, cuts: Array.from({ length: 29 }, (_, i) => 2 * i + 2), framing: { same: 28, runs: [{ from: 0, to: 40, shots: 20 }, { from: 40, to: 60, shots: 10 }] } }), null, L).fixes[0];
  assert.match(long.title, /2 rows of shots/); assert.match(long.action, /every third shot after that/);
  assert.ok(NEXT.plan(video(), null, L).keep.some((k) => /no 3 shots in a row/.test(k))); assert.ok(!NEXT.plan(video({ framing: undefined }), null, L).keep.some((k) => /shots in a row/.test(k)));
});
test("old cut and new cut: both sides, the summary, and never called fixed or a problem", () => {
  const d = CHANGES.changes(video({ framing: STUCK }), video({ name: "new.mp4" })), back = CHANGES.changes(video(), video({ framing: STUCK }));
  assert.deepEqual(d.framing, { old: STUCK.runs, new: [] }); assert.deepEqual([d.improved, d.got_worse], [[], []]);
  assert.match(d.summary, /same framing: 4 before, 0 now/); assert.match(d.numbers.find((r) => r.key === "framing").show, /-30 points, fewer repeats/);
  assert.equal(back.next_fixes[0].title, "Change the framing in a row of 4 shots");
  assert.match(CHANGES.markdown(d), /## Shots with the same framing[\s\S]*\| 4 s to 12 s \(4 shots\) \| None \|/);
  const page = EXPORT.html({ kind: "diff", diff: d, videos: [video({ framing: STUCK }), video()] });
  assert.match(page, /id="framing"[\s\S]*0:04\.0 to 0:12\.0<\/span>, 4 shots/);
  const old = CHANGES.changes(video({ framing: undefined }), video()); // a report from before 3.5.2 next to a new video
  assert.equal(old.framing.old, null); assert.doesNotMatch(old.summary, /framing/); assert.match(CHANGES.markdown(old), /\| Not measured \| None \|/);
  const { framing, ...before } = d; assert.doesNotMatch(CHANGES.markdown(before) + EXPORT.html({ kind: "diff", diff: before }), /undefined|id="framing"/);
});
test("it stays in packs, saved reports and the ranking, and damaged numbers are refused", () => {
  const touching = { same: 5, runs: [{ from: 0, to: 4, shots: 3 }, { from: 4, to: 12, shots: 4 }] };
  assert.deepEqual(PACKS.video(video({ framing: touching })).framing, touching); assert.ok(!("framing" in PACKS.video({ name: "a", seconds: 5, cuts: [] })));
  for (const framing of [null, "x", { same: 99, runs: [] }, { same: 1.5, runs: [] }, { same: 2, runs: [{ from: 4, to: 99, shots: 3 }] }, { same: 2, runs: [{ from: 4, to: 8, shots: 2 }] }, { same: 2, runs: [{ from: 4, to: 8, shots: "<b>" }] }]) assert.throws(() => PACKS.video(video({ framing })), /damaged/);
  const v = video({ framing: STUCK }), report = EXPORT.build(globalThis.CHECK.compare({ seconds: v.seconds, cuts: v.cuts }, "story", "", L), v, "2026-12-28", L);
  assert.deepEqual(JSON.parse(EXPORT.json(report)).signals.framing, STUCK);
  for (const text of [EXPORT.html(report), EXPORT.markdown(report)]) assert.match(text, /4 shots in a row with the same framing/);
  assert.match(table(rank([v, video({ name: "b" })])), /Same framing \(estimate\)[\s\S]*30% of the cuts/);
  assert.equal(REPORT.versus(v, video(), "story", L).rows.find((r) => r.key === "framing").faster, null);
});
