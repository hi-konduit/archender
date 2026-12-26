import test from "node:test";
import assert from "node:assert/strict";
for (const f of ["library", "engine", "measure", "check", "report"]) await import(`../site/${f}.js`);
const { diagnose, versus } = globalThis.REPORT, L = globalThis.LIBRARY, E = globalThis.ENGINE;

// A made-up set of measurements for the real videos, with one genre of story videos:
// 5 breakouts, 10 others, and 5 famous creators who must be left out.
// Breakouts: 3 cuts in the opening (0.5, 1.0, 2.0), first cut 0.5, gap 20 / 5 = 4, longest shot 10 (2 to 12).
// Others: 1 cut at 3.0 (counts for the opening), first cut 3, gap 20 / 2 = 10, longest shot 17 (3 to 20).
// Famous (taken by every part of the pool if not left out): 5 opening cuts, first cut 0.1, gap 3.3, longest shot 19.5.
const story = (type) => (type === "breakout" ? { seconds: 20, cuts: [0.5, 1.0, 2.0, 12] } : { seconds: 20, cuts: [3.0] });
const famous = { seconds: 20, cuts: [0.1, 0.2, 0.3, 0.4, 0.5] };
const stat = (hits, others, luck) => ({ hits, others, n_hits: 5, n_others: 10, luck });
const made = (luck = 0.3) => ({ ...L, measured: { tests: 12,
  videos: Object.fromEntries(L.videos.map((v) => [v.id, v.genre !== "story" ? story(v.type) : v.type === "famous" ? famous : story(v.type)])),
  stats: { story: { gap: stat(4, 10, luck), first_change: stat(0.5, 3, luck), longest_still: stat(10, 17, luck), opening_cuts: stat(3, 1, 0.5), length: null } } } });

// Mine: cuts at 1.2 and 2.9, so 2 cuts in the opening, rate 0.7, gap 44.3 / 3 = 14.77 -> 14.8, longest shot 2.9 to 44.3 = 41.4.
const mine = { seconds: 44.3, cuts: [1.2, 2.9] };
const part = (d, key) => [...d.hook.parts, ...d.pacing.parts].find((p) => p.key === key);
const rankIn = (d, key) => part(d, key).rank;
const rowOf = (v, key) => v.rows.find((r) => r.key === key);

test("ranks and scores are worked out by hand, ties count half", () => {
  const d = diagnose(mine, "story", made());
  // opening_cuts 2: the 10 others have 1, so they are slower: 10 of 15 = 67. first_change 1.2: the 10 others wait until 3: 67.
  assert.equal(rankIn(d, "opening_cuts"), 67);
  assert.equal(rankIn(d, "first_change"), 67);
  assert.equal(d.hook.score, 67);
  // gap 14.8 and longest shot 41.4: nobody is slower.
  assert.equal(rankIn(d, "gap"), 0);
  assert.equal(rankIn(d, "longest_still"), 0);
  assert.equal(d.pacing.score, 0);
  assert.equal(d.pool, 15);
  assert.equal(d.hits, 5);
  assert.equal(d.others, 10);
});

test("ties count half", () => {
  // The same as the 10 others: nobody is slower, 10 are the same: 5 of 15 = 33.
  const same = diagnose({ seconds: 20, cuts: [3.0] }, "story", made());
  assert.deepEqual([rankIn(same, "opening_cuts"), rankIn(same, "first_change"), same.hook.score], [33, 33, 33]);
  // One opening cut like the others (33), but as early as the 5 breakouts: 10 slower and 5 the same is 12.5 of 15 = 83. The middle is 58.
  const tie = diagnose({ seconds: 20, cuts: [0.5, 12] }, "story", made());
  assert.deepEqual([rankIn(tie, "opening_cuts"), rankIn(tie, "first_change"), tie.hook.score], [33, 83, 58]);
  // The same as the breakouts in everything.
  const fast = diagnose({ seconds: 20, cuts: [0.5, 1.0, 2.0, 12] }, "story", made());
  assert.deepEqual([fast.hook.score, fast.pacing.score], [83, 83]);
});

