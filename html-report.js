// A report as a web page in one file: one checked video, two side by side, 2 to 5 in order (compare), or an old and a new cut (diff). There are no scripts, no fonts, no pictures and nothing to load, so it opens without internet and can be sent to anyone.
// Adds html(report) to EXPORT. For one or two videos the report is the same object that export.js turns into Markdown and JSON. A saved JSON report works too.
// compare: { ranking, videos } from compare.mjs. diff: { diff, videos } from diff.mjs.
// Every word goes through esc() and every number through num(), because names, titles and saved files come from outside.
(() => {
  const esc = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "").trim()
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0), round = (n) => Math.round(num(n) * 100) / 100;
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);
  const clock = (t) => { const n = Math.max(0, Math.round(num(t) * 10)); return `${Math.floor(n / 600)}:${String(Math.floor(n / 10) % 60).padStart(2, "0")}.${n % 10}`; };
  const span = (m) => (num(m.to) > num(m.from) ? `${clock(m.from)} to ${clock(m.to)}` : clock(m.from));
  const KINDS = { story: "story videos", business: "small business videos", explainer: "explainers" };
  const APPS = ["tiktok", "reels", "shorts"];

  const STYLE = `:root{--page:#f7f9fa;--card:#fff;--ink:#1a1c1d;--soft:#54585c;--line:#dfe3e6;--fill:#eef0f2;--red:#b71422;--pink:#ffe3e0;--deep:#7d0d17;--sound:#5a8fc7;--motion:#4ba287;--amber:#9c5a00;--sun:rgba(240,150,20,.3);--mint:#d8f3e6;--leaf:#0b5a3c;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--page:#101315;--card:#1b1f22;--ink:#eef1f3;--soft:#a9b1b7;--line:#31373c;--fill:#2a3035;--red:#ff8d86;--pink:#55201f;--deep:#ffd9d5;--sound:#5c96d3;--motion:#46a586;--amber:#ffb44d;--sun:rgba(255,170,50,.32);--mint:#164434;--leaf:#c4f5df}}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:17px/1.5 "Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%;overflow-wrap:anywhere}
main{max-width:860px;margin:0 auto;padding:36px 20px 60px}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;margin:0 0 6px}h2{font-size:22px;line-height:1.25;margin:0 0 12px}h3{font-size:17px;margin:20px 0 6px}p{margin:0 0 10px}ul{margin:0;padding-left:20px}li{margin:4px 0}
a{color:var(--red)}.soft{color:var(--soft);font-size:15px}.brand{color:var(--red);font-weight:700;margin:0 0 4px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;margin-top:18px}.card>:last-child{margin-bottom:0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}.big{font-size:52px;font-weight:750;line-height:1;margin:6px 0 10px}.big small{font-size:16px;font-weight:500;color:var(--soft)}
.bar{height:8px;border-radius:9px;background:var(--fill);overflow:hidden;margin-bottom:14px}.bar i{display:block;height:100%;background:var(--ink);border-radius:9px}
.part{border-top:1px solid var(--line);padding-top:9px;margin-top:9px}.part b{display:block}
.lane{margin:0 0 12px}.lane span{display:block;font-size:14px;color:var(--soft);margin-bottom:3px}.lane svg{display:block;width:100%;height:46px;background:var(--fill);border-radius:8px}.lane.cuts svg{height:62px}
.lane .open{fill:var(--pink)}.lane .cut{fill:var(--ink)}.lane .mark{fill:var(--sun)}.lane .sound{fill:var(--sound)}.lane .motion{fill:var(--motion)}.lane .viewers{fill:var(--red);opacity:.55}
.ticks{display:flex;justify-content:space-between;font-size:13px;color:var(--soft);font-variant-numeric:tabular-nums;margin-top:-6px}
table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:9px 12px 9px 0;border-top:1px solid var(--line);font-weight:400}thead th{border:0;font-size:14px;color:var(--soft)}tbody td{font-weight:650}tbody td+td{font-weight:400;color:var(--soft)}
.flag{border-left:4px solid var(--amber);padding:2px 0 2px 14px;margin:14px 0}.flag b{display:block}
.todo{list-style:none;padding:0;counter-reset:n}.todo>li{border-top:1px solid var(--line);padding:16px 0;margin:0}.todo>li:first-child{border:0;padding-top:4px}
.todo label{display:grid;grid-template-columns:26px 1fr;gap:12px;font-weight:700;font-size:18px;line-height:1.35;cursor:pointer}.todo input{width:24px;height:24px;margin:1px 0 0;accent-color:var(--red)}.todo .in{padding-left:38px}.todo li:has(input:checked) label{text-decoration:line-through;color:var(--soft)}
.tag{display:inline-block;font-size:13px;font-weight:650;border-radius:99px;padding:0 10px;background:var(--pink);color:var(--deep);margin:0 6px 0 0}.tag.choice{background:var(--fill);color:var(--soft)}
.tag.good{background:var(--mint);color:var(--leaf)}.wide{max-width:1040px}
.film{border-top:1px solid var(--line);padding-top:16px;margin-top:16px}.film:first-of-type{border:0;padding-top:0;margin-top:0}.film h3{margin:0 0 8px}.film .lane{margin-bottom:6px}.film .lane svg{height:32px}.film .lane.cuts svg{height:44px}.film .ticks{margin-top:0}.lane .past{fill:var(--card)}
.no{display:inline-block;min-width:26px;text-align:center;border-radius:99px;background:var(--ink);color:var(--card);font-size:14px;font-weight:700;padding:1px 7px;margin-right:8px}
.fast{font-size:13px;font-weight:650;color:var(--soft);display:block}.grid tbody td,.grid tbody td+td{font-weight:500;color:var(--ink)}.grid thead th{overflow-wrap:anywhere;min-width:44px}.grid tr.big1 td{font-size:20px;font-weight:700}
.rhythm svg{display:block;width:100%;height:110px;background:var(--fill);border-radius:8px}.rhythm .a{fill:var(--ink)}.rhythm .b{fill:var(--sound)}.key i{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 6px 0 0}.key span{margin-right:16px}
.change{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;margin:8px 0}.change div{background:var(--fill);border-radius:12px;padding:10px 14px}.change small{display:block;color:var(--soft)}
.order thead th,.order td{overflow-wrap:normal;white-space:nowrap}
code{font-size:14px;background:var(--fill);border-radius:6px;padding:2px 6px}
@media (max-width:620px){.many thead{display:none}.many tr{display:block;border-top:1px solid var(--line);padding:9px 0}.many tbody th{display:block;border:0;padding:0 0 4px}.many tbody td{display:inline-block;border:0;padding:0 14px 2px 0}.many tbody td::before{content:attr(data-n) " ";color:var(--soft);font-weight:700}.change{grid-template-columns:1fr;gap:6px}.change>span{display:none}
main{padding:24px 14px 40px}.two{grid-template-columns:1fr;gap:0}.card{padding:18px 16px;border-radius:16px}th,td{padding-right:8px;font-size:15px}.todo .in{padding-left:0}}
@media print{body{background:#fff}.card{break-inside:avoid}}`;

  const card = (id, title, body) => (body ? `<section class="card" id="${id}"><h2>${title}</h2>${body}</section>` : "");
  const p = (text, cls = "") => (text ? `<p${cls && ` class="${cls}"`}>${esc(text)}</p>` : "");
  const named = (name, text) => (text ? `<p><b>${name}:</b> ${esc(text)}</p>` : "");

  function score(name, about, s, pack) {
    if (!s) return "";
    const n = Math.max(0, Math.min(100, Math.round(num(s.score))));
    return `<section class="card"><h2>${name}</h2><p class="soft">${about}</p><p class="big">${n} <small>out of 100</small></p><div class="bar"><i style="width:${n}%"></i></div>${list(s.parts).map((x) => `<div class="part">${esc(x.label)}<b>${esc(x.show)}</b><span class="soft">${pack ? `This pack: ${esc(x.showRange)}` : `Breakouts ${esc(x.showHits)}, others ${esc(x.showOthers)}`}. Faster than ${num(x.rank)} of 100.</span></div>`).join("")}</section>`;
  }

  // Cuts, sound, movement and viewers on one time scale. The first 3 seconds and the flagged moments are shaded. longest: the length of the scale, when several videos share it.
  function strip(r, flags, longest = 0) {
    const own = Math.max(num(r.seconds), 0.1), seconds = Math.max(own, num(longest)), wide = round(seconds * 10), x = (t) => round(Math.max(0, Math.min(seconds, num(t))) * 10), cuts = list(r.cuts);
    const rect = (cls, from, to) => `<rect class="${cls}" x="${x(from)}" y="0" width="${round(x(to) - x(from))}" height="100"/>`, marks = (cuts) => flags.filter((f) => cuts || !["framing", "light"].includes(f.kind)).map((f) => rect("mark", f.at, f.to)).join(""); // the same framing and the light are about the cuts, so only their lane shows it
    const lane = (cls, name, inside) => `<div class="lane ${cls}"><span>${name}</span><svg viewBox="0 0 ${wide} 100" preserveAspectRatio="none" role="img" aria-label="${name}">${rect("open", 0, 3)}${inside}${marks(cls === "cuts")}${own < seconds ? rect("past", own, seconds) : ""}</svg></div>`;
    const curve = (cls, values, height) => `<path class="${cls}" d="M0 100${values.map((v, i) => `L${i} ${round(100 - Math.max(0, Math.min(100, height(num(v)))))}H${i + 1}`).join("")}V100Z"/>`;
    const energy = list(r.signals?.sound?.energy), motion = list(r.signals?.motion), viewers = list((r.next?.retention || r.retention)?.points), top = Math.max(100, ...viewers.map((v) => num(v.percent)));
    const thick = Math.max(0.6, wide / 420);
    return lane("cuts", `${cuts.length} cut${cuts.length === 1 ? "" : "s"}`, cuts.map((t) => `<rect class="cut" x="${round(x(t) - thick / 2)}" y="0" width="${round(thick)}" height="100"/>`).join(""))
      + (energy.length ? lane("", "Sound", curve("sound", energy, (v) => (100 * (v + 60)) / 60)) : "") + (motion.length ? lane("", "Movement", curve("motion", motion, (v) => 10 * Math.sqrt(Math.max(0, v)))) : "")
      + (viewers.length > 1 ? lane("", "Viewers still watching", `<path class="viewers" d="M${x(viewers[0].at)} 100${viewers.map((v) => `L${x(v.at)} ${round(100 - (100 * num(v.percent)) / top)}`).join("")}V100Z"/>`) : "")
      + `<div class="ticks">${[0, 0.25, 0.5, 0.75, 1].map((k) => `<span>${clock(seconds * k)}</span>`).join("")}</div>${longest ? "" : `<p class="soft">${colours(flags)}</p>`}`;
  }
  const colours = (flags) => `Pink is the first 3 seconds.${flags.length ? " Orange is a flagged moment." : ""}`;

  function signals(s, pack) {
    const rows = list(s?.rows);
    return rows.length ? `<table><thead><tr><th scope="col">Measure</th><th scope="col">Your video</th>${pack ? `<th scope="col">${esc(pack)}</th>` : ""}</tr></thead><tbody>${rows.map((x) => `<tr><th scope="row">${esc(x.label)}</th><td>${esc(x.show)}</td>${pack ? `<td>${esc(x.range)}</td>` : ""}</tr>`).join("")}</tbody></table>` : "";
  }

  function safe(r) {
    const z = r.next?.safe_zones, text = r.signals?.safe;
    if (!z) return text === null ? p("This video is not 9:16, so the buttons of the apps were not checked.") : Array.isArray(text) ? p("We found no captions or titles in this video.") : "";
    return `<table><thead><tr><th scope="col">App</th><th scope="col">Text covered, by our estimate</th></tr></thead><tbody>${APPS.filter((id) => z.apps?.[id]).map((id) => `<tr><th scope="row">${esc(z.apps[id].name)}</th><td>${num(z.apps[id].share)}% of the time with text</td></tr>`).join("")}</tbody></table>${list(z.moments).map((m) => `<div class="flag"><b>${span(m)}</b>${esc(list(m.apps).map((id) => z.apps?.[id]?.name).filter(Boolean).join(", "))} would cover text here. Under: ${esc(list(m.under).join(", ").toLowerCase())}.</div>`).join("") || p("No text sits under the buttons of these apps.")}${p(z.about, "soft")}`;
  }

  const flag = (f) => `<div class="flag"><b>${clock(f.at)} to ${clock(f.to)}: ${esc(f.title)}</b>${esc(f.text)} <span class="soft">Tip: ${esc(f.fix ?? f.tip)}</span></div>`;

  function plan(n) {
    if (!n) return "";
    const box = (title, inside) => `<li><label><input type="checkbox"><span>${esc(title)}</span></label><div class="in">${inside}</div></li>`, fixes = list(n.fixes), study = list(n.research);
    const video = (v) => (/^[\w-]{1,20}$/.test(v.id ?? "") ? `<li><a href="https://www.youtube.com/shorts/${v.id}" rel="noreferrer">${esc(v.title)}</a> by ${esc(v.creator)}. ${esc(v.shows)}.</li>` : "");
    return `${p(n.summary)}${fixes.length ? `<h3>Fix, in this order</h3><ul class="todo">${fixes.map((f) => box(f.title, `<span class="tag${f.kind === "problem" ? "" : " choice"}">${f.kind === "problem" ? "Measured" : "Your choice"}</span>${list(f.moments).length ? `<span class="soft">At ${list(f.moments).map(span).join(", ")}</span>` : ""}${p(f.fact)}${named("Ask yourself first", f.ask_first)}${named("Do", f.action)}${named("Then check", f.check)}${p(f.caution, "soft")}`)).join("")}</ul>` : ""}
${study.length ? `<h3>Research</h3><ul class="todo">${study.map((s) => box(`${String(s.topic ?? "")[0]?.toUpperCase() ?? ""}${String(s.topic ?? "").slice(1)}`, `${p(s.look_for)}${p(s.numbers)}${p(s.note, "soft")}<ul>${list(s.from_pack).map((v) => `<li>${esc(v.name)}, from your pack. ${esc(v.shows)}.</li>`).join("")}${list(s.videos).map(video).join("")}</ul>${s.search ? p(`Search for: ${s.search}`, "soft") : ""}`)).join("")}</ul>` : ""}
${list(n.keep).length ? `<h3>Keep this</h3><ul>${list(n.keep).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${list(n.estimates).length ? `<h3>Estimates</h3><ul>${list(n.estimates).map((e) => `<li><b>${esc(e.topic)}:</b> ${esc(e.text)}</li>`).join("")}</ul>` : ""}${list(n.not_measured).length ? `<h3>What the numbers can't tell</h3><ul>${list(n.not_measured).map((e) => `<li><b>${esc(e.topic)}:</b> ${esc(e.how)}</li>`).join("")}</ul>` : ""}${p(n.about, "soft")}`;
  }

  function opening(o) {
    if (!o) return "";
    return `<p><b>“${esc(o.line)}”</b></p>${list(o.facts).map((t) => p(t)).join("")}${list(o.tips).length ? `<ul>${list(o.tips).map((t) => `<li><b>${esc(t.title)}.</b> ${esc(t.text)}</li>`).join("")}</ul>` : ""}${p(o.about, "soft")}`;
  }

  // The page around every report. body: finished HTML.
  const shell = (title, head, body, foot, wide) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>ArchEnder report: ${title}</title>
<style>${STYLE}</style>
</head>
<body>
<main${wide ? ` class="wide"` : ""}>
<header><p class="brand">ArchEnder report</p><h1>${title}</h1><p class="soft">${head}</p></header>
${body}
<p class="soft" style="margin-top:22px">${foot} This file loads nothing from the internet${/<a href/.test(body) ? " and only links to YouTube" : ""}.</p>
</main>
</body>
</html>
`;
  const made = (r) => (r.made ? ` Made on ${esc(r.made)}.` : ""), HERE = "Made on the computer of the person who checked these videos.";
  const nextTo = (pack, genre) => (pack ? `next to the pack “${esc(pack)}”` : Object.hasOwn(KINDS, genre ?? "") ? `next to our measured ${KINDS[genre]}` : "not compared with other videos");
  const claimList = (claims) => { const all = list(claims).map((c) => `<li style="margin:10px 0"><span class="tag${c.mark === "proven" ? "" : " choice"}">${c.mark === "proven" ? "Proven" : "Guess"}</span>${esc(c.text)}</li>`).join(""); return all && `<ul style="list-style:none;padding:0">${all}</ul>`; };

  // Several videos under each other on one time scale. films: [{ tag, name, seconds, cuts, signals }]
  function strips(films) {
    const longest = Math.max(0.1, ...films.map((f) => num(f.seconds))), flags = films.map((f) => list(f.signals?.flags));
    return films.map((f, i) => `<div class="film"><h3><span class="no">${f.tag}</span>${esc(f.name)} <span class="soft">${clock(f.seconds)} long</span></h3>${strip(f, flags[i], longest)}${flags[i].length ? `<p class="soft">Flagged: ${flags[i].map((x) => `${clock(x.at)} to ${clock(x.to)}, ${esc(x.title)}`).join("; ")}.</p>` : ""}</div>`).join("") + `<p class="soft" style="margin-top:14px">All videos use the same time scale. ${colours(flags.flat())}</p>`;
  }
  // heads: the column names. rows: [{ label, cells: finished HTML, big? }]. many: on a phone the cells go under the label, each with its number.
  const grid = (heads, rows, many) => `<table class="grid${many ? " many" : ""}"><thead><tr><th scope="col">Measure</th>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((x) => `<tr${x.big ? ` class="big1"` : ""}><th scope="row">${esc(x.label)}</th>${x.cells.map((c, i) => `<td${many ? ` data-n="${i + 1}"` : ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

  // r.versus from report.js, or a saved JSON report, which has the same parts one level higher.
  function versusPage(r) {
    const v = r.versus || r, a = v.a || {}, b = v.b || {}, films = [a, b].map((x, i) => ({ ...x, tag: "AB"[i], name: x.name || `Video ${"AB"[i]}` })), title = films.map((f) => esc(f.name)).join(" and ");
    const meaning = a.diagnosis?.meaning || b.diagnosis?.meaning || r.meaning, side = (row, k) => `${esc(row[k])}${row.faster === k ? `<span class="fast">Faster</span>` : ""}`;
    const ra = list(v.rhythm?.a), rb = list(v.rhythm?.b), n = Math.max(ra.length, rb.length), top = Math.max(1, ...ra.map(num), ...rb.map(num)), step = num(v.rhythm?.step) || 5;
    const bar = (cls, x, count) => (num(count) > 0 ? `<rect class="${cls}" x="${x}" y="${round(100 - (92 * num(count)) / top)}" width="3" height="${round((92 * num(count)) / top)}"/>` : "");
    const rhythm = n ? `<p class="soft">Cuts in every ${step} seconds. The highest bar is ${top}.</p><p class="key"><span><i style="background:var(--ink)"></i>A</span><span><i style="background:var(--sound)"></i>B</span></p><div class="rhythm"><svg viewBox="0 0 ${n * 10} 100" preserveAspectRatio="none" role="img" aria-label="Cuts in every ${step} seconds. A: ${ra.map(num).join(", ")}. B: ${rb.map(num).join(", ")}.">${Array.from({ length: n }, (_, i) => bar("a", i * 10 + 1.5, ra[i]) + bar("b", i * 10 + 5.5, rb[i])).join("")}</svg></div><div class="ticks" style="margin-top:4px"><span>${clock(0)}</span><span>${clock(n * step)}</span></div>` : "";
    return shell(title, `Two videos side by side, ${nextTo(v.pack, v.genre)}.${made(r)}`, `${card("strips", "The two edits", strips(films))}
${card("numbers", "Numbers side by side", `<p class="soft">“Faster” means more cuts in the opening or shorter waits, never better.</p>${grid(films.map((f) => `<span class="no">${f.tag}</span>${esc(f.name)}`), list(v.rows).map((x) => ({ label: x.label, big: x.key === "hook" || x.key === "pacing", cells: [side(x, "a"), side(x, "b")] })))}${p(meaning || "There are no scores, because these videos were not compared with others.", "soft")}`)}
${card("rhythm", "Cut rhythm", rhythm)}
${card("claims", "What the numbers say", claimList(v.claims))}`, HERE);
  }

  function comparePage(r) {
    const c = r.ranking || {}, rows = list(c.videos), by = (name) => list(r.videos).find((v) => v.name === name) || {}, badge = (v) => `<span class="no">${num(v.place)}</span>`;
    const films = rows.map((v) => { const film = by(v.name); return { tag: num(v.place), name: v.name, seconds: v.seconds, cuts: film.cuts, signals: film.cuts ? globalThis.SIGNALS.report(film) : null }; });
    const time = (t) => (t === null || t === undefined ? "No cuts" : `${round(t)} s`), best = (name, x) => (x ? `<div class="part">Strongest measured ${name}<b>${list(x.names).map(esc).join(" and ")}</b><span class="soft">${esc(x.why)}</span></div>` : "");
    const all = (label, get, big) => ({ label, big, cells: rows.map((v) => esc(get(v))) }), show = (key) => (v) => v[key]?.show ?? "", apps = [["tiktok", "TikTok"], ["reels", "Instagram Reels"], ["shorts", "YouTube Shorts"]];
    const numbers = [all("Hook score", (v) => v.hook_score, true), all("Pacing score", (v) => v.pacing_score, true), all("First cut", (v) => time(v.first_cut)), all("Cuts in the first 3 seconds", (v) => v.opening_cuts), all("New shot every", (v) => time(v.new_shot_every)), all("Longest shot", (v) => time(v.longest_shot)), all("Number of cuts", (v) => v.cuts), all("Length", (v) => time(v.seconds)),
      all("Loudness", show("loudness")), all("Biggest sound jump in the first 3 seconds", show("sound_jump")), all("Dead air", (v) => (v.dead_air?.value ? `${v.dead_air.show}, ${v.dead_air_share?.show}` : v.dead_air?.show)), all("Movement, share of the picture", show("movement")), all("Cuts that keep the framing, estimate", show("same_framing")),
      ...apps.map(([id, name]) => all(`Text under ${name} buttons, estimate`, (v) => (v.covered_text?.apps ? `${v.covered_text.apps[id]}%` : v.covered_text?.show))), ...[["soft_background", "Soft background, estimate"], ["motion_blur", "Motion blur, estimate"]].map(([key, label]) => all(label, (v) => (typeof v[key]?.value === "number" ? `${v[key].value}%` : v[key]?.show))), all("Measured problems", (v) => v.problems)];
    const order = `<table class="order"><thead><tr><th scope="col">Video</th><th scope="col">Hook</th><th scope="col">Pacing</th><th scope="col">Problems</th></tr></thead><tbody>${rows.map((v) => `<tr><th scope="row">${badge(v)}${esc(v.name)}</th><td>${num(v.hook_score)}</td><td>${num(v.pacing_score)}</td><td>${num(v.problems)}</td></tr>`).join("")}</tbody></table>`;
    const fix = (v) => { const f = v.top_fix; return `<div class="film"><h3>${badge(v)}${esc(v.name)}</h3>${f ? `<p><span class="tag${f.kind === "problem" ? "" : " choice"}">${f.kind === "problem" ? "Measured" : "Your choice"}</span><b>${esc(f.title)}</b></p>${p(f.fact)}${named("Ask yourself first", f.ask_first)}${named("Do", f.action)}` : p("Nothing was measured to fix. The numbers can't judge the idea or the story.")}</div>`; };
    const said = rows.filter((v) => v.opening_line).map((v) => `<div class="film"><h3>${badge(v)}${esc(v.name)}</h3>${opening({ ...v.opening_line, about: "" })}</div>`).join(""), about = rows.find((v) => v.opening_line)?.opening_line.about;
    const skipped = list(c.skipped).map((x) => `<p><b>${esc(x.file)}</b>: ${esc(x.fix ? String(x.why).slice(0, -String(x.fix).length) : x.why)}${x.fix ? `<code>${esc(x.fix)}</code>` : ""}</p>`).join("");
    return shell(`${rows.length} videos compared`, `${rows.length} videos, next to ${esc(c.compared_with)}.${made(r)}`, `${card("order", "In order", `${order}${best("opener", c.strongest?.opener)}${best("pacing", c.strongest?.pacing)}<div style="margin-top:14px">${p(c.about, "soft")}</div>`)}
${card("strips", "The edits", strips(films))}
${card("next", "First fix for each video", rows.map(fix).join(""))}
${card("numbers", "Every number", grid(rows.map((v) => `${badge(v)}${esc(v.name)}`), numbers, true))}
${card("opening", "Opening lines", said && said + p(about, "soft"))}
${card("skipped", "Not measured", skipped)}`, HERE, true);
  }

  const RESULTS = { fixed: ["Fixed", " good"], smaller: ["Smaller", " good"], new: ["New problem", ""], bigger: ["Bigger", ""], same: ["Still there", ""], unknown: ["Can't tell", " choice"] };
  function diffPage(r) {
    const d = r.diff || {}, films = [d.old, d.new].map((x, i) => ({ ...x, tag: ["Old", "New"][i], signals: r.videos?.[i] ? globalThis.SIGNALS.report(r.videos[i]) : null }));
    const at = (m) => (list(m).length ? `<small>At ${list(m).map(span).join(", ")}</small>` : "");
    const row = (x) => `<div class="film"><p><span class="tag${RESULTS[x.result][1]}">${RESULTS[x.result][0]}</span><b>${esc(x.label)}</b></p><div class="change"><div><small>Old</small>${esc(x.old?.show)}${at(x.old?.moments)}</div><span aria-hidden="true">→</span><div><small>New</small>${esc(x.new?.show)}${at(x.new?.moments)}</div></div>${p(x.note)}</div>`;
    const part = (...results) => list(d.problems).filter((x) => results.includes(x.result)).map(row).join(""), C = globalThis.CHANGES, fixes = list(C.fixesOf(d)), quiet = (s) => (list(s.moments).length ? list(s.moments).map((m) => `<span style="white-space:nowrap">${span(m)}</span>`).join("<br>") : `<span class="soft">${esc(s.none)}</span>`);
    const views = C.framingSides(d), framed = (s) => (list(s.moments).length ? list(s.moments).map((m) => `<span style="white-space:nowrap">${span(m)}</span>, ${num(m.shots)} shots`).join("<br>") : esc(s.none));
    const step = (f) => `<li><label><input type="checkbox"><span>${esc(f.title)}</span></label><div class="in"><span class="tag${f.kind === "problem" ? "" : " choice"}">${f.kind === "problem" ? C.KIND.problem : C.KIND.choice}</span>${list(f.moments).length ? `<span class="soft">At ${list(f.moments).map(span).join(", ")}</span>` : ""}${p(f.fact)}${named("Ask yourself first", f.ask_first)}${named("Do", f.action)}</div></li>`;
    return shell(`${esc(d.old?.name)} → ${esc(d.new?.name)}`, `An old cut and a new cut${d.compared_with ? `, next to ${esc(d.compared_with)}` : ""}.${made(r)}${d.assumed_kind ? ` ${esc(d.assumed_kind)}` : ""}`, `<section class="card" id="summary"><p style="font-size:20px;font-weight:650">${esc(d.summary)}</p>${p(d.about, "soft")}</section>
${card("next", "Fix next in the new cut, in this order", `${fixes.some((f) => f.kind === "problem") ? "" : p(C.NONE_LEFT)}${fixes.length ? `<ul class="todo">${fixes.map(step).join("")}</ul>` : ""}${p(C.moreFixes(d), "soft")}`)}
${card("silences", "Silent moments and pauses", d.silences ? `<table class="grid"><thead><tr><th scope="col">Kind</th><th scope="col">Old</th><th scope="col">New</th></tr></thead><tbody>${C.silenceRows(d).map((x) => `<tr><th scope="row">${esc(x.label)}</th><td>${quiet(x.old)}</td><td>${quiet(x.new)}</td></tr>`).join("")}</tbody></table><p class="soft" style="margin-top:12px">${esc(C.SILENCE_NOTE)}</p>` : "")}
${card("framing", "Shots with the same framing", views ? `<div class="change"><div><small>Old</small>${framed(views.old)}</div><span aria-hidden="true">→</span><div><small>New</small>${framed(views.new)}</div></div>${p(C.FRAMING_NOTE, "soft")}` : "")}
${card("improved", "What improved", part("fixed", "smaller") || p("No measured problem got smaller."))}
${card("worse", "What got worse", part("new", "bigger") || p("No measured problem is new or bigger."))}
${card("open", "Still open", part("same", "unknown"))}
${card("strips", "The two cuts", strips(films))}
${card("numbers", "Every number", `<table class="grid"><thead><tr><th scope="col">Measure</th><th scope="col">Old</th><th scope="col">New</th><th scope="col">Change</th></tr></thead><tbody>${list(d.numbers).map((x) => `<tr><th scope="row">${esc(x.label)}</th><td>${esc(x.old?.show)}</td><td>${esc(x.new?.show)}</td><td>${esc(x.show)}</td></tr>`).join("")}</tbody></table>`)}`, HERE);
  }

  // r: { kind: "check", … }. See checkMarkdown in export.js.
  function checkPage(r) {
    const d = r.diagnosis, pack = d?.pack, flags = list(r.signals?.flags), others = flags.filter((f) => f.kind !== "covered");
    return shell(esc(r.name || "Your video"), `${clock(r.seconds)} long, ${nextTo(r.pack, r.genre)}.${made(r)}`, `${d ? `<div class="two" id="scores">${score("Hook score", "The first 3 seconds", d.hook, pack)}${score("Pacing score", "The whole video", d.pacing, pack)}</div><div style="margin-top:14px">${p(d.meaning, "soft")}</div>` : `<section class="card" id="scores">${p("There are no scores, because this video was not compared with others.")}</section>`}
${card("next", "What to research &amp; fix next", plan(r.next))}
${card("strip", "Your edit", strip(r, flags))}
${card("flags", "Flagged moments", r.signals ? others.map(flag).join("") || p("No dead air, flat opening, long still picture, repeated framing or jumping light found.") : "")}
${card("safe", "Text and the buttons of the app", safe(r))}
${card("signals", "Sound and movement", signals(r.signals, pack))}
${card("opening", "Your opening line", opening(r.next?.opening_line))}
${card("claims", "What the numbers say", `${claimList(r.claims)}${list(r.notes).map((t) => p(t, "soft")).join("")}`)}`, "Made on the computer of the person who checked this video.");
  }

  const PAGES = { check: checkPage, versus: versusPage, compare: comparePage, diff: diffPage };
  globalThis.EXPORT.html = (r = {}) => {
    if (!Object.hasOwn(PAGES, r.kind ?? "")) throw new Error("This kind of report can't be a web page.");
    return PAGES[r.kind](r);
  };
})();
