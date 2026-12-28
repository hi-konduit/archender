// "What to research & fix next": the plan itself, in the saved reports and over MCP.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
for (const f of ["library", "engine", "focus", "safe", "measure", "sound", "hook", "signals", "check", "packs", "report", "retention", "next", "export", "ai"]) await import(`../site/${f}.js`);
const { NEXT, REPORT, EXPORT, AI, CHECK, SIGNALS, LIBRARY: L } = globalThis;

const GOOD = { lufs: -14, energy: [], quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" } };
const BAD = { lufs: -22, energy: [], quiet: [{ from: 0, to: 0.9 }, { from: 7, to: 8.2 }], hook: { start: 0.9, rise: 3, at: 1, against: -4, flat: "low" } };
const film = (extra = {}) => ({ name: "film.mp4", seconds: 40, cuts: [6, 18, 30], motion: Array.from({ length: 400 }, (_, i) => (i === 123 ? 60 : 5)), still: [], sound: GOOD, ...extra });
const FAST = Array.from({ length: 39 }, (_, i) => i + 1);

test("measured problems come first, then the choices, and every step can be checked", () => {
  const p = NEXT.plan(film({ sound: BAD, still: [{ from: 20, to: 25 }] }), "story", L);
  assert.deepEqual(p.fixes.map((f) => f.gap), ["silence", "opening_sound", "silence", "still_picture", "hook_pacing", "pacing"]);
  p.fixes.forEach((f, i) => { assert.equal(f.priority, i + 1); assert.ok(f.title && f.fact && f.action && f.check); });
  const kinds = p.fixes.map((f) => f.kind);
  assert.deepEqual(kinds, [...kinds].sort().reverse(), "problem before choice");
  assert.deepEqual(p.fixes[2].moments, [{ from: 7, to: 8.2 }]);
  assert.ok(p.fixes[2].ask_first, "a silence can be planned, so ask");
});
test("the promised score is the score the same code gives after the change", () => {
  let seen = 0;
  for (const genre of ["story", "business", "explainer"]) for (const v of CHECK.measured(genre, L)) {
    const d = REPORT.diagnose(v, genre, L);
    for (const f of NEXT.plan({ seconds: v.seconds, cuts: v.cuts }, genre, L).fixes) {
      assert.ok(f.caution, "a slow edit is a choice, never called a mistake");
      if (!f.score) { assert.ok(d.pacing.score < 10, "only when far behind"); continue; }
      const cuts = [...v.cuts, ...f.moments.map((m) => m.from)].sort((a, b) => a - b), key = f.score.name;
      assert.equal(f.score.now, d[key].score);
      assert.equal(REPORT.diagnose({ seconds: v.seconds, cuts }, genre, L)[key].score, f.score.after);
      assert.ok(f.score.after > f.score.now);
      assert.ok(f.moments.every((m) => m.from > 0 && m.from < v.seconds));
      seen++;
    }
  }
  assert.ok(seen > 10, String(seen));
});
test("a fast video with good sound gets no invented problems", () => {
  const p = NEXT.plan(film({ cuts: FAST }), "story", L);
  assert.deepEqual(p.fixes, []);
  assert.equal(p.keep.length, 4);
  assert.equal(p.research[0].gap, "first_line");
  assert.equal(p.research[0].videos.length, 3);
});
test("research fits the gap, with real videos and their measured numbers", () => {
  const p = NEXT.plan(film({ sound: BAD }), "explainer", L), all = CHECK.measured("story", L).filter((v) => v.type === "breakout");
  for (const r of p.research) for (const v of r.videos) {
    const real = L.videos.find((x) => x.id === v.id);
    assert.deepEqual([v.title, v.creator, v.link], [real.title, real.creator, `https://www.youtube.com/shorts/${v.id}`]);
    assert.equal(v.type, "breakout");
  }
  const slow = NEXT.plan(film({ cuts: [] }), "explainer", L).research.find((r) => r.gap === "hook_pacing" || r.gap === "pacing");
  assert.equal(slow.niche.genre, "story", "the kind with the fastest cuts");
  assert.ok(slow.videos.some((v) => all.some((x) => x.id === v.id)), "one video of that kind is in the list");
});
test("sound and movement research cites what was measured in the library", () => {
  const middle = (n) => { n.sort((a, b) => a - b); return Math.round((n[(n.length - 1) >> 1] + n[n.length >> 1]) * 5) / 10; };
  const row = (id, key) => SIGNALS.rows(L.measured.videos[id]).find((r) => r.key === key);
  const still = [{ from: 20, to: 25 }];
  for (const genre of ["story", "business", "explainer"]) for (const [gap, key, unit] of [["silence", "dead_share", "%"], ["opening_sound", "sound_jump", " dB"], ["still_picture", "movement", "%"]]) {
    const r = NEXT.plan(film({ sound: BAD, still }), genre, L).research.find((x) => x.gap === gap);
    const of = (...types) => L.videos.filter((v) => v.genre === genre && types.includes(v.type) && L.measured.videos[v.id]).map((v) => row(v.id, key).value).filter((n) => n !== null);
    const hits = of("breakout"), others = of("normal", "flop");
    assert.ok(hits.length >= 3 && others.length >= 3, `${genre} ${key}`);
    assert.ok(r.numbers.includes(`Our ${hits.length} breakout`) && r.numbers.includes(`middle ${middle(hits)}${unit}`) && r.numbers.includes(`The ${others.length} normal videos and flops: middle ${middle(others)}${unit}`), r.numbers);
    assert.match(r.numbers, /(luck|do not differ)\. Yours: /);
    assert.equal(r.videos.length, 3);
    for (const v of r.videos) assert.ok(v.shows.includes(row(v.id, key).show), v.shows);
    assert.doesNotMatch(r.note + JSON.stringify(r), /no measurements|no sound or movement/);
  }
});
test("the blur is an estimate next to the library, never a step or a problem", () => {
  const p = NEXT.plan(film({ focus: { back: 100, smear: 0 } }), "story", L), [back, smear] = p.estimates;
  assert.deepEqual([back.topic, back.value, smear.topic, smear.value], ["Soft background", 100, "Motion blur", 0]);
  const judged = Object.values(L.measured.videos).filter((v) => v.focus && v.focus.back !== null);
  assert.ok(judged.length > 40 && back.text.includes(`of the ${judged.length} library videos`), back.text);
  assert.match(smear.text, /more than in 0 of/);
  assert.ok(p.fixes.every((f) => !/blur|background/i.test(f.title)));
  assert.ok(!p.not_measured.some((n) => n.topic.startsWith("Motion blur")) && p.not_measured.some((n) => n.topic === "If the blur looks good" && n.times[0] === 12.3));
  for (const [focus, words] of [[null, /too small/], [{ back: null, smear: null }, /too little/], [undefined, /^Pause/]]) {
    const q = NEXT.plan(film({ focus }), "story", L);
    assert.deepEqual(q.estimates, []);
    assert.match(q.not_measured.find((n) => n.topic.startsWith("Motion blur")).how, words);
  }
});
test("what the numbers can't see is said, with times to look at", () => {
  const p = NEXT.plan(film(), "story", L), topic = (t) => p.not_measured.find((n) => n.topic.startsWith(t));
  assert.deepEqual(topic("Motion blur").times, [12.3], "the busiest moment inside a shot");
  assert.ok(topic("Where viewers leave").times.includes(6));
  assert.ok(!topic("Sound and movement"));
  const bare = NEXT.plan({ seconds: 40, cuts: FAST }, "story", L);
  assert.match(bare.summary, /not measured/);
  assert.ok(bare.not_measured.some((n) => n.topic === "Sound and movement"));
});
test("a pack is compared on loudness and movement, and its own videos are named", () => {
  const theirs = { seconds: 20, cuts: [1, 2, 3, 5, 7, 9, 11, 13, 15, 17], motion: Array(200).fill(20), still: [], sound: GOOD };
  const pack = { name: "Mine", videos: [{ name: "one.mp4", ...theirs }, { name: "two.mp4", ...theirs, sound: { ...GOOD, lufs: -12 } }] };
  const p = NEXT.plan(film({ sound: { ...GOOD, lufs: -20 } }), pack, L), of = (g) => p.fixes.find((f) => f.gap === g);
  assert.match(of("loudness").action, /about 6 dB/);
  assert.match(of("movement").fact, /5%.*20%/);
  assert.equal(p.research.find((r) => r.gap === "pacing").from_pack[0].name, "one.mp4");
  assert.ok(NEXT.plan(film(), null, L).fixes.every((f) => f.kind === "problem"), "no comparison, no choices");
});
test("no promises, and no holes in the text", () => {
  for (const bench of ["story", "business", "explainer", null]) for (const v of [film(), film({ sound: BAD }), film({ sound: null, cuts: [] }), film({ sound: { lufs: null, energy: [], quiet: [{ from: 0, to: 40 }], hook: null } }), { seconds: 0.5, cuts: [] }, { seconds: 12, cuts: [0.4] }]) {
    const p = NEXT.plan(v, bench, L), text = NEXT.lines(p).join("\n").replace(/\[[^\]]*\]\([^)]*\).*/g, "");
    assert.doesNotMatch(text, /undefined|null|NaN|\[object|Infinity/);
    assert.doesNotMatch(text.replace(/did not test whether it gets more views|does not separate the breakouts/g, ""), /viral|guarante|more views|algorithm/i);
  }
});
test("Markdown and JSON carry the plan, and old reports without one still work", () => {
  const v = film({ sound: BAD }), next = NEXT.plan(v, "story", L);
  const r = { kind: "check", name: "a|b.mp4", seconds: 40, cuts: v.cuts, genre: "story", made: "2026-12-27", diagnosis: REPORT.diagnose(v, "story", L), signals: SIGNALS.report(v), next };
  const md = EXPORT.markdown(r);
  for (const part of ["## What to research & fix next", "### Fix", "### Research", "### Not measured"]) assert.ok(md.includes(part), part);
  assert.deepEqual(JSON.parse(EXPORT.json(r)).next, next);
  delete r.next;
  assert.ok(!("next" in JSON.parse(EXPORT.json(r))) && !EXPORT.markdown(r).includes("fix next"));
});
test("the connected AI gets the gaps in order, without the sound it can't hear", () => {
  const v = film({ sound: BAD, cuts: [6, 18, 30] }), mine = { ...CHECK.compare({ seconds: v.seconds, cuts: v.cuts }, "story", "", L), next: NEXT.plan(v, "story", L) };
  const s = AI.lookSystem(mine, L), first = s.slice(s.indexOf("LOOK AT THIS FIRST\n"), s.indexOf("VIDEOS\n", s.indexOf("LOOK AT THIS FIRST\n")));
  assert.match(first, /Change the picture sooner/);
  assert.doesNotMatch(first, /silent|sound/i);
  assert.ok(s.length < 60_000);
});

