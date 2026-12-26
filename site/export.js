// Turns a report into text you can save: Markdown to read, and JSON to check later. No DOM, no Date, no downloads.
// Nothing here scores a video: the scores and the meaning come in from report.js, and every number is written as it came in.
(() => {
  const GENRES = { story: "Story videos", business: "Small business videos", explainer: "Explainers" };
  const KINDS = { breakout: "Breakout", famous: "Famous creator", normal: "Normal", flop: "Flop" };
  const MISSING = "The measurements of the library videos are missing, so there are no scores for this video.";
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
    lines.push(`## Scores`, "", `Hook score: ${shown("hook", d.hook?.score)}`, `Pacing score: ${shown("pacing", d.pacing?.score)}`, "");
    if (d.meaning) lines.push(text(d.meaning), "");
    const parts = [...(d.hook?.parts || []), ...(d.pacing?.parts || [])];
    if (!parts.length) return;
    lines.push("| Part | Your video | Rank out of 100 | Breakouts | Normal videos and flops | Chance of luck |", "| --- | --- | --- | --- | --- | --- |");
    for (const p of parts) {
      lines.push(`| ${text(p.label, true)} | ${text(p.show, true)} | ${shown("rank", p.rank)} | ${text(p.showHits, true)} | ${text(p.showOthers, true)} | ${shown("luck", p.luck)} |`);
    }
    lines.push("");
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
  function examples(list, seen = new Set()) {
    return (Array.isArray(list) ? list : []).filter((v) => v && !Array.isArray(v) && typeof v.id === "string" && /^[\w-]+$/.test(v.id) && !seen.has(v)).map((v) => {
      seen.add(v);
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

  // { kind: "check", name, genre, line, made, diagnosis, claims, notes, examples }
  function checkMarkdown(r) {
    const d = r.diagnosis || null, lines = [`# ArchEnder report${r.name ? `: ${text(r.name)}` : ""}`, ""];
    lines.push(`- Made: ${text(r.made)}`, `- Kind: Your video${r.genre ? `, ${GENRES[r.genre] || text(r.genre)}` : ""}`, `- Length: ${clock(d?.seconds ?? 0)}`, `- Cuts: ${numbers(d?.cuts).length}`, "");
    if (r.line) lines.push(`First line: ${text(r.line)}`, "");
    if (d) scores(d, lines); else lines.push(text(MISSING), "");
    claimLines(r.claims, lines);
    if (d) { const times = numbers(d.cuts); lines.push("## Cuts", "", times.length ? times.map(clock).join(", ") : "No cuts found.", ""); }
    noteLines(r.notes, lines);
    exampleLines(r.examples, lines);
    return lines.join("\n");
  }

  // { kind: "versus", made, versus: { genre, a, b, rows, rhythm, claims } }
  function versusMarkdown(r) {
    const v = r.versus || {}, a = v.a || {}, b = v.b || {}, lines = [`# ArchEnder: ${text(a.name || "Video A")} vs ${text(b.name || "Video B")}`, ""];
    lines.push(`- Made: ${text(r.made)}`, `- Kind: Two videos side by side${v.genre ? `, ${GENRES[v.genre] || text(v.genre)}` : ""}`, "");
    if (a.diagnosis || b.diagnosis) {
      lines.push("## Scores", "", `| Score | A: ${text(a.name || "Video A", true)} | B: ${text(b.name || "Video B", true)} |`, "| --- | --- | --- |");
      for (const [name, key] of [["Hook score", "hook"], ["Pacing score", "pacing"]]) {
        lines.push(`| ${name} | ${a.diagnosis ? shown(key, a.diagnosis[key]?.score) : text(MISSING, true)} | ${b.diagnosis ? shown(key, b.diagnosis[key]?.score) : text(MISSING, true)} |`);
      }
      lines.push("");
      for (const [label, d] of [[`A: ${text(a.name || "Video A")}`, a.diagnosis], [`B: ${text(b.name || "Video B")}`, b.diagnosis]]) if (d?.meaning) lines.push(`${label}: ${text(d.meaning)}`, "");
      for (const [label, d] of [[`A: ${text(a.name || "Video A")}`, a.diagnosis], [`B: ${text(b.name || "Video B")}`, b.diagnosis]]) {
        const parts = d ? [...(d.hook?.parts || []), ...(d.pacing?.parts || [])] : [];
        if (!parts.length) continue;
        lines.push(`${label}`, "", "| Part | Your video | Rank out of 100 | Breakouts | Normal videos and flops | Chance of luck |", "| --- | --- | --- | --- | --- | --- |",
          ...parts.map((p) => `| ${text(p.label, true)} | ${text(p.show, true)} | ${shown("rank", p.rank)} | ${text(p.showHits, true)} | ${text(p.showOthers, true)} | ${shown("luck", p.luck)} |`), "");
      }
    } else lines.push(text(MISSING), "");
    const rows = Array.isArray(v.rows) ? v.rows : [];
    if (rows.length) lines.push("## Side by side", "", `| | A: ${text(a.name || "Video A", true)} | B: ${text(b.name || "Video B", true)} | Faster |`, "| --- | --- | --- | --- |",
      ...rows.map((row) => `| ${text(row.label, true)} | ${text(shown(row.key, row.a), true)} | ${text(shown(row.key, row.b), true)} | ${row.faster ? { a: "A", b: "B", same: "Same" }[row.faster] || "" : ""} |`), "");
    claimLines(v.claims, lines);
    for (const [label, s] of [[`A: ${text(a.name || "Video A")}`, a], [`B: ${text(b.name || "Video B")}`, b]]) {
      const times = numbers(s.cuts);
      lines.push(`## Cuts in ${label}`, "", `Length: ${clock(s.seconds ?? 0)}. Cuts: ${times.length}.`, "", times.length ? times.map(clock).join(", ") : "No cuts found.", "");
    }
    return lines.join("\n");
  }

  // A plain copy of the diagnosis, with the numbers kept as they are, and a fresh copy so nothing passed in is shared or changed.
  const part = (p) => ({ key: p.key, label: p.label, value: p.value, show: p.show, rank: p.rank, hits: p.hits, others: p.others, showHits: p.showHits, showOthers: p.showOthers, luck: p.luck ?? null });
  const diagnosis = (d) => !d ? null : ({
    genre: d.genre, seconds: d.seconds, cuts: numbers(d.cuts), pool: d.pool, hits: d.hits, others: d.others,
    opening: d.opening ? { seconds: d.opening.seconds, cuts: d.opening.cuts, rate: d.opening.rate } : null,
    hook: d.hook ? { score: d.hook.score, parts: (d.hook.parts || []).map(part) } : null,
    pacing: d.pacing ? { score: d.pacing.score, parts: (d.pacing.parts || []).map(part) } : null,
    shots: (d.shots || []).map((s) => ({ from: s.from, to: s.to, seconds: s.seconds, opening: Boolean(s.opening), longest: Boolean(s.longest) })),
    separates: Array.isArray(d.separates) ? [...d.separates] : [], meaning: d.meaning ?? null,
  });
  const side = (s = {}) => ({ name: s.name ?? null, seconds: s.seconds ?? null, cuts: numbers(s.cuts), diagnosis: diagnosis(s.diagnosis) });

  // The whole report as one object, ready for JSON.stringify. `meaning` is null when there were no measurements to give one.
  function report(r = {}) {
    const made = r.made ?? null;
    if (r.kind === "versus") {
      const v = r.versus || {};
      return { app: "ArchEnder", format: 1, kind: "versus", made, genre: v.genre ?? null, a: side(v.a), b: side(v.b),
        rows: (v.rows || []).map((x) => ({ key: x.key, label: x.label, a: x.a ?? null, b: x.b ?? null, faster: x.faster ?? null })),
        rhythm: v.rhythm ? { step: v.rhythm.step, a: numbers(v.rhythm.a), b: numbers(v.rhythm.b) } : null,
        claims: (v.claims || []).map((c) => ({ mark: c.mark, text: c.text })), meaning: null, examples: [] };
    }
    const d = diagnosis(r.diagnosis);
    return { app: "ArchEnder", format: 1, kind: "check", made, name: r.name ?? null, genre: r.genre ?? null, line: r.line ?? null,
      diagnosis: d, meaning: d?.meaning ?? null, claims: (r.claims || []).map((c) => ({ mark: c.mark, text: c.text })), notes: (r.notes || []).filter(Boolean), examples: examples(r.examples) };
  }
  const json = (r) => `${JSON.stringify(report(r), null, 2)}\n`;

  // "My film.mp4" -> "archender-my-film.md". Emoji and other scripts leave nothing, and nothing left gives "archender-report".
  function filename(name, ext = "md") {
    const end = String(ext ?? "md").toLowerCase().replace(/[^a-z0-9]/g, "") || "md";
    const stem = String(name ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\.[a-z0-9]{1,8}$/i, "");
    const slug = (stem.match(/[a-z0-9]+/g) || []).join("-").replace(/^(?:archender|report)(?:-|$)/, "");
    const middle = slug.slice(0, 60).replace(/-+$/, "");
    return `archender-${middle || "report"}.${end}`;
  }

  globalThis.EXPORT = { markdown: (r = {}) => (r.kind === "versus" ? versusMarkdown(r) : checkMarkdown(r)), json, filename };
})();
