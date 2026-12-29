// ArchEnder for AI agents: an MCP server over stdin and stdout. Start it with "archender mcp".
// It gives the same plan as the page, from the same code. No internet and no key. A video file is measured on this computer, in a hidden browser (films.mjs).
import { createInterface } from "node:readline";
import { open, transcript as readTranscript } from "./films.mjs";
import { compare, KINDS, markdown } from "./compare.mjs";
import { markdown as diffMarkdown, measured as diffed } from "./diff.mjs";
const { LIBRARY: L, ENGINE: E, HOOK, NEXT, PACKS, RETENTION } = globalThis;
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const TOOLS = [
  { name: "what_next", title: "What to research and fix next",
    description: "Gives an ordered list of edits for one short video, the videos to study next, and what the numbers cannot tell. Give `file` (a video on this computer, or a report saved with \"Save as JSON\" in ArchEnder), or give `seconds` and `cuts`. If the video is already posted, also give `retention`: the plan then starts with what happens right before viewers leave. With `line` or `transcript` it also looks at the opening line (words, speed in the first 3 seconds, if it leaves something open, how to rewrite it). For a 9:16 video file it says where captions sit under the buttons of TikTok, Reels and Shorts, which is an estimate. Do the fixes in order. Ask the person every `ask_first`. Never present `not_measured` topics as known, and never promise views. The answer has `rules`: follow them.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      file: { type: "string", description: "Path of a video file, or of a JSON report saved by ArchEnder. A sharp video can take a minute or more the first time." },
      seconds: { type: "number", description: "Length of the video, up to 180 seconds." },
      cuts: { type: "array", items: { type: "number" }, description: "The time of every cut in seconds, in order, without 0." },
      kind: { type: "string", enum: KINDS, description: "The kind of Short to compare with. Leave it out for no comparison." },
      line: { type: "string", maxLength: 300, description: "The first spoken line, word for word. Use it when there is no transcript." },
      transcript: { type: ["string", "array", "object"], description: "What is said, with times: SRT or VTT text, the JSON from Whisper, or the path of such a file (.srt, .vtt, .json, .txt). Whisper with word times gives the best numbers. Never make the times up." },
      retention: { type: ["string", "array", "object"], description: "How many viewers are still watching, from the person's own YouTube Studio or Instagram graph. Text such as \"0:03 68%, 0:12 42%\", the text of a CSV file with a header, or JSON such as [[3, 68], [12, 42]]. Never make these numbers up." } } } },
  { name: "compare_videos", title: "Put 2 to 5 videos in order",
    description: "Measures 2 to 5 videos on this computer and puts them in order: hook and pacing scores, loudness, opening sound jump, dead air, movement, blur estimates, text under the buttons of TikTok, Reels and Shorts (an estimate), the opening lines when you give transcripts, the first fix for each, and which one has the strongest measured opener and pacing. The scores are about speed, not quality, and predict no views: say so. New sharp videos can take minutes. If your client stops waiting, call it again: finished measurements are kept.",
    inputSchema: { type: "object", additionalProperties: false, required: ["files"], properties: {
      files: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5, description: "Paths of videos, or of JSON reports saved by ArchEnder." },
      transcripts: { type: "array", maxItems: 5, items: { type: ["string", "array", "object", "null"] }, description: "What is said in each video, in the same order as files: SRT, VTT, Whisper JSON, or a path. null for a video without one." },
      kind: { type: "string", enum: KINDS, description: "The kind of real Shorts to score against. Leave it out to compare the videos only with each other." } } } },
  { name: "diff_videos", title: "What changed between two cuts of one video",
    description: "Measures an old cut and a new cut of the same video on this computer and says what changed: which measured problems are fixed, smaller, bigger or new (dead air, a flat opening, a still picture, light that jumps back and forth, missing sound, text under the buttons of TikTok, Reels and Shorts), and every number before and after (hook and pacing scores, cuts, loudness, movement, blur estimates). Use it after an edit, to check that a fix worked and broke nothing else. Report `improved` and `got_worse` both. `cannot_tell` is unknown: never call it fixed. `next_fixes` holds up to 3 steps for the new cut, in order: a `choice` is no problem. `silences` lists dead air and pauses in the talking, and null there means not known. `framing` lists rows of 3 or more shots with almost the same camera view: an estimate, and it can be on purpose. In a 9:16 video one steady view is fine: never slide the crop or change the light to get fewer repeats. A higher score means faster, not better, and nothing predicts views.",
    inputSchema: { type: "object", additionalProperties: false, required: ["old", "new"], properties: {
      old: { type: "string", description: "Path of the old cut: a video, or a JSON report saved by ArchEnder." },
      new: { type: "string", description: "Path of the new cut: a video, or a JSON report saved by ArchEnder." },
      kind: { type: "string", enum: KINDS, description: "The kind of real Shorts to score both against. Without it: story." },
      transcripts: { type: "array", maxItems: 2, items: { type: ["string", "array", "object", "null"] }, description: "What is said in the old and in the new cut: SRT, VTT, Whisper JSON, or a path. null for one you do not have. Needed to find pauses in the talking. Never make the times up." } } } },
  { name: "ask_library", title: "Ask the 60 measured Shorts",
    description: "Answers a question about how Shorts open, get edited, sound and end. \"proven\" lines are counted from the videos. \"guess\" lines are guesses: say so when you repeat them.",
    inputSchema: { type: "object", additionalProperties: false, required: ["question"], properties: { question: { type: "string", maxLength: 500 } } } },
];