// MCP: a real run of "archender mcp".
async function mcp(...messages) {
  const p = spawn(process.execPath, [fileURLToPath(new URL("../archender.mjs", import.meta.url)), "mcp"]);
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.stdin.end(messages.map((m) => (typeof m === "string" ? m : JSON.stringify({ jsonrpc: "2.0", ...m }))).join("\n") + "\n");
  assert.equal(await new Promise((r) => p.on("close", r)), 0, err);
  return out.trim().split("\n").map((l) => JSON.parse(l));
}
const use = (id, name, args) => ({ id, method: "tools/call", params: { name, arguments: args } });
test("MCP: an agent gets the same plan as the page", async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-mcp-"));
  try {
    const v = film({ sound: BAD, still: [{ from: 20, to: 25 }], focus: { back: 40, smear: null } }), next = NEXT.plan(v, "story", L), file = join(dir, "r.json"), pack = join(dir, "p.json"), other = join(dir, "o.json");
    const saved = (extra) => EXPORT.json({ kind: "check", name: "film.mp4", seconds: 40, cuts: v.cuts, genre: "story", diagnosis: REPORT.diagnose(v, "story", L), signals: SIGNALS.report(v), next, ...extra });
    writeFileSync(file, saved()); writeFileSync(pack, saved({ genre: null, pack: "Mine", next: { ...next, summary: "From the pack." } })); writeFileSync(other, '{"secret":"abc"}');
    const got = await mcp({ id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } }, { method: "notifications/initialized" }, { id: 1, method: "tools/list" },
      use(2, "what_next", { file }), use(3, "what_next", { file: pack }), use(4, "what_next", { seconds: 40, cuts: v.cuts, kind: "story" }), use(5, "ask_library", { question: "How do I start a story?" }),
      use(6, "what_next", { file: other }), use(7, "what_next", { file: join(dir, "none") }), use(8, "what_next", { seconds: 10, cuts: [5, 3] }), use(9, "what_next", {}), use(10, "nope", {}), "not json", { id: 11, method: "ping" });
    const of = (id) => got.find((m) => m.id === id);
    assert.equal(got.length, 13, "no answer to a notification");
    assert.equal(of(0).result.protocolVersion, "2025-06-18");
    assert.deepEqual(of(1).result.tools.map((t) => t.name), ["what_next", "compare_videos", "diff_videos", "ask_library"]);
    assert.deepEqual(of(2).result.structuredContent, next);
    assert.deepEqual(JSON.parse(of(2).result.content[0].text), next);
    assert.equal(of(3).result.structuredContent.summary, "From the pack.");
    assert.deepEqual(of(4).result.structuredContent, NEXT.plan({ seconds: 40, cuts: v.cuts }, "story", L));
    assert.equal(of(5).result.structuredContent.claims[0].mark, "proven");
    for (const id of [6, 7, 8, 9]) { assert.equal(of(id).result.isError, true, String(id)); assert.doesNotMatch(of(id).result.content[0].text, /secret|abc/); }
    assert.equal(of(10).error.code, -32602);
    assert.deepEqual(of(11).result, {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("research about cuts cites the library and your own cuts", () => {
  for (const genre of ["story", "business"]) {
    const slow = film({ cuts: [6, 18, 30], still: [] }), stats = L.measured.stats[genre], found = NEXT.plan(slow, genre, L).research.filter((r) => ["pacing", "hook_pacing"].includes(r.gap));
    assert.ok(found.length > 0, genre);
    for (const r of found) {
      const s = stats[r.gap === "pacing" ? "gap" : "first_change"], tenth = (n) => Math.round(n * 10) / 10;
      assert.ok(r.numbers.includes(`middle ${tenth(s.hits)} second`) && r.numbers.includes(`flops: middle ${tenth(s.others)} second`), r.numbers);
      assert.ok(r.numbers.includes(r.gap === "pacing" ? "Yours: 10 seconds." : "Yours: 6 seconds."), r.numbers);
    }
  }
  const none = NEXT.plan(film({ cuts: [] }), "story", L).research.find((r) => r.gap === "hook_pacing");
  if (none) assert.match(none.numbers, /Yours: no cuts\./);
});
