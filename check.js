// Compares one video of your own with the library. No AI: every number is counted from the videos.
// Both sides are measured by the same code (measure.js), so the numbers can be put next to each other.
(() => {
  const E = globalThis.ENGINE;
  const PARTS = ["gap", "first_change", "longest_still", "length"];
  const YOURS = {
    gap: (n) => `Your video cuts to a new shot about every ${n}.`,
    first_change: (n) => `Your first cut is at ${n}.`,
    longest_still: (n) => `Your longest wait without a cut is ${n}.`,
    length: (n) => `Your video is ${n} long.`,
  };
  const known = (list) => list.filter((n) => typeof n === "number" && Number.isFinite(n)).sort((a, b) => a - b);
  const middle = (list) => { const s = known(list), i = s.length >> 1; return s.length % 2 ? s[i] : Math.round((s[i - 1] + s[i]) * 50) / 100; };
  const inHundred = (p) => (p < 0.01 ? "fewer than 1 time in 100" : `about ${Math.round(p * 100)} time${Math.round(p * 100) === 1 ? "" : "s"} in 100`);
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);
  const isHit = (v) => v.type === "breakout", isOther = (v) => v.type === "normal" || v.type === "flop";

  // The videos of one genre that were measured by the same code as yours.
  const measured = (genre, library) => library.videos.filter((v) => v.genre === genre && library.measured?.videos?.[v.id])
    .map((v) => { const { seconds, cuts } = library.measured.videos[v.id]; return { ...v, seconds, cuts, now: globalThis.MEASURE.features({ seconds, cuts }) }; });

  // "The 5 breakouts here go from 1 to 3 seconds, and their middle is 2 seconds. ..."
  function beside(hits, others, show) {
    const h = known(hits), o = known(others);
    if (!h.length || !o.length) return "";
    const range = h[0] === h.at(-1) ? `The ${count(h.length, "breakout")} here: ${show(h[0])}.` : `The ${count(h.length, "breakout")} here go from ${Math.round(h[0] * 10) / 10} to ${show(h.at(-1))}, and their middle is ${show(middle(h))}.`;
    return `${range} The middle of the ${count(o.length, "normal video or flop", "normal videos and flops")} is ${show(middle(o))}.`;
  }

  function lineClaims(line, hits, others) {
    const words = line.split(/\s+/).filter(Boolean).length, asks = line.includes("?");
    const spoken = (videos) => videos.filter((v) => v.line_words !== null);
    const h = spoken(hits), o = spoken(others);
    if (!h.length || !o.length) return [];
    const questions = (videos) => `${videos.filter((v) => v.question === 1).length} of the ${videos.length}`;
    return [
      { mark: "proven", text: `The first line you typed has ${count(words, "word")}. ${beside(h.map((v) => v.line_words), o.map((v) => v.line_words), (n) => count(n, "word"))}` },
      { mark: "proven", text: `The first line you typed is ${asks ? "" : "not "}a question. In the library, ${questions(h)} breakouts with a spoken line open with a question, and ${questions(o)} normal videos and flops.` },
    ];
  }

  function guesses(now, genre, library) {
    const name = E.GENRES[genre].name, stats = library.measured.stats?.[genre] || {};
    const parts = PARTS.filter((f) => typeof now[f] === "number");
    const hinted = parts.filter((f) => stats[f] && stats[f].luck < E.LINE && stats[f].hits !== stats[f].others);
    const out = hinted.map((f) => {
      const { hits, others, luck } = stats[f], more = hits > others, there = more ? now[f] >= hits : now[f] <= hits;
      return { mark: "guess", text: `In ${name}, ${more ? E.FEATURES[f].up : E.FEATURES[f].down} may help. ${there ? "Your video already does this." : "You could try it."} This is a weak hint: a difference this big shows up by luck ${inHundred(luck)}.` };
    });
    const named = (keep) => list(parts.filter((f) => !hinted.includes(f) && keep(stats[f])).map((f) => E.FEATURES[f].label));
    const luck = named(Boolean), few = named((s) => !s);
    if (luck) out.push({ mark: "guess", text: `For ${luck}, the difference between breakouts and the others could easily be luck. So these numbers can't tell you what to change.` });
    if (few) out.push({ mark: "guess", text: `There are too few measured videos to say if these matter: ${few}.` });
    return { out, hinted };
  }

  // mine = { seconds, cuts } from measure.js. line = what the person typed, or "".
  function compare(mine, genre, line, library) {
    const all = globalThis.MEASURE ? measured(genre, library) : [], hits = all.filter(isHit), others = all.filter(isOther);
    const base = { ...mine, genre, line: line.trim(), claims: [], notes: [], examples: [] };
    if (!hits.length || !others.length) return { ...base, missing: true, text: "The measurements of the library videos are missing, so there is nothing to compare yours with." };
    const now = globalThis.MEASURE.features(mine), show = (f) => E.FEATURES[f].show;
    const facts = PARTS.map((f) => [f, beside(hits.map((v) => v.now[f]), others.map((v) => v.now[f]), show(f))]).filter(([f, text]) => text && (mine.cuts.length ? typeof now[f] === "number" : f === "gap" || f === "length"));
    const proven = facts.map(([f, text]) => ({ mark: "proven", text: `${!mine.cuts.length && f === "gap" ? "We found no cuts in your video. This is how often the library videos cut to a new shot." : YOURS[f](show(f)(now[f]))} ${text}` }));
    if (base.line) proven.push(...lineClaims(base.line, hits, others));
    const { out, hinted } = guesses(mine.cuts.length ? now : { length: now.length }, genre, library), tests = library.measured.tests;
    const gaps = library.videos.some((v) => v.genre === genre && (isHit(v) || isOther(v)) && !library.measured.videos[v.id]);
    const first = (videos, n, by) => [...videos].sort(by).slice(0, n);
    return {
      ...base, now, claims: [...proven, ...out],
      notes: [
        `Compared with ${hits.length + others.length} of our ${library.videos.filter((v) => v.genre === genre && (isHit(v) || isOther(v))).length} ${E.GENRES[genre].name}: ${count(hits.length, "breakout")} and ${count(others.length, "normal video or flop", "normal videos and flops")}. Famous creators are left out, because they get views anyway.${gaps ? " We have no measurements for the rest." : ""}`,
        "A computer counted the cuts, in your video and in ours. It can miss slow fades, slides, drawings that change, small jumps and shots of 0.2 seconds or less, and very fast movement can look like a cut.",
        [...hits, ...others].some((v) => !v.cuts.length) ? "A library video without cuts counts as one long shot, from start to end." : "",
        hinted.length && tests ? `ArchEnder compared ${count(tests, "thing")} this way. Even if nothing mattered, ${tests * E.LINE < 1.5 ? "one" : `about ${Math.round(tests * E.LINE)}`} could look like a hint by luck alone.` : "",
      ].filter(Boolean),
      examples: [...first(hits, 3, (a, b) => b.times_normal - a.times_normal), ...first(others.filter((v) => v.type === "flop"), 2, (a, b) => a.times_normal - b.times_normal)],
    };
  }

  // A pasted link: one of ours, some other YouTube video, or no link at all.
  function link(text, library) {
    const u = E.understand(text, library);
    if (u.video) return { video: u.video, text: "This one is already in the library." };
    if (u.link || /youtu\.?be/i.test(text)) return { text: "ArchEnder can't fetch videos from YouTube. If it is your video, choose the file above." };
    return { text: "That is not a YouTube link. Choose your video file above." };
  }

  globalThis.CHECK = { compare, measured, link, middle };
})();
