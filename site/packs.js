// Reference packs: 2 to 5 videos of any creator, measured on this computer, to compare your own videos with.
// A pack holds only numbers (cuts, sound levels, movement) and file names. The videos themselves are never saved.
(() => {
  const E = globalThis.ENGINE, C = globalThis.CHECK;
  const LEAST = 2, MOST = 5, LONGEST = 181, NAME = 60, FILE = 2_000_000; // characters in a pack file
  const BAD = "This is not an ArchEnder pack, or the file is damaged.";
  const text = (value, most) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, most);

  // Everything that comes in from a file is checked, and only the fields we know are kept.
  const need = (ok) => { if (!ok) throw new Error(BAD); };
  const number = (n, low, high) => { need(typeof n === "number" && Number.isFinite(n) && n >= low && n <= high); return n; };
  const numbers = (list, low, high, most) => { need(Array.isArray(list) && list.length <= most); return list.map((n) => number(n, low, high)); };
  function spans(list, seconds) {
    need(Array.isArray(list) && list.length <= 400);
    let last = 0;
    return list.map((s) => { const from = number(s?.from, last, seconds), to = number(s?.to, from, seconds); last = to; return { from, to }; });
  }
  // Shots in a row with the same framing (framing.js). A row can start where the last one ends.
  function framing(f, cuts, seconds) {
    need(f && typeof f === "object");
    const runs = spans(f.runs, seconds), whole = (n, low, high) => { need(Number.isInteger(n)); return number(n, low, high); };
    return { same: whole(f.same, 0, cuts.length), runs: runs.map((r, i) => ({ ...r, shots: whole(f.runs[i].shots, 3, cuts.length + 1) })) };
  }
  // Shots in a row that flip between bright and dark (light.js).
  function light(list, cuts, seconds) {
    const runs = spans(list, seconds);
    return runs.map((r, i) => { const levels = numbers(list[i].levels, 0, 100, cuts.length + 1); need(levels.length >= 4); return { ...r, levels }; });
  }
  // Where the text sits (safe.js). Rows may overlap in time.
  function places(list, seconds) {
    need(Array.isArray(list) && list.length <= 3000);
    return list.map((t) => { const from = number(t?.from, 0, seconds), left = number(t?.left, 0, 100), top = number(t?.top, 0, 100); return { from, to: number(t?.to, from, seconds), left, right: number(t?.right, left, 100), top, bottom: number(t?.bottom, top, 100) }; });
  }
  function video(v) {
    need(v && typeof v === "object");
    const seconds = number(v.seconds, 0.1, LONGEST), cuts = numbers(v.cuts, 0, seconds, 2000), out = { name: text(v.name, 200) || "Video", seconds, cuts };
    need(cuts.every((t, i) => !i || t > cuts[i - 1]));
    if (v.motion !== undefined) { out.motion = numbers(v.motion, 0, 100, 2000); out.still = spans(v.still, seconds); }
    if (v.framing !== undefined) out.framing = framing(v.framing, cuts, seconds);
    if (v.light !== undefined) out.light = light(v.light, cuts, seconds);
    if (v.focus !== undefined) out.focus = v.focus && { back: v.focus.back === null ? null : number(v.focus.back, 0, 100), smear: v.focus.smear === null ? null : number(v.focus.smear, 0, 100) };
    if (v.safe !== undefined) out.safe = v.safe && places(v.safe, seconds);
    if (v.opening) out.opening = globalThis.HOOK.keep(v.opening);
    if (v.sound === null) out.sound = null;
    else if (v.sound !== undefined) {
      const s = v.sound, h = s?.hook;
      need(typeof s === "object" && (h === null) === (s.lufs === null));
      out.sound = { lufs: h ? number(s.lufs, -80, 20) : null, energy: numbers(s.energy, -80, 20, 2000), quiet: spans(s.quiet, seconds),
        hook: h && { start: number(h.start, 0, 3600), rise: number(h.rise, 0, 100), at: number(h.at, 0, 3), against: h.against === null ? null : number(h.against, -100, 100), flat: ["low", "still"].includes(h.flat) ? h.flat : "" } };
    }
    return out;
  }
  function make(name, videos, made) {
    const title = text(name, NAME);
    if (!title) throw new Error("Give the pack a name first.");
    if (!Array.isArray(videos) || videos.length < LEAST || videos.length > MOST) throw new Error(`A pack needs ${LEAST} to ${MOST} videos.`);
    return { name: title, made: /^\d{4}-\d\d-\d\d$/.test(made) ? made : "", videos: videos.map(video) };
  }

  const write = (pack) => `${JSON.stringify({ app: "ArchEnder", kind: "pack", format: 1, about: "Only measurements. This file has no video, picture or sound in it.", ...make(pack.name, pack.videos, pack.made) })}\n`;
  function read(content) {
    need(typeof content === "string" && content.length <= FILE);
    let data;
    try { data = JSON.parse(content); } catch { need(false); }
    need(data?.app === "ArchEnder" && data.kind === "pack");
    if (data.format !== 1) throw new Error("This pack was made by a newer ArchEnder. Update ArchEnder first.");
    return make(data.name, data.videos, data.made);
  }

  // Packs made from the real Shorts in the library.
  const STARTERS = [["breakout", "breakouts"], ["famous", "famous creators"]];
  const measured = ({ seconds, cuts, motion, still, framing, light, focus, safe, sound }) => ({ seconds, cuts, motion, still, framing, light, focus, safe, sound });
  const starters = (library) => STARTERS.flatMap(([type, label]) => Object.entries({ story: "Story", business: "Small business", explainer: "Explainer" }).map(([genre, name]) => ({
    id: `starter-${genre}-${type}`, starter: true, name: `${name}: ${label}`,
    videos: C.measured(genre, library).filter((v) => v.type === type).map((v) => ({ id: v.id, name: v.title.replace(/#\S+/g, "").replace(/\s+/g, " ").trim() || v.title, creator: v.creator, ...measured(v) })),
  }))).filter((p) => p.videos.length >= LEAST);

  // The browser's own database. Without it (some private windows) packs last until the page is closed.
  let own = [], kept = true;
  const database = () => new Promise((resolve, reject) => {
    const ask = indexedDB.open("archender", 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore("packs", { keyPath: "id" });
    ask.onsuccess = () => resolve(ask.result);
    ask.onerror = ask.onblocked = () => reject(ask.error || new Error("blocked"));
  });
  async function store(mode, work) {
    const db = await database();
    try {
      return await new Promise((resolve, reject) => {
        const change = db.transaction("packs", mode), ask = work(change.objectStore("packs"));
        change.oncomplete = () => resolve(ask.result);
        change.onerror = change.onabort = () => reject(change.error);
      });
    } finally { db.close(); }
  }
  const newest = (a, b) => b.saved - a.saved;
  const told = () => globalThis.dispatchEvent?.(new Event("packschange"));
  // Reads the saved packs. A pack that is damaged is skipped, not shown half.
  async function load() {
    try {
      const all = await store("readonly", (s) => s.getAll());
      own = all.flatMap((p) => { try { return [{ ...make(p.name, p.videos, p.made), id: String(p.id), saved: Number(p.saved) || 0 }]; } catch { return []; } }).sort(newest);
    } catch { kept = false; }
    told();
  }
  let loading = null;
  const ready = () => (loading ||= load());

  async function save(pack) {
    await ready();
    const next = { ...make(pack.name, pack.videos, pack.made), id: `pack-${crypto.getRandomValues(new Uint32Array(2)).join("-")}`, saved: Date.now() };
    const names = new Set(own.map((p) => p.name)), plain = next.name; // two packs never get the same name
    for (let i = 2; names.has(next.name); i++) next.name = `${plain.slice(0, NAME - 5)} (${i})`;
    try { await store("readwrite", (s) => s.put(next)); } catch { kept = false; }
    own = [next, ...own];
    told();
    return next;
  }
  // Changes the name or the videos of a saved pack. It stays the same pack, so links to it keep working.
  async function change(id, { name, videos }) {
    await ready();
    const before = own.find((p) => p.id === id);
    if (!before) throw new Error("This pack is gone. Reload the page.");
    const next = { ...make(name ?? before.name, videos ?? before.videos, before.made), id, saved: before.saved };
    if (own.some((p) => p.id !== id && p.name === next.name)) throw new Error("Another pack has this name already.");
    try { await store("readwrite", (s) => s.put(next)); } catch { if (kept) throw new Error("The change could not be saved. Try again."); }
    own = own.map((p) => (p.id === id ? next : p));
    told();
    return next;
  }
  async function remove(id) {
    try { await store("readwrite", (s) => s.delete(id)); } catch { if (kept) throw new Error("The pack could not be deleted. Try again."); }
    own = own.filter((p) => p.id !== id);
    told();
  }

  // What a video is compared with: a genre of the library ("story"), a pack, or null for nothing.
  function bench(value, library) {
    if (E.GENRES[value]) return value;
    return own.find((p) => p.id === value) || starters(library).find((p) => p.id === value) || null;
  }

  globalThis.PACKS = { LEAST, MOST, NAME, video, make, write, read, starters, ready, save, change, remove, bench, own: () => own, kept: () => kept };
})();
