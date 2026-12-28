// "What to research & fix next" on the page, in real Chromium.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const FILM = fileURLToPath(new URL("browser/sound.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";

test("the plan shows its steps in order, a time moves the player, and it fits the screen", { skip: SKIP }, async () => {
  const app = await start();
  try {
    for (const [w, h] of [[1280, 900], [390, 844], [320, 700]]) {
      const page = await app.page(w, h);
      await page.go("#check");
      await page.file("#file", FILM);
      await page.click("#check .checkform button.go");
      await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
      const seen = await page.js(`(async () => {
        const v = await SIGNALS.file(document.querySelector("#file").files[0]), p = NEXT.plan(v, "story", LIBRARY);
        return { want: p.fixes.map((f) => f.title), titles: [...document.querySelectorAll(".next .fixes h3")].map((e) => e.textContent), study: document.querySelectorAll(".next .study").length, topics: p.research.length,
          wide: document.documentElement.scrollWidth <= innerWidth, out: [...document.querySelectorAll(".next *")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length, text: document.querySelector(".next").textContent }; })()`);
      assert.ok(seen.want.length > 0);
      assert.deepEqual(seen.titles, seen.want);
      assert.equal(seen.study, seen.topics);
      assert.ok(seen.wide && !seen.out, `fits ${w}`);
      assert.doesNotMatch(seen.text, /undefined|null|NaN|\[object/);
      const time = await page.js(`(() => { const b = [...document.querySelectorAll(".next .fixes .jump")].at(-1); b.click(); return b.textContent; })()`);
      await page.until(`NEXT.clock(document.querySelector("#check .cut-layout video").currentTime) === ${JSON.stringify(time)}`, 5000);
      await page.until(`document.querySelector(".playhead").getAttribute("aria-valuetext") === ${JSON.stringify(time)}`, 5000);
      assert.deepEqual(page.errors, []);
    }
  } finally { await app.close(); }
});