test("parts carry the labels, the middles and the luck", () => {
  const d = diagnose(mine, "story", made()), first = part(d, "first_change");
  assert.equal(first.label, "First cut");
  assert.equal(first.value, 1.2);
  assert.equal(first.show, "1.2 seconds");
  assert.equal(first.hits, 0.5);
  assert.equal(first.others, 3);
  assert.equal(first.showHits, "0.5 seconds");
  assert.equal(first.showOthers, "3 seconds");
  assert.equal(first.luck, 0.3);
  assert.equal(part(d, "opening_cuts").label, "Cuts in the first 3 seconds");
  assert.equal(part(d, "opening_cuts").show, "2 cuts");
  assert.equal(part(d, "opening_cuts").showHits, "3 cuts");
  assert.equal(part(d, "opening_cuts").showOthers, "1 cut");
  assert.equal(part(d, "gap").label, "New shot every");
  assert.equal(part(d, "gap").show, "14.8 seconds");
  assert.equal(part(d, "longest_still").label, "Longest shot");
  assert.equal(part(d, "longest_still").show, "41.4 seconds");
  assert.deepEqual(d.hook.parts.map((p) => p.key), ["opening_cuts", "first_change"]);
  assert.deepEqual(d.pacing.parts.map((p) => p.key), ["gap", "longest_still"]);
  // No luck for a part gives null.
  const lib = made(); delete lib.measured.stats.story.first_change;
  assert.equal(part(diagnose(mine, "story", lib), "first_change").luck, null);
});

test("famous creators are left out of the pool", () => {
  const d = diagnose(mine, "story", made()), lib = made();
  // The 5 famous story videos have the fastest numbers of all. If they were in the pool, the ranks would change.
  for (const v of L.videos.filter((v) => v.genre === "story" && v.type === "famous")) lib.measured.videos[v.id] = { seconds: 10, cuts: [0.1, 0.2, 0.3, 0.4] };
  const again = diagnose(mine, "story", lib);
  assert.equal(again.pool, 15);
  assert.deepEqual(again.hook, d.hook);
  assert.deepEqual(again.pacing, d.pacing);
  assert.equal(part(again, "first_change").others, 3);
});

test("a video without cuts shows No cuts, rate 0, one shot, and still gets a rank", () => {
  const d = diagnose({ seconds: 12, cuts: [] }, "story", made());
  const first = part(d, "first_change");
  assert.equal(d.shots.length, 1);
  assert.deepEqual(d.shots, [{ from: 0, to: 12, seconds: 12, opening: true, longest: true }]);
  assert.equal(first.show, "No cuts");
  assert.equal(first.value, 12);
  // Nobody has fewer opening cuts than 0, or a later first cut than 12 seconds.
  assert.equal(part(d, "opening_cuts").show, "0 cuts");
  assert.equal(part(d, "opening_cuts").rank, 0);
  assert.equal(first.rank, 0);
  assert.equal(d.hook.score, 0);
  assert.equal(d.opening.rate, 0);
  assert.equal(d.opening.cuts, 0);
  assert.equal(d.opening.seconds, 3);
  // gap 12: nobody is slower, 0. Longest shot 12: the 10 others hold one for 17 seconds, 67. The middle is 33.5, rounded up.
  assert.equal(part(d, "gap").show, "12 seconds");
  assert.equal(d.pacing.score, 34);
});

test("a cut at exactly 3.0 is in the opening; 3.1 is not", () => {
  const at = diagnose({ seconds: 10, cuts: [3.0] }, "story", made()), after = diagnose({ seconds: 10, cuts: [3.1] }, "story", made());
  assert.equal(at.opening.cuts, 1);
  assert.equal(after.opening.cuts, 0);
  assert.equal(part(at, "opening_cuts").show, "1 cut");
  // The cut at 3.0 starts a shot at 3.0, so that shot is not in the opening; the shot before it starts at 0.
  assert.deepEqual(at.shots, [{ from: 0, to: 3, seconds: 3, opening: true, longest: false }, { from: 3, to: 10, seconds: 7, opening: false, longest: true }]);
  assert.deepEqual(after.shots, [{ from: 0, to: 3.1, seconds: 3.1, opening: true, longest: false }, { from: 3.1, to: 10, seconds: 6.9, opening: false, longest: true }]);
});

