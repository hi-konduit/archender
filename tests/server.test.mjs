// Starts the real program and points it at a pretend Hack Club AI.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const GOOD = "sk-test-good-key", seen = [];
let fake, app, base, out = "", status = 200;

before(async () => {
  fake = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    seen.push({ url: req.url, auth: req.headers.authorization, body });
    const code = req.headers.authorization !== `Bearer ${GOOD}` ? 401 : req.url === "/stats" ? 200 : status;
    res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: "hi" } }] }));
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const env = { ...process.env, PORT: "0", NO_OPEN: "1", HACKCLUB_AI_URL: `http://127.0.0.1:${fake.address().port}` }; delete env.HACKCLUB_AI_KEY;
  app = spawn(process.execPath, [fileURLToPath(new URL("../archender.mjs", import.meta.url))], { env });
  app.stderr.on("data", (d) => (out += d));
  base = await new Promise((r) => app.stdout.on("data", (d) => { out += d; const m = out.match(/http:\/\/localhost:\d+/); if (m) r(m[0]); }));
});
after(() => { app.kill(); fake.close(); });

const api = async (path, method = "GET", body, headers = { "x-archender": "1" }) => { const r = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
const ask = () => api("/api/ask", "POST", { system: "s", question: "q" });

test("serves the site and nothing outside it", async () => {
  assert.match(await (await fetch(base)).text(), /ArchEnder/);
  const raw = (path, host) => new Promise((r) => http.get({ port: new URL(base).port, host: "127.0.0.1", path, headers: host ? { host } : {} }, (x) => { x.resume(); r(x.statusCode); }));
  for (const p of ["/../package.json", "/%2e%2e/package.json", "/..%2farchender.mjs", "/nope", "/%"]) assert.equal(await raw(p), 404, p);
  assert.equal(await raw("/", "evil.example"), 403);
});
test("other websites can't use it", async () => assert.equal((await api("/api/key", "GET", null, {}))[0], 403));
test("a key is checked, used, never shown, and forgotten", async () => {
  assert.equal((await ask())[0], 401);
  assert.equal((await api("/api/key", "POST", { key: "sk-test-wrong-key" }))[0], 401);
  assert.equal((await api("/api/key", "POST", { key: "bad key\n" }))[0], 400);
  assert.deepEqual(await api("/api/key"), [200, { ready: false }]);
  assert.deepEqual(await api("/api/key", "POST", { key: ` ${GOOD} ` }), [200, { ready: true }]);
  assert.deepEqual(await ask(), [200, { text: "hi" }]);
  assert.equal(seen.at(-1).auth, `Bearer ${GOOD}`);
  assert.equal(JSON.parse(seen.at(-1).body).model, "google/gemini-helium");
  assert.ok(!JSON.stringify(await api("/api/key")).includes(GOOD) && !out.includes(GOOD));
  for (const [code, words] of [[402, /used up/], [429, /Wait a minute/], [500, /problem/]]) { status = code; const [s, d] = await ask(); assert.equal(s, code); assert.match(d.error, words); }
  await api("/api/key", "DELETE");
  assert.equal((await ask())[0], 401);
});
test("another AI service on this computer can be used with its own model", async () => {
  const env = { ...process.env, PORT: "0", NO_OPEN: "1", HACKCLUB_AI_URL: `http://127.0.0.1:${fake.address().port}`, HACKCLUB_AI_KEY: GOOD, HACKCLUB_AI_MODEL: "my-model" };
  const other = spawn(process.execPath, [fileURLToPath(new URL("../archender.mjs", import.meta.url))], { env });
  try {
    const at = await new Promise((r) => other.stdout.on("data", (d) => { const m = String(d).match(/http:\/\/localhost:\d+/); if (m) r(m[0]); }));
    status = 200;
    const r = await fetch(`${at}/api/ask`, { method: "POST", headers: { "x-archender": "1" }, body: JSON.stringify({ system: "s", question: "q" }) });
    assert.deepEqual(await r.json(), { text: "hi" });
    assert.equal(JSON.parse(seen.at(-1).body).model, "my-model");
  } finally { other.kill(); }
});
test("pictures are checked before they go to Hack Club", async () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([255, 216, 255, 224, 1, 2, 3, 4, 5]).toString("base64")}`;
  const look = (pictures, extra = {}, headers) => api("/api/check", "POST", { system: "s", question: "q", pictures, ...extra }, headers);
  assert.equal((await look([jpeg]))[0], 401);
  assert.equal((await look([jpeg], {}, {}))[0], 403);
  status = 200;
  await api("/api/key", "POST", { key: GOOD });
  const before = seen.length;
  const big = `data:image/jpeg;base64,/9j/${"A".repeat(120_000)}`;
  for (const bad of [undefined, null, "x", {}, [], [7], [null], Array(13).fill(jpeg), [big], ["https://example.com/a.jpg"], ["data:image/png;base64,iVBORw0KGgo="], ["data:image/svg+xml;base64,/9j/4AEC"], ["data:image/jpeg;base64,AAAA"], [`${jpeg}\n`], [`${jpeg}" x`], [jpeg, "file:///etc/passwd"]]) {
    assert.deepEqual(await look(bad), [400, { error: "Bad pictures." }], JSON.stringify(bad)?.slice(0, 60));
  }
  assert.equal((await look([jpeg], { system: 5 }))[0], 400);
  assert.equal((await look([jpeg], { question: "q".repeat(300_001) }))[0], 400);
  assert.equal((await look([jpeg], { question: "q".repeat(8_000_000) }))[0], 400);
  assert.equal(seen.length, before); // nothing was sent
  assert.deepEqual(await look([jpeg, jpeg]), [200, { text: "hi" }]);
  const sent = JSON.parse(seen.at(-1).body);
  assert.deepEqual(sent.messages[1].content, [{ type: "text", text: "q" }, ...[jpeg, jpeg].map((url) => ({ type: "image_url", image_url: { url } }))]);
  assert.deepEqual(sent.reasoning, { effort: "low" });
  assert.ok(!out.includes(GOOD) && !JSON.stringify(sent).includes(GOOD));
  await api("/api/key", "DELETE");
});
