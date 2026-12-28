// What changed between an old cut and a new cut of the same video. Used by "archender diff" and by the MCP tool diff_videos.
// "Fixed" and "new problem" are only said about measured problems, such as silence or covered text. Speed is only faster or slower, never better.
import { open } from "./films.mjs";
import { cell, KINDS, options, save, teller } from "./compare.mjs";
const { LIBRARY: L, ENGINE: E, NEXT, REPORT, SAFE, SIGNALS } = globalThis;
const round1 = (n) => Math.round(n * 10) / 10, sec = (n) => `${round1(n)} second${round1(n) === 1 ? "" : "s"}`, count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] || "");
const ABOUT = "“Fixed”, “smaller”, “bigger” and “new problem” are about measured problems only. A score says how fast a video is cut, so a higher score means faster, not better. Text under app buttons, soft background and motion blur are estimates. Nothing here predicts views.";

// The measured problems. amount: how much of it there is, 0 for none, and null when it can't be said. least: a smaller change than this is no change.
const seconds = (flags) => flags.reduce((sum, f) => sum + f.to - f.at, 0);
const amount = (flags, one) => ({ amount: round1(seconds(flags)), show: flags.length ? `${count(flags.length, one)}, ${sec(seconds(flags))} in all` : "none" });
const noSound = (v) => ({ amount: null, show: v.sound === undefined ? "not measured" : "no sound to judge" });
const PROBLEMS = [
  { key: "sound", kind: "mute", label: "Missing sound", least: 1, read: (v, f) => (v.sound === undefined ? noSound(v) : { amount: f.length, show: f.length ? (v.sound ? "silent" : "no sound found") : "has sound" }) },
  { key: "dead_air", kind: "dead", label: "Dead air", least: 0.2, read: (v, f) => (v.sound?.hook ? amount(f, "gap") : noSound(v)) },
  { key: "opening_sound", kind: "flat", label: "Flat sound in the first 3 seconds", least: 1, read: (v, f) => (v.sound?.hook ? { amount: f.length, show: f.length ? `flat, biggest jump ${v.sound.hook.rise} dB` : "not flat" } : noSound(v)) },
  { key: "still_picture", kind: "still", label: "Picture that stands still", least: 0.2, read: (v, f) => (v.still ? amount(f, "time") : { amount: null, show: "not measured" }) },
  { key: "covered_text", kind: "covered", label: "Text under app buttons, estimate", least: 3, read: (v) => {
    const c = SAFE.check(v.safe);
    return c ? { amount: c.worst, show: `${Object.values(c.apps).map((a) => `${a.name} ${a.share}%`).join(", ")} of the time with text` } : { amount: null, show: v.safe ? "no text found" : v.safe === null ? "not a 9:16 video" : "not measured" };
  } },
];
function problem({ key, kind, label, least, read }, before, after) {
  const side = (v) => { const flags = v.flags.filter((f) => f.kind === kind); return { ...read(v, flags), moments: flags.map((f) => ({ from: round1(f.at), to: round1(f.to) })) }; };
  const a = side(before), b = side(after), had = a.amount > 0, has = b.amount > 0;
  const result = b.amount === null ? (had || a.amount !== null ? "unknown" : "none") : !had ? (has ? "new" : "none") : !has ? "fixed" : Math.abs(b.amount - a.amount) < least ? "same" : b.amount < a.amount ? "smaller" : "bigger";
  const note = result !== "unknown" ? null : key === "covered_text" && after.safe ? "We found no text in the new version. That is no proof of a fix: check that the captions are still there." : had ? "This could not be measured in the new version, so we can't say if it is fixed." : "This could not be measured in the new version.";
  return { key, label, result, old: a, new: b, note };
}

