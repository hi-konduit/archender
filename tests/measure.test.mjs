import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
await import("../site/library.js");
for (const f of ["focus", "safe", "measure", "sound", "hook", "signals"]) await import(`../site/${f}.js`);
const { findCuts, features, changed, WIDE, TALL } = globalThis.MEASURE, L = globalThis.LIBRARY;

// Made-up pictures: soft blobs of random colour, different for every scene number. The scene goes on when the camera moves.
const paint = (color) => {
  const p = new Uint8ClampedArray(WIDE * TALL * 4);
  for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) p.set([...color(x, y), 255], (y * WIDE + x) * 4);
  return p;
};
const spot = (...n) => { const v = Math.sin(n[0] * 127.1 + n[1] * 311.7 + n[2] * 74.7 + n[3] * 269.5) * 43758.5453; return (v - Math.floor(v)) * 255; };
const smooth = (x, y, c, n) => {
  const [i, j] = [Math.floor(x / 5), Math.floor(y / 5)], [u, v] = [x / 5 - i, y / 5 - j];
  return (spot(i, j, c, n) * (1 - u) + spot(i + 1, j, c, n) * u) * (1 - v) + (spot(i, j + 1, c, n) * (1 - u) + spot(i + 1, j + 1, c, n) * u) * v;
};
const scene = (n, { move = 0, light = 1, caption = 0 } = {}) => paint((x, y) => {
  if (caption && y >= 48 && y < 56) return (x + caption * 5) % 6 < 3 ? [255, 255, 255] : [0, 0, 0];
  return [0, 1, 2].map((c) => light * smooth(x + move, y, c, n));
});
const blend = (a, b, share) => a.map((v, i) => v * (1 - share) + b[i] * share);
const hold = (picture, count) => Array(count).fill(picture);
const A = scene(1), B = scene(2), white = paint(() => [255, 255, 255]);

test("a hard cut is found at the right picture", () => {
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(B, 10), ...hold(A, 10)]), [10, 20]);
});
test("one shot has no cuts", () => {
  assert.deepEqual(findCuts(hold(A, 30)), []);
  assert.deepEqual(findCuts([A]), []);
  assert.deepEqual(findCuts([]), []);
});
test("a flash is not a cut, unless a new shot follows", () => {
  assert.deepEqual(findCuts([...hold(A, 10), white, ...hold(A, 10)]), []);
  assert.deepEqual(findCuts([...hold(A, 10), white, ...hold(B, 10)]), [10]);
});
test("one odd picture at the very start or end is not a shot", () => {
  assert.deepEqual(findCuts([white, ...hold(A, 10), ...hold(B, 10), white]), [11]);
});
test("a light going on or off is not a cut", () => {
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(scene(1, { light: 0.4 }), 10), ...hold(A, 10)]), []);
});
test("changing captions and slow camera moves are not cuts", () => {
  assert.deepEqual(findCuts(Array.from({ length: 30 }, (_, i) => scene(1, { caption: 1 + Math.floor(i / 3) }))), []);
  assert.deepEqual(findCuts(Array.from({ length: 30 }, (_, i) => scene(1, { move: i * 3 }))), []);
});
test("a fast camera move is not a cut, because the closer pictures show the way", () => {
  const frames = Array.from({ length: 12 }, (_, i) => scene(1, { move: i * 12 }));
  const closer = Object.fromEntries(frames.map((_, i) => [i, [scene(1, { move: i * 12 - 8 }), scene(1, { move: i * 12 - 4 })]]));
  assert.ok(changed(frames[0], frames[1]) > 0.35, "the test picture has to look like a cut at first");
  assert.deepEqual(findCuts(frames, closer), []);
});
test("a fade of a third of a second is one cut", () => {
  const cuts = findCuts([...hold(A, 10), ...[1 / 3, 2 / 3].map((s) => blend(A, B, s)), ...hold(B, 10)]);
  assert.equal(cuts.length, 1);
  assert.ok(cuts[0] >= 10 && cuts[0] <= 12, String(cuts));
});
// Shots in which the camera drifts, as in a real video.
const drifting = (n, from) => Array.from({ length: 10 }, (_, i) => scene(n, { move: (from + i) * 3 }));
// The top of one picture over the bottom of another.
const over = (top, bottom) => top.map((v, i) => (i < WIDE * (TALL / 2) * 4 ? v : bottom[i]));

