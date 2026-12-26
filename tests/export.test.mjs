import test from "node:test";
import assert from "node:assert/strict";
await import("../site/export.js");
const { markdown, json, filename } = globalThis.EXPORT;

// One full diagnosis as report.js gives it (docs/plan-v2.md), written out by hand.
const P = (key, label, value, show, rank, hits, others, showHits, showOthers, luck) => ({ key, label, value, show, rank, hits, others, showHits, showOthers, luck });
const DIAG = {
  genre: "story", seconds: 44.3, cuts: [1.2, 2.9, 7.4, 12.1, 19.8], pool: 15, hits: 5, others: 10,
  opening: { seconds: 3, cuts: 2, rate: 0.7 },
  hook: { score: 63, parts: [
    P("opening_cuts", "Cuts in the first 3 seconds", 2, "2 cuts", 70, 2, 1.5, "2 cuts", "1.5 cuts", 0.807),
    P("first_change", "First cut", 1.2, "1.2 seconds", 55, 1, 1.85, "1 second", "1.9 seconds", 0.248),
  ] },
  pacing: { score: 41, parts: [
    P("gap", "New shot every", 7.4, "7.4 seconds", 30, 1.4, 1.4, "1.4 seconds", "1.4 seconds", 0.883),
    P("longest_still", "Longest shot", 12.1, "12.1 seconds", 52, 3.4, 3.15, "3.4 seconds", "3.2 seconds", 0.572),
  ] },
  shots: [
    { from: 0, to: 1.2, seconds: 1.2, opening: true, longest: false }, { from: 1.2, to: 2.9, seconds: 1.7, opening: true, longest: false },
    { from: 2.9, to: 7.4, seconds: 4.5, opening: false, longest: false }, { from: 7.4, to: 12.1, seconds: 4.7, opening: false, longest: false },
    { from: 12.1, to: 19.8, seconds: 7.7, opening: false, longest: true }, { from: 19.8, to: 44.3, seconds: 24.5, opening: false, longest: false },
  ],
  separates: [], meaning: "A score says how fast a video is cut next to the others in its genre. It does not say how good it is or how many views it will get. In this genre, breakouts do not differ from the others by more than luck.",
};
// Library videos carry many more fields; the report keeps only the listed ones.
const LIB = [
  { id: "QZcwFjPHT3Y", title: "In This World, Everyone Can See", creator: "ItsGuestCap", type: "breakout", times_normal: 103.86, genre: "story", views: 22295091, line: "secret", cuts: [1, 2], scenes: [[0, "x"]] },
  { id: "abc_DEF-123", title: "Biscoff cookies | viral", creator: "Natali Bullock", type: "flop", times_normal: 0.2, genre: "story", gap: 3 },
];
const CHECK = { kind: "check", name: "My film.mp4", genre: "story", line: "In this town, nobody can lie.", made: "2026-12-25", diagnosis: DIAG,
  claims: [{ mark: "proven", text: "Your video cuts to a new shot about every 7.4 seconds." }, { mark: "guess", text: "In story videos, changing the picture faster may help." }],
  notes: ["Compared with 15 of our 15 story videos: 5 breakouts and 10 normal videos or flops."], examples: LIB };

// One full versus as report.js gives it (docs/plan-v2.md), with both sides scored.
const side = (name, seconds, cuts) => ({ name, seconds, cuts, diagnosis: { ...DIAG, seconds, cuts } });
const VERSUS = { kind: "versus", made: "2026-12-25", versus: {
  genre: "story", a: side("My film.mp4", 44.3, [1.2, 2.9, 7.4, 12.1, 19.8]), b: side("In This World", 58, [0.6, 3.5, 9]),
  rows: [
    { key: "hook_score", label: "Hook score", a: "63 out of 100", b: "80 out of 100", faster: null },
    { key: "pacing_score", label: "Pacing score", a: "41 out of 100", b: "72 out of 100", faster: null },
    { key: "opening_cuts", label: "Cuts in the first 3 seconds", a: "2 cuts", b: "1 cut", faster: "a" },
    { key: "first_change", label: "First cut", a: "1.2 seconds", b: "0.6 seconds", faster: "b" },
    { key: "gap", label: "New shot every", a: "7.4 seconds", b: "19.3 seconds", faster: "a" },
    { key: "longest_still", label: "Longest shot", a: "24.5 seconds", b: "26.5 seconds", faster: "a" },
    { key: "cuts", label: "Number of cuts", a: "5", b: "3", faster: null },
    { key: "length", label: "Length", a: "44.3 seconds", b: "58 seconds", faster: null },
  ],
  rhythm: { step: 5, a: [3, 2], b: [1, 0] },
  claims: [{ mark: "proven", text: "Your video has 5 cuts and the other has 3 cuts." }, { mark: "guess", text: "The hook scores differ by 17 points. A difference this size could be luck." }],
} };

