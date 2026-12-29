// Opens video files for the command line and for AI agents. A video is measured by the same code as the page, in a hidden Chromium on this computer.
// Nothing is uploaded. Only one browser runs at a time. The numbers (never the video) are kept in a cache folder, so asking again takes no time.
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { mkdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
for (const name of ["library", "engine", "focus", "safe", "framing", "light", "measure", "sound", "hook", "signals", "check", "packs", "report", "retention", "next", "changes", "export", "html-report"]) await import(new URL(`site/${name}.js`, import.meta.url));

const CODE = ["focus.js", "safe.js", "framing.js", "light.js", "measure.js", "sound.js"], SITE = new URL("site/", import.meta.url);
const VIDEO = [".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"], BIGGEST = 5_000_000; // bytes in a saved report
const STUCK = 120_000; // without any progress for this long, the browser is stopped
const BROWSERS = [process.env.CHROMIUM, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean).map((d) => join(d, "Google/Chrome/Application/chrome.exe"))];
const CACHE = process.env.ARCHENDER_CACHE || join(process.env.XDG_CACHE_HOME || process.env.LOCALAPPDATA || join(homedir(), ".cache"), "archender");
const VERSION = createHash("sha256").update(CODE.map((f) => readFileSync(new URL(f, SITE), "utf8")).join("\n")).digest("hex"); // other code, other numbers

const cacheFile = async (path) => { const real = await realpath(path), s = await stat(real); return join(CACHE, `${createHash("sha256").update(`${VERSION}\n${real}\n${s.size}\n${s.mtimeMs}`).digest("hex")}.json`); };
const clean = (v) => { const checked = globalThis.PACKS.video(v); return { ...checked, cuts: checked.cuts.filter((t) => t > 0 && t < checked.seconds) }; };

// Runs in the hidden browser.
async function inPage(base) {
  const post = (path, body) => fetch(`${base}/${path}`, { method: "POST", body: JSON.stringify(body) }).catch(() => {});
  for (let i; (i = await (await fetch(`${base}/next`)).text());) {
    let told = 0;
    try {
      const file = await (await fetch(`${base}/film/${i}`)).blob();
      const seen = await globalThis.MEASURE.file(file, (part) => { if (Date.now() - told > 1000) { told = Date.now(); post("progress", { i: Number(i), part }); } });
      await post("result", { i: Number(i), video: { ...seen, sound: await globalThis.SOUND.file(file, seen.seconds) } });
    } catch (e) { await post("result", { i: Number(i), error: e.message, why: e.fix && e.why }); }
  }
  await post("end", {});
}

// Deletes the browser's temp folder. Its helper programs can write a last file just after the browser stops, which brings the folder back, so look again until it stays away.
export async function discard(folder, tries = 20) {
  for (let i = 0; i < tries; i++) {
    try { rmSync(folder, { recursive: true, force: true }); } catch { /* still in use */ }
    await new Promise((r) => setTimeout(r, 250));
    if (!existsSync(folder)) return;
  }
}

// paths: the videos that are not in the cache. Gives one { video } or { error, fix? } for each. fix: the ffmpeg command for a video that the browser can't decode.
async function browse(paths, onProgress) {
  const chromium = BROWSERS.find((p) => p && existsSync(p));
  if (!chromium) throw new Error("Measuring a video needs Chrome or Chromium on this computer. Set CHROMIUM to its path.");
  const out = paths.map(() => null), queue = paths.map((_, i) => String(i)), base = `/${randomBytes(16).toString("hex")}`; // no other page can guess this address
  const home = mkdtempSync(join(tmpdir(), "archender-films-"));
  let child = null, timer = null, finish;
  const over = new Promise((r) => { finish = r; }), alive = () => { clearTimeout(timer); timer = setTimeout(finish, STUCK); };
  const server = http.createServer(async (req, res) => {
    try {
      const path = req.url.startsWith(`${base}/`) ? req.url.slice(base.length + 1) : null;
      if (path === null) return void res.writeHead(404).end();
      alive();
      if (path === "") return void res.setHeader("content-type", "text/html").end(`${CODE.map((f) => `<script src="${base}/${f}"></script>`).join("")}<script>(${inPage})(${JSON.stringify(base)})</script>`);
      if (CODE.includes(path)) return void res.setHeader("content-type", "text/javascript").end(readFileSync(new URL(path, SITE)));
      if (path === "next") return void res.end(queue.shift() ?? "");
      const film = path.match(/^film\/(\d+)$/)?.[1];
      if (film && paths[film]) return void createReadStream(paths[film]).on("error", () => res.destroy()).pipe(res.setHeader("content-type", "video/mp4"));
      if (req.method !== "POST") return void res.writeHead(404).end();
      let body = "";
      for await (const part of req) body += part;
      res.end();
      const said = JSON.parse(body);
      if (path === "progress") onProgress(said.i, said.part);
      if (path === "result") { out[said.i] = said.error ? (said.why ? { error: globalThis.MEASURE.problem(said.why, paths[said.i]).message, fix: globalThis.MEASURE.command(paths[said.i]) } : { error: said.error }) : { video: said.video }; if (!said.error) onProgress(said.i, 1); }
      if (path === "end") finish();
    } catch { res.destroy(); }
  });
  const kill = () => child?.kill();
  try {
    await new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok));
    process.once("exit", kill);
    alive();
    child = spawn(chromium, ["--headless=new", "--no-first-run", "--mute-audio", `--user-data-dir=${home}`, `http://127.0.0.1:${server.address().port}${base}/`], { stdio: "ignore" });
    child.once("error", finish).once("exit", finish);
    await over;
  } finally {
    clearTimeout(timer);
    process.removeListener("exit", kill);
    if (child && child.exitCode === null && child.signalCode === null && child.pid) { const gone = new Promise((r) => child.once("exit", r)); child.kill(); await Promise.race([gone, new Promise((r) => setTimeout(r, 5000).unref())]); child.kill("SIGKILL"); }
    server.closeAllConnections();
    server.close();
    await discard(home);
  }
  return out.map((r) => r || { error: "The browser stopped before this video was measured." });
}