test("something that covers half the picture but brings no new colours is not a cut", () => {
  const upsideDown = paint((x, y) => A.slice(((TALL / 2 - 1 - y) * WIDE + x) * 4).subarray(0, 3));
  const inset = over(upsideDown, A);
  assert.ok(changed(A, inset) > 0.35, "the test picture has to look like a cut at first");
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(inset, 10)]), []);
});
test("a cut that changes half the picture is found when it brings new colours", () => {
  const night = scene(7).map((v, i) => (i % 4 === 2 ? 40 + v * 0.3 : i % 4 === 3 ? v : v * 0.2));
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(over(night, A), 10)]), [10]);
});
test("a cut that falls on two steps, with a half-way picture between, is found", () => {
  const frames = [...drifting(1, 0), ...drifting(2, 10)];
  const half = over(frames[10], frames[9]);
  assert.ok(Math.min(changed(frames[9], half), changed(half, frames[10])) > 0.35, "both steps have to be big");
  assert.deepEqual(findCuts(frames, { 10: [frames[9], half] }), [10]);
});
test("a light that comes on in two steps is not a cut", () => {
  const frames = [...hold(scene(1, { light: 0.3 }), 10), ...hold(A, 10)], half = scene(1, { light: 0.6 });
  assert.ok(Math.min(changed(frames[9], half), changed(half, frames[10])) > 0.35, "both steps have to be big");
  assert.deepEqual(findCuts(frames, { 10: [frames[9], half] }), []);
});
// A slide or drawing: black boxes on a white background, each box given as left, top.
const drawing = (...boxes) => paint((x, y) => (boxes.some(([l, t]) => x >= l && x < l + 8 && y >= t && y < t + 10) ? [0, 0, 0] : [255, 255, 255]));
test("a new drawing on the same background is a cut", () => {
  const one = drawing([2, 4], [24, 4], [14, 26], [2, 48], [24, 48]);
  const two = drawing([14, 8], [2, 24], [26, 30], [8, 44], [20, 52]);
  assert.ok(changed(one, two) < 0.7, "the test picture has to stay mostly background");
  assert.deepEqual(findCuts([...hold(one, 10), ...hold(two, 10)]), [10]);
});
// Two shots in the same street: the same bricks above, what stands below is new. low: how many of the lower rows are new.
// aside: how far the bricks moved. The camera never stands in exactly the same place for two shots.
const street = (n, low = 32, aside = 0) => paint((x, y) => {
  if (y < 32) return (x + aside) % 6 < 2 || (y + aside) % 8 < 2 ? [40, 40, 40] : [150, 120, 100];
  return [0, 1, 2].map((c) => 32 + 0.75 * smooth(x, y, c, y < 32 + low ? n : 1));
});
test("two shots in the same place are a cut when all is still around it, but not during movement", () => {
  const [one, two] = [street(1), street(4, 32, 2)];
  assert.ok(changed(one, two) >= 0.35 && changed(one, two) < 0.6, "the test picture has to change about half");
  assert.deepEqual(findCuts([...hold(one, 10), ...hold(two, 10)]), [10]);
  const near = street(4); // something big comes close, and the wall behind it stays
  assert.deepEqual(findCuts([...hold(one, 8), street(4, 16), one, near, ...hold(near, 8)]), []);
});
// A street seen from two places. The light and the colours are the same in both, and the sky stays.
const town = (x, y) => (y < 20 ? [120, 170, 230] : smooth(x, y, 0, 3) > 128 ? [100, 70, 55] : [190, 150, 120]);
const seen = (left, { who = 0, caption = 0 } = {}) => paint((x, y) => {
  if (caption && y >= 48 && y < 54) return (x + caption * 5) % 6 < 3 ? [255, 255, 255] : [0, 0, 0];
  if (who && x >= 4 + who && x < 20 + who && y >= 24 && y < 60) return [60 + 5 * (y % 20), 130, 60];
  return town(x + left, y);
});
test("a cut to a similar shot in the same place and light is found", () => {
  const [one, two] = [seen(0), seen(14)];
  assert.ok(changed(one, two) >= 0.25 && changed(one, two) < 0.8, `the pictures have to share the sky: ${changed(one, two)}`);
  assert.deepEqual(findCuts([...hold(one, 10), ...hold(two, 10)], { 10: [one, one] }), [10]);
});
test("somebody in another pose, or a caption that pops in, is not a cut", () => {
  assert.deepEqual(findCuts([...hold(seen(0, { who: 1 }), 10), ...hold(seen(0, { who: 9 }), 10)]), []);
  assert.deepEqual(findCuts([...hold(seen(0), 10), ...hold(seen(0, { caption: 1 }), 10), ...hold(seen(0), 10)]), []);
});
// Hard moments from a boxing film, made up again: a lamp, a glove, a white flash and a flashback.
const boxer = (left) => paint((x, y) => (x >= left && x < left + 14 && y >= 6 ? [190 + (y % 9) * 4, 60, 50] : town(x, y)));
test("a lamp that goes on or off over half of a room is not a cut", () => {
  const dark = scene(5).map((v, i) => (i % 4 === 3 || ((i >> 2) % WIDE) < 20 ? v : v * [0.8, 0.4, 0.2][i % 4]));
  assert.ok(changed(scene(5), dark) > 0.35, "the test picture has to look like a cut at first");
  assert.deepEqual(findCuts([...hold(scene(5), 10), ...hold(dark, 10)]), []);
  assert.deepEqual(findCuts([...hold(dark, 10), ...hold(scene(5), 10)]), []);
});
test("a glove that leaves the picture is not a cut, because the room behind it stays", () => {
  const glove = paint((x, y) => (x < 20 && y < 50 ? [190 + (y % 9) * 4, 60, 50] : town(x, y)));
  assert.ok(changed(glove, seen(0)) > 0.35, "the test picture has to look like a cut at first");
  assert.deepEqual(findCuts([...hold(glove, 10), ...hold(seen(0), 10)]), []);
});
test("a white flash on a punch is not a cut, even when somebody moved behind it", () => {
  for (const flash of [[white], [white, white]]) assert.deepEqual(findCuts([...hold(boxer(4), 10), ...flash, ...hold(boxer(18), 10)]), []);
  assert.deepEqual(findCuts([...hold(boxer(4), 10), white, ...hold(B, 10)]), [10]);
});
test("a new drawing on white paper is a cut, not a white flash", () => {
  const light = drawing([4, 8], [20, 8]), dark = drawing([10, 30], [18, 30], [10, 40], [18, 40], [22, 50]);
  assert.deepEqual(findCuts([...hold(light, 10), ...hold(dark, 10)]), [10]);
});
test("a flashback of two tenths of a second is two cuts, but one odd picture is none", () => {
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(B, 2), ...hold(A, 10)]), [10, 12]);
  assert.deepEqual(findCuts([...hold(A, 10), B, ...hold(A, 10)]), []);
  assert.deepEqual(findCuts([...hold(A, 10), ...hold(white, 2), ...hold(A, 10)]), []);
});
// 0.7 seconds of real pictures around moments in our own Reels, read by eye from the film (tests/reels.bin.gz).
const REELS = (() => {
  const file = gunzipSync(readFileSync(new URL("reels.bin.gz", import.meta.url))), start = file.indexOf("\n") + 1, size = WIDE * TALL * 3;
  return JSON.parse(file.subarray(0, start)).map((clip, n) => {
    const now = new Uint8Array(size), pictures = [];
    for (let i = 0; i < 22; i++) {
      const from = start + (n * 22 + i) * size;
      for (let k = 0; k < size; k++) now[k] = i ? now[k] + file[from + k] : file[from + k];
      pictures.push(paint((x, y) => now.subarray((y * WIDE + x) * 3, (y * WIDE + x) * 3 + 3)));
    }
    const closer = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [i + 1, [pictures[3 * i + 1], pictures[3 * i + 2]]]));
    return { ...clip, cuts: findCuts(pictures.filter((_, i) => i % 3 === 0), closer) };
  });
})();
for (const { film, second, cut, cuts } of REELS) test(`real Reel "${film}" at ${second} s: ${cut ? "a cut between two similar shots" : "the same shot goes on, no cut"}`, () => {
  assert.equal(cuts.some((at) => Math.abs(at - 4) <= 1), cut, String(cuts)); // some clips hold the next real cut too
});
test("the five numbers", () => {
  assert.deepEqual(features({ seconds: 20, cuts: [2, 5.5, 13] }), { length: 20, gap: 5, first_change: 2, longest_still: 7.5, opening_cuts: 1 });
  assert.deepEqual(features({ seconds: 31.4, cuts: [] }), { length: 31.4, gap: 31.4, first_change: 31.4, longest_still: 31.4, opening_cuts: 0 });
  assert.equal(features({ seconds: 9, cuts: [0.5, 3, 3.1] }).opening_cuts, 2); // a cut at exactly 3 seconds counts
});
test("the library numbers come from measured videos only, with the page's own sums", () => {
  const { videos, stats, tests } = L.measured, all = new Map(L.videos.map((v) => [v.id, v]));
  for (const [id, { seconds, cuts }] of Object.entries(videos)) {
    assert.ok(all.has(id) && Math.abs(seconds - all.get(id).length) <= 1.5, `${id} ${seconds}`);
    assert.ok(cuts.every((c, i) => c > (cuts[i - 1] ?? 0) && c < seconds), id);
  }
  const middle = (n) => { n.sort((a, b) => a - b); return (n[(n.length - 1) >> 1] + n[n.length >> 1]) / 2; };
  let count = 0;
  for (const genre of ["story", "business", "explainer"]) for (const f of ["gap", "first_change", "longest_still", "length", "opening_cuts"]) {
    const of = (...types) => L.videos.filter((v) => v.genre === genre && types.includes(v.type) && videos[v.id]).map((v) => features(videos[v.id])[f]);
    const hits = of("breakout"), others = of("normal", "flop"), s = stats[genre][f];
    if (hits.length < 3 || others.length < 3) { assert.equal(s, null); continue; }
    count++;
    assert.deepEqual([s.n_hits, s.n_others], [hits.length, others.length]);
    assert.ok(Math.abs(s.hits - middle(hits)) < 0.006 && Math.abs(s.others - middle(others)) < 0.006, `${genre} ${f}`);
    assert.ok(s.luck > 0 && s.luck <= 1);
  }
  const rows = (id) => Object.fromEntries(globalThis.SIGNALS.rows(videos[id]).map((r) => [r.key, r.value]));
  for (const genre of ["story", "business", "explainer"]) for (const [f, s] of Object.entries(L.measured.signals[genre])) {
    const of = (...types) => L.videos.filter((v) => v.genre === genre && types.includes(v.type) && videos[v.id]).map((v) => rows(v.id)[f]).filter((n) => n !== null);
    const hits = of("breakout"), others = of("normal", "flop");
    if (hits.length < 3 || others.length < 3) { assert.equal(s, null, `${genre} ${f}`); continue; }
    count++;
    assert.deepEqual([s.n_hits, s.n_others], [hits.length, others.length], `${genre} ${f}`);
    assert.ok(Math.abs(s.hits - middle(hits)) < 0.006 && Math.abs(s.others - middle(others)) < 0.006, `${genre} ${f}`);
  }
  assert.equal(tests, count);
});
