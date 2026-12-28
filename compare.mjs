// Puts 2 to 5 of your own videos in order, by what was measured. Used by "archender compare" and by the MCP tool compare_videos.
import { open } from "./films.mjs";
const { LIBRARY: L, ENGINE: E, NEXT, PACKS, REPORT, SIGNALS, CHECK } = globalThis;
export const KINDS = Object.keys(E.GENRES);
const round1 = (n) => Math.round(n * 10) / 10, sec = (n) => `${round1(n)} second${round1(n) === 1 ? "" : "s"}`;
const ABOUT = "The order is the middle of the hook score and the pacing score. With the same middle, fewer measured problems comes first, and then the bigger sound jump. A score says how fast a video is cut, not how good it is. Nothing here predicts views. Soft background and motion blur are estimates.";

// videos: 2 to 5 measured videos. kind: a kind of Short from the library, or null to compare them only with each other.
export function rank(videos, kind = null) {
  const seen = new Map(), named = videos.map((v) => { const n = (seen.get(v.name) || 0) + 1; seen.set(v.name, n); return n > 1 ? { ...v, name: `${v.name} (${n})` } : v; });
  const bench = kind || { name: "this comparison", videos: named };
  const rows = named.map((v) => {
    const d = REPORT.diagnose(v, bench, L), { fixes } = NEXT.plan(v, bench, L), now = Object.fromEntries(SIGNALS.rows(v).map((r) => [r.key, r])), first = fixes[0];
    const n = (key) => ({ value: now[key].value, show: now[key].show });
    return { place: 0, name: v.name, seconds: v.seconds, speed: (d.hook.score + d.pacing.score) / 2, hook_score: d.hook.score, pacing_score: d.pacing.score,
      first_cut: v.cuts[0] ?? null, opening_cuts: d.opening.cuts, new_shot_every: d.pacing.parts[0].value, longest_shot: d.pacing.parts[1].value, cuts: v.cuts.length,
      loudness: n("loudness"), sound_jump: n("sound_jump"), dead_air: n("dead_air"), dead_air_share: n("dead_share"), movement: n("movement"), soft_background: n("soft_back"), motion_blur: n("smear"),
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

export async function compare(files, kind = null, onProgress) {
  if (!Array.isArray(files) || files.length < PACKS.LEAST || files.length > PACKS.MOST || !files.every((f) => typeof f === "string" && f)) throw new Error(`Give ${PACKS.LEAST} to ${PACKS.MOST} files: videos, or JSON reports saved by ArchEnder.`);
  if (kind !== null && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  const found = await open(files, onProgress), good = found.filter((f) => f.video), skipped = found.flatMap((f, i) => (f.error ? [{ file: files[i], why: f.error }] : []));
  if (good.length < PACKS.LEAST) throw new Error(`There are not enough videos to compare. ${skipped.map((s) => `${s.file}: ${s.why}`).join(" ")}`);
  return { ...rank(good.map((f) => f.video), kind), skipped };
}

const cell = (s) => String(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/([\\|*_`~[\]])/g, "\\$1");
export function markdown(c) {
  const and = (names) => names.map((n) => `**${cell(n)}**`).join(" and "), n = c.videos.length;
  const time = (t) => (t === null ? "none" : `${round1(t)} s`);
  return ["# ArchEnder: videos compared", "", `${n} videos, next to ${c.compared_with}.`, "",
    `- Strongest measured opener: ${and(c.strongest.opener.names)}. ${c.strongest.opener.why}`,
    `- Strongest measured pacing: ${and(c.strongest.pacing.names)}. ${c.strongest.pacing.why}`, "",
    "| Place | Video | Hook score | Pacing score | First cut | New shot every | Loudness | Opening sound jump | Dead air | Movement | Soft background (estimate) | Motion blur (estimate) | Measured problems |",
    `|${" --- |".repeat(13)}`,
    ...c.videos.map((v) => `| ${[v.place, cell(v.name), v.hook_score, v.pacing_score, time(v.first_cut), time(v.new_shot_every), v.loudness.show, v.sound_jump.show, v.dead_air.value ? `${v.dead_air.show}, ${v.dead_air_share.show} of the video` : v.dead_air.show, v.movement.show, v.soft_background.value === null ? v.soft_background.show : `${v.soft_background.value}%`, v.motion_blur.value === null ? v.motion_blur.show : `${v.motion_blur.value}%`, v.problems].join(" | ")} |`), "",
    "## First fix for each video", "",
    ...c.videos.map((v) => `${v.place}. **${cell(v.name)}**: ${v.top_fix ? `${v.top_fix.title} (${v.top_fix.kind === "problem" ? "measured problem" : "your choice"}${v.top_fix.at.length ? `, at ${v.top_fix.at.map(time).join(", ")}` : ""}). ${cell(v.top_fix.fact)} ${cell(v.top_fix.action)}${v.top_fix.ask_first ? ` Ask first: ${v.top_fix.ask_first}` : ""}` : `nothing was measured to fix.${v.lower_score ? ` Its lower score is the ${v.lower_score} score: ${v[`${v.lower_score}_score`]} of 100. That is about speed only, so it is no problem by itself.` : ""}`}`), "",
    ...(c.skipped.length ? ["## Not measured", "", ...c.skipped.map((s) => `- ${cell(s.file)}: ${s.why}`), ""] : []), c.about, ""].join("\n");
}

const USAGE = `Usage: archender compare VIDEO VIDEO [VIDEO..] [--kind ${KINDS.join("|")}] [--json]
Puts 2 to 5 videos in order. A JSON report saved by ArchEnder also works. A sharp video can take a minute or more the first time.`;
// The command. Gives the exit code. The table goes to stdout, everything else to stderr.
export async function command(args) {
  const files = [];
  let kind = null, json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json") json = true;
    else if (args[i] === "--kind") kind = args[++i] ?? "";
    else if (args[i] === "--help" || args[i] === "-h") { console.log(USAGE); return 0; }
    else if (args[i].startsWith("--")) { console.error(`Unknown option: ${args[i]}\n${USAGE}`); return 1; }
    else files.push(args[i]);
  }
  if (!files.length) { console.error(USAGE); return 1; }
  const told = new Map();
  try {
    const c = await compare(files, kind, (i, part) => { const p = Math.floor(part * 4) * 25; if (told.get(i) !== p) { told.set(i, p); console.error(`${files[i]}: ${p}%`); } });
    process.stdout.write(json ? `${JSON.stringify(c, null, 2)}\n` : markdown(c));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