const clone = (o) => JSON.parse(JSON.stringify(o));
const bad = (md) => assert.ok(!/undefined|\bnull\b|\bNaN\b|\[object Object\]/.test(md), md);
// Every table row has the same number of unescaped pipes as its header.
function tables(md) {
  const out = [], lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("|")) continue;
    const block = [];
    while (i < lines.length && lines[i].startsWith("|")) block.push(lines[i++]);
    out.push(block);
  }
  return out;
}
const pipes = (row) => (row.replace(/\\\|/g, "").match(/\|/g) || []).length;
const rowsOk = (md) => {
  const all = tables(md);
  for (const block of all) { assert.ok(block.length >= 2, block.join("\n")); for (const row of block) assert.equal(pipes(row), pipes(block[0]), row); }
  return all.length;
};
const marks = (md) => md.replace(/\\(.)/g, "$1").replace(/&(amp|lt|gt|lbrack|rbrack|lpar);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", lbrack: "[", rbrack: "]", lpar: "(" })[n]); // what a reader sees

test("JSON parses back, says what it is, and keeps every number", () => {
  const r = JSON.parse(json(CHECK));
  assert.equal(r.app, "ArchEnder");
  assert.equal(r.format, 1);
  assert.equal(r.kind, "check");
  assert.equal(r.made, "2026-12-25");
  assert.deepEqual(r.diagnosis, DIAG);
  assert.equal(r.meaning, DIAG.meaning);
  assert.deepEqual(r.claims, CHECK.claims);
  assert.deepEqual(r.notes, CHECK.notes);
  const v = JSON.parse(json(VERSUS));
  assert.equal(v.app, "ArchEnder");
  assert.equal(v.format, 1);
  assert.equal(v.kind, "versus");
  assert.deepEqual(v.a.diagnosis, VERSUS.versus.a.diagnosis);
  assert.deepEqual(v.b.diagnosis, VERSUS.versus.b.diagnosis);
  assert.deepEqual(v.rows, VERSUS.versus.rows);
  assert.deepEqual(v.rhythm, VERSUS.versus.rhythm);
  assert.deepEqual(v.claims, VERSUS.versus.claims);
  assert.equal(v.meaning, null);
});

test("Markdown for check holds both scores, every part, every cut time and both marks", () => {
  const md = markdown(CHECK);
  bad(md);
  assert.match(md, /Hook score: 63 out of 100/);
  assert.match(md, /Pacing score: 41 out of 100/);
  for (const p of [...DIAG.hook.parts, ...DIAG.pacing.parts]) assert.ok(md.includes(p.label) && md.includes(p.show) && md.includes(p.showHits) && md.includes(p.showOthers) && md.includes(`| ${p.rank} | ${p.showHits} |`), p.key);
  assert.ok(md.includes("0:01.2, 0:02.9, 0:07.4, 0:12.1, 0:19.8"));
  assert.match(md, /\*\*Proven\*\*: Your video cuts to a new shot/);
  assert.match(md, /\*\*Guess\*\*: In story videos/);
  assert.ok(md.includes("Compared with 15 of our 15 story videos"));
  assert.ok(md.includes("[In This World, Everyone Can See](https://www.youtube.com/shorts/QZcwFjPHT3Y)"));
  assert.equal(rowsOk(md), 2);
});

test("the meaning stands right under the scores", () => {
  for (const r of [CHECK, VERSUS]) {
    const md = markdown(r);
    const at = md.indexOf("Pacing score");
    const next = md.indexOf(DIAG.meaning);
    assert.ok(next > at, "meaning comes after the scores");
    const between = md.slice(md.indexOf("\n", at), next);
    assert.ok(between.trim() === "" || r === VERSUS, `nothing between the scores and the meaning: ${between}`);
  }
});

test("Markdown for versus holds both scores, every row and both cut lists", () => {
  const md = markdown(VERSUS);
  bad(md);
  assert.match(md, /\| Hook score \| 63 out of 100 \| 80 out of 100 \|/);
  assert.match(md, /\| Pacing score \| 41 out of 100 \| 72 out of 100 \|/);
  for (const row of VERSUS.versus.rows) assert.ok(md.includes(`| ${row.label} | ${row.a} | ${row.b} |`), row.key);
  assert.ok(md.includes("0:01.2, 0:02.9, 0:07.4, 0:12.1, 0:19.8"));
  assert.ok(md.includes("0:00.6, 0:03.5, 0:09.0"));
  assert.match(md, /\*\*Proven\*\*: Your video has 5 cuts/);
  assert.match(md, /\*\*Guess\*\*: The hook scores differ/);
  assert.ok(md.includes(`A: My film.mp4: ${DIAG.meaning}`));
  assert.ok(rowsOk(md) >= 3);
});

test("no score word stands on its own in the Markdown", () => {
  // Genre names and the meaning written by report.js are not ours to check here.
  const own = (md) => md.replaceAll(DIAG.meaning, "").replace(/\b(story|small business) videos\b/g, ""); // genre names are not verdicts
  for (const r of [CHECK, VERSUS, { ...CHECK, diagnosis: null, claims: [], notes: [], examples: [] }]) {
    const md = own(markdown(r));
    assert.ok(!/\b(strong|weak|good|bad|better|worse)\b/i.test(md), md);
  }
});

test("missing diagnosis, empty cuts, claims, notes, examples and line leave no placeholders", () => {
  const md = markdown({ kind: "check", name: "clip.mp4", genre: "story", line: "", made: "2026-12-25", diagnosis: null, claims: [], notes: [], examples: [] });
  bad(md);
  assert.ok(!md.includes("out of 100"), "no scores without measurements");
  assert.match(md, /measurements of the library videos are missing/);
  assert.ok(!md.includes("First line") && !md.includes("## Cuts") && !md.includes("## What the numbers say"));
  const none = { ...CHECK, diagnosis: { ...DIAG, cuts: [] }, claims: [], examples: [], notes: [], line: undefined };
  const md2 = markdown(none);
  bad(md2);
  assert.ok(md2.includes("No cuts found."));
  const bare = markdown({ kind: "versus", made: "2026-12-25", versus: { genre: "story", a: { name: "", seconds: 0, cuts: [], diagnosis: null }, b: { name: "b", seconds: 1, cuts: [], diagnosis: null }, rows: [], claims: [] } });
  bad(bare);
  // Both sides are measured together, so with no measurements there is one honest line and no scores.
  assert.ok(!bare.includes("out of 100") && !bare.includes("## Scores") && !bare.includes("|"));
  assert.equal((bare.match(/The measurements of the library videos are missing, so there are no scores/g) || []).length, 1);
  assert.ok(bare.includes("## Cuts in A: Video A") && bare.includes("Length: 0:00.0. Cuts: 0.") && bare.includes("No cuts found."));
  const one = markdown({ ...VERSUS, versus: { ...VERSUS.versus, a: { ...VERSUS.versus.a, diagnosis: null } } });
  bad(one);
  // A score row only where the side has measurements: here only B does.
  const scoreRows = one.split("## Cuts in A")[0].split("\n").filter((x) => /^\| (Hook|Pacing) score \| [^|]*missing/i.test(x));
  assert.equal(scoreRows.length, 2);
  for (const l of scoreRows) {
    const box = [...l.matchAll(/\d+ out of 100/g)];
    assert.equal(box.length, 1, l); // one score, for B
    assert.ok(l.includes(`| ${box[0][0]} |`), l);
    assert.ok(l.indexOf("missing") < l.indexOf(box[0][0]), l); // A's cell says the measurements are missing
  }
  assert.equal((one.match(/The measurements of the library videos are missing, so there are no scores/g) || []).length, 2);
  assert.ok(!one.includes("A: My film.mp4: ") && one.includes("B: In This World: " + DIAG.meaning));
  assert.match(one, /^\| First cut \| 1.2 seconds \| 55 \| 1 second \| 1.9 seconds \| 0.248 \|$/m);
});

test("hostile names and titles can't break a row, make a link, HTML or a heading", () => {
  const evil = "a | b *bold* _it_ [x](https://evil.example) <img src=x onerror=alert(1)> `code` # Head\n\n# Big \\ back";
  const r = clone(CHECK);
  r.name = evil; r.line = evil; r.examples = [{ ...LIB[0], title: evil, creator: evil }];
  r.claims = [{ mark: "guess", text: evil }];
  const vs = { ...VERSUS, versus: { ...VERSUS.versus, a: { ...VERSUS.versus.a, name: evil }, b: { ...VERSUS.versus.b, name: evil } } };
  for (const [kind, md] of [["check", markdown(r)], ["versus", markdown(vs)]]) {
    bad(md);
    rowsOk(md);
    const seen = marks(md);
    // Every link Markdown would make: "[text](target)" with neither bracket escaped. Only ArchEnder's own video links may remain.
    const links = [...md.matchAll(/(?<!\\)\[((?:[^\]\\\n]|\\.)*)\]\(([^)\s]*)\)/g)].map((m) => m[2]);
    if (kind === "check") assert.deepEqual(links, ["https://www.youtube.com/shorts/QZcwFjPHT3Y"], links.join(" "));
    else assert.deepEqual(links, [], links.join(" "));
    // Every "<" is an entity, so no HTML tag can start.
    assert.ok(!/<[a-z!/?]/i.test(md), "no raw HTML");
    assert.ok(md.includes("&lt;img src=x onerror=alert(1)&gt;"), "HTML is shown as text");
    // Every "&" starts an entity ("&amp;" itself holds a bare one), so no entity can be formed from the text.
    assert.ok(!/&(?!(?:amp|lt|gt|lbrack|rbrack|lpar);)/.test(md));
    // No heading other than the first line, no rule, no list marker from the text.
    const headings = md.split("\n").filter((l) => /^\s*#/.test(l) && !/^\s*## /.test(l));
    assert.equal(headings.length, 1, headings.join(" / "));
    // The text is still readable once the escapes are taken off, and its pipe stays a pipe inside the cell.
    const plain = "a | b *bold* _it_ [x](https://evil.example) <img src=x onerror=alert(1)> `code` # Head # Big \\ back";
    assert.ok(seen.includes(plain) && seen.split(plain).length >= 3, "name, first line, title and creator all keep the text");
    assert.ok(!md.includes("\n# Big"), "the line break in the name is a space");
    assert.ok(!md.split("\n").some((l) => /^\s*(=+|-+)\s*$/.test(l) && r.line !== l && !/^\|( -+ \|)+$/.test(l) && !/^\| ---/.test(l)), "no horizontal rule from the text");
    assert.ok(!/(^|\n)\s*([-+*]|\d+[.)])\s/.test(md.replace(/^- [A-Za-z**]{2,14}:? /gm, "")), "no list starts from the text");
  }
});

