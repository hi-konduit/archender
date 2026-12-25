import test from "node:test";
import assert from "node:assert/strict";
await import("../site/library.js");
await import("../site/engine.js");
await import("../site/ai.js");
const { check, system, facts } = globalThis.AI, L = globalThis.LIBRARY, v = L.videos[0];
const reply = (o) => check(JSON.stringify({ can_answer: true, facts: [], guesses: [], videos: [], ...o }), L);

test("proven lines come from the library, whatever the AI says", () => {
  const a = reply({ facts: ["story.gap", "made.up", "constructor", 7], claims: [{ mark: "proven", text: "Fake" }], guesses: [{ mark: "proven", text: "Fast cuts may help.", videos: [v.id] }] });
  assert.deepEqual(a.claims, [{ mark: "proven", text: facts(L)["story.gap"].text }, { mark: "guess", text: "Fast cuts may help." }]);
});
test("guesses need a real video, and numbers that are in it", () => {
  const a = reply({ facts: ["story.gap"], guesses: [{ text: "This may get 987654 views.", videos: [v.id] }, { text: "No video.", videos: ["AAAAAAAAAAA"] }, { text: `It ran ${v.length} seconds, which may help.`, videos: [v.id] }] });
  assert.equal(a.dropped, 2);
  assert.equal(a.claims.filter((c) => c.mark === "guess").length, 1);
});
test("numbers in words, other digits or an ID, and made-up titles, don't pass", () => {
  for (const text of ["Use 76 cuts.", "Add ninety cuts.", "Try ５０ cuts.", 'Like "Fake Title".']) assert.equal(reply({ guesses: [{ text, videos: ["vDBm76IjOjc"] }] }), null, text);
});
test("broken answers are refused", () => {
  for (const t of ["", "hello", "null", "[]", "{}", '{"facts":"story.gap","guesses":{}}']) assert.equal(check(t, L), null, t);
  assert.equal(check('```json\n{"can_answer":false}\n```', L).kind, "none");
});
test("the prompt holds every video and fits the size limit", () => {
  const s = system(L);
  assert.ok(L.videos.every((x) => s.includes(x.id)) && s.length < 90_000, String(s.length));
  assert.ok(!/undefined|NaN/.test(s));
});