test("a video shorter than 3 seconds is compared with its own length", () => {
  const d = diagnose({ seconds: 2, cuts: [0.5, 1.5] }, "story", made());
  assert.equal(d.opening.seconds, 2);
  assert.equal(d.opening.cuts, 2);
  assert.equal(d.opening.rate, 1);
  assert.equal(part(d, "opening_cuts").show, "2 cuts");
  // gap 2 / 3 = 0.7 (one decimal): all 15 are slower. Longest shot 1: all 15 are slower.
  assert.equal(part(d, "gap").show, "0.7 seconds");
  assert.equal(d.pacing.score, 100);
});

test("shot lengths are rounded to one decimal, never a long float", () => {
  const d = diagnose({ seconds: 1, cuts: [0.1, 0.2, 0.3] }, "story", made());
  for (const s of d.shots) assert.equal(s.seconds, Math.round((s.to - s.from) * 10) / 10);
  // 0.3 seconds is written 0.3, not 0.30000000000000004.
  assert.equal(JSON.stringify(d).includes("0000000"), false);
  // 0.9 s with 3 cuts: rate 3.3, gap 0.9 / 4 = 0.2 (rounded).
  const r = diagnose({ seconds: 0.9, cuts: [0.1, 0.2, 0.3] }, "story", made());
  assert.equal(r.opening.rate, 3.3);
  assert.equal(part(r, "gap").show, "0.2 seconds");
});

test("missing measurements give null", () => {
  const { measured, ...bare } = L;
  for (const lib of [bare, { ...L, measured: {} }, { ...L, measured: { videos: {}, stats: {} } }, { ...L, measured: { videos: {}, stats: {}, tests: 0 } }]) {
    assert.equal(diagnose(mine, "story", lib), null);
  }
  // No breakouts, or no others, also give null.
  const lib = made();
  for (const v of L.videos.filter((v) => v.genre === "story" && v.type === "breakout")) delete lib.measured.videos[v.id];
  assert.equal(diagnose(mine, "story", lib), null);
  const lib2 = made();
  for (const v of L.videos.filter((v) => v.genre === "story" && (v.type === "normal" || v.type === "flop"))) delete lib2.measured.videos[v.id];
  assert.equal(diagnose(mine, "story", lib2), null);
});

test("only the first longest shot is marked, and shots add up to the length", () => {
  const d = diagnose({ seconds: 10, cuts: [4, 7] }, "story", made());
  // Shots: 0-4 (4 s), 4-7 (3 s), 7-10 (3 s).
  assert.deepEqual(d.shots, [
    { from: 0, to: 4, seconds: 4, opening: true, longest: true },
    { from: 4, to: 7, seconds: 3, opening: false, longest: false },
    { from: 7, to: 10, seconds: 3, opening: false, longest: false },
  ]);
  // 0-4 and 8-12 are both 4 s: only 0-4 is marked.
  const tie = diagnose({ seconds: 12, cuts: [4, 6, 8] }, "story", made());
  assert.deepEqual(tie.shots.map((s) => s.longest), [true, false, false, false]);
  for (const v of [mine, { seconds: 10, cuts: [4, 7] }, { seconds: 7, cuts: [] }, { seconds: 10, cuts: [1, 3, 5] }]) {
    const shots = diagnose(v, "story", made()).shots, sum = shots.reduce((t, s) => t + s.seconds, 0);
    assert.ok(Math.abs(sum - v.seconds) < 1e-9, `${sum} vs ${v.seconds}`);
    assert.equal(shots[0].from, 0);
    assert.equal(shots.at(-1).to, v.seconds);
    assert.ok(shots.every((s) => s.seconds === Math.round((s.to - s.from) * 10) / 10));
    assert.equal(shots.filter((s) => s.longest).length, 1);
    assert.equal(shots.filter((s) => s.opening).length, shots.filter((s) => s.from < 3).length);
  }
});

