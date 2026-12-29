// Compares an old cut and a new cut from the command line ("archender diff") and for the MCP tool diff_videos. What counts as fixed or new is decided in site/changes.js.
import { open, transcript } from "./films.mjs";
import { KINDS, options, save, teller } from "./compare.mjs";
export const { changes, markdown } = globalThis.CHANGES;

// transcripts: what is said in the old and in the new cut, or null. Only with them are pauses in the talking known.
export async function measured(before, after, kind, onProgress, transcripts = []) {
  if (![before, after].every((f) => typeof f === "string" && f)) throw new Error("Give two files: the old cut first, then the new cut.");
  if (kind != null && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  if (!Array.isArray(transcripts) || transcripts.length > 2) throw new Error("Give at most two transcripts: the old cut first, then the new cut.");
  const said = await Promise.all(transcripts.map((t) => (t ? transcript(t) : null))); // before the slow part, so a wrong file stops at once
  const files = [before, after], found = await open(files, onProgress), bad = found.flatMap((f, i) => (f.error ? [`${files[i]}: ${f.error}`] : []));
  if (bad.length) throw new Error(bad.join("\n"));
  const videos = found.map((f, i) => ({ ...f.video, ...(said[i] && { opening: said[i] }) }));
  return { videos, diff: { ...changes(...videos, kind ?? "story"), ...(kind == null && { assumed_kind: "You gave no kind, so the scores stand next to story videos." }) } };
}

const USAGE = `Usage: archender diff OLD NEW [--kind ${KINDS.join("|")}] [--transcript FILE..] [--json] [--html [FILE.html]]
Says what changed between an old cut and a new cut: which measured problems are fixed, bigger or new, and every number before and after. The next 3 fixes and the silent moments come first. Give --transcript for the old and then the new cut to find pauses in the talking too, with "-" to skip one. Without --kind the scores stand next to story videos. A JSON report saved by ArchEnder also works.`;
export async function command(args) {
  const o = options(args, ["kind", "transcript"], USAGE);
  if (o.done) return o.code;
  if (o.files.length !== 2) { console.error(USAGE); return 1; }
  try {
    const { videos, diff } = await measured(...o.files, o.kind, teller(o.files), o.transcripts);
    if (o.html !== null) { await save(o.html, `diff ${diff.new.name}`, { kind: "diff", diff, videos }); if (!o.json) return 0; }
    process.stdout.write(o.json ? `${JSON.stringify(diff, null, 2)}\n` : markdown(diff));
    return 0;
  } catch (e) { console.error(e.message); return 1; }
}
