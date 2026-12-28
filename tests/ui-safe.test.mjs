// The app buttons over the video and the opening line, in real Chromium. The clip is made for this test: captions at 85% of the height for 4 seconds, then at 55%.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const at = (name) => fileURLToPath(new URL(`browser/${name}`, import.meta.url)), PROGRAM = fileURLToPath(new URL("../archender.mjs", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";
const SRT = "1\n00:00:00,000 --> 00:00:01,600\nLook behind the door now.\n\n2\n00:00:01,600 --> 00:00:04,000\nNobody came until today.\n";

test("the zones can be switched on, covered text is flagged, and a transcript gives the speed", { skip: SKIP, timeout: 120000 }, async () => {
  const app = await start(), dir = mkdtempSync(join(tmpdir(), "archender-safe-")), srt = join(dir, "said.srt");
  writeFileSync(srt, SRT);
  try {
    for (const [w, h] of [[1280, 900], [390, 844], [320, 700]]) {
      const page = await app.page(w, h), text = (s) => page.js(`document.querySelector(${JSON.stringify(s)})?.textContent ?? ""`);
      await page.go("#check");
      await page.js(`sessionStorage.clear()`);
      await page.file("#file", at("captions.webm"));
      await page.click("#check .checkform button.go");
      await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
      assert.equal(await page.js(`document.querySelector(".zones").hidden`), true, "off at first");
      assert.match(await text(".next .fixes"), /Move the text out from under the app/);
      const share = {};
      for (const [id, name] of [["tiktok", "TikTok"], ["reels", "Instagram Reels"], ["shorts", "YouTube Shorts"]]) {
        await page.click(`[data-zones=${id}]`);
        assert.equal(await page.js(`document.querySelector("[data-zones=${id}]").getAttribute("aria-pressed")`), "true");
        const said = await text(".zones-say");
        assert.ok(said.startsWith(`${name} would cover your text`), said);
        share[id] = Number(said.match(/(\d+)%/)[1]);
        assert.ok(share[id] >= 45 && share[id] <= 60, `${id} ${share[id]}: about half of the captions sit low`);
      }
      // The box is around the caption, red when it is low and not when it is high.
      for (const [time, bad, top, bottom] of [[1.2, 1, 80, 88], [7, 0, 50, 58]]) {
        await page.js(`document.querySelector("#check .cut-layout video").currentTime = ${time}`);
        await page.until(`(() => { const b = [...document.querySelectorAll(".textbox")]; return b.length && b.every((x) => parseFloat(x.style.top) > ${top} && parseFloat(x.style.top) + parseFloat(x.style.height) < ${bottom} && x.classList.contains("bad") === ${Boolean(bad)}); })()`, 5000);
      }
      const fit = await page.js(`(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(), v = box("#check .cut-layout video"), z = box(".zones");
        return { same: Math.abs(v.width - z.width) < 2 && Math.abs(v.height - z.height) < 2 && Math.abs(v.top - z.top) < 2, wide: document.documentElement.scrollWidth <= innerWidth, tall: [...document.querySelectorAll(".zonepick button")].every((b) => b.getBoundingClientRect().height >= 44),
          out: [...document.querySelectorAll(".timeline-card *, .opening-line *, .next *")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length, passes: getComputedStyle(document.querySelector(".zones")).pointerEvents }; })()`);
      assert.deepEqual(fit, { same: true, wide: true, tall: true, out: 0, passes: "none" }, `${w}`);
      await page.click("[data-zones=off]");
      assert.equal(await page.js(`document.querySelector(".zones").hidden`), true);
      // The opening line: a mistake says so, a file works, and it can be taken out again.
      await page.click(".saidform summary");
      await page.click(".saidform button.go");
      assert.match(await text(".saidform [role=status]"), /can't read this transcript/);
      await page.file("#said-file", srt);
      await page.until(`document.querySelector(".opening-line .quote")`, 5000);
      assert.equal(await text(".opening-line .quote"), "“Look behind the door now.”");
      assert.match(await text(".opening-line"), /Words in the line5.*1\.6 s.*words a second/);
      assert.doesNotMatch(await text("#check"), /undefined|NaN|\[object/);
      await page.click("[data-act=forget-said]");
      await page.until(`!document.querySelector(".opening-line .quote")`, 5000);
      assert.deepEqual(page.errors, []);
    }
    // A video that is not 9:16 has no zones.
    const page = await app.page(1280, 900);
    await page.go("#check"); await page.file("#file", at("wide.webm")); await page.click("#check .checkform button.go");
    await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
    assert.equal(await page.js(`document.querySelectorAll("[data-zones]").length`), 0);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("the check command and MCP give the same covered text and opening line", { skip: SKIP, timeout: 90000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "archender-check-")), srt = join(dir, "said.srt");
  writeFileSync(srt, SRT);
  const run = (args, input = "") => { const p = spawn(process.execPath, [PROGRAM, ...args], { env: { ...process.env, ARCHENDER_CACHE: dir } }); let out = "", err = ""; p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; }); p.stdin.end(input); return new Promise((r) => p.on("close", (code) => r({ code, out, err }))); };
  try {
    const args = ["check", at("captions.webm"), "--kind", "story", "--transcript", srt], json = await run([...args, "--json"]);
    assert.equal(json.code, 0, json.err);
    const plan = JSON.parse(json.out), [moment, ...more] = plan.safe_zones.moments;
    assert.deepEqual(plan.fixes.slice(0, 2).map((f) => f.gap), ["opening_sound", "covered_text"]); // the clip has one flat tone
    assert.equal(more.length, 0);
    assert.ok(moment.from <= 0.3 && Math.abs(moment.to - 4) <= 0.31, JSON.stringify(moment));
    assert.deepEqual([plan.opening_line.line, plan.opening_line.times, plan.opening_line.words], ["Look behind the door now.", "line", 5]);
    const md = await run(args);
    assert.match(md.out, /Move the text out from under the app[\s\S]*Opening line[\s\S]*Text and the buttons of the app/);
    const call = (id, name, a) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: a } });
    const mcp = await run(["mcp"], `${call(1, "what_next", { file: at("captions.webm"), kind: "story", transcript: SRT })}\n${call(2, "what_next", { file: at("captions.webm"), transcript: "{}" })}\n${call(3, "compare_videos", { files: [at("captions.webm"), at("sound.webm")], transcripts: [SRT, null] })}\n`);
    const of = (id) => mcp.out.trim().split("\n").map((l) => JSON.parse(l)).find((m) => m.id === id).result;
    assert.deepEqual(of(1).structuredContent, plan);
    assert.equal(of(2).isError, true);
    assert.match(of(3).content[1].text, /Look behind the door now\./);
    for (const [bad, say] of [[["check"], /Usage/], [["check", "/none/a.mp4"], /can't find that video/], [["check", at("captions.webm"), "--nope"], /Unknown option/], [["check", at("captions.webm"), "--transcript", "/none/a.srt"], /can't read that transcript/]]) { const r = await run(bad); assert.equal(r.code, 1); assert.match(r.err, say); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
