#!/usr/bin/env node
// Runs ArchEnder on your own computer, so your Hack Club AI key goes straight from here to Hack Club.
// The key stays in this program's memory. It is never written to disk and never sent to the page.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const SITE = join(fileURLToPath(new URL(".", import.meta.url)), "site");
const API = process.env.HACKCLUB_AI_URL || "https://ai.hackclub.com/proxy/v1"; // the tests point this at a fake
const MODEL = process.env.HACKCLUB_AI_MODEL || "google/gemini-helium"; // for another OpenAI-style service at HACKCLUB_AI_URL
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const WHY = { 401: "Hack Club AI did not accept this key.", 402: "Your free AI for today is used up. It comes back at midnight UTC.", 403: "Hack Club AI refused this key.", 429: "Too many questions at once. Wait a minute and ask again." };
const LIMIT = 300_000; // characters in one request
const PICTURES = 12, PICTURE = 120_000, PICTURES_LIMIT = LIMIT + PICTURES * (PICTURE + 10); // "Check mine" also sends small stills
let key = process.env.HACKCLUB_AI_KEY?.trim() || "";

const hackclub = (path, using, body) => fetch(API + path, {
  method: body ? "POST" : "GET", signal: AbortSignal.timeout(60_000), redirect: "error",
  headers: { authorization: `Bearer ${using}`, ...(body && { "content-type": "application/json" }) },
  body: body && JSON.stringify(body),
});
const why = (status) => WHY[status] || `Hack Club AI had a problem (${status}). Try again soon.`;

async function readJson(req, limit = LIMIT) {
  if (Number(req.headers["content-length"]) > limit * 4) throw new Error("too big"); // up to 4 bytes in one character
  let text = "";
  for await (const part of req.setEncoding("utf8")) if ((text += part).length > limit) throw new Error("too big");
  return JSON.parse(text) ?? {};
}

const isPicture = (x) => typeof x === "string" && x.length <= PICTURE && x.length % 4 === 3 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(x); // 23 characters, then base64 of a JPEG

async function chat(system, content) {
  const res = await hackclub("/chat/completions", key, {
    model: MODEL, max_tokens: 6000, reasoning: { effort: "low" }, temperature: 0.2, response_format: { type: "json_object" },
    messages: [{ role: "system", content: system }, { role: "user", content }],
  });
  if (!res.ok) return [res.status, { error: why(res.status) }];
  const data = await res.json().catch(() => null);
  if (!data) return [502, { error: why("no answer") }];
  return [200, { text: data.choices?.[0]?.message?.content ?? "" }];
}

async function api(req, path) {
  if (path === "/api/key" && req.method === "GET") return [200, { ready: Boolean(key) }];
  if (path === "/api/key" && req.method === "DELETE") { key = ""; return [200, { ready: false }]; }
  if (path === "/api/key" && req.method === "POST") {
    const next = String((await readJson(req)).key ?? "").trim();
    if (!/^[\x21-\x7e]{8,300}$/.test(next)) return [400, { error: "That does not look like a key." }];
    const check = await hackclub("/stats", next); // free: it uses no AI
    if (!check.ok) return [check.status, { error: why(check.status) }];
    key = next;
    return [200, { ready: true }];
  }
  if (path === "/api/ask" && req.method === "POST") {
    if (!key) return [401, { error: "Add your Hack Club AI key first." }];
    const { system, question } = await readJson(req);
    if (typeof system !== "string" || typeof question !== "string") return [400, { error: "Bad question." }];
    return chat(system, question);
  }
  if (path === "/api/check" && req.method === "POST") {
    if (!key) return [401, { error: "Add your Hack Club AI key first." }];
    const { system, question, pictures } = await readJson(req, PICTURES_LIMIT);
    if (typeof system !== "string" || typeof question !== "string" || system.length + question.length > LIMIT) return [400, { error: "Bad question." }];
    if (!Array.isArray(pictures) || !pictures.length || pictures.length > PICTURES || !pictures.every(isPicture)) return [400, { error: "Bad pictures." }];
    return chat(system, [{ type: "text", text: question }, ...pictures.map((url) => ({ type: "image_url", image_url: { url } }))]);
  }
  return [404, { error: "Not found." }];
}

const server = http.createServer(async (req, res) => {
  const send = (status, type, body) => res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" }).end(body);
  const port = server.address().port;
  // Other websites must not reach this program: check the address, and a header they can't add.
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, "text/plain", "Wrong address");
  const path = req.url.split("?")[0];
  if (path.startsWith("/api/")) {
    if (req.headers["x-archender"] !== "1") return send(403, "application/json", '{"error":"Not allowed."}');
    let out;
    try { out = await api(req, path); }
    catch (e) { out = e instanceof SyntaxError || e.message === "too big" ? [400, { error: "Bad request." }] : [502, { error: "Can't reach Hack Club AI. Check your internet and try again." }]; }
    return send(out[0], "application/json", JSON.stringify(out[1]));
  }
  try {
    const file = normalize(join(SITE, decodeURIComponent(path === "/" ? "/index.html" : path)));
    if (!file.startsWith(SITE + sep)) throw new Error("outside");
    send(200, TYPES[extname(file)] || "application/octet-stream", await readFile(file));
  } catch { send(404, "text/plain", "Not found"); }
});

const port = Number(process.env.PORT ?? 4117);
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is busy. ArchEnder may already be open at http://localhost:${port}` : e.message); process.exit(1); });
if (process.argv[2] === "mcp") await (await import("./mcp.mjs")).serve(); // for AI agents: no page, no port
else if (process.argv[2] === "compare") process.exitCode = await (await import("./compare.mjs")).command(process.argv.slice(3)); // puts videos in order in the terminal
else if (process.argv[2] === "diff") process.exitCode = await (await import("./diff.mjs")).command(process.argv.slice(3)); // an old cut next to a new cut
else if (process.argv[2] === "check") process.exitCode = await (await import("./compare.mjs")).checkCommand(process.argv.slice(3)); // the plan for one video
else server.listen(port, "127.0.0.1", () => {
  const url = `http://localhost:${server.address().port}`;
  console.log(`ArchEnder is open at ${url}\nPress Ctrl+C to stop. That also forgets your key.`);
  if (process.env.NO_OPEN) return;
  const [cmd, ...args] = process.platform === "darwin" ? ["open", url] : process.platform === "win32" ? ["cmd", "/c", "start", "", url] : ["xdg-open", url];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