// How a number changed. least: with a smaller change we say "about the same". Saving two films again without any edit moved the numbers by less than this.
const WORDS = {
  loudness: { unit: " dB", up: "louder", down: "quieter", least: 0.5 }, opening_sound: { unit: " dB", up: "louder opening", down: "quieter opening", least: 1 }, sound_jump: { unit: " dB", up: "bigger jump", down: "smaller jump", least: 1 },
  movement: { unit: " points", up: "more movement", down: "less movement", least: 2 }, soft_back: { unit: " points", up: "softer", down: "sharper", least: 5 }, smear: { unit: " points", up: "more blur", down: "less blur", least: 5 },
};
const UNIT = { hook: " points", pacing: " points", opening_cuts: " cuts", cuts: " cuts", first_change: " seconds", gap: " seconds", longest_still: " seconds", length: " seconds" };
const SPEED = { a: "slower", b: "faster", same: "same" }; // which side is faster: a is the old cut
const IN_PROBLEMS = ["dead_air", "dead_share", "still", "covered"]; // these have their own list
function numbers(before, after, kind) {
  const value = (v) => { const d = REPORT.diagnose(v, kind, L), { gap, longest_still, first_change, opening_cuts } = globalThis.MEASURE.features(v);
    return { hook: d?.hook.score, pacing: d?.pacing.score, gap, longest_still, first_change: v.cuts.length ? first_change : null, opening_cuts, cuts: v.cuts.length, length: v.seconds, ...Object.fromEntries(SIGNALS.rows(v).map((r) => [r.key, r.value])) }; };
  const x = value(before), y = value(after);
  return REPORT.versus(before, after, kind, L).rows.filter((r) => !IN_PROBLEMS.includes(r.key)).map(({ key, label, a, b, faster }) => {
    const known = typeof x[key] === "number" && typeof y[key] === "number", by = known ? round1(y[key] - x[key]) : null, w = WORDS[key];
    const word = w ? (by === null ? "can't compare" : Math.abs(by) < w.least ? (by ? "about the same" : "same") : by > 0 ? w.up : w.down) : faster ? SPEED[faster] : by === 0 ? "same" : key === "length" ? (by > 0 ? "longer" : "shorter") : by > 0 ? "more cuts" : "fewer cuts";
    const unit = w?.unit ?? UNIT[key] ?? "", change = by ? `${by > 0 ? "+" : ""}${by}${Math.abs(by) === 1 ? unit.replace(/s$/, "") : unit}` : "";
    return { key, label, old: { value: x[key] ?? null, show: a }, new: { value: y[key] ?? null, show: b }, change: by, show: change ? `${change}, ${word}` : word };
  });
}

// before and after: measured videos (films.mjs). kind: which real Shorts the scores stand next to.
export function changes(before, after, kind = "story") {
  const with_flags = (v) => ({ ...v, flags: SIGNALS.report(v)?.flags || [] }), a = with_flags(before), b = with_flags(after);
  const problems = PROBLEMS.map((p) => problem(p, a, b)), rows = numbers(before, after, kind), of = (...results) => problems.filter((p) => results.includes(p.result));
  const good = of("fixed", "smaller"), bad = of("new", "bigger"), open_ = of("same", "smaller", "bigger", "new"), first = NEXT.plan(after, kind, L).fixes.find((f) => f.kind === "problem");
  const say = (group, result, words) => { const n = group.filter((p) => p.result === result).length; return n ? (result === "new" ? count(n, "new problem") : `${count(n, "problem")} ${words}`) : null; };
  const parts = [say(good, "fixed", "fixed"), say(good, "smaller", "smaller"), say(bad, "new"), say(bad, "bigger", "bigger")].filter(Boolean), score = (key) => rows.find((r) => r.key === key), quiet = ["same", "about the same"];
  const speed = ["hook", "pacing"].map(score).filter(Boolean).map((r) => `${r.label}: ${r.old.value} to ${r.new.value}${r.old.value === r.new.value ? ", the same" : ""}.`).join(" ");
  const same = !parts.length && !of("unknown").length && rows.every((r) => quiet.includes(r.show.split(", ").at(-1)) || r.show === "can't compare");
  const side = (v) => ({ name: v.name, seconds: v.seconds, cuts: v.cuts });
  return { kind, compared_with: `our measured ${E.GENRES[kind].name}`, old: side(before), new: side(after),
    summary: `${same ? "We measured no real difference between these two files." : `${parts.length ? list(parts) : "No measured problem changed"}.`} ${speed}`,
    improved: good.map((p) => p.key), got_worse: bad.map((p) => p.key), still_open: open_.map((p) => p.key), cannot_tell: of("unknown").map((p) => p.key), problems, numbers: rows,
    next_fix: first ? { title: first.title, fact: first.fact, action: first.action, ask_first: first.ask_first } : null, about: ABOUT };
}