test("meaning says a score is speed, not quality, and whether breakouts differ", () => {
  const none = diagnose(mine, "story", made(0.3));
  assert.deepEqual(none.separates, []);
  assert.match(none.meaning, /how fast/); assert.match(none.meaning, /does not say how good/);
  assert.match(none.meaning, /do not separate the breakouts from the others/);
  assert.match(none.meaning, /views/);
  // Luck below ENGINE.LINE names the part and calls it a weak hint. opening_cuts keeps its own luck of 0.5, so it is not named.
  const all = made(0.01);
  const some = diagnose(mine, "story", all);
  assert.deepEqual(some.separates, ["first_change", "gap", "longest_still"]);
  assert.match(some.meaning, /“First cut” and “New shot every” and “Longest shot”/);
  assert.match(some.meaning, /weak hint/);
  const one = made(0.3); one.measured.stats.story.opening_cuts.luck = 0.4; one.measured.stats.story.gap.luck = E.LINE - 0.001;
  const named = diagnose(mine, "story", one);
  assert.deepEqual(named.separates, ["gap"]);
  assert.match(named.meaning, /“New shot every”/);
  assert.match(named.meaning, /weak hint/);
  // Exactly ENGINE.LINE is not below the line.
  assert.deepEqual(diagnose(mine, "story", made(E.LINE)).separates, []);
  for (const d of [none, some, named]) assert.ok(!/undefined|null|NaN|Infinity|better|worse|should|try/.test(d.meaning), d.meaning);
});

test("versus rows show both sides, faster is a, b, same or null", () => {
  // Mine: 3 cuts in 10 s, opening 2 cuts, first cut 1, gap 2.5, longest shot 6 (4 to 10).
  // Theirs: 5 cuts in 20 s, opening 2 cuts, first cut 1, gap 3.3, longest shot 12 (8 to 20).
  const v = versus({ name: "Mine", seconds: 10, cuts: [1, 2, 4] }, { name: "Theirs", seconds: 20, cuts: [1, 2, 4, 6, 8] }, "story", made());
  assert.equal(v.genre, "story");
  assert.equal(v.a.name, "Mine");
  assert.equal(v.b.name, "Theirs");
  assert.equal(v.a.diagnosis.genre, "story");
  assert.equal(v.b.diagnosis.genre, "story");
  assert.deepEqual(v.rows.map((r) => r.key), ["hook", "pacing", "opening_cuts", "first_change", "gap", "longest_still", "cuts", "length"]);
  assert.equal(rowOf(v, "hook").label, "Hook score");
  assert.equal(rowOf(v, "pacing").label, "Pacing score");
  assert.equal(rowOf(v, "opening_cuts").a, "2 cuts");
  assert.equal(rowOf(v, "opening_cuts").b, "2 cuts");
  assert.equal(rowOf(v, "opening_cuts").faster, "same");
  assert.equal(rowOf(v, "first_change").faster, "same");
  assert.equal(rowOf(v, "gap").a, "2.5 seconds");
  assert.equal(rowOf(v, "gap").b, "3.3 seconds");
  assert.equal(rowOf(v, "gap").faster, "a");
  assert.equal(rowOf(v, "longest_still").faster, "a");
  // A longer video has more cuts without being faster, so these two rows name nobody.
  assert.equal(rowOf(v, "cuts").faster, null);
  assert.equal(rowOf(v, "cuts").a, "3 cuts");
  assert.equal(rowOf(v, "cuts").label, "Number of cuts");
  assert.equal(rowOf(v, "length").faster, null);
  assert.equal(rowOf(v, "length").b, "20 seconds");
  assert.equal(rowOf(v, "length").label, "Length");
  assert.equal(rowOf(v, "hook").faster, "same");
  // first cut 4 vs 1: less is faster, so b.
  const back = versus({ name: "Mine", seconds: 10, cuts: [4] }, { name: "Theirs", seconds: 10, cuts: [1] }, "story", made());
  assert.equal(rowOf(back, "first_change").faster, "b");
  // gap 2.25 (9 / 4) vs 1.8 (9 / 5): less is faster, so b.
  const gap = versus({ name: "Mine", seconds: 9, cuts: [2, 4, 6] }, { name: "Theirs", seconds: 9, cuts: [1, 3, 5, 7] }, "story", made());
  assert.equal(rowOf(gap, "gap").faster, "b");
  // opening_cuts: more is faster, so b with 2 beats a with 0. longest_still: a 5 (5 to 10), b 8 (2 to 10): a is faster.
  const more = versus({ name: "Mine", seconds: 10, cuts: [5] }, { name: "Theirs", seconds: 10, cuts: [1, 2] }, "story", made());
  assert.equal(rowOf(more, "opening_cuts").faster, "b");
  assert.equal(rowOf(more, "longest_still").faster, "a");
  // Higher score is faster: back.b has 1 opening cut (rank 33) and first cut 1 (rank 67) -> hook 50.
  assert.equal(rowOf(back, "hook").b, "50 out of 100");
  assert.equal(rowOf(back, "hook").faster, "b");
  const twin = versus({ name: "Mine", seconds: 10, cuts: [3, 6, 9] }, { name: "Theirs", seconds: 10, cuts: [3, 6, 9] }, "story", made());
  assert.deepEqual(twin.rows.map((r) => r.faster), ["same", "same", "same", "same", "same", "same", null, null]);
});

