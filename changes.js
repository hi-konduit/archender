// What changed between an old cut and a new cut of the same video. Used by the page, by "archender diff" and by the MCP tool diff_videos.
// "Fixed" and "new problem" are only said about measured problems, such as silence or covered text. Speed is only faster or slower, never better.
(() => {
  const L = globalThis.LIBRARY, E = globalThis.ENGINE, { MEASURE, NEXT, REPORT, SAFE, SIGNALS } = globalThis;
  // Names from people, made safe for a line or a table cell of Markdown.
  const cell = (s) => String(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/([\\|*_`~[\]])/g, "\\$1");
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
    { key: "lighting_whiplash", kind: "light", label: "Light that jumps back and forth", least: 0.2, read: (v, f) => (v.light ? amount(f, "row") : { amount: null, show: "not measured" }) },
    { key: "covered_text", kind: "covered", label: "Text under app buttons, estimate", least: 3, read: (v) => {
      const c = SAFE.check(v.safe);
      return c ? { amount: c.worst, show: `${Object.values(c.apps).map((a) => `${a.name} ${a.share}%`).join(", ")} of the time with text` } : { amount: null, show: v.safe ? "no text found" : v.safe === null ? "not a 9:16 video" : "not measured" };
    } },
  ];
  function problem({ key, kind, label, least, read }, before, after) {
    const side = (v) => { const flags = v.flags.filter((f) => f.kind === kind); return { ...read(v, flags), moments: flags.map((f) => ({ from: round1(f.at), to: round1(f.to) })) }; };
    const a = side(before), b = side(after), had = a.amount > 0, has = b.amount > 0;
    const result = b.amount === null ? (had || a.amount !== null ? "unknown" : "none") : has && a.show === "not measured" ? "unknown" : !had ? (has ? "new" : "none") : !has ? "fixed" : Math.abs(b.amount - a.amount) < least ? "same" : b.amount < a.amount ? "smaller" : "bigger";
    const note = result !== "unknown" ? null : has ? "This was not measured in the old version, so we can't say if it is new." : key === "covered_text" && after.safe ? "We found no text in the new version. That is no proof of a fix: check that the captions are still there." : had ? "This could not be measured in the new version, so we can't say if it is fixed." : "This could not be measured in the new version.";
    return { key, label, result, old: a, new: b, note };
  }

  // How a number changed. least: with a smaller change we say "about the same". Saving two films again without any edit moved the numbers by less than this.
  const WORDS = {
    loudness: { unit: " dB", up: "louder", down: "quieter", least: 0.5 }, opening_sound: { unit: " dB", up: "louder opening", down: "quieter opening", least: 1 }, sound_jump: { unit: " dB", up: "bigger jump", down: "smaller jump", least: 1 },
    framing: { unit: " points", up: "more repeats", down: "fewer repeats", least: 1 },
    movement: { unit: " points", up: "more movement", down: "less movement", least: 2 }, soft_back: { unit: " points", up: "softer", down: "sharper", least: 5 }, smear: { unit: " points", up: "more blur", down: "less blur", least: 5 },
  };
  const UNIT = { hook: " points", pacing: " points", opening_cuts: " cuts", cuts: " cuts", first_change: " seconds", gap: " seconds", longest_still: " seconds", length: " seconds" };
  const SPEED = { a: "slower", b: "faster", same: "same" }; // which side is faster: a is the old cut
  const IN_PROBLEMS = ["dead_air", "dead_share", "still", "covered"]; // these have their own list
  function numbers(before, after, kind) {
    const value = (v) => { const d = REPORT.diagnose(v, kind, L), { gap, longest_still, first_change, opening_cuts } = MEASURE.features(v);
      return { hook: d?.hook.score, pacing: d?.pacing.score, gap, longest_still, first_change: v.cuts.length ? first_change : null, opening_cuts, cuts: v.cuts.length, length: v.seconds, ...Object.fromEntries(SIGNALS.rows(v).map((r) => [r.key, r.value])) }; };
    const x = value(before), y = value(after);
    return REPORT.versus(before, after, kind, L).rows.filter((r) => !IN_PROBLEMS.includes(r.key)).map(({ key, label, a, b, faster }) => {
      const known = typeof x[key] === "number" && typeof y[key] === "number", by = known ? round1(y[key] - x[key]) : null, w = WORDS[key];
      const word = w ? (by === null ? "can't compare" : Math.abs(by) < w.least ? (by ? "about the same" : "same") : by > 0 ? w.up : w.down) : faster ? SPEED[faster] : by === 0 ? "same" : key === "length" ? (by > 0 ? "longer" : "shorter") : by > 0 ? "more cuts" : "fewer cuts";
      const unit = w?.unit ?? UNIT[key] ?? "", change = by ? `${by > 0 ? "+" : ""}${by}${Math.abs(by) === 1 ? unit.replace(/s$/, "") : unit}` : "";
      return { key, label, old: { value: x[key] ?? null, show: a }, new: { value: y[key] ?? null, show: b }, change: by, show: change ? `${change}, ${word}` : word };
    });
  }

  // Where nothing can be heard and where nobody talks. null: not known, because there is no sound to judge, or no transcript with times.
  function silences(v) {
    const of = (kind) => v.flags.filter((f) => f.kind === kind).map((f) => ({ from: round1(f.at), to: round1(f.to) })), stops = globalThis.HOOK.stops(v.opening, v.seconds);
    return { dead_air: v.sound?.hook ? of("dead") : null, pauses: stops ? of("pause") : null, ...(stops && { pauses_are_estimates: stops.times === "line" }) };
  }
  // The rows of 3 or more shots with the same framing that are worth a look (framing.js). null: not measured. steady: how many more rows keep one view in a lively 9:16 video.
  const steady = (v) => globalThis.FRAMING.rows(v)?.steady.length ?? null;
  const framings = (v) => v.framing ? globalThis.FRAMING.rows(v).look.map((r) => ({ from: round1(r.from), to: round1(r.to), shots: r.shots })) : null;
  const inRows = (runs) => runs.reduce((sum, r) => sum + r.shots, 0);
  const MOST = 3; // steps named in a comparison

  // before and after: measured videos (signals.js or films.mjs). bench: what the scores stand next to: a kind of real Shorts, a pack (packs.js), or null for no scores.
  function changes(before, after, bench = "story") {
    const pack = bench && typeof bench === "object" ? bench : null, kind = pack ? null : bench || null;
    const with_flags = (v) => ({ ...v, flags: SIGNALS.report(v)?.flags || [] }), a = with_flags(before), b = with_flags(after);
    const problems = PROBLEMS.map((p) => problem(p, a, b)), rows = numbers(before, after, bench), of = (...results) => problems.filter((p) => results.includes(p.result));
    const good = of("fixed", "smaller"), bad = of("new", "bigger"), open_ = of("same", "smaller", "bigger", "new"), steps = NEXT.plan(after, bench, L).fixes, first = steps.find((f) => f.kind === "problem");
    const fix = ({ title, kind, moments, fact, action, ask_first }) => ({ title, kind, moments: moments.map((m) => ({ from: round1(m.from), to: round1(m.to ?? m.from) })), fact, action, ask_first });
    const say = (group, result, words) => { const n = group.filter((p) => p.result === result).length; return n ? (result === "new" ? count(n, "new problem") : `${count(n, "problem")} ${words}`) : null; };
    const parts = [say(good, "fixed", "fixed"), say(good, "smaller", "smaller"), say(bad, "new"), say(bad, "bigger", "bigger")].filter(Boolean), score = (key) => rows.find((r) => r.key === key), quiet = ["same", "about the same"];
    const speed = ["hook", "pacing"].map(score).filter(Boolean).map((r) => `${r.label}: ${r.old.value} to ${r.new.value}${r.old.value === r.new.value ? ", the same" : ""}.`).join(" ");
    const rowsOf = { old: framings(a), new: framings(b) };
    const views = rowsOf.old && rowsOf.new && inRows(rowsOf.old) !== inRows(rowsOf.new) ? `Shots in a row with the same framing: ${inRows(rowsOf.old)} before, ${inRows(rowsOf.new)} now.` : "";
    const same = !parts.length && !views && !of("unknown").length && rows.every((r) => quiet.includes(r.show.split(", ").at(-1)) || r.show === "can't compare");
    const side = (v) => ({ name: v.name, seconds: v.seconds, cuts: v.cuts });
    return { kind, ...(pack && { pack: pack.name }), compared_with: pack ? `the videos in “${pack.name}”` : kind ? `our measured ${E.GENRES[kind].name}` : null, old: side(before), new: side(after),
      summary: `${same ? "We measured no real difference between these two files." : `${parts.length ? list(parts) : "No measured problem changed"}.`} ${views} ${speed}`.replace(/  +/g, " ").trim(),
      improved: good.map((p) => p.key), got_worse: bad.map((p) => p.key), still_open: open_.map((p) => p.key), cannot_tell: of("unknown").map((p) => p.key), problems, numbers: rows,
      next_fix: first ? { title: first.title, fact: first.fact, action: first.action, ask_first: first.ask_first } : null, next_fixes: steps.slice(0, MOST).map(fix), more_fixes: Math.max(0, steps.length - MOST), silences: { old: silences(a), new: silences(b) }, framing: rowsOf, steady_framing: { old: steady(a), new: steady(b) }, about: ABOUT };
  }

  const RESULT = { fixed: "Fixed", smaller: "Smaller", bigger: "Bigger", new: "New problem", same: "Still there", unknown: "Can't tell" };
  // Words shared by the page, the web page report and the Markdown file.
  const KIND = { problem: "Measured problem", choice: "Your choice" };
  const NONE_LEFT = "No measured problem is left. The numbers can't judge the idea or the story.";
  const fixesOf = (d) => d.next_fixes ?? (d.next_fix ? [{ kind: "problem", moments: [], ...d.next_fix }] : []); // a report from before 3.5.1 has only one
  const moreFixes = (d) => (d.more_fixes ? `${count(d.more_fixes, "more step")} in the full check of the new cut.` : "");
  const SILENCES = [["dead_air", "Dead air", "No sound to judge"], ["pauses", "Pauses in the talking", "No transcript, so not checked"]];
  // One row for each kind of silence: { label, old, new }, each side { moments, none: what to say without moments }.
  const silenceRows = (d) => (!d.silences ? [] : SILENCES.map(([key, label, unknown]) => { const side = (s) => ({ moments: s?.[key] ?? [], none: s?.[key] ? "None" : unknown }); return { key, label: key === "pauses" && (d.silences.old?.pauses_are_estimates || d.silences.new?.pauses_are_estimates) ? `${label}, estimate` : label, old: side(d.silences.old), new: side(d.silences.new) }; }));
  const SILENCE_NOTE = `Dead air is over 0.6 seconds with almost no sound. A pause in the talking is ${globalThis.HOOK.LONG} seconds or more without a word while there is still sound. Either can be on purpose.`;
  // The same for the framing: { old, new }, or null for a report from before 3.5.2. text: what is said beside the moments.
  const framingSides = (d) => { if (!d.framing) return null; const side = (runs, calm) => ({ moments: runs ?? [], none: !runs ? "Not measured" : calm ? `None to change. ${count(calm, "row")} with one steady view, which is fine in 9:16` : "None", text: runs?.length ? `${count(runs.length, "row")}: ${list(runs.map((r) => String(r.shots)))} shots` : "" }); return { old: side(d.framing.old, d.steady_framing?.old), new: side(d.framing.new, d.steady_framing?.new) }; };
  const FRAMING_NOTE = "3 or more shots in a row with almost the same camera view. This is an estimate, and it can be on purpose. In a 9:16 video a row counts only when it is slow and almost nothing moves, because one steady view through fast cuts is easy to follow. Sliding the crop is no new view. We did not test whether more variety gets more views.";
  function markdown(d) {
    const span = (x) => (x.to > x.from ? `${x.from} s to ${x.to} s` : `${x.from} s`), times = (m) => m.map(span).join("; "), fixes = fixesOf(d), rows = silenceRows(d);
    const quiet = (s) => (s.moments.length ? times(s.moments) : s.none), views = framingSides(d), framed = (s) => (s.moments.length ? s.moments.map((m) => `${span(m)} (${m.shots} shots)`).join("; ") : s.none);
    const line = (p) => `- **${RESULT[p.result]}: ${p.label}.** Old: ${p.old.show}${p.old.moments.length ? ` (at ${times(p.old.moments)})` : ""}. New: ${p.new.show}${p.new.moments.length ? ` (at ${times(p.new.moments)})` : ""}.${p.note ? ` ${p.note}` : ""}`;
    const part = (title, ...results) => { const found = d.problems.filter((p) => results.includes(p.result)); return [`## ${title}`, "", ...(found.length ? found.map(line) : ["- Nothing."]), ""]; };
    return ["# ArchEnder: old cut and new cut", "", `- Old: ${cell(d.old.name)}`, `- New: ${cell(d.new.name)}`, `- Scores: ${d.compared_with ? `next to ${cell(d.compared_with)}` : "none, because nothing was chosen to compare with"}.${d.assumed_kind ? ` ${d.assumed_kind}` : ""}`, "", `**${d.summary}**`, "",
      `## Fix next in the new cut${fixes.length ? `: ${count(fixes.length, "step")}, in this order` : ""}`, "", ...(fixes.some((f) => f.kind === "problem") ? [] : [NONE_LEFT, ""]),
      ...fixes.flatMap((f, i) => [`${i + 1}. **${cell(f.title)}** (${KIND[f.kind].toLowerCase()}${f.moments.length ? `, at ${times(f.moments)}` : ""})`, `   - Measured: ${cell(f.fact)}`, ...(f.ask_first ? [`   - Ask first: ${cell(f.ask_first)}`] : []), `   - Do: ${cell(f.action)}`]), ...(fixes.length ? [""] : []), ...(d.more_fixes ? [moreFixes(d), ""] : []),
      ...(rows.length ? ["## Silent moments and pauses", "", "| | Old | New |", "| --- | --- | --- |", ...rows.map((r) => `| ${r.label} | ${quiet(r.old)} | ${quiet(r.new)} |`), "", SILENCE_NOTE, ""] : []),
      ...(views ? ["## Shots with the same framing", "", "| Old | New |", "| --- | --- |", `| ${framed(views.old)} | ${framed(views.new)} |`, "", FRAMING_NOTE, ""] : []),
      ...part("What improved", "fixed", "smaller"), ...part("What got worse", "new", "bigger"), ...(d.problems.some((p) => ["same", "unknown"].includes(p.result)) ? part("Still open", "same", "unknown") : []),
      "## Every number", "", "| Measure | Old | New | Change |", "| --- | --- | --- | --- |", ...d.numbers.map((r) => `| ${r.label} | ${r.old.show} | ${r.new.show} | ${r.show} |`), "",
      d.about, ""].join("\n");
  }

  globalThis.CHANGES = { changes, markdown, cell, fixesOf, moreFixes, silenceRows, RESULT, KIND, NONE_LEFT, SILENCE_NOTE, framingSides, FRAMING_NOTE };
})();
