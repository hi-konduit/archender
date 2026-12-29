// Turns a report into text you can save: Markdown to read, and JSON to check later. No DOM, no Date, no downloads.
// Nothing here scores a video: the scores and the meaning come in from report.js, and every number is written as it came in.
(() => {
  const GENRES = { story: "Story videos", business: "Small business videos", explainer: "Explainers" };
  const KINDS = { breakout: "Breakout", famous: "Famous creator", normal: "Normal", flop: "Flop" };
  const MISSING = "The measurements of the library videos are missing, so there are no scores for this video.";
  const ALONE = "This video was not compared with others, so there are no scores.";
  const LINKS = { proven: "Proven", guess: "Guess" };
  const SCORES = ["hook", "pacing"];
  const KEYS = { id: 1, title: 1, creator: 1, type: 1, times_normal: 1 }; // the library fields a report keeps
  const short = (v) => `https://www.youtube.com/shorts/${v.id}`; // ids are YouTube ids: letters, numbers, - and _

  // Text that came from a person or a video title: one line, nothing Markdown or HTML can use, and pipes inside a table cell stay pipes.
  // A line break or tab becomes a space; a dot, a dash or a number stays as it is.
  function text(value, cell = false) {
    const s = String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/[ \t]+/g, " ").trim()
      .replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])
      .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "") // half an emoji, such as after a cut in the middle
      .replace(/([*_`~\\]|(?<!\\)\|)+/g, (run) => [...run].map((c) => `\\${c}`).join(""))
      .replace(/(?<!\\)[[\]]/g, (c) => (c === "[" ? "&lbrack;" : "&rbrack;"))
      .replace(/#(?=[#\s]|$)/g, "\\#") // "# " starts a heading; "C#" stays as it is
      .replace(/\((?<=\\\()/g, "&lpar;"); // "(" right after a backslash would look like an escaped bracket in "\\]"
    if (cell) return s.replace(/(?:^|(?<=\s))-(?=[-\s]|$)/g, "\\-"); // "--" or "- " would start a list or a table divider
    return s.replace(/^(\s*)(?=[-+=#]|\d+[.)](?:\s|$))/, "$1\\").replace(/(?<!\\)\|(?=\s*$)/, "\\|");
  }
  const numbers = (list) => (Array.isArray(list) ? list : []).filter((n) => typeof n === "number" && Number.isFinite(n));
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

  // 0:01.2. Rounds in tenths first, so 59.96 is 1:00.0 and never 0:60.0.
  function clock(seconds) {
    const t = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 10)), tenths = t % 10, whole = (t - tenths) / 10;
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${tenths}`;
  }

  // The one number for a row: a score says "out of 100", everything else is shown as it came in.
  const shown = (key, value) => (value === null || value === undefined ? "none" : SCORES.includes(key) ? `${value} out of 100` : String(value).replace(/\s+/g, " ").trim());

  // The scores, the part table and the meaning of one video. Nothing at all without measurements.
  function scores(d, lines) {
    if (!d) return;
    lines.push(`## Scores`, "", `- Hook score: ${shown("hook", d.hook?.score)}`, `- Pacing score: ${shown("pacing", d.pacing?.score)}`, "");
    if (d.meaning) lines.push(text(d.meaning), "");
    const parts = [...(d.hook?.parts || []), ...(d.pacing?.parts || [])];
    if (!parts.length) return;
    if (d.pack) {
      lines.push("| Part | Your video | Rank out of 100 | Videos in the pack |", "| --- | --- | --- | --- |",
        ...parts.map((p) => `| ${text(p.label, true)} | ${text(p.show, true)} | ${shown("rank", p.rank)} | ${text(p.showRange, true)} |`), "");
      return;
    }
    lines.push("| Part | Your video | Rank out of 100 | Breakouts | Normal videos and flops | Chance of luck |", "| --- | --- | --- | --- | --- | --- |");
    for (const p of parts) {
      lines.push(`| ${text(p.label, true)} | ${text(p.show, true)} | ${shown("rank", p.rank)} | ${text(p.showHits, true)} | ${text(p.showOthers, true)} | ${shown("luck", p.luck)} |`);
    }
    lines.push("");
  }

  // Sound, movement and the flagged moments. Nothing at all when only the cuts were measured.
  function signalLines(s, lines, level = "##") {
    if (!s) return;
    const flags = s.flags || [], pack = (s.rows || []).some((r) => r.range !== undefined);
    lines.push(`${level} Sound and movement`, "", `| Part | Your video |${pack ? " Videos in the pack |" : ""}`, `| --- | --- |${pack ? " --- |" : ""}`,
      ...(s.rows || []).map((r) => `| ${text(r.label, true)} | ${text(r.show, true)} |${pack ? ` ${text(r.range, true)} |` : ""}`), "");
    lines.push(`${level} Flagged moments`, "", ...(flags.length ? flags.map((f) => `- **${clock(f.at)} to ${clock(f.to)}: ${text(f.title)}.** ${text(f.text)} Tip: ${text(f.fix)}`) : ["No dead air, flat opening, long still picture, repeated framing, jumping light or covered text found."]), "");
    lines.push(text(globalThis.SIGNALS?.NOTE || ""), "");
  }

  const claimLines = (claims, lines) => {
    const list = (Array.isArray(claims) ? claims : []).filter((c) => c && c.text);
    if (!list.length) return;
    lines.push("## What the numbers say", "", ...list.map((c) => `- **${LINKS[c.mark] || "Guess"}**: ${text(c.text)}`), "");
  };
  const noteLines = (notes, lines) => {
    const list = (Array.isArray(notes) ? notes : []).filter((n) => n);
    if (list.length) lines.push("## Notes", "", ...list.map((n) => `- ${text(n)}`), "");
  };

  // Library videos: only the listed fields, and the link is made from the id, never taken from the data.
  function examples(list) {
    return (Array.isArray(list) ? list : []).filter((v) => v && !Array.isArray(v) && typeof v.id === "string" && /^[\w-]+$/.test(v.id)).map((v) => {
      const kept = {};
      for (const k of Object.keys(v)) if (Object.hasOwn(KEYS, k)) kept[k] = k === "times_normal" ? (Number.isFinite(v.times_normal) ? v.times_normal : null) : String(v[k] ?? "");
      return { id: kept.id, title: kept.title ?? "", creator: kept.creator ?? "", type: kept.type ?? "", times_normal: kept.times_normal ?? null, link: short(kept) };
    });
  }
  function exampleLines(list, lines) {
    const kept = examples(list);
    if (!kept.length) return;
    lines.push("## Videos from the library", "", "| Video | Creator | Type | Views next to their normal |", "| --- | --- | --- | --- |",
      ...kept.map((v) => `| [${text(v.title || v.id, true)}](${v.link}) | ${text(v.creator, true)} | ${text(KINDS[v.type] || v.type, true)} | ${v.times_normal === null ? "unknown" : `${v.times_normal}x`} |`), "");
  }

  const against = (r) => (r.pack ? `, next to the pack “${text(r.pack)}”` : r.genre ? `, ${GENRES[r.genre] || text(r.genre)}` : "");

  // { kind: "check", name, seconds, cuts, genre, line, made, diagnosis, claims, notes, examples }
  function checkMarkdown(r) {
    const d = r.diagnosis || null, times = numbers(r.cuts), lines = [`# ArchEnder report${r.name ? `: ${text(r.name)}` : ""}`, ""];
    lines.push(`- Made: ${text(r.made)}`, `- Kind: Your video${against(r)}`, `- Length: ${clock(r.seconds)}`, `- Cuts: ${times.length}`, "");
    if (r.line) lines.push(`First line: ${text(r.line)}`, "");
    if (r.next) lines.push(...globalThis.NEXT.lines(r.next, text)); // the plan first: what follows is what it was made from
    if (d) scores(d, lines); else lines.push(text(r.alone ? ALONE : MISSING), "");
    signalLines(r.signals, lines);
    claimLines(r.claims, lines);
    lines.push("## Cuts", "", times.length ? times.map(clock).join(", ") : "No cuts found.", "");
    noteLines(r.notes, lines);
    exampleLines(r.examples, lines);
    return lines.join("\n");
  }

  // { kind: "versus", made, versus: { genre, a, b, rows, rhythm, claims } }
  function versusMarkdown(r) {
    const v = r.versus || {}, a = v.a || {}, b = v.b || {}, lines = [`# ArchEnder: ${text(a.name || "Video A")} vs ${text(b.name || "Video B")}`, ""];
    lines.push(`- Made: ${text(r.made)}`, `- Kind: Two videos side by side${against(v)}`, "");
    const rows = Array.isArray(v.rows) ? v.rows : [], meaning = a.diagnosis?.meaning || b.diagnosis?.meaning; // both sides are scored in the same genre
    if (rows.length) lines.push("## Side by side", "", `| | A: ${text(a.name || "Video A", true)} | B: ${text(b.name || "Video B", true)} | Faster |`, "| --- | --- | --- | --- |",
      ...rows.map((row) => `| ${text(row.label, true)} | ${text(row.a, true)} | ${text(row.b, true)} | ${{ a: "A", b: "B", same: "Same" }[row.faster] || ""} |`), "");
    lines.push(text(meaning || (r.alone ? ALONE : MISSING)), "");
    claimLines(v.claims, lines);
    for (const [label, s] of [[`A: ${text(a.name || "Video A")}`, a], [`B: ${text(b.name || "Video B")}`, b]]) {
      const times = numbers(s.cuts);
      lines.push(`## Cuts in ${label}`, "", `Length: ${clock(s.seconds ?? 0)}. Cuts: ${times.length}.`, "", times.length ? times.map(clock).join(", ") : "No cuts found.", "");
      signalLines(s.signals, lines, "###");
    }
    return lines.join("\n");
  }

  // A plain copy of the diagnosis, with the numbers kept as they are, and a fresh copy so nothing passed in is shared or changed.
  const part = (p) => ({ key: p.key, label: p.label, value: p.value, show: p.show, rank: p.rank,
    ...(p.showRange === undefined ? { hits: p.hits, others: p.others, showHits: p.showHits, showOthers: p.showOthers } : { low: p.low, high: p.high, middle: p.middle, showRange: p.showRange }), luck: p.luck ?? null });
  const spans = (list) => (Array.isArray(list) ? list : []).map((s) => ({ from: s.from, to: s.to }));
  // The curves too: one number for every tenth of a second.
  const signals = (s) => !s ? null : ({
    rows: (s.rows || []).map((r) => ({ key: r.key, label: r.label, value: r.value ?? null, show: r.show, ...(r.range !== undefined && { range: r.range }) })),
    flags: (s.flags || []).map((f) => ({ kind: f.kind, at: f.at, to: f.to, title: f.title, text: f.text, tip: f.fix })),
    sound: s.sound ? { lufs: s.sound.lufs, dead_air: spans(s.sound.quiet), opening: s.sound.hook ? { ...s.sound.hook } : null, energy: numbers(s.sound.energy) } : null,
    motion: numbers(s.motion), still: spans(s.still), ...(s.framing && { framing: { same: s.framing.same, runs: s.framing.runs.map(({ from, to, shots }) => ({ from, to, shots })) } }), ...(s.light && { light: s.light.map(({ from, to, levels }) => ({ from, to, levels: [...levels] })) }), ...(s.focus !== undefined && { focus: s.focus && { ...s.focus } }), ...(s.safe !== undefined && { safe: s.safe && s.safe.map((t) => ({ ...t })) }), curve_step_seconds: 0.1, about: globalThis.SIGNALS?.NOTE ?? null,
  });
  const diagnosis = (d) => !d ? null : ({
    genre: d.genre, ...(d.pack && { pack: d.pack }), seconds: d.seconds, cuts: numbers(d.cuts), pool: d.pool, hits: d.hits, others: d.others,
    opening: d.opening ? { seconds: d.opening.seconds, cuts: d.opening.cuts, rate: d.opening.rate } : null,
    hook: d.hook ? { score: d.hook.score, parts: (d.hook.parts || []).map(part) } : null,
    pacing: d.pacing ? { score: d.pacing.score, parts: (d.pacing.parts || []).map(part) } : null,
    shots: (d.shots || []).map((s) => ({ from: s.from, to: s.to, seconds: s.seconds, opening: Boolean(s.opening), longest: Boolean(s.longest) })),
    separates: Array.isArray(d.separates) ? [...d.separates] : [], meaning: d.meaning ?? null,
  });
  const side = (s = {}) => ({ name: s.name ?? null, seconds: s.seconds ?? null, cuts: numbers(s.cuts), diagnosis: diagnosis(s.diagnosis), ...(s.signals && { signals: signals(s.signals) }) });

  // The whole report as one object, ready for JSON.stringify. `meaning` is null when there were no measurements to give one.
  function report(r = {}) {
    const made = r.made ?? null;
    if (r.kind === "diff") return { app: "ArchEnder", format: 1, kind: "diff", made, diff: structuredClone(r.diff) };
    if (r.kind === "versus") {
      const v = r.versus || {};
      return { app: "ArchEnder", format: 1, kind: "versus", made, genre: v.genre ?? null, ...(v.pack && { pack: v.pack }), a: side(v.a), b: side(v.b),
        rows: (v.rows || []).map((x) => ({ key: x.key, label: x.label, a: x.a ?? null, b: x.b ?? null, faster: x.faster ?? null })),
        rhythm: v.rhythm ? { step: v.rhythm.step, a: numbers(v.rhythm.a), b: numbers(v.rhythm.b) } : null,
        claims: (v.claims || []).map((c) => ({ mark: c.mark, text: c.text })), meaning: v.a?.diagnosis?.meaning ?? v.b?.diagnosis?.meaning ?? null };
    }
    const d = diagnosis(r.diagnosis);
    return { app: "ArchEnder", format: 1, kind: "check", made, name: r.name ?? null, seconds: r.seconds ?? null, cuts: numbers(r.cuts), genre: r.genre ?? null, ...(r.pack && { pack: r.pack }), line: r.line ?? null,
      ...(r.signals && { signals: signals(r.signals) }), diagnosis: d, meaning: d?.meaning ?? null, ...(r.retention && { retention: { points: r.retention.points.map(({ at, percent }) => ({ at, percent })), assumed_start: Boolean(r.retention.assumed_start) } }), ...(r.opening && { opening: structuredClone(r.opening) }), ...(r.next && { next: structuredClone(r.next) }), claims: (r.claims || []).map((c) => ({ mark: c.mark, text: c.text })), notes: (r.notes || []).filter(Boolean), examples: examples(r.examples) };
  }
  // Puts the report of one video together, the same way for the page and the command line. mine: from CHECK.compare. video: from signals.js or films.mjs. made: a date as text.
  function build(mine, video, made, library) {
    const against = mine.pack || mine.genre, said = video.opening || (mine.line && /[\p{L}\p{N}]/u.test(mine.line) ? globalThis.HOOK.read(mine.line) : null), { seconds, cuts } = mine;
    return { kind: "check", name: video.name, seconds, cuts, genre: mine.genre, ...(mine.pack && { pack: mine.pack.name }), alone: !against, signals: globalThis.SIGNALS.report(video, mine.pack?.videos),
      ...(video.retention && { retention: video.retention }), line: mine.line, ...(said && { opening: { times: said.times, words: said.words, ...(said.pauses && { pauses: said.pauses }) } }), made, diagnosis: globalThis.REPORT.diagnose({ seconds, cuts }, against, library),
      next: globalThis.NEXT.plan({ ...video, ...(said && { opening: said }), seconds, cuts }, mine.missing ? null : against, library), claims: mine.claims, notes: mine.notes, examples: mine.examples };
  }
  const json = (r) => `${JSON.stringify(report(r), null, 2)}\n`;

  // "My film.mp4" -> "archender-my-film.md". Emoji and other scripts leave nothing, and nothing left gives "archender-report".
  function filename(name, ext = "md") {
    const end = String(ext ?? "md").toLowerCase().replace(/[^a-z0-9]/g, "") || "md";
    const stem = String(name ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\.[a-z0-9]{1,8}$/i, "");
    const slug = (stem.match(/[a-z0-9]+/g) || []).join("-");
    const middle = slug.slice(0, 60).replace(/-+$/, "");
    return `archender-${middle || "report"}.${end}`;
  }

  globalThis.EXPORT = { markdown: (r = {}) => (r.kind === "versus" ? versusMarkdown(r) : r.kind === "diff" ? globalThis.CHANGES.markdown(r.diff) : checkMarkdown(r)), json, build, filename };
})();
