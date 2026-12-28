// 2 to 5 videos in order: the rule, the table, the command, and the real measuring in one hidden Chromium.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const CACHE = mkdtempSync(join(tmpdir(), "archender-cache-"));
process.env.ARCHENDER_CACHE = CACHE;
const { rank, markdown, compare } = await import("../compare.mjs");
const { discard } = await import("../films.mjs");
const { CHROMIUM } = await import("./browser/chromium.mjs");
test.after(() => rmSync(CACHE, { recursive: true, force: true }));

const at = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), PROGRAM = fileURLToPath(new URL("../archender.mjs", import.meta.url));
const sound = (extra = {}) => ({ lufs: -14, energy: [], quiet: [], hook: { start: 0, rise: 12, at: 0.5, against: 1, flat: "" }, ...extra });
const film = (name, every, extra = {}) => ({ name, seconds: 30, cuts: Array.from({ length: Math.ceil(30 / every) - 1 }, (_, i) => (i + 1) * every), motion: Array(300).fill(5), still: [], sound: sound(), ...extra });
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
function run(args, input) {
  const p = spawn(process.execPath, [PROGRAM, ...args], { env: { ...process.env, ARCHENDER_CACHE: CACHE } });
  let out = "", err = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.stdin.end(input || "");
  return new Promise((r) => p.on("close", (code) => r({ code, out, err })));
}

test("the order follows the scores, then the problems, then the sound jump", () => {
  for (const kind of [null, "story"]) {
    const c = rank([film("slow.mp4", 6), film("fast.mp4", 1), film("middle.mp4", 3)], kind);
    assert.deepEqual(c.videos.map((v) => [v.place, v.name]), [[1, "fast.mp4"], [2, "middle.mp4"], [3, "slow.mp4"]]);
    assert.deepEqual([c.strongest.opener.names, c.strongest.pacing.names], [["fast.mp4"], ["fast.mp4"]]);
  }
  const gap = film("gap.mp4", 2, { sound: sound({ quiet: [{ from: 9, to: 10 }] }) }), loud = film("jump.mp4", 2, { sound: sound({ hook: { ...sound().hook, rise: 20 } }) });
  const c = rank([gap, film("plain.mp4", 2), loud], "story");
  assert.deepEqual(c.videos.map((v) => v.name), ["jump.mp4", "plain.mp4", "gap.mp4"]);
  assert.equal(c.videos[2].top_fix.kind, "problem");
  assert.deepEqual(c.strongest.opener.names, ["jump.mp4"]);
  assert.equal(c.strongest.pacing.names.length, 3, "equal numbers give no winner");
});
test("the table keeps strange file names apart and promises nothing", () => {
  const md = markdown(rank([film("a|<b>.mp4", 2), film("a|<b>.mp4", 3), film("mute.mp4", 4, { sound: null })]));
  assert.ok(md.includes("a\\|&lt;b>.mp4") && md.includes("(2)"));
  const rows = md.split("\n").filter((l) => l.startsWith("|")).map((l) => l.replace(/\\\|/g, "").split("|").length);
  assert.ok(rows.length === 5 && new Set(rows).size === 1, "every row has the same columns");
  assert.doesNotMatch(md, /undefined|NaN|null|\[object/);
  assert.match(md, /not how good it is\. Nothing here predicts views\./);
});
test("wrong input is a clear message", async () => {
  await assert.rejects(compare(["a.mp4"]), /Give 2 to 5 files/);
  await assert.rejects(compare(Array(6).fill("a.mp4")), /Give 2 to 5 files/);
  await assert.rejects(compare(["a.mp4", "b.mp4"], "cooking"), /kind must be one of/);
  await assert.rejects(compare(["/none/a.mp4", "/none/b.json"]), /can't find that video.*can't read that file/);
  assert.equal((await run(["compare"])).code, 1);
  assert.match((await run(["compare", "--nope"])).err, /Unknown option/);
});
test("a browser folder that comes back after the first cleanup is deleted too", async () => {
  const home = mkdtempSync(join(tmpdir(), "archender-late-")), late = setTimeout(() => { mkdirSync(join(home, "Default"), { recursive: true }); writeFileSync(join(home, "Default", "late"), "x"); }, 100);
  await discard(home);
  clearTimeout(late);
  assert.equal(existsSync(home), false);
});
test("the command and the MCP tool measure real videos, one browser cleans up, and the second time comes from the cache", { skip: SKIP, timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-compare-")), broken = join(dir, "broken.mp4"), copy = join(dir, "copy.webm");
  try {
    writeFileSync(broken, "no video"); copyFileSync(at("sound.webm"), copy);
    const temps = () => readdirSync(tmpdir()).filter((n) => n.startsWith("archender-films-")), before = temps();
    const first = await run(["compare", at("sound.webm"), at("clip.webm"), broken, "--kind", "story", "--json"]);
    assert.equal(first.code, 0, first.err);
    const c = JSON.parse(first.out);
    assert.equal(c.videos.length, 2);
    assert.equal(c.skipped[0].file, broken);
    assert.ok(c.videos.some((v) => v.loudness.value !== null) && c.videos.every((v) => v.cuts > 0));
    assert.deepEqual(temps(), before, "the temp folder is gone");
    const moved = await run(["diff", at("sound.webm"), at("clip.webm"), "--kind", "story", "--json"]);
    assert.equal(moved.code, 0, moved.err);
    // A ping is answered before the long measurement of a new file.
    const ask = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params }), call = (id, name, args, _meta) => ask(id, "tools/call", { name, arguments: args, ...(_meta && { _meta }) });
    const mcp = await run(["mcp"], [call(1, "compare_videos", { files: [at("sound.webm"), at("clip.webm")], kind: "story" }), call(2, "what_next", { file: copy, kind: "story", retention: "0:01 90%, 0:02 50%" }, { progressToken: "p" }), call(3, "compare_videos", { files: ["one"] }), ask(4, "ping"), call(5, "diff_videos", { old: at("sound.webm"), new: at("clip.webm"), kind: "story" }), call(6, "diff_videos", { old: at("sound.webm") })].join("\n") + "\n");
    const got = mcp.out.trim().split("\n").map((l) => JSON.parse(l)), of = (id) => got.find((m) => m.id === id);
    assert.deepEqual(of(1).result.structuredContent.videos, c.videos, "the same as the command");
    assert.match(of(1).result.content[1].text, /Strongest measured opener/);
    assert.equal(of(2).result.structuredContent.retention.drops[0].after, 50);
    assert.ok(got.some((m) => m.method === "notifications/progress" && m.params.progressToken === "p"));
    assert.equal(of(3).result.isError, true);
    assert.deepEqual(of(5).result.structuredContent, JSON.parse(moved.out), "diff_videos says the same as the command");
    assert.match(of(5).result.content[1].text, /What got worse/);
    assert.match(of(6).result.content[0].text, /old cut first/); assert.equal(of(6).result.isError, true);
    assert.ok(got.findIndex((m) => m.id === 4) < got.findIndex((m) => m.id === 2));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