test("versus claims name both videos in quotes and give no advice", () => {
  const v = versus({ name: "My film", seconds: 10, cuts: [1, 2, 4] }, { name: "Their film", seconds: 20, cuts: [1, 2, 4, 6, 8] }, "story", made());
  assert.ok(v.claims.length >= 2 && v.claims.length <= 4);
  for (const c of v.claims) {
    assert.equal(c.mark, "proven");
    assert.ok(c.text.includes("“My film”") && c.text.includes("“Their film”"), c.text);
    assert.ok(!/undefined|null|NaN|Infinity|better|worse|should|try|consider|might|add |more cuts|fewer/i.test(c.text), c.text);
  }
  const all = v.claims.map((c) => c.text).join(" ");
  assert.match(all, /“My film” has 3 cuts in 10 seconds\. “Their film” has 5 cuts in 20 seconds\./);
  assert.match(all, /“My film” shows a new shot about every 2\.5 seconds\. For “Their film” it is every 3\.3 seconds\./);
  assert.match(all, /“My film” has its first cut at 1 second, and “Their film” has its first cut at 1 second\./);
  assert.match(all, /the hook score is 67 out of 100 for “My film” and 67 out of 100 for “Their film”\./);
  assert.ok(!/1 seconds/.test(all));
});

test("rhythm counts cuts in steps of 5 seconds, a cut on a border goes to the later step", () => {
  const v = versus({ name: "A", seconds: 15, cuts: [4.9, 5.0, 5.1, 10] }, { name: "B", seconds: 7, cuts: [] }, "story", made());
  assert.equal(v.rhythm.step, 5);
  // A: 4.9 -> step 0; 5.0 and 5.1 -> step 1; 10 -> step 2. B: 7 s -> 2 steps, no cuts.
  assert.deepEqual(v.rhythm.a, [1, 2, 1]);
  assert.deepEqual(v.rhythm.b, [0, 0]);
  // A is 10 s (2 steps) and its cut at 5.0 is on the border: it goes to the second step.
  const edge = versus({ name: "A", seconds: 10, cuts: [5] }, { name: "B", seconds: 5.1, cuts: [] }, "story", made());
  assert.deepEqual(edge.rhythm.a, [0, 1]);
  assert.deepEqual(edge.rhythm.b, [0, 0]);
  // Exactly 5.0 s is one step, and 4.9 is in it.
  const last = versus({ name: "A", seconds: 5, cuts: [4.9] }, { name: "B", seconds: 10, cuts: [] }, "story", made());
  assert.deepEqual(last.rhythm.a, [1]);
  // A cut at 0 and a video shorter than 5 s.
  const zero = versus({ name: "A", seconds: 0.5, cuts: [] }, { name: "B", seconds: 10, cuts: [0] }, "story", made());
  assert.deepEqual(zero.rhythm.a, [0]);
  assert.deepEqual(zero.rhythm.b, [1, 0]);
});

