// How soft the picture is: made-up pictures with a known blur, and the measured pictures of a real film, once as posted and once with more blur.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
await import("../site/focus.js");
const { FOCUS } = globalThis;

const W = 540, H = 960, PIECES = 18 * 32;
// Boxes of different sizes and greys, blurred along x and y by the given number of pixels (three box blurs are nearly a gauss).
function picture(blurX = 0, blurY = 0) {
  let p = Float32Array.from({ length: W * H }, (_, i) => { const x = i % W, y = (i / W) | 0; return 60 + 130 * ((((x / 23) | 0) * 7 + ((y / 19) | 0) * 5) % 3) / 2; });
  const run = (size, next, wrap) => { const r = Math.round(size); if (!r) return; const q = new Float32Array(p.length); for (let i = 0; i < p.length; i++) { let sum = 0, n = 0; for (let k = -r; k <= r; k++) { const j = i + k * next; if (j >= 0 && j < p.length && (!wrap || ((j / W) | 0) === ((i / W) | 0))) { sum += p[j]; n++; } } q[i] = sum / n; } p = q; };
  for (let k = 0; k < 3; k++) { run(blurX, 1, true); run(blurY, W, false); }
  const rgba = new Uint8ClampedArray(W * H * 4);
  p.forEach((v, i) => { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; });
  return rgba;
}
const look = (rgba, move) => FOCUS.judge({ widths: FOCUS.look(rgba, W, H), moves: Array(PIECES).fill(move) });

test("a sharp picture has no soft background and no streaks", () => {
  assert.equal(look(picture(), 0).back, 0);
  assert.equal(look(picture(), 80).smear, 0);
});
test("a soft background is soft in every direction, so it is not motion blur", () => {
  assert.ok(look(picture(2, 2), 0).back > 0.9);
  assert.ok(look(picture(2, 2), 80).smear < 0.1);
});
test("motion blur is soft in one direction only, sideways and up and down", () => {
  assert.ok(look(picture(3, 0), 80).smear > 0.9);
  assert.ok(look(picture(0, 3), 80).smear > 0.9);
});
test("nothing is said about plain pictures, small videos or too few pictures", () => {
  const plain = new Uint8ClampedArray(W * H * 4).fill(128), one = { i: 2, widths: FOCUS.look(picture(2, 2), W, H), moves: Array(PIECES).fill(0) };
  assert.deepEqual(look(plain, 0), { back: null, smear: null });
  assert.equal(FOCUS.size(360, 640), null);
  assert.deepEqual(FOCUS.size(1080, 1920), { width: 540, height: 960 });
  assert.deepEqual(FOCUS.film([one, { ...one, i: 4 }], []), { back: null, smear: null });
  assert.deepEqual(FOCUS.film([one, { ...one, i: 4 }, { ...one, i: 6 }, { ...one, i: 8 }], [0.8]), { back: 100, smear: null });
  assert.equal(FOCUS.film([2, 4, 6].map((i) => ({ ...one, i })), [0.4]).back, null, "a picture next to a cut does not count");
});
test("a long video is looked at 300 times at most", () => {
  for (const count of [10, 600, 601, 1800]) assert.ok(count / FOCUS.step(count) <= 300 && FOCUS.step(count) >= 2, String(count));
});
test("the same real film with more blur added: both numbers go up clearly, and in nearly every picture", () => {
  const { before, after } = JSON.parse(gunzipSync(readFileSync(new URL("blur.json.gz", import.meta.url))));
  const a = FOCUS.film(before.looks, before.cuts), b = FOCUS.film(after.looks, after.cuts);
  assert.ok(b.back - a.back >= 15, JSON.stringify([a, b]));
  assert.ok(b.smear >= 1.6 * a.smear, JSON.stringify([a, b]));
  for (const key of ["back", "smear"]) {
    const pairs = before.looks.map((l, i) => [FOCUS.judge(l)[key], FOCUS.judge(after.looks[i])[key]]).filter(([x, y]) => x !== null && y !== null);
    assert.ok(pairs.length >= 15 && pairs.filter(([x, y]) => y > x).length / pairs.length >= 0.75, `${key} ${pairs.filter(([x, y]) => y > x).length} of ${pairs.length}`);
  }
});