test("normal names stay as they are", () => {
  const md = markdown(CHECK);
  assert.ok(md.startsWith("# ArchEnder report: My film.mp4\n"));
  assert.ok(md.includes("First line: In this town, nobody can lie."));
  assert.ok(markdown({ ...CHECK, name: "my-film 2.mp4" }).includes("my-film 2.mp4"));
  assert.ok(markdown({ ...CHECK, examples: [{ ...LIB[0], title: "Dogs may read your face | Science News" }] }).includes("[Dogs may read your face \\| Science News](https://www.youtube.com/shorts/QZcwFjPHT3Y)"));
});

test("file names: normal, emoji only, paths, very long, none", () => {
  assert.equal(filename("My film.mp4", "md"), "archender-my-film.md");
  assert.equal(filename("My film.mp4", "json"), "archender-my-film.json");
  assert.equal(filename("../../x.mp4", "md"), "archender-x.md");
  assert.equal(filename("../../../etc/passwd", "md"), "archender-etc-passwd.md");
  assert.equal(filename("🎬🔥.mp4", "md"), "archender-report.md");
  assert.equal(filename("", "md"), "archender-report.md");
  assert.equal(filename(undefined, "md"), "archender-report.md");
  assert.equal(filename("...", "md"), "archender-report.md");
  assert.equal(filename("Café Résumé 2.MOV", "md"), "archender-cafe-resume-2.md");
  assert.equal(filename("My film.mp4", undefined), "archender-my-film.md");
  assert.equal(filename("a vs b", "md"), "archender-a-vs-b.md");
  const long = filename(`${"Word ".repeat(40)}.mp4`, "md");
  assert.match(long, /^archender-[a-z0-9]+(-[a-z0-9]+)*\.md$/);
  assert.ok(long.length <= "archender-".length + 60 + ".md".length && long.length > 40, long);
  for (const n of ["My film.mp4", "../../x.mp4", "🎬", "A -- B", "-a-", "  spaced  out  "]) {
    const f = filename(n, "json");
    assert.match(f, /^archender-[a-z0-9]+(-[a-z0-9]+)*\.json$/, f);
  }
});

