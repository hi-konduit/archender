// Sound, movement, flags and reference packs, without a browser. The sounds are made here, so the right answer is known.
import test from "node:test";
import assert from "node:assert/strict";
for (const f of ["library", "engine", "focus", "safe", "measure", "sound", "hook", "signals", "check", "packs", "report", "export"]) await import(`../site/${f}.js`);
const { SOUND, SIGNALS, MEASURE, PACKS, REPORT, CHECK, EXPORT, LIBRARY: L } = globalThis;

// A 997 Hz tone. loud(t) is how high the wave goes (0 to 1) at second t.
const tone = (seconds, loud) => Float32Array.from({ length: seconds * SOUND.RATE }, (_, i) => loud(i / SOUND.RATE) * Math.sin(2 * Math.PI * 997 * i / SOUND.RATE));
const near = (a, b, by, text) => assert.ok(Math.abs(a - b) <= by, `${text ?? ""} ${a} is not near ${b}`);
const film = (over = {}) => ({ name: "a.mp4", seconds: 10, cuts: [2, 5], motion: Array(100).fill(10), still: [], sound: SOUND.analyse([tone(10, (t) => (t < 1 ? 0.02 : 0.3))], 10), ...over });

test("loudness: a full 997 Hz tone in one speaker is -3.0 LUFS, and half as loud is 6 dB less", () => {
  near(SOUND.analyse([tone(5, () => 1)], 5).lufs, -3, 0.1);
  near(SOUND.analyse([tone(5, () => 0.5)], 5).lufs, -9, 0.1);
});

test("dead air has to be longer than 0.6 seconds, and is found at its time", () => {
  const gap = (from, to) => SOUND.analyse([tone(8, (t) => (t >= from && t < to ? 0 : 0.3))], 8).quiet;
  assert.deepEqual(gap(3, 3.5), []);
  const [q, ...more] = gap(3, 4);
  assert.equal(more.length, 0);
  near(q.from, 3, 0.05); near(q.to, 4, 0.05);
  const [end] = SOUND.analyse([tone(6, () => 0.3)], 8).quiet; // the sound is shorter than the picture
  near(end.from, 6, 0.05); near(end.to, 8, 0.05);
});

test("a jump in the first 3 seconds is found, a level opening is flat, and a silent track has no loudness", () => {
  const jump = SOUND.analyse([tone(8, (t) => (t < 1 ? 0.02 : 0.3))], 8).hook;
  assert.equal(jump.flat, ""); assert.ok(jump.rise > 15); near(jump.at, 1, 0.2);
  assert.equal(SOUND.analyse([tone(8, () => 0.3)], 8).hook.flat, "still");
  assert.equal(SOUND.analyse([tone(8, (t) => (t < 3 ? 0.03 + 0.03 * (t > 1.5) : 0.5))], 8).hook.flat, "low");
  const none = SOUND.analyse([new Float32Array(8 * SOUND.RATE)], 8);
  assert.equal(none.lufs, null); assert.equal(none.hook, null);
});

test("movement counts the pixels that change, and a still part has to last over 4 seconds", () => {
  const size = MEASURE.WIDE * MEASURE.TALL, frame = (part, light = 200) => { const f = new Uint8ClampedArray(size * 4).fill(20); f.fill(light, 0, Math.round(size * part) * 4); return f; };
  assert.deepEqual(MEASURE.motion([frame(0), frame(0), frame(0.5)]).map(Math.round), [0, 0, 50]);
  const hold = (n) => [frame(0.5), ...Array(n).fill(frame(0)), frame(0.5), frame(0.9)];
  assert.deepEqual(MEASURE.stills(hold(38)), [], "3.8 seconds");
  const [s, ...more] = MEASURE.stills(hold(50));
  assert.equal(more.length, 0); near(s.from, 0.1, 0.05); near(s.to, 5.1, 0.05);
});

test("every flag has its time and a tip, in order", () => {
  const v = film({ still: [{ from: 5, to: 10 }], sound: SOUND.analyse([tone(10, (t) => (t >= 7 && t < 8 ? 0 : 0.3))], 10) });
  const flags = SIGNALS.flags(v);
  assert.deepEqual(flags.map((f) => f.kind), ["flat", "still", "dead"]);
  near(flags[2].at, 7, 0.05);
  for (const f of flags) { assert.ok(f.title && f.text && f.fix); assert.doesNotMatch(f.title + f.text + f.fix, /viral|undefined|NaN/); }
  assert.deepEqual(SIGNALS.flags(film()), []);
  assert.deepEqual(SIGNALS.flags(film({ sound: null })).map((f) => f.kind), ["mute"]);
  assert.equal(SIGNALS.report({ seconds: 5, cuts: [1] }), null, "only cuts, such as a list typed by an agent");
  const seen = (focus) => SIGNALS.rows({ ...film(), focus }).slice(-2).map((r) => r.show);
  assert.deepEqual(seen({ back: 42, smear: null }), ["42% of the still parts", "Too little to judge"]);
  assert.deepEqual([seen(null)[0], seen(undefined)[0]], ["Video too small to judge", "Not measured"]);
});

