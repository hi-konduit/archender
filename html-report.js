// The report of one checked video as a web page in one file: no scripts, no fonts, no pictures and nothing to load, so it opens without internet and can be sent to anyone.
// Adds html(report) to EXPORT. The report is the same object that export.js turns into Markdown and JSON. A saved JSON report works too.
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

  const STYLE = `:root{--page:#f7f9fa;--card:#fff;--ink:#1a1c1d;--soft:#54585c;--line:#dfe3e6;--fill:#eef0f2;--red:#b71422;--pink:#ffe3e0;--deep:#7d0d17;--sound:#5a8fc7;--motion:#4ba287;--amber:#9c5a00;--sun:rgba(240,150,20,.3);color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--page:#101315;--card:#1b1f22;--ink:#eef1f3;--soft:#a9b1b7;--line:#31373c;--fill:#2a3035;--red:#ff8d86;--pink:#55201f;--deep:#ffd9d5;--sound:#5c96d3;--motion:#46a586;--amber:#ffb44d;--sun:rgba(255,170,50,.32)}}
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
@media (max-width:620px){main{padding:24px 14px 40px}.two{grid-template-columns:1fr;gap:0}.card{padding:18px 16px;border-radius:16px}th,td{padding-right:8px;font-size:15px}.todo .in{padding-left:0}}
@media print{body{background:#fff}.card{break-inside:avoid}}`;

  const card = (id, title, body) => (body ? `<section class="card" id="${id}"><h2>${title}</h2>${body}</section>` : "");
  const p = (text, cls = "") => (text ? `<p${cls && ` class="${cls}"`}>${esc(text)}</p>` : "");
  const named = (name, text) => (text ? `<p><b>${name}:</b> ${esc(text)}</p>` : "");

  function score(name, about, s, pack) {
    if (!s) return "";
    const n = Math.max(0, Math.min(100, Math.round(num(s.score))));
    return `<section class="card"><h2>${name}</h2><p class="soft">${about}</p><p class="big">${n} <small>out of 100</small></p><div class="bar"><i style="width:${n}%"></i></div>${list(s.parts).map((x) => `<div class="part">${esc(x.label)}<b>${esc(x.show)}</b><span class="soft">${pack ? `This pack: ${esc(x.showRange)}` : `Breakouts ${esc(x.showHits)}, others ${esc(x.showOthers)}`}. Faster than ${num(x.rank)} of 100.</span></div>`).join("")}</section>`;
  }

  // Cuts, sound, movement and viewers on one time scale. The first 3 seconds and the flagged moments are shaded.
  function strip(r, flags) {
    const seconds = Math.max(num(r.seconds), 0.1), wide = round(seconds * 10), x = (t) => round(Math.max(0, Math.min(seconds, num(t))) * 10), cuts = list(r.cuts);
    const rect = (cls, from, to) => `<rect class="${cls}" x="${x(from)}" y="0" width="${round(x(to) - x(from))}" height="100"/>`, marks = flags.map((f) => rect("mark", f.at, f.to)).join("");
    const lane = (cls, name, inside) => `<div class="lane ${cls}"><span>${name}</span><svg viewBox="0 0 ${wide} 100" preserveAspectRatio="none" role="img" aria-label="${name}">${rect("open", 0, 3)}${inside}${marks}</svg></div>`;
    const curve = (cls, values, height) => `<path class="${cls}" d="M0 100${values.map((v, i) => `L${i} ${round(100 - Math.max(0, Math.min(100, height(num(v)))))}H${i + 1}`).join("")}V100Z"/>`;
    const energy = list(r.signals?.sound?.energy), motion = list(r.signals?.motion), viewers = list((r.next?.retention || r.retention)?.points), top = Math.max(100, ...viewers.map((v) => num(v.percent)));
    const thick = Math.max(0.6, wide / 420);
    return lane("cuts", `${cuts.length} cut${cuts.length === 1 ? "" : "s"}`, cuts.map((t) => `<rect class="cut" x="${round(x(t) - thick / 2)}" y="0" width="${round(thick)}" height="100"/>`).join(""))
      + (energy.length ? lane("", "Sound", curve("sound", energy, (v) => (100 * (v + 60)) / 60)) : "") + (motion.length ? lane("", "Movement", curve("motion", motion, (v) => 10 * Math.sqrt(Math.max(0, v)))) : "")
      + (viewers.length > 1 ? lane("", "Viewers still watching", `<path class="viewers" d="M${x(viewers[0].at)} 100${viewers.map((v) => `L${x(v.at)} ${round(100 - (100 * num(v.percent)) / top)}`).join("")}V100Z"/>`) : "")
      + `<div class="ticks">${[0, 0.25, 0.5, 0.75, 1].map((k) => `<span>${clock(seconds * k)}</span>`).join("")}</div><p class="soft">Pink is the first 3 seconds.${flags.length ? " Orange is a flagged moment." : ""}</p>`;
  }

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

  // r: { kind: "check", … }. See checkMarkdown in export.js.
  function html(r = {}) {
    if (r.kind !== "check") throw new Error("Only the report of one video can be a web page.");
    const d = r.diagnosis, pack = d?.pack, flags = list(r.signals?.flags), others = flags.filter((f) => f.kind !== "covered"), name = esc(r.name || "Your video");
    const next = r.pack ? `next to the pack “${esc(r.pack)}”` : KINDS[r.genre] ? `next to our measured ${KINDS[r.genre]}` : "not compared with other videos";
    const claims = list(r.claims).map((c) => `<li style="margin:10px 0"><span class="tag${c.mark === "proven" ? "" : " choice"}">${c.mark === "proven" ? "Proven" : "Guess"}</span>${esc(c.text)}</li>`).join("");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>ArchEnder report: ${name}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header><p class="brand">ArchEnder report</p><h1>${name}</h1><p class="soft">${clock(r.seconds)} long, ${next}.${r.made ? ` Made on ${esc(r.made)}.` : ""}</p></header>
${d ? `<div class="two" id="scores">${score("Hook score", "The first 3 seconds", d.hook, pack)}${score("Pacing score", "The whole video", d.pacing, pack)}</div><div style="margin-top:14px">${p(d.meaning, "soft")}</div>` : `<section class="card" id="scores">${p("There are no scores, because this video was not compared with others.")}</section>`}
${card("next", "What to research &amp; fix next", plan(r.next))}
${card("strip", "Your edit", strip(r, flags))}
${card("flags", "Flagged moments", r.signals ? others.map(flag).join("") || p("No dead air, flat opening or long still picture found.") : "")}
${card("safe", "Text and the buttons of the app", safe(r))}
${card("signals", "Sound and movement", signals(r.signals, pack))}
${card("opening", "Your opening line", opening(r.next?.opening_line))}
${card("claims", "What the numbers say", `${claims && `<ul style="list-style:none;padding:0">${claims}</ul>`}${list(r.notes).map((t) => p(t, "soft")).join("")}`)}
<p class="soft" style="margin-top:22px">Made on the computer of the person who checked this video. This file loads nothing from the internet and only links to YouTube.</p>
</main>
</body>
</html>
`;
  }

  globalThis.EXPORT.html = html;
})();
