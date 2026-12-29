// Reads how many viewers are still watching at each moment (from YouTube Studio, the YouTube Analytics API, or typed from an Instagram graph),
// finds the sharp drops, and looks up what was measured in the video right before each one.
// The viewer numbers come from the person. A match with something in the video is a hint, never the reason.
(() => {
  const BEFORE = 2; // seconds before a drop that count as "right before"
  const STEP = 1; // seconds: smaller steps are put together, or every wobble looks like a drop
  const STEEP = 2; // times the usual loss of this video
  const LEAST = 3, LEAST_TYPED = 10; // points a drop has to lose, in a full graph and between a few typed numbers
  const SLOWEST = 1; // points a second: slower than this is no sharp drop
  const LONG = 4, OPENING = 3, ENDING = 2; // seconds
  const MOST = 5; // drops that are listed
  const POINTS = 5000, TEXT = 300_000, HIGHEST = 1000; // loops can push a Short over 100%
  const round = (n, by = 10) => Math.round(n * by) / by;
  const clock = (t) => { const n = Math.max(0, Math.round(t * 10)), whole = Math.floor(n / 10); return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${n % 10}`; };
  const sec = (n) => `${round(n)} second${round(n) === 1 ? "" : "s"}`;
  const HOW = "Use a time and a percentage, such as 0:03 68%, 0:12 42%.";
  const fail = (text) => { throw new Error(text); };

  // "0:12", "1:02:03.5", "12", "12.5s". null when it is no time.
  function time(text) {
    const s = String(text).trim();
    if (/^\d+(:[0-5]?\d){1,2}([.,]\d+)?$/.test(s)) return s.replace(",", ".").split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:s|secs?|seconds?)?$/i);
    return m ? Number(m[1].replace(",", ".")) : null;
  }
  const amount = (text) => { const m = String(text).trim().match(/^(\d+(?:[.,]\d+)?)\s*%?$/); return m ? Number(m[1].replace(",", ".")) : null; };

  // One line of a CSV file, with quotes.
  function cells(line, by) {
    const out = [""];
    let quoted = false;
    for (const c of line) { if (c === '"') quoted = !quoted; else if (c === by && !quoted) out.push(""); else out[out.length - 1] += c; }
    return out.map((c) => c.trim());
  }

  // A table with a header, from a CSV file or from JSON. Gives { rows: [[time, value]], position, unit }.
  // position: the time is a share of the video. unit: "ratio", "percent" or "" when the header does not say.
  function table(head, rows) {
    const names = head.map((h) => String(h).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()), find = (yes, not) => names.findIndex((n, i) => yes.test(n) && !not?.test(n) && i !== v);
    let v = -1;
    v = find(/retention|watch ratio|watching|viewers|audience|percent|^value$|^y$/, /relative|typical|elapsed|position|time|second/);
    const t = find(/elapsed|position|time|second|moment|^at$|^t$|^x$/, /relative|typical/);
    if (v < 0 || t < 0) fail(`I can't find the time and the viewers in the columns: ${head.map(String).join(", ").slice(0, 120)}. ${HOW}`);
    const full = rows.filter((r) => r.some((c) => c !== "" && c !== null && c !== undefined)), ratio = /ratio/.test(names[v]);
    const position = /position|ratio/.test(names[t]) && !full.some((r) => String(r[t]).includes(":"));
    return { position, unit: ratio ? "ratio" : /%|percent/.test(names[v]) || full.some((r) => String(r[v]).includes("%")) ? "percent" : "",
      rows: full.map((r) => { const at = position ? amount(r[t]) : time(r[t]), value = amount(r[v]); if (at === null || value === null) fail(`I can't read this row: ${r.map(String).join(", ").slice(0, 80)}. ${HOW}`); return [at, value]; }) };
  }

  function json(data) {
    if (data && !Array.isArray(data) && typeof data === "object") {
      if (Array.isArray(data.columnHeaders) && Array.isArray(data.rows)) return table(data.columnHeaders.map((c) => c?.name ?? c), data.rows); // the YouTube Analytics API
      for (const key of ["points", "retention", "data"]) if (data[key] && typeof data[key] === "object") return json(data[key]);
      return json(Object.entries(data)); // { "0:03": 68 }
    }
    if (!Array.isArray(data) || !data.length) fail(`I can't find numbers in this. ${HOW}`);
    if (data.every(Array.isArray)) {
      if (data[0].length > 1 && data[0].every((c) => typeof c === "string" && /[a-z]/i.test(c) && time(c) === null)) return table(data[0], data.slice(1));
      return pairs(data.map((r) => (r.length === 2 ? r.join(" ") : fail(`Give two numbers in every row. ${HOW}`))).join("\n"));
    }
    if (!data.every((r) => r && typeof r === "object")) fail(`I can't find numbers in this. ${HOW}`);
    const head = Object.keys(data[0]);
    return table(head, data.map((r) => head.map((k) => r[k] ?? "")));
  }

  // "0:03 68%, 0:12 42%", or two numbers on every line. Anything left over is an error, so nothing is read wrong in silence.
  const PAIR = /(\d+(?::[0-5]?\d){1,2}(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?(?:\s*(?:->|[-–](?=\s)|[,;=|→]|:(?=\s))\s*|\s+)(\d+(?:\.\d+)?)(?![\d.:])\s*%?/gi;
  function pairs(text) {
    const rows = [];
    for (const line of text.split(/\r?\n/)) {
      const clean = /[;\t]/.test(line) ? line.replace(/(\d),(\d)/g, "$1.$2") : line; // 12,5 is 12.5 in many countries
      const left = clean.replace(PAIR, (_, at, value) => { rows.push([time(at), Number(value)]); return " "; }).replace(/[\s,;|]+/g, " ").trim();
      if (left) fail(`I can't read “${left.slice(0, 60)}”. ${HOW}`);
    }
    return { rows, position: false, unit: text.includes("%") ? "percent" : "" };
  }

  function sheet(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim()), by = ["\t", ";", ","].find((c) => lines[0].includes(c));
    // A header has words in its first and second cell. "3s 68%" has none.
    return by && lines.length > 1 && cells(lines[0], by).filter((c) => /[a-z]/i.test(c) && time(c) === null && !/\d\s*%?$/.test(c)).length > 1
      ? table(cells(lines[0], by), lines.slice(1).map((l) => cells(l, by))) : pairs(text);
  }

  // input: the text of a file, typed pairs, or JSON that is already read. Gives { points: [{ at, percent }], assumed_start }, or throws an Error to show.
  function parse(input, seconds) {
    if (!(seconds > 0)) fail("The length of the video is missing.");
    let read;
    if (typeof input === "string") {
      const text = input.replace(/^\ufeff/, "").trim();
      if (!text) fail(`There are no numbers yet. ${HOW}`);
      if (text.length > TEXT) fail("This is too much text for one retention graph.");
      if (/^[[{]/.test(text)) { let data; try { data = JSON.parse(text); } catch { fail(`This JSON is damaged. ${HOW}`); } read = json(data); } else read = sheet(text);
    } else read = json(input);
    let { rows, position, unit } = read;
    if (!rows.length) fail(`I can't find numbers in this. ${HOW}`);
    if (rows.length > POINTS) fail("This is too much for one retention graph.");
    if (position) { const share = Math.max(...rows.map(([t]) => t)) <= 1.0001 ? 1 : 100; if (rows.some(([t]) => t > share * 1.0001)) fail("A position in the video can't be over 100%."); rows = rows.map(([t, v]) => [t / share * seconds, v]); }
    // Without a % sign or a header, numbers that never pass 5 are shares such as 0.68.
    if (unit === "ratio" || (!unit && Math.max(...rows.map(([, v]) => v)) <= 5)) rows = rows.map(([t, v]) => [t, v * 100]);
    rows = rows.map(([t, v]) => [round(t, 100), round(v)]).sort((a, b) => a[0] - b[0]);
    const late = rows.find(([t]) => t > seconds + 0.5);
    if (late) fail(`${clock(late[0])} is after the end of this video, which is ${clock(seconds)} long.`);
    if (rows.some(([, v]) => v > HIGHEST)) fail("A percentage is far too high. Give the share of viewers still watching.");
    const points = [];
    for (const [t, v] of rows) {
      const at = Math.min(t, seconds), last = points.at(-1);
      if (last?.at === at) { if (last.percent !== v) fail(`${clock(at)} is in there twice, with ${last.percent}% and ${v}%. Give one video at a time.`); } else points.push({ at, percent: v });
    }
    const assumed_start = points[0].at > 0.5 && points[0].percent <= 100; // by its meaning the graph starts at 100%
    if (assumed_start) points.unshift({ at: 0, percent: 100 });
    if (points.length < 2) fail(`One number is not enough to see a drop. ${HOW}`);
    return { points, assumed_start };
  }

  // Falls that are clearly steeper than the rest of this video. typed: only a few numbers, so a drop can be anywhere between two of them.
  function drops(points) {
    const kept = [points[0]];
    points.forEach((p, i) => { if (i && (p.at - kept.at(-1).at >= STEP - 0.001 || i === points.length - 1)) kept.push(p); });
    const steps = kept.slice(1).map((p, i) => ({ from: kept[i].at, to: p.at, before: kept[i].percent, after: p.percent })).filter((s) => s.to > s.from);
    const rate = (s) => (s.before - s.after) / (s.to - s.from), gaps = points.slice(1).map((p, i) => p.at - points[i].at).sort((a, b) => a - b);
    const typed = steps.length < 8 || gaps[gaps.length >> 1] > 2;
    // The usual loss: half of the time is lost faster, half slower.
    const sorted = steps.map((s) => ({ rate: Math.max(0, rate(s)), long: s.to - s.from })).sort((a, b) => a.rate - b.rate), half = sorted.reduce((n, s) => n + s.long, 0) / 2;
    let usual = 0, seen = 0;
    for (const s of sorted) { seen += s.long; usual = s.rate; if (seen >= half) break; }
    const out = [];
    for (const s of steps) {
      if (rate(s) < SLOWEST || rate(s) < (typed ? usual : usual * STEEP)) continue;
      const last = out.at(-1);
      if (!typed && last?.to === s.from) Object.assign(last, { to: s.to, after: s.after }); else out.push({ ...s });
    }
    const big = out.map((d) => ({ ...d, lost: round(d.before - d.after) })).filter((d) => d.lost >= (typed ? LEAST_TYPED : LEAST)).sort((a, b) => b.lost - a.lost || a.from - b.from);
    return { typed, usual: round(usual), drops: big.slice(0, MOST), more: Math.max(0, big.length - MOST) };
  }

  // What was measured on the screen or in the sound from 2 seconds before a drop until its end. gap: the step in next.js that is about the same thing.
  function causes(v, flags, { from, to }) {
    const start = from - BEFORE, near = (s) => s.to > start && s.at < to, out = [], range = (a, b) => `from ${clock(a)} to ${clock(b)}`;
    for (const f of flags.filter(near)) {
      if (f.kind === "dead") out.push({ kind: "dead_air", gap: "silence", from: f.at, to: f.to, text: `Dead air ${range(f.at, f.to)}.` });
      if (f.kind === "pause") out.push({ kind: "talking_pause", gap: "talking_pause", from: f.at, to: f.to, text: `Nobody talks ${range(f.at, f.to)}.` });
      if (f.kind === "still") out.push({ kind: "still_picture", gap: "still_picture", from: f.at, to: f.to, text: `The picture stands still ${range(f.at, f.to)}.` });
      if (f.kind === "flat") out.push({ kind: "flat_opening", gap: "opening_sound", from: f.at, to: f.to, text: "The sound of the first 3 seconds is flat." });
    }
    const edges = [0, ...v.cuts, v.seconds];
    edges.slice(1).forEach((end, i) => {
      const begin = edges[i], shown = Math.min(end, to) - begin; // how long the shot has been there when the drop ends
      if (end <= start || begin >= to) return;
      if (!i) { if (end > OPENING && shown > 0) out.push({ kind: "slow_first_cut", gap: "hook_pacing", from: 0, to: end, text: v.cuts.length ? `The first cut only comes at ${clock(end)}.` : "The video has no cuts." }); }
      else if (shown >= LONG && !out.some((c) => c.kind === "still_picture" && c.to > begin && c.from < end)) out.push({ kind: "long_shot", gap: "pacing", from: begin, to: end, text: `One shot stays for ${sec(end - begin)}, ${range(begin, end)}.` });
    });
    return out;
  }

  // video: { seconds, cuts }, flags: from signals.js, data: from parse(). Everything the timeline, the plan and the reports need.
  function report(video, flags, data) {
    const { points, assumed_start } = data, found = drops(points), known = points.at(-1).at, grid = Math.max(1, Math.floor(known * 10));
    const list = found.drops.map((d) => {
      const why = causes(video, flags, d), long = d.to - d.from;
      let hits = 0, all = 0;
      for (let k = 0; k <= grid; k++) { const from = k / 10; if (from + long > known + 0.05) break; all++; if (causes(video, flags, { from, to: from + long }).length) hits++; }
      return { ...d, from: round(d.from), to: round(d.to), wide: long > 2, ending: d.from >= video.seconds - ENDING, causes: why, by_chance: all ? Math.round(100 * hits / all) : 0,
        no_sound: !video.sound, no_picture: !video.still, new_shot: video.cuts.filter((t) => t > d.from - BEFORE && t <= d.to).at(-1) ?? null };
    });
    return { points, assumed_start, typed: found.typed, usual_loss: found.usual, known_until: known, drops: list, more_drops: found.more, about: ABOUT };
  }

  const fall = (d) => `Viewers fall from ${d.before}% to ${d.after}% between ${clock(d.from)} and ${clock(d.to)}.`;
  // What to say about one drop, in short sentences.
  function explain(d) {
    const end = d.ending ? " This is the end of the video, where people leave anyway." : "", wide = d.wide ? ` These two times are ${sec(d.to - d.from)} apart, so the real drop can be anywhere between them.` : "";
    const why = d.causes.length ? ` Right before or during it: ${d.causes.map((c) => c.text).join(" ")} That is a hint, no proof. ${d.by_chance}% of the moments in your video would match something too.`
      : ` We measured nothing special right before it: ${[...(d.no_sound ? [] : ["no dead air", "no flat opening"]), ...(d.no_picture ? [] : ["no long still picture"])].map((s) => `${s}, `).join("")}no late first cut and no long shot.${d.no_sound || d.no_picture ? ` The ${[d.no_sound && "sound", d.no_picture && "movement"].filter(Boolean).join(" and ")} of this video ${d.no_sound && d.no_picture ? "were" : "was"} not measured.` : ""}${d.new_shot === null ? "" : ` A new shot starts at ${clock(d.new_shot)}.`}`;
    return `${fall(d)}${wide}${why}${end}`;
  }

  const ABOUT = `The viewer numbers come from you, and we did not check them. A drop is a fall that is steeper than usual in your video. “Right before” means from ${BEFORE} seconds before the drop until its end. The numbers show when viewers leave, not why.`;
  globalThis.RETENTION = { parse, drops, report, explain, fall, ABOUT };
})();
