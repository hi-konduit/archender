// Light that jumps back and forth between bright and dark from shot to shot: found in the small pictures, then shown as a flag, a step, a part of the comparison and in every file.
// Also the rule for shots with the same framing: a problem in 16:9, and in 9:16 only when the shots are long and almost nothing moves.
import test from "node:test";
import assert from "node:assert/strict";
import "../films.mjs";
const { CHANGES, CHECK, EXPORT, FRAMING, LIBRARY: L, LIGHT, MEASURE, NEXT, PACKS, SIGNALS } = globalThis;

const SIZE = MEASURE.WIDE * MEASURE.TALL;
const picture = (all, sky) => { const out = new Uint8ClampedArray(SIZE * 4).fill(255), rest = (all * 4 - sky) / 3; for (let i = 0; i < SIZE; i++) out.fill(i < SIZE / 4 ? sky : rest, i * 4, i * 4 + 3); return out; };
// shots: [how light the picture is, how light its top quarter is, seconds]
const film = (shots) => { let t = 0; const cuts = [], frames = shots.flatMap(([all, sky, sec = 1]) => { t += sec * 10; cuts.push(t); return Array(sec * 10).fill(picture(all, sky)); }); return LIGHT.film(frames, cuts.slice(0, -1), t / 10); };
const DAY = [150, 180], NIGHT = [40, 20];

test("day, night, day, night in 4 short shots is found; 3 shots and one sunrise are not", () => {
  assert.deepEqual(film([NIGHT, NIGHT, DAY, NIGHT, DAY, DAY]), [{ from: 1, to: 5, levels: [16, 59, 16, 59] }]);
  assert.deepEqual(film([DAY, NIGHT, DAY]), []); assert.deepEqual(film([NIGHT, NIGHT, NIGHT, NIGHT, DAY, DAY]), []);
  assert.deepEqual(film([NIGHT]), []); assert.deepEqual(LIGHT.film([], [], 0), []);
});
test("when only the ground gets light it takes 5 shots, as in the first version of our film Ep 6", () => {
  // How light the shots of both versions really are: 7.2 to 13.7 s of the first one, 21.4 to 26.2 s of the final one, where a white drawing is shown at night.
  const first = [[60, 9], [120, 29], [59, 13], [105, 108], [27, 1]];
  assert.deepEqual(film(first).map((r) => r.levels.length), [5]); assert.deepEqual(film(first.slice(0, 4)), []);
  assert.deepEqual(film([[74, 21], [141, 61], [64, 26], [126, 66]]), []);
});
test("a long shot, a black picture or a small step breaks the row", () => {
  assert.deepEqual(film([DAY, NIGHT, [...DAY, 5], NIGHT, DAY]), []); assert.deepEqual(film([DAY, [2, 2], DAY, [2, 2], DAY]), []);
  assert.deepEqual(film([[104, 110], [78, 60], [104, 110], [78, 60], [104, 110]]), []);
});

const SOUND = { lufs: -14, energy: Array(400).fill(-20), quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } };
const video = (extra = {}) => ({ name: "film.mp4", seconds: 40, cuts: Array.from({ length: 19 }, (_, i) => i * 2 + 2), motion: Array(400).fill(9), still: [], sound: SOUND, framing: { same: 0, runs: [] }, light: [], ...extra });
const JUMPS = [{ from: 4, to: 12, levels: [24, 60, 23, 59] }], plan = (v) => NEXT.plan(v, "story", L), step = (v, gap) => plan(v).fixes.find((f) => f.gap === gap);

