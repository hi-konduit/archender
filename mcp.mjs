// ArchEnder for AI agents: an MCP server over stdin and stdout. Start it with "archender mcp".
// It gives the same plan as the page, from the same code. It reads numbers only: no video, no internet, no key.
import { readFile, stat } from "node:fs/promises";
import { createInterface } from "node:readline";
for (const name of ["library", "engine", "focus", "measure", "sound", "signals", "check", "packs", "report", "next", "export"]) await import(new URL(`site/${name}.js`, import.meta.url));
const { LIBRARY: L, ENGINE: E, NEXT, PACKS } = globalThis;
const KINDS = Object.keys(E.GENRES), VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"], BIGGEST = 5_000_000; // bytes in a saved report

const TOOLS = [
  { name: "what_next", title: "What to research and fix next",
    description: "Gives an ordered list of edits for one short video, the videos to study next, and what the numbers cannot tell. Give `file` (a report saved with \"Save as JSON\" in ArchEnder: it also has sound and movement), or give `seconds` and `cuts`. Do the fixes in order. Ask the person every `ask_first`. Never present `not_measured` topics as known, and never promise views. The answer has `rules`: follow them.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      file: { type: "string", description: "Path of a JSON report saved by ArchEnder." },
      seconds: { type: "number", description: "Length of the video, up to 180 seconds." },
      cuts: { type: "array", items: { type: "number" }, description: "The time of every cut in seconds, in order, without 0." },
      kind: { type: "string", enum: KINDS, description: "The kind of Short to compare with. Leave it out for no comparison." } } } },
  { name: "ask_library", title: "Ask the 60 measured Shorts",
    description: "Answers a question about how Shorts open, get edited, sound and end. \"proven\" lines are counted from the videos. \"guess\" lines are guesses: say so when you repeat them.",
    inputSchema: { type: "object", additionalProperties: false, required: ["question"], properties: { question: { type: "string", maxLength: 500 } } } },
];

const video = (id) => { const v = L.videos.find((x) => x.id === id); return { id, title: v.title, creator: v.creator, type: v.type, genre: v.genre, times_normal: v.times_normal, link: `https://www.youtube.com/shorts/${id}` }; };

async function report(path) {
  let r;
  try {
    if ((await stat(path)).size > BIGGEST) throw new Error("too big");
    r = JSON.parse(await readFile(path, "utf8"));
  } catch { throw new Error("I can't read that file. Give the path of a report saved with “Save as JSON”."); }
  if (r?.app !== "ArchEnder" || r.kind !== "check") throw new Error("That is not an ArchEnder report of one video. Use “Save as JSON” under Check mine.");
  return r;
}

async function whatNext({ file, seconds, cuts, kind }) {
  if (kind !== undefined && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  let raw = { name: "Video", seconds, cuts }, bench = kind ?? null;
  if (file !== undefined) {
    const r = await report(String(file)), s = r.signals;
    if (r.pack && !kind) { // the pack is not in the report, so its plan can't be made again
      if (!r.next) throw new Error("This report was made with a reference pack by an older ArchEnder. Check the video again and save a new report.");
      return r.next;
    }
    bench = kind ?? r.genre ?? null;
    raw = { name: r.name, seconds: r.seconds, cuts: r.cuts, ...(s && { motion: s.motion, still: s.still, focus: s.focus, sound: s.sound && { lufs: s.sound.lufs, energy: s.sound.energy, quiet: s.sound.dead_air, hook: s.sound.opening } }) };
  } else if (seconds === undefined || cuts === undefined) throw new Error("Give a file, or give seconds and cuts.");
  let checked;
  try { checked = PACKS.video(raw); } catch { throw new Error(file === undefined ? "seconds must be up to 180, and cuts must be times in order inside the video." : "This report is damaged."); }
  if (bench && !KINDS.includes(bench)) throw new Error("This report is damaged.");
  return NEXT.plan({ ...checked, cuts: checked.cuts.filter((t) => t > 0 && t < checked.seconds) }, bench, L);
}

function askLibrary({ question }) {
  if (typeof question !== "string" || !question.trim() || question.length > 500) throw new Error("Give a question of up to 500 characters.");
  const a = E.answer(question, L);
  if (a.kind === "video") return { kind: "video", video: video(a.id), ...E.explainVideo(a.id, L) };
  return { kind: a.kind, text: a.text || "", claims: a.claims.map(({ mark, text }) => ({ mark, text })), notes: [a.scopeNote, a.luckNote].filter(Boolean), videos: (a.videos || []).map(video) };
}

async function call({ name, arguments: args }) {
  const run = { what_next: whatNext, ask_library: askLibrary }[name];
  if (!run) throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
  try {
    const out = await run(args && typeof args === "object" ? args : {});
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
  } catch (e) { return { isError: true, content: [{ type: "text", text: e.message }] }; }
}

async function answer({ method, params = {} }) {
  if (method === "initialize") return { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "archender", version: "3.0.0" },
    instructions: "ArchEnder measures the edit of short videos. Call what_next, do its fixes in order, measure the new version, and call it again. It counts speed, sound and movement. It cannot judge the idea, and it never predicts views." };
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS };
  if (method === "tools/call") return call(params);
  throw Object.assign(new Error("Method not found"), { code: -32601 });
}

const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
export async function serve() {
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let ask;
    try { ask = JSON.parse(line); } catch { write({ id: null, error: { code: -32700, message: "Parse error" } }); continue; }
    if (!ask || typeof ask !== "object" || typeof ask.method !== "string") { if (ask?.id !== undefined && !("result" in ask) && !("error" in ask)) write({ id: ask.id, error: { code: -32600, message: "Invalid request" } }); continue; }
    if (ask.id === undefined) continue; // a notification gets no answer
    try { write({ id: ask.id, result: await answer(ask) }); }
    catch (e) { write({ id: ask.id, error: { code: e.code || -32603, message: e.message } }); }
  }
}