test("cut times round in tenths and never show 0:60.0", () => {
  const cuts = [0, 0.04, 0.06, 1.2, 2.9, 59.94, 59.96, 60, 119.96, 125.05];
  const md = markdown({ ...CHECK, diagnosis: { ...DIAG, cuts } });
  assert.ok(md.includes("0:00.0, 0:00.0, 0:00.1, 0:01.2, 0:02.9, 0:59.9, 1:00.0, 1:00.0, 2:00.0, 2:05.1"), md);
  assert.ok(!md.includes(":60."));
  assert.ok(markdown({ ...CHECK, diagnosis: { ...DIAG, cuts: [359.96] } }).includes("6:00.0"));
});

test("examples are cut down to the listed fields, with a link made from the id", () => {
  const r = JSON.parse(json(CHECK));
  assert.deepEqual(r.examples[0], { id: "QZcwFjPHT3Y", title: "In This World, Everyone Can See", creator: "ItsGuestCap", type: "breakout", times_normal: 103.86, link: "https://www.youtube.com/shorts/QZcwFjPHT3Y" });
  assert.deepEqual(Object.keys(r.examples[1]).sort(), ["creator", "id", "link", "times_normal", "title", "type"]);
  const sneaky = JSON.parse(json({ ...CHECK, examples: [{ ...LIB[0], link: "javascript:alert(1)" }, { id: "bad id](x)", title: "x" }] }));
  assert.equal(sneaky.examples.length, 1);
  assert.equal(sneaky.examples[0].link, "https://www.youtube.com/shorts/QZcwFjPHT3Y");
  const md = markdown({ ...CHECK, examples: [{ ...LIB[0], link: "javascript:alert(1)" }] });
  assert.ok(!md.includes("javascript:") && md.includes("Breakout") && md.includes("103.86x"));
});

test("the input objects are not changed, and nothing in the output shares them", () => {
  const inputs = [clone(CHECK), clone(VERSUS), clone(CHECK)];
  inputs[2].diagnosis = null;
  const before = clone(inputs);
  const out = inputs.map((r) => ({ md: markdown(r), j: json(r), back: JSON.parse(json(r)) }));
  assert.deepEqual(inputs, before);
  out[0].back.diagnosis.cuts.push(99);
  out[0].back.examples[0].title = "changed";
  out[1].back.a.diagnosis.hook.parts[0].rank = -1;
  assert.deepEqual(inputs, before);
  assert.ok(out[2].md.includes("measurements of the library videos are missing"));
});
