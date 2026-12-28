// Puts 2 to 5 of your own videos in order, by what was measured. Used by "archender compare" and by the MCP tool compare_videos.
import { writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { open, transcript } from "./films.mjs";
const { LIBRARY: L, ENGINE: E, NEXT, PACKS, REPORT, SIGNALS, CHECK, EXPORT } = globalThis;
export const KINDS = Object.keys(E.GENRES);
const round1 = (n) => Math.round(n * 10) / 10, sec = (n) => `${round1(n)} second${round1(n) === 1 ? "" : "s"}`;
const ABOUT = "The order is the middle of the hook score and the pacing score. With the same middle, fewer measured problems comes first, and then the bigger sound jump. A score says how fast a video is cut, not how good it is. Nothing here predicts views. Soft background, motion blur and text under app buttons are estimates.";

// Two files can have the same name. The second one gets "(2)".
function apart(videos) {
  const taken = new Set();
  return videos.map((v) => { let name = v.name; for (let i = 2; taken.has(name); i++) name = `${v.name} (${i})`; taken.add(name); return name === v.name ? v : { ...v, name }; });
}

// videos: 2 to 5 measured videos. kind: a kind of Short from the library, or null to compare them only with each other.
export function rank(videos, kind = null) {
  const named = apart(videos), bench = kind || { name: "this comparison", videos: named };
  const rows = named.map((v) => {
    const d = REPORT.diagnose(v, bench, L), { fixes, safe_zones, opening_line } = NEXT.plan(v, bench, L), now = Object.fromEntries(SIGNALS.rows(v).map((r) => [r.key, r])), first = fixes[0];
    const n = (key) => ({ value: now[key].value, show: now[key].show });
    return { place: 0, name: v.name, seconds: v.seconds, speed: (d.hook.score + d.pacing.score) / 2, hook_score: d.hook.score, pacing_score: d.pacing.score,
      first_cut: v.cuts[0] ?? null, opening_cuts: d.opening.cuts, new_shot_every: d.pacing.parts[0].value, longest_shot: d.pacing.parts[1].value, cuts: v.cuts.length,
      loudness: n("loudness"), sound_jump: n("sound_jump"), dead_air: n("dead_air"), dead_air_share: n("dead_share"), movement: n("movement"), soft_background: n("soft_back"), motion_blur: n("smear"), covered_text: { ...n("covered"), apps: safe_zones ? Object.fromEntries(Object.entries(safe_zones.apps).map(([id, a]) => [id, a.share])) : null, at: safe_zones ? safe_zones.moments.map((m) => m.from) : [] },
      opening_line: opening_line ?? null,
      lower_score: d.hook.score === d.pacing.score ? null : d.hook.score < d.pacing.score ? "hook" : "pacing",
      problems: fixes.filter((f) => f.kind === "problem").length,
      top_fix: first ? { title: first.title, kind: first.kind, at: first.moments.map((m) => round1(m.from)), fact: first.fact, action: first.action, ask_first: first.ask_first } : null };
  });
  const jump = (r) => r.sound_jump.value ?? -1;
  rows.sort((a, b) => b.speed - a.speed || a.problems - b.problems || jump(b) - jump(a));
  rows.forEach((r, i) => { r.place = i + 1; });
  // The best on one number, and on the next one when they are equal. Several names when nothing separates them.
  const best = (...by) => { let left = rows; for (const f of by) { const top = Math.max(...left.map(f)); left = left.filter((r) => f(r) === top); } return left; };
  const names = (list) => list.map((r) => r.name);
  const opener = best((r) => r.hook_score, jump), pacing = best((r) => r.pacing_score, (r) => -r.new_shot_every);
  return {
    compared_with: kind ? `our measured ${E.GENRES[kind].name}` : "each other", kind, videos: rows,
    strongest: {
      opener: { names: names(opener), why: `Hook score ${opener[0].hook_score} of 100, ${opener[0].first_cut === null ? "no cuts" : `first cut at ${NEXT.clock(opener[0].first_cut)}`}, ${opener[0].opening_cuts} cut${opener[0].opening_cuts === 1 ? "" : "s"} in the first 3 seconds, biggest sound jump ${opener[0].sound_jump.show}.` },
      pacing: { names: names(pacing), why: `Pacing score ${pacing[0].pacing_score} of 100, a new shot about every ${sec(pacing[0].new_shot_every)}, longest shot ${sec(pacing[0].longest_shot)}.` },
    },
    skipped: [], about: `${ABOUT}${kind ? "" : " The scores compare these videos only with each other, so they move in big steps. Give a kind to compare with real Shorts."}`,
  };
}

// transcripts: one for each file, in the same order, or null for none. Gives the ranking, and the measured videos behind it.
export async function measured(files, kind = null, onProgress, transcripts = []) {
  if (!Array.isArray(files) || files.length < PACKS.LEAST || files.length > PACKS.MOST || !files.every((f) => typeof f === "string" && f)) throw new Error(`Give ${PACKS.LEAST} to ${PACKS.MOST} files: videos, or JSON reports saved by ArchEnder.`);
  if (kind !== null && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  if (!Array.isArray(transcripts) || transcripts.length > files.length) throw new Error("Give at most one transcript for each video, in the same order.");
  const said = await Promise.all(transcripts.map((t) => (t ? transcript(t) : null))); // before the slow part, so a wrong file stops at once
  const found = await open(files, onProgress);
  said.forEach((opening, i) => { if (opening && found[i].video) found[i].video.opening = opening; });
  const good = found.filter((f) => f.video), skipped = found.flatMap((f, i) => (f.error ? [{ file: files[i], why: f.error, ...(f.fix && { fix: f.fix }) }] : []));
  if (good.length < PACKS.LEAST) throw new Error(`There are not enough videos to compare. ${skipped.map((s) => `${s.file}: ${s.why}`).join(" ")}`);
  const videos = apart(good.map((f) => f.video));
  return { videos, ranking: { ...rank(videos, kind), skipped } };
}
export const compare = async (...ask) => (await measured(...ask)).ranking;

export const cell = (s) => String(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/([\\|*_`~[\]])/g, "\\$1");
export function markdown(c) {
  const and = (names) => names.map((n) => `**${cell(n)}**`).join(" and "), n = c.videos.length;
  const time = (t) => (t === null ? "none" : `${round1(t)} s`);
  return ["# ArchEnder: videos compared", "", `${n} videos, next to ${c.compared_with}.`, "",
    `- Strongest measured opener: ${and(c.strongest.opener.names)}. ${c.strongest.opener.why}`,
    `- Strongest measured pacing: ${and(c.strongest.pacing.names)}. ${c.strongest.pacing.why}`, "",
    "| Place | Video | Hook score | Pacing score | First cut | New shot every | Loudness | Opening sound jump | Dead air | Movement | Soft background (estimate) | Motion blur (estimate) | Text under app buttons: TikTok, Reels, Shorts (estimate) | Measured problems |",
    `|${" --- |".repeat(14)}`,
    ...c.videos.map((v) => `| ${[v.place, cell(v.name), v.hook_score, v.pacing_score, time(v.first_cut), time(v.new_shot_every), v.loudness.show, v.sound_jump.show, v.dead_air.value ? `${v.dead_air.show}, ${v.dead_air_share.show} of the video` : v.dead_air.show, v.movement.show, v.soft_background.value === null ? v.soft_background.show : `${v.soft_background.value}%`, v.motion_blur.value === null ? v.motion_blur.show : `${v.motion_blur.value}%`, v.covered_text.apps ? ["tiktok", "reels", "shorts"].map((id) => `${v.covered_text.apps[id]}%`).join(", ") : v.covered_text.show, v.problems].join(" | ")} |`), "",
    "## First fix for each video", "",
    ...c.videos.map((v) => `${v.place}. **${cell(v.name)}**: ${v.top_fix ? `${v.top_fix.title} (${v.top_fix.kind === "problem" ? "measured problem" : "your choice"}${v.top_fix.at.length ? `, at ${v.top_fix.at.map(time).join(", ")}` : ""}). ${cell(v.top_fix.fact)} ${cell(v.top_fix.action)}${v.top_fix.ask_first ? ` Ask first: ${v.top_fix.ask_first}` : ""}` : `nothing was measured to fix.${v.lower_score ? ` Its lower score is the ${v.lower_score} score: ${v[`${v.lower_score}_score`]} of 100. That is about speed only, so it is no problem by itself.` : ""}`}`), "",
    ...(c.videos.some((v) => v.covered_text.at.length) ? ["## Text under the app's buttons (estimate)", "", ...c.videos.filter((v) => v.covered_text.at.length).map((v) => `- **${cell(v.name)}**: at ${v.covered_text.at.map(time).join(", ")}`), ""] : []),
    ...(c.videos.some((v) => v.opening_line) ? ["## Opening lines", "", "| Video | First line | Words | Ends at | Words in the first 3 seconds | Speed there | Leaves something open (word list) |", `|${" --- |".repeat(7)}`,
      ...c.videos.filter((v) => v.opening_line).map(({ name, opening_line: o }) => `| ${[cell(name), cell(o.line), o.words, o.ends === null ? `about ${o.estimated_seconds} s` : `${time(o.ends)}${o.times === "line" ? " (estimate)" : ""}`, o.words_in_opening ?? "unknown", o.pace ? `${o.pace.words_per_minute} words a minute` : "unknown", o.opens ? cell(`${o.opens.words}${o.opens.at === null ? "" : `, at ${time(o.opens.at)}`}`) : "nothing found"].join(" | ")} |`), "",
      ...c.videos.filter((v) => v.opening_line?.tips.length).flatMap(({ name, opening_line: o }) => [`**${cell(name)}**`, "", ...o.tips.map((t) => `- ${t.title}: ${cell(t.text)}`), ""]), c.videos.find((v) => v.opening_line).opening_line.about.replace(/^Your transcript has times for lines.*?estimate\. /, ""), ""] : []),
    ...(c.skipped.length ? ["## Not measured", "", ...c.skipped.map((s) => `- ${cell(s.file)}: ${s.fix ? `${s.why.slice(0, -s.fix.length)}\`${s.fix}\`` : s.why}`), ""] : []), c.about, ""].join("\n");
}

// What the three commands share. known: the options with a value. Gives { done, code } when there is nothing left to do.
export function options(args, known, usage) {
  const out = { files: [], transcripts: [], json: false, html: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i], name = a.slice(2);
    if (a === "--json") out.json = true;
    else if (a === "--html") out.html = /\.html?$/i.test(args[i + 1] ?? "") ? args[++i] : "";
    else if (a === "--help" || a === "-h") { console.log(usage); return { done: true, code: 0 }; }
    else if (a.startsWith("--") && known.includes(name)) { const value = args[++i] ?? ""; if (name === "transcript") out.transcripts.push(!value || value === "-" ? null : value); out[name] = value; }
    else if (a.startsWith("--")) { console.error(`Unknown option: ${a}\n${usage}`); return { done: true, code: 1 }; }
    else out.files.push(a);
  }
  return out;
}
// Says how far each file is, on stderr, in steps of 25%.
export function teller(files) {
  const told = new Map();
  return (i, part) => { const p = Math.floor(part * 4) * 25; if (told.get(i) !== p) { told.set(i, p); console.error(`${files[i]}: ${p}%`); } };
}
const today = () => { const d = new Date(), pad = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Writes a report as one web page. path: "" for a name made from the videos.
export async function save(path, name, report) {
  const to = path || EXPORT.filename(name, "html");
  await writeFile(to, EXPORT.html({ made: today(), ...report }));
  console.error(`Saved the report: ${to}`);
}

const USAGE = `Usage: archender compare VIDEO VIDEO [VIDEO..] [--kind ${KINDS.join("|")}] [--transcript FILE..] [--json] [--html [FILE.html]]
Puts 2 to 5 videos in order. Give --transcript once for each video, in the same order, and "-" to skip one. A JSON report saved by ArchEnder also works. --html saves the comparison as one web page that works without internet. A sharp video can take a minute or more the first time.`;
// The command. Gives the exit code. The table goes to stdout, everything else to stderr.
export async function command(args) {
  const o = options(args, ["kind", "transcript"], USAGE);
  if (o.done) return o.code;
  if (!o.files.length) { console.error(USAGE); return 1; }
  try {
    const { videos, ranking } = await measured(o.files, o.kind ?? null, teller(o.files), o.transcripts);
    if (o.html !== null) { await save(o.html, videos.length === 2 ? videos.map((v) => v.name.replace(/\.\w+$/, "")).join(" vs ") : `${videos.length} videos`, { kind: "compare", ranking, videos }); if (!o.json) return 0; }
    process.stdout.write(o.json ? `${JSON.stringify(ranking, null, 2)}\n` : markdown(ranking));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}

const CHECK_USAGE = `Usage: archender check VIDEO [--kind ${KINDS.join("|")}] [--line "FIRST SPOKEN LINE"] [--transcript FILE] [--json] [--html [FILE.html]]
Says what to research and fix next in one video, with the text under app buttons and the opening line. The transcript can be SRT, VTT, the JSON from Whisper, or plain text. --html saves the whole report as one web page that works without internet.`;
// The same plan as on the page and in the MCP tool what_next.
export async function checkCommand(args) {
  const o = options(args, ["kind", "line", "transcript"], CHECK_USAGE);
  if (o.done) return o.code;
  if (o.files.length !== 1) { console.error(CHECK_USAGE); return 1; }
  try {
    const { study } = await import("./mcp.mjs"), { line, kind: asked, transcript: said } = o;
    const { video, kind, saved, plan } = await study({ file: o.files[0], line, kind: asked, transcript: said }, teller(o.files));
    if (o.html !== null) {
      const build = () => EXPORT.build(CHECK.compare({ seconds: video.seconds, cuts: video.cuts }, kind, line ?? saved?.line ?? "", L), video, today(), L);
      await save(o.html, video.name, saved?.pack && !kind ? saved : build());
      if (!o.json) return 0;
    }
    process.stdout.write(o.json ? `${JSON.stringify(plan, null, 2)}\n` : `# ArchEnder: ${cell(basename(o.files[0]))}\n\n${NEXT.lines(plan, cell).join("\n")}\n`);
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
