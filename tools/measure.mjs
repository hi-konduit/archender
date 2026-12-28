// Measures the library videos with the page's own code (focus.js, measure.js and sound.js in site/), inside Chromium: cuts, movement, sharpness and sound.
//
// Usage: node tools/measure.mjs FOLDER [ID..]         measure ID.mp4 (or every library video) in FOLDER and print the numbers
//        node tools/measure.mjs FOLDER --save [ID..]  the same, and put them in data/measured.json
// BROWSERS=1 measures one video at a time (4 without it).
// After a change in one of those files, delete data/measured.json and save every video again.
// Chromium can't jump to the middle of some files from YouTube ("I can't read this video"). A copy can be read. On our 57 videos it gave the same cuts for 52, and one cut more or less for 5:
//        ffmpeg -i ID.mp4 -vf scale=540:-2:flags=area -c:v libx264 -crf 10 -g 15 -bf 0 -fps_mode passthrough -c:a copy COPY/ID.mp4
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BROWSERS = Number(process.env.BROWSERS) || 4; // videos measured at the same time
const CODE = ["focus.js", "measure.js", "sound.js"];
const save = process.argv.includes("--save");
const [folder, ...only] = process.argv.slice(2).filter((a) => a !== "--save");
if (!folder) { console.error("Usage: node tools/measure.mjs FOLDER [--save] [ID..]"); process.exit(1); }
const root = new URL("..", import.meta.url), out = new URL("data/measured.json", root);
const library = ["story", "business", "explainer"].flatMap((g) => JSON.parse(readFileSync(new URL(`data/${g}-starter.json`, root))).map((v) => v.id));
const here = new Set(readdirSync(folder));
const ids = (only.length ? only : library).filter((id) => here.has(`${id}.mp4`) || console.error(id, "has no file"));

// Runs in the page.
async function run() {
  for (let id; (id = await (await fetch("/next")).text());) {
    const started = performance.now();
    const reply = await fetch(`/${id}.mp4`).then((r) => r.blob()).then(async (b) => { const seen = await MEASURE.file(b); return { ...seen, sound: await SOUND.file(b, seen.seconds) }; }).catch((e) => ({ error: e.message }));
    await fetch("/result", { method: "POST", body: JSON.stringify({ id, took: Math.round(performance.now() - started) / 1000, ...reply }) });
  }
  await fetch("/end", { method: "POST" });
}

let measured = 0;
const found = {}, queue = [...ids], home = mkdtempSync(join(tmpdir(), "archender-measure-")), browsers = [];
const server = http.createServer(async (req, res) => {
  const [path, browser] = [req.url, browsers[req.headers["user-agent"]]], id = path.slice(1, -4);
  if (path === "/") return res.setHeader("content-type", "text/html").end(`${CODE.map((f) => `<script src="/${f}"></script>`).join("")}<script>(${run})()</script>`);
  if (CODE.includes(path.slice(1))) return res.setHeader("content-type", "text/javascript").end(readFileSync(new URL(`site${path}`, root)));
  if (path === "/next") return res.end(queue.shift());
  if (ids.includes(id)) return res.setHeader("content-type", "video/mp4").end(readFileSync(join(folder, `${id}.mp4`)));
  if (req.method !== "POST") return res.writeHead(404).end();
  let body = ""; for await (const part of req) body += part;
  res.end();
  if (path === "/end") return browser.kill();
  const { id: name, took, error, seconds, cuts, motion, still, focus, sound } = JSON.parse(body);
  if (error) return console.error(name, error);
  found[name] = { seconds, cuts, motion, still, focus, sound };
  measured++;
  console.log(name, `${seconds}s, ${cuts.length} cuts, ${sound ? `${sound.lufs} LUFS, ${sound.quiet.length} gaps` : "no sound"}, soft background ${focus?.back ?? "?"}%, motion blur ${focus?.smear ?? "?"}%, took ${took}s:`, cuts.join(" "));
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
await Promise.all(Array.from({ length: Math.min(BROWSERS, ids.length) }, (_, i) => new Promise((done, fail) => {
  browsers[i] = spawn("/usr/bin/chromium", ["--headless=new", "--no-first-run", `--user-agent=${i}`, `--user-data-dir=${join(home, String(i))}`, `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" });
  browsers[i].on("error", fail).on("exit", done);
})));
server.close();
rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
if (save) {
  const all = { ...(existsSync(out) ? JSON.parse(readFileSync(out)) : {}), ...found };
  const lines = library.filter((id) => all[id]).map((id) => ` ${JSON.stringify(id)}: ${JSON.stringify(all[id])}`);
  writeFileSync(out, `{\n${lines.join(",\n")}\n}\n`);
  console.log(lines.length, "of", library.length, "library videos are in data/measured.json");
}
if (measured !== ids.length) { console.error("Some videos could not be measured."); process.exitCode = 1; }
