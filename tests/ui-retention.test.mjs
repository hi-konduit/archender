// Viewer retention on the page, in real Chromium. The viewer numbers are made up for the test.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROMIUM, start } from "./browser/chromium.mjs";

const FILM = fileURLToPath(new URL("browser/sound.webm", import.meta.url));
const SKIP = CHROMIUM ? false : "No Chromium on this computer";

test("viewer drops show on the timeline and in the plan, a file works, and they can be taken out", { skip: SKIP }, async () => {
  const app = await start(), dir = mkdtempSync(join(tmpdir(), "archender-ret-")), csv = join(dir, "r.csv");
  writeFileSync(csv, "Video position (%),Absolute audience retention (%)\n0,100\n20,90\n40,50\n60,45\n100,40\n");
  try {
    for (const [w, h] of [[1280, 900], [390, 844], [320, 700]]) {
      const page = await app.page(w, h);
      await page.go("#check");
      await page.file("#file", FILM);
      await page.click("#check .checkform button.go");
      await page.until(`/^Done/.test(document.querySelector("#check .checkform .note[role=status]").textContent)`, 30000);
      const plain = await page.js(`document.querySelector(".next").textContent`);
      assert.equal(await page.js(`document.querySelectorAll(".dropshade, .audience").length`), 0);
      await page.click(".viewerform summary");
      await page.type("#retention-text", "nonsense");
      await page.click(".viewerform button.go");
      assert.match(await page.js(`document.querySelector(".viewerform [role=status]").textContent`), /can't read “nonsense”/);
      await page.js(`document.querySelector("#retention-text").value = ""`);
      await page.type("#retention-text", "0:01 90%, 0:02 50%");
      await page.click(".viewerform button.go");
      await page.until(`document.querySelector(".audience")`, 5000);
      const seen = await page.js(`(() => {
        const box = (e) => e.getBoundingClientRect(), shade = document.querySelector(".dropshade"), line = document.querySelector(".audience");
        return { shades: document.querySelectorAll(".dropshade").length, flags: document.querySelectorAll("[data-flag=drop]").length, marks: document.querySelectorAll(".next .dropmark").length, first: document.querySelector(".next .fixes li").textContent,
          text: document.querySelector("#check").textContent, wide: document.documentElement.scrollWidth <= innerWidth, tall: box(shade).height > box(line).height * 2, width: box(shade).width,
          out: [...document.querySelectorAll(".timeline-card *, .viewerform *, .next *")].filter((e) => e.getClientRects().length && box(e).right > innerWidth + 1).length }; })()`);
      assert.ok(seen.shades > 0 && seen.shades === seen.flags && seen.marks > 0 && seen.tall && seen.width > 1, JSON.stringify({ ...seen, text: "" }));
      assert.match(seen.first, /90% to 50%/);
      assert.ok(seen.wide && !seen.out, `fits ${w}`);
      assert.doesNotMatch(seen.text, /undefined|NaN|\[object/);
      await page.js(`document.querySelector("[data-flag=drop]").click()`);
      const time = await page.js(`document.querySelector("[data-flag=drop] .flagtime").textContent`);
      await page.until(`NEXT.clock(document.querySelector("#check .cut-layout video").currentTime) === ${JSON.stringify(time)}`, 5000);
      assert.match(await page.js(`document.querySelector(".flagtip:not([hidden])").textContent`), /Viewers fall from/);
      await page.file("#retention-file", csv);
      await page.until(`/Using 5 points/.test(document.querySelector("[data-part=read]")?.textContent)`, 5000);
      await page.click("[data-act=forget]");
      await page.until(`!document.querySelector(".audience")`, 5000);
      assert.equal(await page.js(`document.querySelector(".next").textContent`), plain, "the first plan is back");
      assert.deepEqual(page.errors, []);
    }
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});
