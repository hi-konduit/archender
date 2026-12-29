// Scores how fast a video is cut next to the measured videos of its genre, and puts two videos side by side.
// A score is speed, not quality: every number is counted from the videos, and nothing promises views.
(() => {
  const E = globalThis.ENGINE, M = globalThis.MEASURE, C = globalThis.CHECK;
  const OPENING = 3; // the first 3 seconds are the opening. A cut at exactly 3.0 counts.
  const STEP = 5; // seconds in one step of the rhythm
  const LABELS = {
    hook: "Hook score", pacing: "Pacing score",
    opening_cuts: "Cuts in the first 3 seconds", first_change: "First cut",
    gap: "New shot every", longest_still: "Longest shot",
    cuts: "Number of cuts", length: "Length",
  };
  // "more": a bigger number is faster. "less": a smaller number is faster. Not listed: speed does not apply.
  const FASTER = { hook: "more", pacing: "more", opening_cuts: "more", first_change: "less", gap: "less", longest_still: "less" };
  const PARTS = ["opening_cuts", "first_change", "gap", "longest_still"];
  const round1 = (n) => Math.round(n * 10) / 10;
  const seconds = (n) => { const v = round1(n); return `${v} second${v === 1 ? "" : "s"}`; };
  const cutsText = (n) => `${n} cut${n === 1 ? "" : "s"}`;
  const SHOW = { opening_cuts: cutsText, first_change: seconds, gap: seconds, longest_still: seconds };
  const shown = (key, value, cuts) => (key === "first_change" && !cuts.length ? "No cuts" : SHOW[key](value));
  const isHit = (v) => v.type === "breakout", isOther = (v) => v.type === "normal" || v.type === "flop";

  // A pack (see packs.js) instead of a genre: its 2 to 5 videos are the ones to stand next to.
  const packPool = (pack) => pack.videos.map((v) => ({ ...v, now: M.features(v) }));
  function packPart(key, mine, now, all) {
    const values = all.map((v) => v.now[key]).sort((a, b) => a - b), low = values[0], high = values.at(-1), middle = C.middle(values), show = SHOW[key];
    return { key, label: LABELS[key], value: now[key], show: shown(key, now[key], mine.cuts), rank: rank(now[key], values, key), low, high, middle,
      showRange: low === high ? show(low) : `${round1(low)} to ${show(high)}, middle ${round1(middle)}`, luck: null };
  }

  // The measured breakouts, normal videos and flops of one genre. Famous creators are left out.
  const pool = (genre, library) => (E.GENRES[genre] ? C.measured(genre, library).filter((v) => isHit(v) || isOther(v)) : []);

  // More is faster (opening cuts): a smaller pool number is slower. Less is faster: a bigger pool number is slower.
  function rank(value, values, key) {
    const more = FASTER[key] === "more";
    const slower = values.filter((x) => (more ? x < value : x > value)).length;
    const same = values.filter((x) => x === value).length;
    return Math.round(100 * (slower + same / 2) / values.length);
  }

  // One part of a score: the video's number, its rank, and the middles of the breakouts and the others.
  function part(key, mine, now, all, genre, library) {
    const of = (list) => list.map((v) => v.now[key]);
    const value = now[key], h = C.middle(of(all.filter(isHit))), o = C.middle(of(all.filter(isOther))), luck = library.measured.stats?.[genre]?.[key]?.luck;
    const label = LABELS[key], show = shown(key, value, mine.cuts), rk = rank(value, of(all), key), showHits = SHOW[key](h), showOthers = SHOW[key](o);
    return { key, label, value, show, rank: rk, hits: h, others: o, showHits, showOthers, luck: typeof luck === "number" ? luck : null };
  }

  // Each shot from cut to cut, from 0 to the end. opening: starts before 3 s. longest: only the first longest shot.
  function shotsOf({ seconds: length, cuts }) {
    const edges = [0, ...cuts, length], list = edges.slice(1).map((to, i) => ({ from: edges[i], to, seconds: round1(to - edges[i]), opening: edges[i] < OPENING, longest: false }));
    let at = 0;
    list.forEach((s, i) => { if (s.to - s.from > list[at].to - list[at].from) at = i; });
    list[at].longest = true;
    return list;
  }

  function meaning(genre, separates) {
    const name = E.GENRES[genre].name, named = separates.map((k) => `“${LABELS[k]}”`).join(" and ");
    return `A score says how fast a video is cut next to our measured ${name}. It does not say how good it is or how many views it will get. ${separates.length
      ? `Breakouts and the others differ in ${named}, which is only a weak hint.` : "In our videos, these numbers do not separate the breakouts from the others."}`;
  }

  const packMeaning = (pack) => `A score says how fast a video is cut next to the ${pack.videos.length} videos in “${pack.name}”. With so few videos it moves in big steps. It does not say how good it is or how many views it will get.`;

  // diagnose({ seconds, cuts }, genre, library): genre may be a pack. null without measurements, without breakouts and others, or without anything to compare with.
  function diagnose(mine, genre, library) {
    if (!genre) return null;
    const pack = typeof genre === "object" ? genre : null;
    const all = pack ? packPool(pack) : pool(genre, library), h = all.filter(isHit), o = all.filter(isOther);
    if (pack ? !all.length : !h.length || !o.length) return null;
    const now = M.features(mine), partOf = (k) => (pack ? packPart(k, mine, now, all) : part(k, mine, now, all, genre, library));
    const hookParts = ["opening_cuts", "first_change"].map(partOf);
    const pacingParts = ["gap", "longest_still"].map(partOf);
    const separates = [...hookParts, ...pacingParts].filter((p) => p.luck !== null && p.luck < E.LINE).map((p) => p.key);
    const opened = Math.min(OPENING, mine.seconds);
    return {
      ...(pack ? { genre: null, pack: pack.name } : { genre }), seconds: mine.seconds, cuts: mine.cuts, pool: all.length, hits: h.length, others: o.length,
      opening: { seconds: opened, cuts: now.opening_cuts, rate: round1(opened > 0 ? now.opening_cuts / opened : 0) },
      hook: { score: Math.round(C.middle(hookParts.map((p) => p.rank))), parts: hookParts },
      pacing: { score: Math.round(C.middle(pacingParts.map((p) => p.rank))), parts: pacingParts },
      shots: shotsOf(mine), separates, meaning: pack ? packMeaning(pack) : meaning(genre, separates),
    };
  }

  // Cuts in each 5 seconds. A cut on a border belongs to the later step.
  function rhythm({ seconds: length, cuts }) {
    const steps = Math.max(1, Math.ceil(length / STEP)), out = Array(steps).fill(0);
    for (const t of cuts) out[Math.min(steps - 1, Math.floor(t / STEP))]++;
    return out;
  }

  // "a" or "b" is faster, "same" when equal, null when speed does not apply.
  function faster(key, a, b) {
    if (!FASTER[key]) return null;
    if (a === b) return "same";
    return (a > b) === (FASTER[key] === "more") ? "a" : "b";
  }

  // One number of one side, and how it is shown.
  function figure(key, { seconds: length, cuts, diagnosis }) {
    if (key === "hook" || key === "pacing") return { value: diagnosis[key].score, show: `${diagnosis[key].score} out of 100` };
    if (key === "cuts") return { value: cuts.length, show: cutsText(cuts.length) };
    if (key === "length") return { value: length, show: seconds(length) };
    const value = M.features({ seconds: length, cuts })[key];
    return { value, show: shown(key, value, cuts) };
  }

  // versus(a, b, genre, library): a and b are { name, seconds, cuts }. Both are scored against the same genre.
  function versus(a, b, genre, library) {
    const G = globalThis.SIGNALS, heard = [a, b].map((v) => G?.report(v) ?? null); // sound and movement, when they were measured
    const side = (v, i) => ({ name: v.name, seconds: v.seconds, cuts: v.cuts, diagnosis: diagnose(v, genre, library), ...(heard[i] && { signals: heard[i] }) });
    const A = side(a, 0), B = side(b, 1);
    const keys = [...(A.diagnosis && B.diagnosis ? ["hook", "pacing"] : []), ...PARTS, "cuts", "length"];
    const rows = keys.map((key) => {
      const x = figure(key, A), y = figure(key, B);
      return { key, label: LABELS[key], a: x.show, b: y.show, faster: faster(key, x.value, y.value) };
    });
    if (heard[0] || heard[1]) {
      const left = G.rows(a), right = G.rows(b);
      left.forEach((r, i) => rows.push({ key: r.key, label: r.label, a: r.show, b: right[i].show, faster: null }));
    }
    const row = (key) => rows.find((r) => r.key === key), one = `“${A.name}”`, two = `“${B.name}”`, first = (v, key) => (v.cuts.length ? `has its first cut at ${row("first_change")[key]}` : "has no cuts");
    const claims = [
      `${one} has ${row("cuts").a} in ${row("length").a}. ${two} has ${row("cuts").b} in ${row("length").b}.`,
      `${one} shows a new shot about every ${row("gap").a}. For ${two} it is every ${row("gap").b}.`,
      `${one} ${first(A, "a")}, and ${two} ${first(B, "b")}.`,
      row("hook") ? `Next to ${genre.name ? `the videos in “${genre.name}”` : `our ${E.GENRES[genre].name}`}, the hook score is ${row("hook").a} for ${one} and ${row("hook").b} for ${two}.` : "",
      heard[0]?.sound?.hook && heard[1]?.sound?.hook ? `${one} has ${row("dead_air").a} of dead air. ${two} has ${row("dead_air").b}.` : "",
    ].filter(Boolean).map((text) => ({ mark: "proven", text }));
    return { ...(genre && typeof genre === "object" ? { genre: null, pack: genre.name } : { genre }), a: A, b: B, rows, rhythm: { step: STEP, a: rhythm(A), b: rhythm(B) }, claims };
  }

  // What a few videos have in common: the middle, the lowest and the highest of every number. videos: from a pack. of: how many of them have this number.
  function profile(videos) {
    const line = (key, label, values, show) => { const s = values.filter((n) => n !== null).sort((a, b) => a - b);
      if (!s.length) return [];
      const low = show(s[0]), high = show(s.at(-1)); // two numbers can read the same after rounding
      return [{ key, label, middle: show(C.middle(s)), range: low === high ? low : `${low} to ${high}`, of: s.length }]; };
    const cutsIn = (n) => cutsText(round1(n)), G = globalThis.SIGNALS, show = { ...SHOW, opening_cuts: cutsIn, cuts: cutsIn, length: seconds };
    return [...[...PARTS, "cuts", "length"].flatMap((key) => line(key, LABELS[key], videos.map((v) => (key === "cuts" ? v.cuts.length : key === "length" ? v.seconds : key === "first_change" && !v.cuts.length ? null : M.features(v)[key])), show[key])),
      ...G.rows(videos[0]).flatMap(({ key }) => { const { label, format } = G.about(key); return line(key, label, videos.map((v) => G.rows(v).find((r) => r.key === key).value), format); })];
  }

  globalThis.REPORT = { diagnose, versus, profile, shots: shotsOf };
})();