export async function measured(before, after, kind, onProgress) {
  if (![before, after].every((f) => typeof f === "string" && f)) throw new Error("Give two files: the old cut first, then the new cut.");
  if (kind != null && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  const files = [before, after], found = await open(files, onProgress), bad = found.flatMap((f, i) => (f.error ? [`${files[i]}: ${f.error}`] : []));
  if (bad.length) throw new Error(bad.join("\n"));
  const videos = found.map((f) => f.video);
  return { videos, diff: { ...changes(...videos, kind ?? "story"), ...(kind == null && { assumed_kind: "You gave no kind, so the scores stand next to story videos." }) } };
}

const RESULT = { fixed: "Fixed", smaller: "Smaller", bigger: "Bigger", new: "New problem", same: "Still there", unknown: "Can't tell" };
export function markdown(d) {
  const times = (m) => m.map((x) => `${x.from} s to ${x.to} s`).join("; ");
  const line = (p) => `- **${RESULT[p.result]}: ${p.label}.** Old: ${p.old.show}${p.old.moments.length ? ` (at ${times(p.old.moments)})` : ""}. New: ${p.new.show}${p.new.moments.length ? ` (at ${times(p.new.moments)})` : ""}.${p.note ? ` ${p.note}` : ""}`;
  const part = (title, ...results) => { const found = d.problems.filter((p) => results.includes(p.result)); return [`## ${title}`, "", ...(found.length ? found.map(line) : ["- Nothing."]), ""]; };
  return ["# ArchEnder: old cut and new cut", "", `- Old: ${cell(d.old.name)}`, `- New: ${cell(d.new.name)}`, `- Scores: next to ${d.compared_with}.${d.assumed_kind ? ` ${d.assumed_kind}` : ""}`, "", `**${d.summary}**`, "",
    ...part("What improved", "fixed", "smaller"), ...part("What got worse", "new", "bigger"), ...(d.problems.some((p) => ["same", "unknown"].includes(p.result)) ? part("Still open", "same", "unknown") : []),
    "## Every number", "", "| Measure | Old | New | Change |", "| --- | --- | --- | --- |", ...d.numbers.map((r) => `| ${r.label} | ${r.old.show} | ${r.new.show} | ${r.show} |`), "",
    "## Next fix in the new cut", "", d.next_fix ? `**${d.next_fix.title}.** ${cell(d.next_fix.fact)} ${cell(d.next_fix.action)}${d.next_fix.ask_first ? ` Ask first: ${d.next_fix.ask_first}` : ""}` : "No measured problem is left. The numbers can't judge the idea or the story.", "", d.about, ""].join("\n");
}

const USAGE = `Usage: archender diff OLD NEW [--kind ${KINDS.join("|")}] [--json] [--html [FILE.html]]
Says what changed between an old cut and a new cut: which measured problems are fixed, bigger or new, and every number before and after. Without --kind the scores stand next to story videos. A JSON report saved by ArchEnder also works.`;
export async function command(args) {
  const o = options(args, ["kind"], USAGE);
  if (o.done) return o.code;
  if (o.files.length !== 2) { console.error(USAGE); return 1; }
  try {
    const { videos, diff } = await measured(...o.files, o.kind, teller(o.files));
    if (o.html !== null) { await save(o.html, `diff ${diff.new.name}`, { kind: "diff", diff, videos }); if (!o.json) return 0; }
    process.stdout.write(o.json ? `${JSON.stringify(diff, null, 2)}\n` : markdown(diff));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