test("a pack keeps numbers only, and survives writing and reading", () => {
  const pack = PACKS.make("  Minecraft \n SMP ", [{ ...film(), focus: { back: 42, smear: null }, secret: "no" }, film({ name: "b.mp4", sound: null, focus: null })], "2026-12-26");
  assert.equal(pack.name, "Minecraft SMP");
  assert.equal(pack.videos[0].secret, undefined);
  assert.deepEqual(PACKS.read(PACKS.write(pack)), pack);
});

test("a pack needs a name and 2 to 5 videos, and a damaged file is refused", () => {
  assert.throws(() => PACKS.make(" ", [film(), film()]), /name/);
  assert.throws(() => PACKS.make("x", [film()]), /2 to 5/);
  assert.throws(() => PACKS.make("x", Array(6).fill(film())), /2 to 5/);
  const good = JSON.parse(PACKS.write(PACKS.make("x", [film(), film()])));
  const bad = (change) => { const d = structuredClone(good); change(d); return JSON.stringify(d); };
  for (const text of ["", "{", "[]", "null", bad((d) => { d.kind = "check"; }), bad((d) => { d.videos[0].cuts = [5, 2]; }), bad((d) => { d.videos[0].cuts = ["<b>"]; }),
    bad((d) => { d.videos[0].seconds = 9999; }), bad((d) => { d.videos[0].motion = [101]; }), bad((d) => { d.videos[0].focus = { back: 101, smear: 0 }; }), bad((d) => { d.videos[0].focus = {}; }), bad((d) => { d.videos[1].sound.quiet = [{ from: 4, to: 3 }]; })]) assert.throws(() => PACKS.read(text), /not an ArchEnder pack/, text.slice(0, 60));
  assert.throws(() => PACKS.read(bad((d) => { d.format = 2; })), /newer ArchEnder/);
});

test("starter packs hold real library videos with all their measured numbers", () => {
  const packs = PACKS.starters(L);
  assert.equal(packs.length, 6);
  for (const v of packs.flatMap((p) => p.videos)) {
    const { seconds, cuts, motion, still, focus, sound } = v;
    assert.deepEqual({ seconds, cuts, motion, still, focus, sound }, L.measured.videos[v.id]);
    assert.deepEqual(PACKS.video(v), { name: v.name, ...L.measured.videos[v.id] }, "a real measurement passes the check of a pack file");
  }
});

test("the pack is what a video is scored against, and nothing is a guess", () => {
  const pack = PACKS.make("Admired", [film({ cuts: [1, 2, 3, 4] }), film({ cuts: [5] })]), mine = { seconds: 10, cuts: [0.5, 1, 1.5, 2, 3, 4, 6, 8] };
  const d = REPORT.diagnose(mine, pack, L);
  assert.equal(d.hook.score, 100); assert.equal(d.pacing.score, 100); assert.equal(d.pack, "Admired");
  assert.match(d.meaning, /does not say how good it is or how many views/);
  assert.equal(REPORT.diagnose(mine, null, L), null);
  const seen = CHECK.compare(mine, pack, "", L);
  assert.ok(seen.claims.length); assert.ok(seen.claims.every((c) => c.mark === "proven"));
});

test("the report files name the pack, the sound, the movement and each flagged moment", () => {
  const v = film({ still: [{ from: 5, to: 10 }] }), pack = PACKS.make("Admired", [film(), film()]);
  const report = { kind: "check", name: "a.mp4", seconds: 10, cuts: v.cuts, genre: null, pack: pack.name, made: "2026-12-26", signals: SIGNALS.report(v, pack.videos), diagnosis: REPORT.diagnose(v, pack, L), claims: [], notes: [], examples: [] };
  const md = EXPORT.markdown(report), data = JSON.parse(EXPORT.json(report));
  assert.match(md, /Admired/); assert.match(md, /Loudness/); assert.match(md, /0:05\.0 to 0:10\.0: Nothing moves for 5 seconds/); assert.match(md, /Tip: /);
  assert.doesNotMatch(md, /undefined|NaN|\[object/);
  assert.deepEqual(data.signals.flags.map((f) => [f.kind, f.at, f.to]), [["still", 5, 10]]);
  assert.equal(data.signals.motion.length, 100); assert.equal(data.signals.sound.energy.length, 100);
  assert.match(EXPORT.markdown({ ...report, pack: undefined, diagnosis: null, alone: true }), /was not compared with others/);
});
