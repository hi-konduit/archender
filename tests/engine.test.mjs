import test from "node:test";
import assert from "node:assert/strict";
await import("../site/library.js");
await import("../site/engine.js");
const { answer, explainVideo } = globalThis.ENGINE, L = globalThis.LIBRARY;
const ask = (q) => answer(q, L);

test("questions reach the right genre and topic", () => {
  for (const [q, scope, topic] of [
    ["How fast should I cut a story video?", "story", "editing"],
    ["what spacing do explainers have", "explainer", "editing"],
    ["How should I start a small business video?", "business", "opening"],
    ["Why do some story videos go viral?", "story", "why"],
    ["how long should my slime video be", "business", "length"],
    ["do captions matter?", "all", "captions"],
    ["should I ask people to subscribe", "all", "ending"],
    ["is music good for science videos", "explainer", "sound"],
  ]) { const a = ask(q); assert.deepEqual([a.scope, a.topic], [scope, topic], q); }
});
test("every answer is short, marked, and has videos behind it", () => {
  for (const g of ["story", "small business", "explainer", ""]) for (const t of ["editing", "opening", "ending", "captions", "music", "how long", "why viral"]) {
    const a = ask(`${t} ${g} videos`);
    if (g === "story" && t === "music") { assert.ok(!a.claims.length && a.text.includes("can't compare")); continue; }
    assert.ok(a.claims.length >= 2 && a.claims.length <= 6, `${t} ${g}`);
    assert.ok(a.claims.every((c) => ["proven", "guess"].includes(c.mark) && !/undefined|null|NaN/.test(c.text)), JSON.stringify(a.claims));
    assert.ok(a.claims.some((c) => c.mark === "guess") && a.videos.length >= 4);
  }
});
test("it says so when it does not know", () => {
  assert.equal(ask("what is the capital of France").kind, "none");
  assert.equal(ask("https://www.youtube.com/shorts/AAAAAAAAAAA").kind, "none");
  assert.equal(ask("").kind, "none");
});
test("a known link opens that video", () => assert.equal(ask("why https://youtube.com/shorts/QZcwFjPHT3Y").id, "QZcwFjPHT3Y"));
test("every video can be explained", () => {
  assert.equal(L.videos.length, 60);
  for (const v of L.videos) {
    assert.ok(explainVideo(v.id, L).why);
    assert.ok(v.changes[0] === 0 && v.changes.every((t) => t < v.length));
    assert.ok(v.scenes.length && v.caption_note && v.sound_note && v.end_note, v.id);
  }
});