test("the light is a flag and a measured problem, asks about the story first, and never tells to fake variety", () => {
  const [f, ...more] = SIGNALS.flags(video({ light: JUMPS })); assert.equal(more.length, 0);
  assert.deepEqual([f.kind, f.at, f.to, f.title], ["light", 4, 12, "The light jumps back and forth for 4 shots"]); assert.match(f.text, /24, 60, 23, 59/);
  const s = step(video({ light: JUMPS }), "lighting_whiplash");
  assert.equal(s.kind, "problem"); assert.deepEqual(s.moments, [{ from: 4, to: 12 }]); assert.match(s.ask_first, /another place or time/); assert.match(s.caution, /no new camera view/);
  assert.doesNotMatch(NEXT.lines(plan(video({ light: JUMPS }))).join("\n"), /undefined|NaN/);
  assert.ok(plan(video()).keep.some((k) => /light does not jump/.test(k))); assert.ok(!plan(video({ light: undefined })).keep.some((k) => /light does not/.test(k)));
});
test("old cut and new cut: fixed, new, and can't tell for a report from before this was measured", () => {
  const v = video({ light: JUMPS }), fixed = CHANGES.changes(v, video()), worse = CHANGES.changes(video(), v), before = CHANGES.changes(video({ light: undefined }), v);
  assert.deepEqual(fixed.improved, ["lighting_whiplash"]); assert.deepEqual(fixed.got_worse, []);
  assert.deepEqual(worse.got_worse, ["lighting_whiplash"]); assert.deepEqual(worse.improved, []);
  assert.deepEqual([before.improved, before.got_worse], [[], []]); assert.match(CHANGES.markdown(before), /Can't tell: Light that jumps[^\n]*not measured in the old/);
  for (const [d, videos] of [[fixed, [v, video()]], [before, [video({ light: undefined }), v]]]) { const page = EXPORT.html({ kind: "diff", diff: d, videos }); assert.match(page, /Light that jumps back and forth/); assert.doesNotMatch(page + CHANGES.markdown(d), /undefined|NaN/); }
});
test("the light stays in packs and saved reports, and damaged numbers are refused", () => {
  assert.deepEqual(PACKS.video(video({ light: JUMPS })).light, JUMPS); assert.ok(!("light" in PACKS.video({ name: "a", seconds: 5, cuts: [] })));
  for (const light of [null, "x", [{ from: 4, to: 99, levels: [1, 2, 3, 4] }], [{ from: 4, to: 12, levels: [1, 2] }], [{ from: 4, to: 12, levels: [1, 2, 3, "<b>"] }], [{ from: 4, to: 12, levels: [1, 2, 3, 101] }]]) assert.throws(() => PACKS.video(video({ light })), /damaged/);
  const v = video({ light: JUMPS }), report = EXPORT.build(CHECK.compare({ seconds: v.seconds, cuts: v.cuts }, "story", "", L), v, "2026-12-29", L);
  assert.deepEqual(JSON.parse(EXPORT.json(report)).signals.light, JUMPS);
  for (const text of [EXPORT.html(report), EXPORT.markdown(report)]) assert.match(text, /The light jumps back and forth for 4 shots/);
});

// The same row of shots in a wide and in a tall video. Only a tall video has a list in safe.
const row = (shots, from, to, move, tall) => { const n = (to - from) / shots; return video({ cuts: Array.from({ length: shots + 1 }, (_, i) => +(from + i * n).toFixed(1)), framing: { same: shots - 1, runs: [{ from, to, shots }] }, motion: Array(400).fill(move), ...(tall ? { safe: [] } : { safe: null }) }); };
const framed = (v) => [SIGNALS.flags(v).filter((f) => f.kind === "framing").length, !!step(v, "same_framing")];
test("16:9 keeps its flag for shots with one framing, and lively 9:16 shots do not get one", () => {
  assert.deepEqual(framed(row(8, 4, 20, 12, false)), [1, true]); assert.deepEqual(framed(row(8, 4, 20, 12, true)), [0, false]);
  assert.ok(plan(row(8, 4, 20, 12, true)).keep.some((k) => /steady|one view/i.test(k)));
});
test("9:16 gets the flag only for 12 seconds or more of slow cuts where almost nothing moves", () => {
  assert.deepEqual(framed(row(4, 4, 24, 1, true)), [1, true]);
  assert.deepEqual(framed(row(4, 4, 24, 12, true)), [0, false], "something moves"); assert.deepEqual(framed(row(8, 4, 20, 1, true)), [0, false], "fast cuts"); assert.deepEqual(framed(row(3, 4, 13, 1, true)), [0, false], "too short");
  const s = step(row(4, 4, 24, 1, true), "same_framing"); assert.equal(s.kind, "choice"); assert.match(JSON.stringify(s), /Sliding the crop left or right is no new view/);
  assert.equal(FRAMING.rows(video({ framing: undefined })), null);
});
test("the comparison lists a steady 9:16 row apart, and does not ask to change it", () => {
  const d = CHANGES.changes(row(8, 4, 20, 12, true), row(8, 4, 20, 12, true));
  assert.deepEqual([d.framing.old, d.framing.new, d.steady_framing.new], [[], [], 1]); assert.match(CHANGES.markdown(d), /None to change/); assert.match(EXPORT.html({ kind: "diff", diff: d }), /None to change/);
});
