// Viewer drops: reading the numbers, finding the sharp drops and matching them with the video. All viewer numbers here are made up for the test.
import test from "node:test";
import assert from "node:assert/strict";
for (const f of ["library", "engine", "focus", "safe", "measure", "sound", "hook", "signals", "check", "packs", "report", "retention", "next", "export"]) await import(`../site/${f}.js`);
const { RETENTION: R, NEXT, EXPORT, LIBRARY: L } = globalThis;

const TWO = [{ at: 0, percent: 100 }, { at: 3, percent: 68 }, { at: 12, percent: 42 }];
const film = (extra = {}) => ({ name: "film.mp4", seconds: 40, cuts: [1, 2, 3, 5, 7, 9, 11, 17, 19, 21, 24, 27, 30, 33, 36], motion: Array(400).fill(5), still: [{ from: 20, to: 25 }],
  sound: { lufs: -14, energy: [], quiet: [{ from: 11, to: 12.4 }], hook: { start: 0, rise: 3, at: 0.5, against: 1, flat: "low" } }, ...extra });
const GRAPH = Array.from({ length: 41 }, (_, i) => [i, 100 - i * 0.5 - (i >= 2 ? 14 : 0) - (i >= 13 ? 12 : 0) - (i >= 24 ? 8 : 0)]);
const plan = (v, data) => NEXT.plan({ ...v, ...(data && { retention: R.parse(data, v.seconds) }) }, "story", L);

test("the same numbers are read from text, CSV and JSON", () => {
  for (const input of ["0:03 68%, 0:12 42%", "3s: 68\n12s: 42", "0:03 → 68%; 0:12 → 42%", "0:03: 68%, 0:12: 42%", "3 0.68\n12 0.42", "Time,Viewers\n0:03,68%\n0:12,42%", '"Time (seconds)";"Audience retention (%)"\n3;68,0\n12;42,0',
    "[[3,68],[12,42]]", '{"0:03":68,"0:12":42}', [[3, 68], [12, 42]], [{ second: 12, percent: 42 }, { second: 3, percent: 68 }], { points: TWO.slice(1) }])
    assert.deepEqual(R.parse(input, 40), { points: TWO, assumed_start: true }, JSON.stringify(input));
});
test("a position is a share of the video, a ratio can pass 100%, and the relative column is not used", () => {
  const api = { columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "relativeRetentionPerformance" }, { name: "audienceWatchRatio" }], rows: [[0.01, 0.5, 1.2], [0.5, 0.4, 0.6], [1, 0.2, 0.3]] };
  const want = { points: [{ at: 0.4, percent: 120 }, { at: 20, percent: 60 }, { at: 40, percent: 30 }], assumed_start: false };
  assert.deepEqual(R.parse(api, 40), want);
  assert.deepEqual(R.parse("Video position (%),Relative retention performance (%),Absolute audience retention (%)\n1,50,120\n50,40,60\n100,20,30", 40), want);
});
test("numbers that can't be read are an error, never a guess", () => {
  for (const [bad, why] of [["", /no numbers yet/], ["hello", /can't read “hello”/], ["0:03, 0:12 42%", /can't read “0:03”/], ["0:03 -32%", /can't read/], ["0:03 68%, then 42%", /can't read/], ["0:03 68%", null], ["0:00 100%", /One number/],
    ["0:03 68%, 0:50 3%", /after the end of this video/], ["0:03 68%, 0:03 60%", /twice/], ["0:03 68%, 0:12 4200%", /too high/], ["{bad", /damaged/], ["[1,2]", /can't find numbers/], ["Name,Views\na,1", /columns/], [null, /can't find/], [[[3, 68, 1]], /two numbers/]])
    if (why) assert.throws(() => R.parse(bad, 40), why, String(bad)); else assert.equal(R.parse(bad, 40).points.length, 2);
});
test("only falls that are clearly steeper than usual are drops", () => {
  assert.deepEqual(R.drops(R.parse(GRAPH, 40).points).drops.map((d) => [d.from, d.to, d.lost]), [[1, 2, 14.5], [12, 13, 12.5], [23, 24, 8.5]]);
  assert.equal(R.drops(R.parse(Array.from({ length: 41 }, (_, i) => [i, 100 - i * 2]), 40).points).drops.length, 0, "a steady loss");
  assert.equal(R.drops(R.parse(Array.from({ length: 41 }, (_, i) => [i, 80 + i % 3]), 40).points).drops.length, 0, "a wobble");
});
test("every drop names what was measured right before it, and leads its step in the plan", () => {
  const p = plan(film(), GRAPH);
  assert.deepEqual(p.retention.drops.map((d) => d.causes.map((c) => c.kind)), [["flat_opening"], ["dead_air"], ["still_picture"]]);
  assert.deepEqual(p.fixes.map((f) => [f.gap, f.drops?.map((d) => d.lost) || []]), [["opening_sound", [14.5]], ["silence", [12.5]], ["still_picture", [8.5]], ["pacing", []]]);
  assert.match(p.retention.drops[1].text, /Dead air from 0:11\.0 to 0:12\.4\. That is a hint, no proof\./);
  const late = plan(film({ cuts: [6, 18, 30], still: [], sound: null }), "0:05 90%, 0:06 60%, 0:15 58%, 0:17 40%").retention.drops;
  assert.deepEqual(late.map((d) => [d.from, d.causes.map((c) => c.kind)]), [[5, ["slow_first_cut"]], [15, ["long_shot"]], [0, ["slow_first_cut"]]]);
});
test("a drop without a match says so, and never claims what was not measured", () => {
  const clean = film({ still: [], sound: { ...film().sound, quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } } }), p = plan(clean, "0:08 90%, 0:09 60%");
  assert.match(p.fixes[0].title, /Look at the drop at 0:08\.0/);
  assert.match(p.fixes[0].fact, /nothing special right before it: no dead air, no flat opening, no long still picture/);
  const bare = plan({ seconds: 40, cuts: clean.cuts }, "0:08 90%, 0:09 60%").fixes[0].fact;
  assert.doesNotMatch(bare, /no dead air|no flat|no long still/);
  assert.match(bare, /sound and movement of this video were not measured/);
});
test("no plan says that something caused a drop, and a plan without viewers has none", () => {
  const p = plan(film(), GRAPH), md = NEXT.lines(p).join("\n");
  assert.match(md, /Viewer drops: 3, the biggest first/);
  assert.match(md, /never “because”/);
  assert.doesNotMatch(md, /undefined|NaN|\[object|null/);
  assert.doesNotMatch(NEXT.lines(p).filter((l) => !/never “because”/.test(l)).join("\n"), /because of|caused/i);
  const without = plan(film());
  assert.ok(!without.retention && !without.fixes.some((f) => f.drops));
  assert.ok(without.not_measured.some((u) => /Where viewers leave/i.test(JSON.stringify(u))) && !p.not_measured.some((u) => /Where viewers leave/i.test(JSON.stringify(u))));
});
test("the JSON report keeps the numbers, so the plan can be made again", () => {
  const retention = R.parse(GRAPH, 40), out = JSON.parse(EXPORT.json({ kind: "check", name: "f.mp4", seconds: 40, cuts: [5], genre: null, retention }));
  assert.deepEqual(R.parse(out.retention.points, 40).points, retention.points);
});