let turn = Promise.resolve(); // two questions at once still use one browser
const oneByOne = (work) => { const mine = turn.then(work); turn = mine.catch(() => {}); return mine; };

async function savedReport(path) {
  let r;
  try {
    if ((await stat(path)).size > BIGGEST) throw new Error("too big");
    r = JSON.parse(await readFile(path, "utf8"));
  } catch { throw new Error("I can't read that file. Give the path of a video, or of a report saved with “Save as JSON”."); }
  if (r?.app !== "ArchEnder" || r.kind !== "check") throw new Error("That is not an ArchEnder report of one video. Use “Save as JSON” under Check mine.");
  const s = r.signals;
  let video;
  try { video = clean({ name: r.name, seconds: r.seconds, cuts: r.cuts, ...(s && { motion: s.motion, still: s.still, framing: s.framing, light: s.light, focus: s.focus, safe: s.safe, sound: s.sound && { lufs: s.sound.lufs, energy: s.sound.energy, quiet: s.sound.dead_air, hook: s.sound.opening } }), ...(r.opening && { opening: r.opening }) }); }
  catch { throw new Error("This report is damaged."); }
  return { video, report: r };
}

// What is said, for the opening line. input: the path of a transcript, or the transcript itself. Gives what HOOK.read gives.
export async function transcript(input) {
  if (typeof input === "string" && !input.includes("\n") && /\.(srt|vtt|json|txt)$/i.test(input.trim())) {
    const path = input.trim();
    let text;
    try { if ((await stat(path)).size > BIGGEST) throw new Error("too big"); text = await readFile(path, "utf8"); } catch { throw new Error(`I can't read that transcript: ${path}`); }
    return globalThis.HOOK.read(text);
  }
  return globalThis.HOOK.read(input);
}

// Every path is a video or a saved report. Gives { video, report? } or { error } for each, in the same order. onProgress(index, part from 0 to 1).
export async function open(paths, onProgress = () => {}) {
  const out = await Promise.all(paths.map(async (path) => {
    try {
      if (!VIDEO.includes(extname(path).toLowerCase())) return await savedReport(path);
      if (!(await stat(path).catch(() => null))?.isFile()) throw new Error("I can't find that video.");
      return null;
    } catch (e) { return { error: e.message }; }
  }));
  if (out.includes(null)) await oneByOne(async () => {
    const todo = [];
    for (const [i, path] of paths.entries()) if (!out[i]) {
      const cache = await cacheFile(path);
      try { out[i] = { video: { ...clean(JSON.parse(await readFile(cache, "utf8"))), name: basename(path) } }; onProgress(i, 1); } catch { todo.push({ i, path, cache }); }
    }
    if (!todo.length) return;
    const found = await browse(todo.map((t) => t.path), (k, part) => onProgress(todo[k].i, part));
    for (const [k, { i, path, cache }] of todo.entries()) {
      if (found[k].error) { out[i] = found[k]; continue; }
      const { seconds, cuts, motion, still, framing, light, focus, safe, sound } = found[k].video, video = { name: basename(path), seconds, cuts, motion, still, framing, light, focus, safe, sound };
      try { out[i] = { video: clean(video) }; } catch { out[i] = { error: "I can't measure this video." }; continue; }
      try { await mkdir(CACHE, { recursive: true }); await writeFile(`${cache}.${process.pid}`, JSON.stringify(video)); await rename(`${cache}.${process.pid}`, cache); } catch { /* it only has to be measured again */ }
    }
  });
  return out;
}