const video = (id) => { const v = L.videos.find((x) => x.id === id); return { id, title: v.title, creator: v.creator, type: v.type, genre: v.genre, times_normal: v.times_normal, link: `https://www.youtube.com/shorts/${id}` }; };

// Everything behind the plan: the measured video, what it was compared with, the saved report it came from, and the plan.
export async function study({ file, seconds, cuts, kind, retention, line, transcript }, progress) {
  if (kind !== undefined && !KINDS.includes(kind)) throw new Error(`kind must be one of: ${KINDS.join(", ")}.`);
  const opening = transcript !== undefined ? await readTranscript(transcript) : typeof line === "string" && line.trim() ? HOOK.read(line.slice(0, 300)) : null;
  let video, saved = null, bench = kind ?? null, viewers = null;
  if (file !== undefined) {
    const [found] = await open([String(file)], progress), r = found.report;
    if (found.error) throw new Error(found.error);
    video = found.video; saved = r ?? null;
    if (r?.pack && !kind) { // the pack is not in the report, so its plan can't be made again
      if (retention !== undefined || opening) throw new Error("This report was compared with a reference pack, which is not in the file. Give a kind too, or add this in ArchEnder under Check mine.");
      if (!r.next) throw new Error("This report was made with a reference pack by an older ArchEnder. Check the video again and save a new report.");
      return { video, kind: null, saved, plan: r.next };
    }
    bench = kind ?? r?.genre ?? null;
    if (bench && !KINDS.includes(bench)) throw new Error("This report is damaged.");
    if (r?.retention && retention === undefined) try { viewers = RETENTION.parse(r.retention.points, video.seconds); viewers.assumed_start = r.retention.assumed_start === true; } catch { throw new Error("This report is damaged."); }
  } else {
    if (seconds === undefined || cuts === undefined) throw new Error("Give a file, or give seconds and cuts.");
    try { video = PACKS.video({ name: "Video", seconds, cuts }); } catch { throw new Error("seconds must be up to 180, and cuts must be times in order inside the video."); }
    video.cuts = video.cuts.filter((t) => t > 0 && t < video.seconds);
  }
  if (retention !== undefined) viewers = RETENTION.parse(retention, video.seconds);
  video = { ...video, ...(opening && { opening }), ...(viewers && { retention: viewers }) };
  return { video, kind: bench, saved, plan: NEXT.plan(video, bench, L) };
}
export const whatNext = async (ask, progress) => (await study(ask, progress)).plan;

function askLibrary({ question }) {
  if (typeof question !== "string" || !question.trim() || question.length > 500) throw new Error("Give a question of up to 500 characters.");
  const a = E.answer(question, L);
  if (a.kind === "video") return { kind: "video", video: video(a.id), ...E.explainVideo(a.id, L) };
  return { kind: a.kind, text: a.text || "", claims: a.claims.map(({ mark, text }) => ({ mark, text })), notes: [a.scopeNote, a.luckNote].filter(Boolean), videos: (a.videos || []).map(video) };
}

async function call({ name, arguments: args, _meta }) {
  const run = { what_next: whatNext, ask_library: askLibrary, compare_videos: ({ files, kind, transcripts }, progress) => compare(files, kind ?? null, progress, transcripts ?? []), diff_videos: async ({ old, new: next, kind, transcripts }, progress) => (await diffed(old, next, kind, progress, transcripts ?? [])).diff }[name], table = { compare_videos: markdown, diff_videos: diffMarkdown }[name];
  if (!run) throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
  try {
    const token = _meta?.progressToken, parts = []; // for clients that show progress, or wait longer when they see some
    const progress = token === undefined ? () => {} : (i, part) => {
      const before = parts.reduce((a, b) => a + (b || 0), 0);
      parts[i] = Math.max(parts[i] || 0, part);
      const now = parts.reduce((a, b) => a + (b || 0), 0);
      if (now > before) write({ method: "notifications/progress", params: { progressToken: token, progress: now, total: name === "diff_videos" ? 2 : Array.isArray(args?.files) ? args.files.length : 1 } });
    };
    const out = await run(args && typeof args === "object" ? args : {}, progress);
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }, ...(table ? [{ type: "text", text: table(out) }] : [])], structuredContent: out };
  } catch (e) { return { isError: true, content: [{ type: "text", text: e.message }] }; }
}

async function answer({ method, params = {} }) {
  if (method === "initialize") return { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "archender", version: "3.5.3" },
    instructions: "ArchEnder measures the edit of short videos. Call what_next, do its fixes in order, and call diff_videos with the old and the new version to see if they worked. Use compare_videos to choose between videos. It counts speed, sound, movement, words and where captions sit. It cannot judge the idea, and it never predicts views." };
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS };
  if (method === "tools/call") return call(params);
  throw Object.assign(new Error("Method not found"), { code: -32601 });
}

const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
export async function serve() {
  const busy = new Set(); // a long measurement must not block the next question
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let ask;
    try { ask = JSON.parse(line); } catch { write({ id: null, error: { code: -32700, message: "Parse error" } }); continue; }
    if (!ask || typeof ask !== "object" || typeof ask.method !== "string") { if (ask?.id !== undefined && !("result" in ask) && !("error" in ask)) write({ id: ask.id, error: { code: -32600, message: "Invalid request" } }); continue; }
    if (ask.id === undefined) continue; // a notification gets no answer
    const work = answer(ask).then((result) => write({ id: ask.id, result }), (e) => write({ id: ask.id, error: { code: e.code || -32603, message: e.message } })).finally(() => busy.delete(work));
    busy.add(work);
  }
  await Promise.all(busy);
}
