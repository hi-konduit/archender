// Compares an old cut and a new cut from the command line ("archender diff") and for the MCP tool diff_videos. What counts as fixed or new is decided in site/changes.js.
import { open } from "./films.mjs";
import { KINDS, options, save, teller } from "./compare.mjs";
export const { changes, markdown } = globalThis.CHANGES;

export async function measured(before, after, kind, onProgress) {
  if (![before, after].every((f) => typeof f === "string" && f)) throw new Error("Give two files: the old cut first, then the new cut.");
  if (kind != null && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  const files = [before, after], found = await open(files, onProgress), bad = found.flatMap((f, i) => (f.error ? [`${files[i]}: ${f.error}`] : []));
  if (bad.length) throw new Error(bad.join("\n"));
  const videos = found.map((f) => f.video);
  return { videos, diff: { ...changes(...videos, kind ?? "story"), ...(kind == null && { assumed_kind: "You gave no kind, so the scores stand next to story videos." }) } };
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
