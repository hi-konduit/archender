// An old cut next to a new cut: when a problem is fixed, smaller, bigger or new, and when we may not say so.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const { changes, markdown, command } = await import("../diff.mjs");
const { EXPORT, CHECK, LIBRARY: L } = globalThis;
const sound = (extra = {}) => ({ lufs: -14, energy: Array(200).fill(-20), quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" }, ...extra });
const text = (from, to, low) => ({ from, to, left: 30, right: 70, ...(low ? { top: 84, bottom: 88 } : { top: 60, bottom: 64 }) });
const film = (extra = {}) => ({ name: "film.mp4", seconds: 20, cuts: [1, 2, 4, 6, 8, 10, 12, 14, 16, 18], motion: Array(200).fill(9), still: [], focus: { back: 30, smear: 10 }, safe: [text(1, 19, false)], sound: sound(), ...extra });
const result = (a, b, key) => changes(film(a), film(b)).problems.find((p) => p.key === key).result;
const row = (d, key) => d.numbers.find((r) => r.key === key);

test("covered text that is gone is fixed, and the same pair the other way round is a new problem", () => {
  const low = { name: "old.mp4", safe: [text(1, 19, true)] }, d = changes(film(low), film());
  assert.deepEqual([d.improved, d.got_worse, d.still_open], [["covered_text"], [], []]);
  assert.match(d.summary, /^1 problem fixed\./); assert.equal(d.next_fix, null);
  const back = changes(film(), film(low));
  assert.deepEqual([back.improved, back.got_worse], [[], ["covered_text"]]);
  assert.match(back.summary, /^1 new problem\./); assert.ok(back.next_fix);
});

test("dead air can be fixed, smaller, bigger, new or the same", () => {
  const gap = (...times) => ({ sound: sound({ quiet: times.map(([from, to]) => ({ from, to })) }) });
  assert.equal(result(gap([5, 8]), gap(), "dead_air"), "fixed");
  assert.equal(result(gap([5, 8]), gap([5, 6]), "dead_air"), "smaller");
  assert.equal(result(gap([5, 6]), gap([5, 6], [9, 11]), "dead_air"), "bigger");
  assert.equal(result(gap(), gap([5, 6]), "dead_air"), "new");
  assert.equal(result(gap([5, 6]), gap([5, 6.1]), "dead_air"), "same");
  assert.equal(result(gap(), gap(), "dead_air"), "none");
});

test("what can't be measured any more is never called fixed", () => {
  const gone = changes(film({ safe: [text(1, 19, true)] }), film({ safe: [] })), p = gone.problems.find((x) => x.key === "covered_text");
  assert.equal(p.result, "unknown"); assert.match(p.note, /no proof of a fix/);
  assert.deepEqual([gone.improved, gone.cannot_tell], [[], ["covered_text"]]);
  assert.doesNotMatch(gone.summary, /no real difference/);
  const mute = changes(film({ sound: sound({ quiet: [{ from: 5, to: 8 }] }) }), film({ sound: null }));
  assert.ok(mute.got_worse.includes("sound") && mute.cannot_tell.includes("dead_air") && !mute.improved.length);
});

test("small differences between two copies are no change, and no cuts is not a number", () => {
  const d = changes(film(), film({ sound: sound({ lufs: -14.2 }), focus: { back: 32, smear: 9 } }));
  assert.match(d.summary, /^We measured no real difference/);
  assert.match(row(d, "loudness").show, /about the same$/);
  assert.match(row(changes(film(), film({ sound: sound({ lufs: -20 }) })), "loudness").show, /^-6 dB, quieter$/);
  const none = changes(film(), film({ cuts: [] }));
  assert.equal(row(none, "first_change").new.value, null);
  assert.match(row(none, "pacing").show, /slower$/);
});

test("speed is faster or slower, never better, and the text has no broken words", () => {
  for (const [a, b] of [[{ cuts: [5, 12] }, {}], [{}, { cuts: [5, 12] }], [{ sound: null, safe: null, focus: null }, { sound: undefined, safe: undefined }]]) {
    const md = markdown(changes(film({ ...a, name: "a|<b>.mp4" }), film(b)));
    assert.doesNotMatch(md, /undefined|NaN|\[object|null/);
    assert.ok(md.includes("a\\|&lt;b>.mp4"));
    assert.doesNotMatch(md.replace("means faster, not better", ""), /better/);
  }
});

test("the command: saved reports, a web page, and one clear line for wrong input", async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-diff-")), files = ["old", "new"].map((n) => join(dir, `${n}.json`)), out = join(dir, "out.html");
  const run = async (args) => { const said = [], shown = [], { error, log } = console, write = process.stdout.write; console.error = (t) => said.push(t); console.log = (t) => shown.push(t); process.stdout.write = (t) => shown.push(t);
    try { return { code: await command(args), said: said.join("\n"), shown: shown.join("") }; } finally { console.error = error; console.log = log; process.stdout.write = write; } };
  try {
    files.forEach((f, i) => { const v = film({ name: i ? "new.mp4" : "old.mp4", cuts: i ? film().cuts : [5, 12] }); writeFileSync(f, EXPORT.json(EXPORT.build(CHECK.compare({ seconds: v.seconds, cuts: v.cuts }, "story", "", L), v, "2026-12-28", L))); });
    const page = await run([...files, "--html", out]);
    assert.equal(page.code, 0, page.said); assert.match(readFileSync(out, "utf8"), /old\.mp4 → new\.mp4[\s\S]*What got worse/);
    const json = await run([...files, "--json"]);
    assert.equal(JSON.parse(json.shown).numbers.find((r) => r.key === "cuts").change, 8);
    assert.match(json.shown, /You gave no kind/);
    const srt = join(dir, "said.srt"); writeFileSync(srt, "1\n00:00:00,100 --> 00:00:01,500\nOpen the door.\n\n2\n00:00:03,500 --> 00:00:05,000\nNow run.\n");
    const talk = await run([...files, "--json", "--transcript", "-", "--transcript", srt]);
    assert.deepEqual(JSON.parse(talk.shown).silences, { old: { dead_air: [], pauses: null }, new: { dead_air: [], pauses: [{ from: 1.5, to: 3.5 }], pauses_are_estimates: true } });
    assert.equal((await run([...files, ...Array(3).fill(["--transcript", srt]).flat()])).code, 1);
    for (const [args, want] of [[[], /Usage/], [[files[0]], /Usage/], [[...files, files[0]], /Usage/], [[...files, "--kind", "cooking"], /kind must be one of/], [[files[0], join(dir, "gone.mp4")], /gone\.mp4: .*can't find/], [[...files, "--nope"], /Unknown option/]]) { const r = await run(args); assert.equal(r.code, 1); assert.match(r.said, want); }
    assert.equal((await run(["--help"])).code, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the report starts with at most 3 fixes and the silent moments, and says what is not known", () => {
  const bad = { cuts: [15], safe: [text(1, 19, true)], still: [{ from: 6, to: 12 }], sound: sound({ quiet: [{ from: 5, to: 8 }], hook: { start: 0, rise: 1, at: 1, against: 0, flat: "level" } }) };
  const d = changes(film(), film({ ...bad, name: "new.mp4" })), md = markdown(d), at = (t) => { const i = md.indexOf(t); assert.ok(i > 0, t); return i; };
  assert.equal(d.next_fixes.length, 3); assert.ok(d.more_fixes > 0);
  assert.ok(d.next_fixes.every((f) => f.kind === "problem"), "measured problems come before choices");
  assert.ok(at("## Fix next in the new cut: 3 steps") < at("## Silent moments and pauses") && at("## Silent moments and pauses") < at("## What improved"));
  assert.match(md, /\| Dead air \| None \| 5 s to 8 s \|/); assert.match(md, /\| Pauses in the talking \| No transcript, so not checked \| No transcript/);
  assert.match(md, new RegExp(`${d.more_fixes} more steps?`));
  const page = EXPORT.html({ kind: "diff", diff: d, videos: [film(), film(bad)] });
  assert.ok(page.indexOf('id="next"') < page.indexOf('id="silences"') && page.indexOf('id="silences"') < page.indexOf('id="improved"'));
  assert.equal(page.match(/type="checkbox"/g).length, 3); assert.match(page, /0:05\.0 to 0:08\.0/);
  const mute = changes(film(), film({ sound: null }));
  assert.equal(mute.silences.new.dead_air, null); assert.match(markdown(mute), /\| Dead air \| None \| No sound to judge \|/);
  const { next_fixes, more_fixes, silences, ...before } = d; // a report saved by 3.5.0
  assert.match(markdown(before), /1 step, in this order/); assert.match(EXPORT.html({ kind: "diff", diff: before }), /id="next"/);
});
