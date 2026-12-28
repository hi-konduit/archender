// "Ideas from AI" in real Chromium, with a stand-in for the AI service that first sends an idea our checks refuse.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";
await import("../site/library.js");

const CLIP = fileURLToPath(new URL("browser/clip.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";

test("when no idea passes the checks the page says so, and the person can try again", { skip: SKIP }, async () => {
  const L = globalThis.LIBRARY, v = L.videos.find((x) => x.genre === "story" && x.type === "breakout" && L.measured.videos[x.id]);
  const ideas = [{ text: "This will go viral.", videos: [v.id] }, { text: `${v.creator} changes the picture often, so you could try that too.`, videos: [v.id] }];
  let turn = 0;
  const service = createServer((req, res) => {
    req.resume().on("end", () => {
      res.setHeader("content-type", "application/json");
      const guesses = [ideas[Math.min(turn++, 1)]];
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ can_answer: true, guesses }) } }] }));
    });
  });
  await new Promise((r) => service.listen(0, "127.0.0.1", r));
  const app = await start({ HACKCLUB_AI_URL: `http://127.0.0.1:${service.address().port}`, HACKCLUB_AI_KEY: "test-key" });
  try {
    const page = await app.page(390, 844), button = `[...document.querySelectorAll("#check button")].find((b) => b.textContent === "Send pictures and get ideas")`;
    await page.go("#check");
    await page.file("#file", CLIP);
    await page.click("#check .checkform button.go");
    await page.until(`!!${button}`, 30000);
    await page.js(`${button}.click()`);
    await page.until(`/None of the AI's ideas passed our checks/.test(document.querySelector("#check").textContent)`, 30000);
    assert.equal(await page.js(`${button}.disabled`), false, "the button works again");
    await page.js(`${button}.click()`);
    await page.until(`/Ideas from AI/.test(document.querySelector("#check").textContent)`, 30000);
    assert.ok(await page.js(`document.querySelector("#check").textContent.includes(${JSON.stringify(ideas[1].text)})`));
    assert.deepEqual(page.errors, []);
  } finally { await app.close(); service.close(); }
});