test("versus without measurements leaves out the two score rows", () => {
  const { measured, ...bare } = L;
  const v = versus({ name: "A", seconds: 10, cuts: [1, 2] }, { name: "B", seconds: 10, cuts: [1] }, "story", bare);
  assert.equal(v.a.diagnosis, null);
  assert.equal(v.b.diagnosis, null);
  assert.deepEqual(v.rows.map((r) => r.key), ["opening_cuts", "first_change", "gap", "longest_still", "cuts", "length"]);
  assert.ok(v.claims.length >= 2 && v.claims.length <= 4);
  assert.ok(!v.claims.some((c) => /score/.test(c.text)));
  for (const c of v.claims) assert.ok(c.text.includes("“A”") && c.text.includes("“B”") && !/undefined|null|NaN/.test(c.text), c.text);
  // A video without cuts in versus shows No cuts.
  const no = versus({ name: "A", seconds: 10, cuts: [] }, { name: "B", seconds: 10, cuts: [2] }, "story", bare);
  assert.equal(rowOf(no, "first_change").a, "No cuts");
  assert.match(no.claims.map((c) => c.text).join(" "), /“A” has no cuts, and “B” has its first cut at 2 seconds\./);
  assert.equal(rowOf(no, "first_change").b, "2 seconds");
  assert.equal(rowOf(no, "first_change").faster, "b");
});

test("the real measurements give scores from 0 to 100 in all three genres", { skip: !L.measured && "site/library.js has no measurements yet" }, () => {
  const sample = [
    { seconds: 44.3, cuts: [1.2, 2.9] },
    { seconds: 12, cuts: [] },
    { seconds: 30, cuts: [0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 9, 15, 22, 28] },
    { seconds: 2, cuts: [0.5] },
    { seconds: 150, cuts: [5, 10, 20, 40, 80] },
  ];
  const bad = /undefined|null|NaN|Infinity/;
  for (const g of Object.keys(E.GENRES)) {
    for (const v of sample) {
      const d = diagnose(v, g, L);
      assert.ok(d, g);
      for (const s of [d.hook.score, d.pacing.score]) assert.ok(Number.isInteger(s) && s >= 0 && s <= 100, `${g} ${s}`);
      for (const p of [...d.hook.parts, ...d.pacing.parts]) {
        assert.ok(Number.isInteger(p.rank) && p.rank >= 0 && p.rank <= 100, `${g} ${p.key} ${p.rank}`);
        for (const text of [p.show, p.showHits, p.showOthers]) assert.ok(typeof text === "string" && text.length > 0 && !bad.test(text), text);
        assert.ok(p.luck === null || (typeof p.luck === "number" && p.luck >= 0 && p.luck <= 1), `${g} ${p.key} luck`);
      }
      assert.ok(!bad.test(JSON.stringify(d)), `${g} ${JSON.stringify(v)}`);
      assert.ok(!bad.test(d.meaning) && /how fast/.test(d.meaning) && /does not say how good/.test(d.meaning));
      assert.equal(d.pool, d.hits + d.others);
    }
    const vs = versus({ name: "A", seconds: 30, cuts: [1, 2, 3, 6, 9] }, { name: "B", seconds: 60, cuts: [4, 8] }, g, L);
    assert.ok(!bad.test(JSON.stringify({ ...vs, rows: vs.rows.map(({ faster, ...rest }) => rest) })), g); // faster is null where speed does not apply
    assert.equal(vs.rows.length, 8);
  }
  // In story, no part is below the line, so nothing separates breakouts from the others.
  assert.deepEqual(diagnose(sample[0], "story", L).separates, []);
  assert.match(diagnose(sample[0], "story", L).meaning, /do not separate the breakouts from the others/);
});
